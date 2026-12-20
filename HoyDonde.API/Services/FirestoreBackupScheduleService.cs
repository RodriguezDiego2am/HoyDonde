using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using HoyDonde.API.DTOs;
using HoyDonde.API.Exceptions;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using Microsoft.Extensions.Logging;

namespace HoyDonde.API.Services
{
    /// <summary>
    /// Copias automáticas de Firestore, configuradas por el Administrador desde la aplicación.
    /// Quién dispara cada "tic" (RunDueAsync): FirestoreBackupSchedulerWorker cada pocos minutos
    /// mientras la API está levantada, y la lectura del historial de copias, que recupera una
    /// ejecución vencida si la API estuvo dormida. La copia en sí reutiliza la misma exportación
    /// nativa que la copia manual.
    /// </summary>
    public class FirestoreBackupScheduleService : IFirestoreBackupScheduleService
    {
        public const string TargetTipo = "FirestoreBackupSchedule";
        public const string TargetId = "schedule";
        public const string OperacionActualizar = "BACKUP_SCHEDULE_UPDATE";

        private readonly IFirestoreBackupScheduleRepository _scheduleRepository;
        private readonly IFirestoreBackupRepository _backupRepository;
        private readonly IFirestoreBackupService _backupService;
        private readonly IUsuarioRepository _usuarioRepository;
        private readonly ISecurityAuditRepository _securityAuditRepository;
        private readonly ILogger<FirestoreBackupScheduleService> _logger;
        private readonly Func<DateTime> _utcNow;

        public FirestoreBackupScheduleService(
            IFirestoreBackupScheduleRepository scheduleRepository,
            IFirestoreBackupRepository backupRepository,
            IFirestoreBackupService backupService,
            IUsuarioRepository usuarioRepository,
            ISecurityAuditRepository securityAuditRepository,
            ILogger<FirestoreBackupScheduleService> logger)
            : this(scheduleRepository, backupRepository, backupService, usuarioRepository, securityAuditRepository, logger, () => DateTime.UtcNow)
        {
        }

        // Reloj inyectable solo para pruebas.
        public FirestoreBackupScheduleService(
            IFirestoreBackupScheduleRepository scheduleRepository,
            IFirestoreBackupRepository backupRepository,
            IFirestoreBackupService backupService,
            IUsuarioRepository usuarioRepository,
            ISecurityAuditRepository securityAuditRepository,
            ILogger<FirestoreBackupScheduleService> logger,
            Func<DateTime> utcNow)
        {
            _scheduleRepository = scheduleRepository;
            _backupRepository = backupRepository;
            _backupService = backupService;
            _usuarioRepository = usuarioRepository;
            _securityAuditRepository = securityAuditRepository;
            _logger = logger;
            _utcNow = utcNow;
        }

        public async Task<FirestoreBackupScheduleResponseDto> GetAsync() =>
            ToResponse(await _scheduleRepository.GetAsync() ?? new FirestoreBackupSchedule());

        public async Task<FirestoreBackupScheduleResponseDto> UpdateAsync(string actorExternalSubjectId, UpdateFirestoreBackupScheduleRequestDto request)
        {
            Validate(request);
            var actor = await ResolveActorAsync(actorExternalSubjectId);
            var current = await _scheduleRepository.GetAsync() ?? new FirestoreBackupSchedule();
            var dayOfWeek = request.Frequency == FirestoreBackupSchedule.ScheduleFrequency.Weekly ? request.DayOfWeek : null;

            // Sin cambios reales no se escribe ni se audita (security_audits solo registra
            // mutaciones que ocurrieron). Tampoco se mueve NextRunAt: guardar dos veces lo mismo
            // no debe postergar una copia ya programada.
            if (current.Enabled == request.Enabled &&
                current.Frequency == request.Frequency &&
                current.HourLocal == request.HourLocal &&
                current.DayOfWeek == dayOfWeek &&
                current.RetentionCount == request.RetentionCount &&
                (current.NextRunAt != null) == request.Enabled)
            {
                return ToResponse(current);
            }

            var now = _utcNow();
            var updated = new FirestoreBackupSchedule
            {
                Enabled = request.Enabled,
                Frequency = request.Frequency,
                HourLocal = request.HourLocal,
                DayOfWeek = dayOfWeek,
                RetentionCount = request.RetentionCount,
                LastRunAt = current.LastRunAt,
                UpdatedByUsuarioId = actor.UsuarioId,
                UpdatedAt = now,
            };
            updated.NextRunAt = updated.Enabled ? BackupScheduleCalculator.NextRunUtc(updated, now) : null;

            await _scheduleRepository.SaveAsync(updated);
            await _securityAuditRepository.RegistrarAsync(new SecurityAudit
            {
                ActorUsuarioId = actor.UsuarioId,
                ActorPersonaId = actor.PersonaId,
                Operacion = OperacionActualizar,
                TargetTipo = TargetTipo,
                TargetId = TargetId,
                Detalle = $"Antes: {Describe(current)}. Después: {Describe(updated)}.",
                Timestamp = now,
            });
            return ToResponse(updated);
        }

        public async Task RunDueAsync(CancellationToken cancellationToken = default)
        {
            try
            {
                await _backupService.ProcessPendingOperationsAsync();
            }
            catch (Exception exception)
            {
                _logger.LogWarning(exception, "Falló el sondeo de copias en curso del programador de copias automáticas.");
            }

            FirestoreBackupSchedule? schedule;
            try
            {
                schedule = await _scheduleRepository.GetAsync();
                if (schedule == null) return;

                cancellationToken.ThrowIfCancellationRequested();
                var now = _utcNow();
                if (schedule.Enabled && await _scheduleRepository.TryClaimDueRunAsync(now, s => BackupScheduleCalculator.NextRunUtc(s, now)))
                {
                    _logger.LogInformation("Iniciando copia automática programada de Firestore.");
                    await _backupService.CreateScheduledAsync();
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Falló la ejecución de la copia automática programada.");
                return;
            }

            await ApplyRetentionAsync(schedule.RetentionCount, cancellationToken);
        }

        /// <summary>
        /// Conserva las <paramref name="retentionCount"/> copias programadas completadas más recientes
        /// y elimina las anteriores; las programadas fallidas se conservan con el mismo tope, para que
        /// una racha de fallas siga visible en el historial sin acumularse para siempre. Nunca toca
        /// copias manuales, previas a una restauración ni restauraciones.
        /// </summary>
        private async Task ApplyRetentionAsync(int retentionCount, CancellationToken cancellationToken)
        {
            var keep = Math.Clamp(retentionCount, FirestoreBackupSchedule.MinRetentionCount, FirestoreBackupSchedule.MaxRetentionCount);
            try
            {
                var scheduled = (await _backupRepository.GetAllAsync())
                    .Where(b => b.Kind == FirestoreBackup.BackupKind.Scheduled && b.Operation == FirestoreBackup.BackupOperation.Export)
                    .ToList();
                var expired = scheduled.Where(b => b.State == FirestoreBackup.BackupState.Succeeded)
                    .OrderByDescending(b => b.CreatedAt).Skip(keep)
                    .Concat(scheduled.Where(b => b.State == FirestoreBackup.BackupState.Failed)
                        .OrderByDescending(b => b.CreatedAt).Skip(keep))
                    .ToList();

                foreach (var backup in expired)
                {
                    if (cancellationToken.IsCancellationRequested) return;
                    try
                    {
                        await _backupService.DeleteScheduledBySystemAsync(backup.Id);
                    }
                    catch (Exception exception)
                    {
                        // Una falla de una copia no debe impedir depurar las demás; queda auditada
                        // (BACKUP_DELETE_FAILED) y se reintenta en el próximo tic.
                        _logger.LogWarning(exception, "La retención no pudo eliminar la copia automática {BackupId}.", backup.Id);
                    }
                }
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Falló la aplicación de la retención de copias automáticas.");
            }
        }

        private static void Validate(UpdateFirestoreBackupScheduleRequestDto request)
        {
            if (!Enum.IsDefined(request.Frequency))
                throw new BackupProgramacionInvalidaException("La frecuencia debe ser diaria o semanal.");
            if (request.HourLocal is < 0 or > 23)
                throw new BackupProgramacionInvalidaException("La hora debe estar entre 0 y 23.");
            if (request.Frequency == FirestoreBackupSchedule.ScheduleFrequency.Weekly && request.DayOfWeek is not (>= 0 and <= 6))
                throw new BackupProgramacionInvalidaException("Para una copia semanal hay que indicar el día de la semana.");
            if (request.RetentionCount < FirestoreBackupSchedule.MinRetentionCount || request.RetentionCount > FirestoreBackupSchedule.MaxRetentionCount)
                throw new BackupProgramacionInvalidaException(
                    $"La cantidad de copias a conservar debe estar entre {FirestoreBackupSchedule.MinRetentionCount} y {FirestoreBackupSchedule.MaxRetentionCount}.");
        }

        private static readonly string[] DiasSemana = { "domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado" };

        // Texto legible para el Detalle de la auditoría: qué cambió, sin ningún dato sensible.
        internal static string Describe(FirestoreBackupSchedule schedule)
        {
            if (!schedule.Enabled) return $"desactivada (conservar {schedule.RetentionCount})";
            var cuando = schedule.Frequency == FirestoreBackupSchedule.ScheduleFrequency.Weekly
                ? $"semanal, los {DiasSemana[schedule.DayOfWeek ?? 1]}"
                : "diaria";
            return $"activa, {cuando} a las {schedule.HourLocal:00}:00, conservar {schedule.RetentionCount}";
        }

        private async Task<(string UsuarioId, string PersonaId)> ResolveActorAsync(string externalSubjectId)
        {
            var usuarioId = await _usuarioRepository.GetUsuarioIdByExternalSubjectAsync(FirebaseIdentityProvider.ProviderName, externalSubjectId);
            if (usuarioId == null) throw new IdentityNotProvisionedException(externalSubjectId);
            var usuario = await _usuarioRepository.GetByIdAsync(usuarioId);
            if (usuario == null) throw new IdentityNotProvisionedException(externalSubjectId);
            return (usuario.Id, usuario.PersonaId);
        }

        private static FirestoreBackupScheduleResponseDto ToResponse(FirestoreBackupSchedule schedule) => new()
        {
            Enabled = schedule.Enabled,
            Frequency = schedule.Frequency,
            HourLocal = schedule.HourLocal,
            DayOfWeek = schedule.DayOfWeek,
            RetentionCount = schedule.RetentionCount,
            NextRunAt = schedule.NextRunAt,
            LastRunAt = schedule.LastRunAt,
            TimeZone = "America/Argentina/Buenos_Aires",
        };
    }
}

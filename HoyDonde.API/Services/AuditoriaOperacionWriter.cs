using System;
using System.Threading.Tasks;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using Microsoft.Extensions.Logging;

namespace HoyDonde.API.Services
{
    /// <summary>
    /// Códigos de operación de auditoría escritos fuera del módulo de seguridad: altas de cuentas,
    /// ciclo de vida de eventos y asignación de Controles. Se suman en security_audits a los ya
    /// existentes (roles/usuarios en SecurityAdminService, copias en FirestoreBackupService).
    /// </summary>
    public static class OperacionesAuditoria
    {
        public const string UsuarioAlta = "USUARIO_ALTA";
        public const string EventoCrear = "EVENTO_CREAR";
        public const string EventoEditar = "EVENTO_EDITAR";
        public const string EventoPublicar = "EVENTO_PUBLICAR";
        public const string EventoCancelar = "EVENTO_CANCELAR";
        public const string ControlAsignar = "CONTROL_ASIGNAR";

        public const string TargetUsuario = "Usuario";
        public const string TargetEvento = "Evento";
        public const string TargetControlAsignacion = "ControlAsignacion";
    }

    public interface IAuditoriaOperacionWriter
    {
        /// <summary>
        /// Registra una operación que ya ocurrió. El actor se resuelve desde el UID del token, nunca
        /// desde el cliente. Best-effort: si la escritura falla queda en el log y no se propaga,
        /// porque la operación auditada ya se persistió y no se puede deshacer por esto.
        /// </summary>
        Task RegistrarAsync(string actorExternalSubjectId, string operacion, string targetTipo, string targetId, string detalle);
    }

    /// <summary>
    /// Igual que la auditoría de USUARIO_GENERAR_RESET_PASSWORD, es una escritura independiente de
    /// la mutación que acompaña, no una transacción conjunta: si el proceso cae entre ambas, la
    /// operación queda hecha y su registro puede faltar, nunca al revés.
    /// </summary>
    public class AuditoriaOperacionWriter : IAuditoriaOperacionWriter
    {
        private readonly IUsuarioRepository _usuarioRepository;
        private readonly ISecurityAuditRepository _securityAuditRepository;
        private readonly ILogger<AuditoriaOperacionWriter> _logger;

        public AuditoriaOperacionWriter(IUsuarioRepository usuarioRepository, ISecurityAuditRepository securityAuditRepository, ILogger<AuditoriaOperacionWriter> logger)
        {
            _usuarioRepository = usuarioRepository;
            _securityAuditRepository = securityAuditRepository;
            _logger = logger;
        }

        public async Task RegistrarAsync(string actorExternalSubjectId, string operacion, string targetTipo, string targetId, string detalle)
        {
            try
            {
                var usuarioId = await _usuarioRepository.GetUsuarioIdByExternalSubjectAsync(FirebaseIdentityProvider.ProviderName, actorExternalSubjectId);
                var usuario = usuarioId == null ? null : await _usuarioRepository.GetByIdAsync(usuarioId);
                await _securityAuditRepository.RegistrarAsync(new SecurityAudit
                {
                    ActorUsuarioId = usuario?.Id ?? string.Empty,
                    ActorPersonaId = usuario?.PersonaId ?? string.Empty,
                    Operacion = operacion,
                    TargetTipo = targetTipo,
                    TargetId = targetId,
                    Detalle = detalle,
                    Timestamp = DateTime.UtcNow,
                });
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "No se pudo registrar la auditoría {Operacion} sobre {TargetTipo} {TargetId}.", operacion, targetTipo, targetId);
            }
        }
    }
}

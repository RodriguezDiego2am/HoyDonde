using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using HoyDonde.API.DTOs;
using HoyDonde.API.Exceptions;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using HoyDonde.API.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace HoyDonde.API.Tests
{
    public class FirestoreBackupScheduleServiceTests
    {
        private const string ActorUid = "schedule-admin-uid";
        private const string ActorUsuarioId = "schedule-admin-user";
        private const string ActorPersonaId = "schedule-admin-persona";
        private static readonly DateTime Now = new(2026, 3, 10, 12, 0, 0, DateTimeKind.Utc);

        private sealed class Sut
        {
            public FirestoreBackupScheduleService Service = null!;
            public Mock<IFirestoreBackupService> Backups = new();
            public Mock<ISecurityAuditRepository> Audits = new();
            public Mock<IFirestoreBackupScheduleRepository> Schedules = new();
            public FirestoreBackupSchedule? Stored;
            public List<FirestoreBackup> Records = new();
            public List<SecurityAudit> AuditRows = new();
        }

        // El repositorio falso respeta la semántica del claim transaccional real: solo reclama una
        // programación activa y vencida, y avanza NextRunAt.
        private static Sut CreateSut(FirestoreBackupSchedule? stored = null)
        {
            var sut = new Sut { Stored = stored };
            var usuarios = new Mock<IUsuarioRepository>();
            usuarios.Setup(r => r.GetUsuarioIdByExternalSubjectAsync(FirebaseIdentityProvider.ProviderName, ActorUid)).ReturnsAsync(ActorUsuarioId);
            usuarios.Setup(r => r.GetByIdAsync(ActorUsuarioId)).ReturnsAsync(new Usuario { Id = ActorUsuarioId, PersonaId = ActorPersonaId, IsActive = true });
            sut.Audits.Setup(r => r.RegistrarAsync(It.IsAny<SecurityAudit>())).Callback<SecurityAudit>(a => sut.AuditRows.Add(a)).Returns(Task.CompletedTask);
            sut.Schedules.Setup(r => r.GetAsync()).ReturnsAsync(() => sut.Stored);
            sut.Schedules.Setup(r => r.SaveAsync(It.IsAny<FirestoreBackupSchedule>())).Callback<FirestoreBackupSchedule>(s => sut.Stored = s).Returns(Task.CompletedTask);
            sut.Schedules.Setup(r => r.TryClaimDueRunAsync(It.IsAny<DateTime>(), It.IsAny<Func<FirestoreBackupSchedule, DateTime>>()))
                .ReturnsAsync((DateTime now, Func<FirestoreBackupSchedule, DateTime> next) =>
                {
                    var s = sut.Stored;
                    if (s == null || !s.Enabled || s.NextRunAt == null || s.NextRunAt > now) return false;
                    s.LastRunAt = now;
                    s.NextRunAt = next(s);
                    return true;
                });
            var backupRepository = new Mock<IFirestoreBackupRepository>();
            backupRepository.Setup(r => r.GetAllAsync()).ReturnsAsync(() => sut.Records.ToList());
            sut.Backups.Setup(s => s.ProcessPendingOperationsAsync()).Returns(Task.CompletedTask);
            sut.Backups.Setup(s => s.CreateScheduledAsync()).ReturnsAsync(new FirestoreBackupResponseDto());
            sut.Backups.Setup(s => s.DeleteScheduledBySystemAsync(It.IsAny<string>())).Returns(Task.CompletedTask);
            sut.Service = new FirestoreBackupScheduleService(sut.Schedules.Object, backupRepository.Object, sut.Backups.Object, usuarios.Object, sut.Audits.Object,
                NullLogger<FirestoreBackupScheduleService>.Instance, () => Now);
            return sut;
        }

        private static UpdateFirestoreBackupScheduleRequestDto Diaria(int hora = 3, int conservar = 7, bool activa = true) => new()
        {
            Enabled = activa, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Daily, HourLocal = hora, RetentionCount = conservar,
        };

        private static FirestoreBackup Scheduled(int minutosAtras, FirestoreBackup.BackupState state = FirestoreBackup.BackupState.Succeeded,
            FirestoreBackup.BackupKind kind = FirestoreBackup.BackupKind.Scheduled) => new()
        {
            Id = $"b-{kind}-{state}-{minutosAtras}",
            Kind = kind,
            Operation = FirestoreBackup.BackupOperation.Export,
            State = state,
            CreatedAt = Now.AddMinutes(-minutosAtras),
        };

        [Fact]
        public async Task GetAsync_WithoutStoredSchedule_ReturnsDisabledDefaults()
        {
            var sut = CreateSut();
            var result = await sut.Service.GetAsync();
            Assert.False(result.Enabled);
            Assert.Equal(FirestoreBackupSchedule.DefaultHourLocal, result.HourLocal);
            Assert.Equal(FirestoreBackupSchedule.DefaultRetentionCount, result.RetentionCount);
            Assert.Null(result.NextRunAt);
            Assert.Equal("America/Argentina/Buenos_Aires", result.TimeZone);
        }

        [Fact]
        public async Task UpdateAsync_Enabling_SavesNextRunInArgentineTime_AndAuditsBeforeAndAfter()
        {
            var sut = CreateSut();
            var result = await sut.Service.UpdateAsync(ActorUid, Diaria(hora: 3, conservar: 5));

            // 12:00 UTC = 09:00 local; la próxima copia de las 03:00 locales es mañana 06:00 UTC.
            Assert.Equal(new DateTime(2026, 3, 11, 6, 0, 0, DateTimeKind.Utc), result.NextRunAt);
            Assert.True(sut.Stored!.Enabled);
            Assert.Equal(ActorUsuarioId, sut.Stored.UpdatedByUsuarioId);
            var audit = Assert.Single(sut.AuditRows);
            Assert.Equal("BACKUP_SCHEDULE_UPDATE", audit.Operacion);
            Assert.Equal("FirestoreBackupSchedule", audit.TargetTipo);
            Assert.Equal(ActorUsuarioId, audit.ActorUsuarioId);
            Assert.Contains("Antes: desactivada", audit.Detalle);
            Assert.Contains("activa, diaria a las 03:00, conservar 5", audit.Detalle);
        }

        [Fact]
        public async Task UpdateAsync_Weekly_KeepsTheDay_AndDailyDropsIt()
        {
            var sut = CreateSut();
            await sut.Service.UpdateAsync(ActorUid, new UpdateFirestoreBackupScheduleRequestDto
            {
                Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Weekly, DayOfWeek = 0, HourLocal = 4, RetentionCount = 4,
            });
            Assert.Equal(0, sut.Stored!.DayOfWeek);
            Assert.Contains("semanal, los domingo", sut.AuditRows.Last().Detalle);

            await sut.Service.UpdateAsync(ActorUid, new UpdateFirestoreBackupScheduleRequestDto
            {
                Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Daily, DayOfWeek = 0, HourLocal = 4, RetentionCount = 4,
            });
            Assert.Null(sut.Stored!.DayOfWeek);
        }

        [Fact]
        public async Task UpdateAsync_Disabling_ClearsNextRun()
        {
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, RetentionCount = 7, NextRunAt = Now.AddHours(5) });
            var result = await sut.Service.UpdateAsync(ActorUid, Diaria(activa: false));
            Assert.False(result.Enabled);
            Assert.Null(result.NextRunAt);
            Assert.Single(sut.AuditRows);
        }

        [Fact]
        public async Task UpdateAsync_WithoutChanges_NeitherWritesNorAudits_NorPostponesTheNextRun()
        {
            var nextRun = Now.AddHours(5);
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, RetentionCount = 7, NextRunAt = nextRun });
            var result = await sut.Service.UpdateAsync(ActorUid, Diaria());
            Assert.Equal(nextRun, result.NextRunAt);
            sut.Schedules.Verify(r => r.SaveAsync(It.IsAny<FirestoreBackupSchedule>()), Times.Never);
            Assert.Empty(sut.AuditRows);
        }

        [Theory]
        [InlineData(-1, 7, null, FirestoreBackupSchedule.ScheduleFrequency.Daily)]
        [InlineData(24, 7, null, FirestoreBackupSchedule.ScheduleFrequency.Daily)]
        [InlineData(3, 0, null, FirestoreBackupSchedule.ScheduleFrequency.Daily)]
        [InlineData(3, 31, null, FirestoreBackupSchedule.ScheduleFrequency.Daily)]
        [InlineData(3, 7, null, FirestoreBackupSchedule.ScheduleFrequency.Weekly)]
        [InlineData(3, 7, 7, FirestoreBackupSchedule.ScheduleFrequency.Weekly)]
        [InlineData(3, 7, null, (FirestoreBackupSchedule.ScheduleFrequency)9)]
        public async Task UpdateAsync_InvalidValues_ThrowTypedError_AndPersistNothing(int hora, int conservar, int? dia, FirestoreBackupSchedule.ScheduleFrequency frecuencia)
        {
            var sut = CreateSut();
            await Assert.ThrowsAsync<BackupProgramacionInvalidaException>(() => sut.Service.UpdateAsync(ActorUid, new UpdateFirestoreBackupScheduleRequestDto
            {
                Enabled = true, Frequency = frecuencia, HourLocal = hora, DayOfWeek = dia, RetentionCount = conservar,
            }));
            Assert.Null(sut.Stored);
            Assert.Empty(sut.AuditRows);
        }

        [Fact]
        public async Task RunDueAsync_WhenDue_StartsExactlyOneScheduledBackup_AndAdvancesNextRun()
        {
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, RetentionCount = 7, NextRunAt = Now.AddMinutes(-1) });
            await sut.Service.RunDueAsync();
            await sut.Service.RunDueAsync();

            sut.Backups.Verify(s => s.CreateScheduledAsync(), Times.Once);
            Assert.Equal(Now, sut.Stored!.LastRunAt);
            Assert.True(sut.Stored.NextRunAt > Now);
        }

        [Fact]
        public async Task RunDueAsync_NotDueOrDisabled_DoesNotStartABackup()
        {
            var notDue = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, NextRunAt = Now.AddMinutes(1) });
            await notDue.Service.RunDueAsync();
            notDue.Backups.Verify(s => s.CreateScheduledAsync(), Times.Never);

            var disabled = CreateSut(new FirestoreBackupSchedule { Enabled = false, HourLocal = 3, NextRunAt = Now.AddMinutes(-1) });
            await disabled.Service.RunDueAsync();
            disabled.Backups.Verify(s => s.CreateScheduledAsync(), Times.Never);
        }

        [Fact]
        public async Task RunDueAsync_AlwaysPollsRunningOperations()
        {
            var sut = CreateSut();
            await sut.Service.RunDueAsync();
            sut.Backups.Verify(s => s.ProcessPendingOperationsAsync(), Times.Once);
        }

        [Fact]
        public async Task RunDueAsync_Retention_DeletesOnlyTheOldestScheduledBackups_NeverManualOnes()
        {
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, RetentionCount = 2, NextRunAt = Now.AddHours(1) });
            sut.Records.AddRange(new[]
            {
                Scheduled(10), Scheduled(20), Scheduled(30), Scheduled(40),
                Scheduled(50, kind: FirestoreBackup.BackupKind.Manual),
                Scheduled(60, kind: FirestoreBackup.BackupKind.AutomaticPreRestore),
                Scheduled(5, FirestoreBackup.BackupState.Running),
            });

            await sut.Service.RunDueAsync();

            sut.Backups.Verify(s => s.DeleteScheduledBySystemAsync("b-Scheduled-Succeeded-30"), Times.Once);
            sut.Backups.Verify(s => s.DeleteScheduledBySystemAsync("b-Scheduled-Succeeded-40"), Times.Once);
            sut.Backups.Verify(s => s.DeleteScheduledBySystemAsync(It.IsAny<string>()), Times.Exactly(2));
        }

        [Fact]
        public async Task RunDueAsync_Retention_CapsFailedScheduledBackupsSeparately()
        {
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = false, HourLocal = 3, RetentionCount = 1 });
            sut.Records.AddRange(new[]
            {
                Scheduled(10, FirestoreBackup.BackupState.Failed), Scheduled(20, FirestoreBackup.BackupState.Failed), Scheduled(30),
            });

            await sut.Service.RunDueAsync();

            sut.Backups.Verify(s => s.DeleteScheduledBySystemAsync("b-Scheduled-Failed-20"), Times.Once);
            sut.Backups.Verify(s => s.DeleteScheduledBySystemAsync(It.IsAny<string>()), Times.Once);
        }

        [Fact]
        public async Task RunDueAsync_NeverThrows_WhenTheCloudFails()
        {
            var sut = CreateSut(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, RetentionCount = 1, NextRunAt = Now.AddMinutes(-1) });
            sut.Records.AddRange(new[] { Scheduled(10), Scheduled(20) });
            sut.Backups.Setup(s => s.ProcessPendingOperationsAsync()).ThrowsAsync(new InvalidOperationException("poll"));
            sut.Backups.Setup(s => s.DeleteScheduledBySystemAsync(It.IsAny<string>())).ThrowsAsync(new InvalidOperationException("gcs"));

            await sut.Service.RunDueAsync();

            sut.Backups.Verify(s => s.CreateScheduledAsync(), Times.Once);
        }
    }
}

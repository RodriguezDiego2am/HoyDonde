using System;
using System.ComponentModel.DataAnnotations;
using HoyDonde.API.Models;

namespace HoyDonde.API.DTOs
{
    // Public history deliberately exposes only lifecycle state; cloud/provider failures never leave
    // the API through this contract.
    public class FirestoreBackupResponseDto
    {
        public string Id { get; set; } = string.Empty;
        public FirestoreBackup.BackupKind Kind { get; set; }
        public FirestoreBackup.BackupOperation Operation { get; set; }
        public FirestoreBackup.BackupState State { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? CompletedAt { get; set; }
    }

    public class DeleteFirestoreBackupRequestDto
    {
        // Deliberately not [Required]: with [ApiController], a Required bool? turns an omitted
        // confirmation into a generic 400 VALIDATION_ERROR before the service ever runs, which
        // makes BACKUP_DELETE_NOT_CONFIRMED unreachable and hides why the request was refused.
        // Omission binds as false and is rejected by the service, which owns this decision.
        public bool? ConfirmarEliminacion { get; set; }
    }

    // La eliminación devuelve un DTO como cualquier otro borde HTTP, nunca un objeto anónimo.
    public class DeleteFirestoreBackupResponseDto
    {
        public string Message { get; set; } = string.Empty;
    }

    // Programación de copias automáticas. La hora y el día se expresan en la zona horaria de
    // Argentina (TimeZone), que es la que ve el Administrador; NextRunAt/LastRunAt viajan en UTC.
    public class FirestoreBackupScheduleResponseDto
    {
        public bool Enabled { get; set; }
        public FirestoreBackupSchedule.ScheduleFrequency Frequency { get; set; }
        public int HourLocal { get; set; }
        public int? DayOfWeek { get; set; }
        public int RetentionCount { get; set; }
        public DateTime? NextRunAt { get; set; }
        public DateTime? LastRunAt { get; set; }
        public string TimeZone { get; set; } = string.Empty;
    }

    // Sin [Range]/[Required] a propósito (mismo criterio que DeleteFirestoreBackupRequestDto): el
    // servicio valida y responde BACKUP_SCHEDULE_INVALID con un mensaje que dice qué está mal.
    public class UpdateFirestoreBackupScheduleRequestDto
    {
        public bool Enabled { get; set; }
        public FirestoreBackupSchedule.ScheduleFrequency Frequency { get; set; }
        public int HourLocal { get; set; }
        public int? DayOfWeek { get; set; }
        public int RetentionCount { get; set; }
    }
}

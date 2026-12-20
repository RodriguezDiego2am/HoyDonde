using System;
using Google.Cloud.Firestore;

namespace HoyDonde.API.Models
{
    /// <summary>
    /// Programación de las copias automáticas de Firestore, administrada por un Administrador desde
    /// la aplicación (nunca desde la consola de Google Cloud). Es un único documento
    /// (<c>firestore_backup_config/schedule</c>): no hay una programación por usuario.
    /// La hora se interpreta en America/Argentina/Buenos_Aires; <see cref="NextRunAt"/> y
    /// <see cref="LastRunAt"/> se guardan en UTC, como el resto de las marcas de tiempo.
    /// </summary>
    [FirestoreData]
    public class FirestoreBackupSchedule
    {
        public enum ScheduleFrequency { Daily, Weekly }

        public const int DefaultHourLocal = 3;
        public const int DefaultRetentionCount = 7;
        public const int MinRetentionCount = 1;
        public const int MaxRetentionCount = 30;

        [FirestoreProperty]
        public bool Enabled { get; set; }

        [FirestoreProperty]
        public ScheduleFrequency Frequency { get; set; } = ScheduleFrequency.Daily;

        // 0-23, hora local de Argentina.
        [FirestoreProperty]
        public int HourLocal { get; set; } = DefaultHourLocal;

        // Solo para Weekly: 0 = domingo ... 6 = sábado (mismo valor que System.DayOfWeek).
        [FirestoreProperty]
        public int? DayOfWeek { get; set; }

        // Cuántas copias automáticas completadas se conservan; las más viejas se eliminan solas.
        // Nunca afecta a las copias manuales ni a las previas a una restauración.
        [FirestoreProperty]
        public int RetentionCount { get; set; } = DefaultRetentionCount;

        [FirestoreProperty]
        public DateTime? NextRunAt { get; set; }

        [FirestoreProperty]
        public DateTime? LastRunAt { get; set; }

        [FirestoreProperty]
        public string UpdatedByUsuarioId { get; set; } = string.Empty;

        [FirestoreProperty]
        public DateTime? UpdatedAt { get; set; }
    }
}

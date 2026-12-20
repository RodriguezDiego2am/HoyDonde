using System;
using HoyDonde.API.Models;

namespace HoyDonde.API.Services
{
    /// <summary>
    /// Cálculo puro (sin Firestore) de la próxima ejecución de una copia automática. La hora y el día
    /// configurados son de Argentina; el resultado es un instante UTC.
    /// </summary>
    public static class BackupScheduleCalculator
    {
        /// <summary>
        /// Devuelve el primer instante programado estrictamente posterior a <paramref name="afterUtc"/>.
        /// Si el servidor estuvo apagado y se saltearon ejecuciones, no se "recuperan" una por una:
        /// se hace una sola copia y la siguiente queda en el próximo horario futuro.
        /// </summary>
        public static DateTime NextRunUtc(FirestoreBackupSchedule schedule, DateTime afterUtc)
        {
            var localNow = ArgentinaTimeZoneProvider.ToLocal(afterUtc);
            var candidate = localNow.Date.AddHours(schedule.HourLocal);

            if (schedule.Frequency == FirestoreBackupSchedule.ScheduleFrequency.Weekly)
            {
                var targetDay = schedule.DayOfWeek ?? (int)DayOfWeek.Monday;
                var daysAhead = (targetDay - (int)candidate.DayOfWeek + 7) % 7;
                candidate = candidate.AddDays(daysAhead);
                if (candidate <= localNow) candidate = candidate.AddDays(7);
            }
            else if (candidate <= localNow)
            {
                candidate = candidate.AddDays(1);
            }

            return ArgentinaTimeZoneProvider.ToUtc(candidate);
        }
    }
}

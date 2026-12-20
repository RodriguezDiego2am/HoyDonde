using System;
using HoyDonde.API.Models;
using HoyDonde.API.Services;
using Xunit;

namespace HoyDonde.API.Tests
{
    // Argentina es UTC-3 sin horario de verano: las 03:00 locales son las 06:00 UTC.
    public class BackupScheduleCalculatorTests
    {
        private static DateTime Utc(int y, int m, int d, int h, int min = 0) => new(y, m, d, h, min, 0, DateTimeKind.Utc);

        private static FirestoreBackupSchedule Diaria(int hora) => new() { Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Daily, HourLocal = hora };

        [Fact]
        public void Daily_BeforeTodaysHour_RunsToday()
        {
            // 01:00 local del 10/03/2026 → hoy 03:00 local.
            var next = BackupScheduleCalculator.NextRunUtc(Diaria(3), Utc(2026, 3, 10, 4));
            Assert.Equal(Utc(2026, 3, 10, 6), next);
        }

        [Fact]
        public void Daily_AfterTodaysHour_RunsTomorrow()
        {
            var next = BackupScheduleCalculator.NextRunUtc(Diaria(3), Utc(2026, 3, 10, 7));
            Assert.Equal(Utc(2026, 3, 11, 6), next);
        }

        [Fact]
        public void Daily_ExactlyAtTheHour_IsStrictlyLater()
        {
            var next = BackupScheduleCalculator.NextRunUtc(Diaria(3), Utc(2026, 3, 10, 6));
            Assert.Equal(Utc(2026, 3, 11, 6), next);
        }

        [Fact]
        public void Daily_LocalDateDiffersFromUtcDate_UsesTheArgentineDay()
        {
            // 01:30 UTC del 11/03 son las 22:30 locales del 10/03: la copia de las 23:00 locales es
            // ese mismo 10/03 (02:00 UTC del 11/03), no al día siguiente.
            var next = BackupScheduleCalculator.NextRunUtc(Diaria(23), Utc(2026, 3, 11, 1, 30));
            Assert.Equal(Utc(2026, 3, 11, 2), next);
        }

        [Fact]
        public void Weekly_RunsOnTheConfiguredDay()
        {
            // 10/03/2026 es martes; programada los viernes (5) a las 02:00 locales → 13/03 05:00 UTC.
            var schedule = new FirestoreBackupSchedule { Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Weekly, DayOfWeek = 5, HourLocal = 2 };
            Assert.Equal(Utc(2026, 3, 13, 5), BackupScheduleCalculator.NextRunUtc(schedule, Utc(2026, 3, 10, 15)));
        }

        [Fact]
        public void Weekly_SameDayButHourAlreadyPassed_RunsNextWeek()
        {
            var schedule = new FirestoreBackupSchedule { Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Weekly, DayOfWeek = 2, HourLocal = 3 };
            Assert.Equal(Utc(2026, 3, 17, 6), BackupScheduleCalculator.NextRunUtc(schedule, Utc(2026, 3, 10, 15)));
        }
    }
}

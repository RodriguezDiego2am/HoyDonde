using System;
using System.Linq;
using System.Threading.Tasks;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using Xunit;

namespace HoyDonde.API.Tests.Integration
{
    // firestore_backup_config/schedule contra Firestore Emulator real: el round-trip del enum y de
    // los DateTime? nullable, y que el claim transaccional dispare una sola copia aunque varias
    // instancias de la API revisen la programación en el mismo instante.
    [Collection(FirestoreEmulatorCollection.Name)]
    public class FirestoreBackupScheduleRepositoryEmulatorTests : IAsyncLifetime
    {
        private readonly FirestoreEmulatorFixture _fixture;
        private readonly FirestoreBackupScheduleRepository? _sut;

        public FirestoreBackupScheduleRepositoryEmulatorTests(FirestoreEmulatorFixture fixture)
        {
            _fixture = fixture;
            if (_fixture.Db != null) _sut = new FirestoreBackupScheduleRepository(_fixture.Db);
        }

        public Task InitializeAsync() => DeleteScheduleAsync();
        public Task DisposeAsync() => DeleteScheduleAsync();

        private async Task DeleteScheduleAsync()
        {
            if (_fixture.Db == null) return;
            await _fixture.Db.Collection("firestore_backup_config").Document("schedule").DeleteAsync();
        }

        private static DateTime Utc(int h) => new(2026, 3, 10, h, 0, 0, DateTimeKind.Utc);

        [FirestoreEmulatorFact]
        public async Task SaveAndGet_RoundTripsEveryField()
        {
            Assert.Null(await _sut!.GetAsync());
            await _sut.SaveAsync(new FirestoreBackupSchedule
            {
                Enabled = true, Frequency = FirestoreBackupSchedule.ScheduleFrequency.Weekly, DayOfWeek = 5, HourLocal = 2,
                RetentionCount = 4, NextRunAt = Utc(5), UpdatedByUsuarioId = "admin", UpdatedAt = Utc(1),
            });

            var stored = await _sut.GetAsync();
            Assert.NotNull(stored);
            Assert.True(stored!.Enabled);
            Assert.Equal(FirestoreBackupSchedule.ScheduleFrequency.Weekly, stored.Frequency);
            Assert.Equal(5, stored.DayOfWeek);
            Assert.Equal(2, stored.HourLocal);
            Assert.Equal(4, stored.RetentionCount);
            Assert.Equal(Utc(5), stored.NextRunAt);
            Assert.Null(stored.LastRunAt);
        }

        [FirestoreEmulatorFact]
        public async Task TryClaimDueRunAsync_OnlyClaimsAnEnabledAndDueSchedule()
        {
            Assert.False(await _sut!.TryClaimDueRunAsync(Utc(6), _ => Utc(23)));

            await _sut.SaveAsync(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, NextRunAt = Utc(7) });
            Assert.False(await _sut.TryClaimDueRunAsync(Utc(6), _ => Utc(23)));

            await _sut.SaveAsync(new FirestoreBackupSchedule { Enabled = false, HourLocal = 3, NextRunAt = Utc(5) });
            Assert.False(await _sut.TryClaimDueRunAsync(Utc(6), _ => Utc(23)));

            await _sut.SaveAsync(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, NextRunAt = Utc(5) });
            Assert.True(await _sut.TryClaimDueRunAsync(Utc(6), _ => Utc(23)));
            var claimed = await _sut.GetAsync();
            Assert.Equal(Utc(6), claimed!.LastRunAt);
            Assert.Equal(Utc(23), claimed.NextRunAt);
        }

        [FirestoreEmulatorFact]
        public async Task TryClaimDueRunAsync_CalledConcurrently_OnlyOneCallerWins()
        {
            await _sut!.SaveAsync(new FirestoreBackupSchedule { Enabled = true, HourLocal = 3, NextRunAt = Utc(5) });

            var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => _sut.TryClaimDueRunAsync(Utc(6), _ => Utc(23))));

            Assert.Equal(1, results.Count(won => won));
        }
    }
}

using System;
using System.Threading.Tasks;
using Google.Cloud.Firestore;
using HoyDonde.API.Models;

namespace HoyDonde.API.Repositories
{
    public class FirestoreBackupScheduleRepository : IFirestoreBackupScheduleRepository
    {
        // Colección propia, separada del historial (firestore_backups) y de la guarda de
        // restauración (firestore_backup_locks).
        private const string CollectionName = "firestore_backup_config";
        private const string DocumentId = "schedule";
        private readonly FirestoreDb _firestore;

        public FirestoreBackupScheduleRepository(FirestoreDb firestore)
        {
            _firestore = firestore;
        }

        private DocumentReference Reference => _firestore.Collection(CollectionName).Document(DocumentId);

        public async Task<FirestoreBackupSchedule?> GetAsync()
        {
            var snapshot = await Reference.GetSnapshotAsync();
            return snapshot.Exists ? snapshot.ConvertTo<FirestoreBackupSchedule>() : null;
        }

        public Task SaveAsync(FirestoreBackupSchedule schedule) => Reference.SetAsync(schedule);

        public Task<bool> TryClaimDueRunAsync(DateTime nowUtc, Func<FirestoreBackupSchedule, DateTime> computeNext) =>
            _firestore.RunTransactionAsync(async transaction =>
            {
                var snapshot = await transaction.GetSnapshotAsync(Reference);
                if (!snapshot.Exists) return false;

                var schedule = snapshot.ConvertTo<FirestoreBackupSchedule>();
                if (!schedule.Enabled || schedule.NextRunAt == null || schedule.NextRunAt.Value > nowUtc) return false;

                schedule.LastRunAt = nowUtc;
                schedule.NextRunAt = computeNext(schedule);
                transaction.Set(Reference, schedule);
                return true;
            });
    }
}

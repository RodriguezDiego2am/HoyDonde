using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Google.Cloud.Firestore;

namespace HoyDonde.API.Repositories
{
    public class FirestoreRestoreReconciler : IRestoreReconciler
    {
        public const string MarkerField = "RestauracionPendienteId";
        private const int BatchSize = 400; // Firestore admite hasta 500 escrituras por lote.

        // Solo datos operativos. Las cuentas quedan afuera porque su identidad vive en Firebase
        // Authentication, que no entra en la copia; la auditoría, los pagos y el historial de copias,
        // porque son el registro de lo que pasó. Los eventos van al final: si el borrado se corta y
        // se reintenta, nunca queda una entrada apuntando a un evento ya borrado.
        private static readonly string[] Collections = { "tickets", "compras", "control_asignaciones", "events" };

        private readonly FirestoreDb _firestore;

        public FirestoreRestoreReconciler(FirestoreDb firestore)
        {
            _firestore = firestore;
        }

        public async Task MarkAsync(string restoreId, DateTime desde)
        {
            var limite = Timestamp.FromDateTime(DateTime.SpecifyKind(desde, DateTimeKind.Utc));
            foreach (var collection in Collections)
            {
                var snapshot = await _firestore.Collection(collection).Select(FieldPath.DocumentId).GetSnapshotAsync();
                // Lo anterior a la copia ni se marca: aunque la importación saliera incompleta,
                // esos documentos nunca pueden terminar borrados.
                var candidatos = snapshot.Documents.Where(d => d.CreateTime >= limite).Select(d => d.Reference);
                await WriteAsync(candidatos, (batch, reference) => batch.Update(reference, MarkerField, restoreId));
            }
        }

        public async Task<int> DeleteMarkedAsync(string restoreId)
        {
            var borrados = 0;
            foreach (var collection in Collections)
            {
                borrados += await WriteAsync(await GetMarkedAsync(collection, restoreId), (batch, reference) => batch.Delete(reference));
            }
            return borrados;
        }

        public async Task UnmarkAsync(string restoreId)
        {
            foreach (var collection in Collections)
            {
                await WriteAsync(await GetMarkedAsync(collection, restoreId), (batch, reference) => batch.Update(reference, MarkerField, FieldValue.Delete));
            }
        }

        private async Task<IEnumerable<DocumentReference>> GetMarkedAsync(string collection, string restoreId)
        {
            var snapshot = await _firestore.Collection(collection).WhereEqualTo(MarkerField, restoreId).GetSnapshotAsync();
            return snapshot.Documents.Select(d => d.Reference);
        }

        private async Task<int> WriteAsync(IEnumerable<DocumentReference> references, Action<WriteBatch, DocumentReference> write)
        {
            var total = 0;
            foreach (var chunk in references.Chunk(BatchSize))
            {
                var batch = _firestore.StartBatch();
                foreach (var reference in chunk) write(batch, reference);
                await batch.CommitAsync();
                total += chunk.Length;
            }
            return total;
        }
    }
}

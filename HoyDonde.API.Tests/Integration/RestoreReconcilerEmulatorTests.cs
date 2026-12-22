using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Google.Cloud.Firestore;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using Xunit;

namespace HoyDonde.API.Tests.Integration
{
    // El emulador no ejecuta importDocuments: acá se la simula como la define Google, reescribiendo
    // por completo cada documento que estaba en la copia y sin tocar los demás.
    [Collection(FirestoreEmulatorCollection.Name)]
    public class RestoreReconcilerEmulatorTests : IAsyncLifetime
    {
        private static readonly string[] Colecciones = { "events", "compras", "tickets", "control_asignaciones" };
        private readonly FirestoreDb? _db;
        private readonly string _prefijo = $"reconciler-{Guid.NewGuid():N}";
        private readonly HashSet<DocumentReference> _creados = new();

        public RestoreReconcilerEmulatorTests(FirestoreEmulatorFixture fixture) => _db = fixture.Db;

        public Task InitializeAsync() => Task.CompletedTask;

        public async Task DisposeAsync()
        {
            foreach (var documento in _creados) await documento.DeleteAsync();
        }

        private async Task CrearAsync(string nombre)
        {
            foreach (var coleccion in Colecciones)
            {
                var documento = _db!.Collection(coleccion).Document($"{_prefijo}-{nombre}");
                await documento.CreateAsync(new Dictionary<string, object> { ["Nombre"] = nombre });
                _creados.Add(documento);
            }
        }

        private async Task<Dictionary<DocumentReference, Dictionary<string, object>>> ExportarAsync()
        {
            var snapshots = await _db!.GetAllSnapshotsAsync(_creados);
            return snapshots.Where(s => s.Exists).ToDictionary(s => s.Reference, s => s.ToDictionary());
        }

        private async Task RestaurarAsync(Dictionary<DocumentReference, Dictionary<string, object>> copia, DateTime desde)
        {
            var sut = new FirestoreRestoreReconciler(_db!);
            var restoreId = Guid.NewGuid().ToString();
            await sut.MarkAsync(restoreId, desde);
            foreach (var (documento, datos) in copia) await documento.SetAsync(datos);
            await sut.DeleteMarkedAsync(restoreId);
        }

        private async Task AssertExistenAsync(params string[] nombres)
        {
            var actual = await ExportarAsync();
            foreach (var coleccion in Colecciones)
            {
                Assert.Equal(
                    nombres.OrderBy(n => n),
                    actual.Where(d => d.Key.Parent.Id == coleccion).Select(d => (string)d.Value["Nombre"]).OrderBy(n => n));
            }
            Assert.All(actual.Values, datos => Assert.False(datos.ContainsKey(FirestoreRestoreReconciler.MarkerField)));
        }

        [FirestoreEmulatorFact]
        public async Task VolverAtras_YDespuesAdelante_DejaCadaVezElEstadoDeLaCopia()
        {
            await CrearAsync("viejo");
            await Task.Delay(50);
            var inicioCopia1 = DateTime.UtcNow;
            var copia1 = await ExportarAsync();
            await Task.Delay(50);
            await CrearAsync("prueba");
            await Task.Delay(50);
            var inicioCopia2 = DateTime.UtcNow;
            var copia2 = await ExportarAsync();

            await RestaurarAsync(copia1, inicioCopia1);
            await AssertExistenAsync("viejo");

            await RestaurarAsync(copia2, inicioCopia2);
            await AssertExistenAsync("viejo", "prueba");

            // Otra vez la misma copia: "prueba" ahora figura creado después de ella, pero estaba en
            // la copia y no se puede borrar.
            await RestaurarAsync(copia2, inicioCopia2);
            await AssertExistenAsync("viejo", "prueba");
        }

        [FirestoreEmulatorFact]
        public async Task ImportacionFallida_ConservaTodo_YQuitaLaMarca()
        {
            var inicio = DateTime.UtcNow.AddSeconds(-5);
            await CrearAsync("nuevo");
            var sut = new FirestoreRestoreReconciler(_db!);

            await sut.MarkAsync("fallida", inicio);
            await sut.UnmarkAsync("fallida");
            Assert.Equal(0, await sut.DeleteMarkedAsync("fallida"));

            await AssertExistenAsync("nuevo");
        }

        [FirestoreEmulatorFact]
        public async Task LoAnteriorALaCopia_NuncaSeMarca_AunqueLaImportacionNoLoTraiga()
        {
            await CrearAsync("viejo");
            await Task.Delay(50);

            await RestaurarAsync(new(), DateTime.UtcNow);

            await AssertExistenAsync("viejo");
        }

        [FirestoreEmulatorFact]
        public async Task HistorialPrevio_SeGuardaYSeLee()
        {
            var repositorio = new FirestoreBackupRepository(_db!);
            var restore = new FirestoreBackup
            {
                Id = $"{_prefijo}-restore",
                Operation = FirestoreBackup.BackupOperation.Import,
                State = FirestoreBackup.BackupState.Failed,
                SourceCreatedAt = DateTime.UtcNow,
                HistorialPrevio = { new() { Id = "copia", State = FirestoreBackup.BackupState.Succeeded, CompletedAt = DateTime.UtcNow } },
            };
            _creados.Add(_db!.Collection("firestore_backups").Document(restore.Id));
            await repositorio.CreateAsync(restore);

            var leido = await repositorio.GetByIdAsync(restore.Id);

            Assert.NotNull(leido!.SourceCreatedAt);
            var previo = Assert.Single(leido.HistorialPrevio);
            Assert.Equal(("copia", FirestoreBackup.BackupState.Succeeded), (previo.Id, previo.State));
            Assert.NotNull(previo.CompletedAt);
        }
    }
}

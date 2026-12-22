using System;
using System.Collections.Generic;
using Google.Cloud.Firestore;

namespace HoyDonde.API.Models
{
    /// <summary>
    /// Metadata for a managed Firestore export or import. The actual document data remains in the
    /// managed Firestore export in Cloud Storage; this collection never serializes application data.
    /// </summary>
    [FirestoreData]
    public class FirestoreBackup
    {
        // Firestore persiste los enums como enteros: Scheduled se agrega al final para que los
        // registros ya guardados (Manual=0, AutomaticPreRestore=1, Restore=2) se sigan leyendo igual.
        public enum BackupKind { Manual, AutomaticPreRestore, Restore, Scheduled }
        public enum BackupOperation { Export, Import }
        public enum BackupState { Pending, Running, Succeeded, Failed }

        [FirestoreDocumentId]
        public string Id { get; set; } = Guid.NewGuid().ToString();

        [FirestoreProperty]
        public BackupKind Kind { get; set; }

        [FirestoreProperty]
        public BackupOperation Operation { get; set; }

        [FirestoreProperty]
        public BackupState State { get; set; } = BackupState.Pending;

        // Internal only: never included in FirestoreBackupResponseDto.
        [FirestoreProperty]
        public string StorageUri { get; set; } = string.Empty;

        // Google long-running-operation name; internal only.
        [FirestoreProperty]
        public string? ManagedOperationName { get; set; }

        // For a restore record, identifies the successful export selected by the administrator.
        [FirestoreProperty]
        public string? SourceBackupId { get; set; }

        // For the automatic pre-restore export, identifies the pending restore to start after this
        // safety export has completed successfully.
        [FirestoreProperty]
        public string? ContinueRestoreId { get; set; }

        // Solo en una restauración: inicio de la copia elegida. Lo creado desde ese momento es lo
        // único que puede sobrar. Null en restauraciones anteriores a este campo: no se borra nada.
        [FirestoreProperty]
        public DateTime? SourceCreatedAt { get; set; }

        // Solo en una restauración: cómo estaba el historial terminado al pedirla. Cada copia
        // contiene firestore_backups, así que importarla devuelve esos registros a un estado viejo
        // (p. ej. una restauración ya hecha vuelve a "Pending"); con esto se los reconoce y repara.
        [FirestoreProperty]
        public List<EstadoTerminal> HistorialPrevio { get; set; } = new();

        [FirestoreData]
        public class EstadoTerminal
        {
            [FirestoreProperty]
            public string Id { get; set; } = string.Empty;

            [FirestoreProperty]
            public BackupState State { get; set; }

            [FirestoreProperty]
            public DateTime? CompletedAt { get; set; }
        }

        [FirestoreProperty]
        public string RequestedByUsuarioId { get; set; } = string.Empty;

        [FirestoreProperty]
        public string RequestedByPersonaId { get; set; } = string.Empty;

        [FirestoreProperty]
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        [FirestoreProperty]
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [FirestoreProperty]
        public DateTime? CompletedAt { get; set; }

        // Kept solely for server logs/operations. It is deliberately not returned by API DTOs.
        [FirestoreProperty]
        public string? InternalError { get; set; }
    }
}

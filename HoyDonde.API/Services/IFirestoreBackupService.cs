using System.Collections.Generic;
using System.Threading.Tasks;
using HoyDonde.API.DTOs;

namespace HoyDonde.API.Services
{
    public interface IFirestoreBackupService
    {
        Task<FirestoreBackupResponseDto> CreateManualAsync(string actorExternalSubjectId);
        Task<IReadOnlyList<FirestoreBackupResponseDto>> ListAsync();
        Task<FirestoreBackupResponseDto> RestoreAsync(string actorExternalSubjectId, string backupId);
        Task DeleteAsync(string actorExternalSubjectId, string backupId, bool confirmarEliminacion);

        /// <summary>
        /// Inicia una copia automática programada. No hay un Administrador detrás: el actor
        /// registrado en el historial y en la auditoría es <see cref="FirestoreBackupService.SystemActor"/>.
        /// </summary>
        Task<FirestoreBackupResponseDto> CreateScheduledAsync();

        /// <summary>
        /// Sondea las operaciones en curso y retoma una restauración pendiente cuya copia previa ya
        /// terminó. Es lo mismo que hace la lectura del historial, para que una copia automática
        /// termine de registrarse aunque nadie abra la pantalla.
        /// </summary>
        Task ProcessPendingOperationsAsync();

        /// <summary>
        /// Elimina una copia automática programada por la política de retención (actor
        /// <see cref="FirestoreBackupService.SystemActor"/>). Nunca elimina una copia manual ni una
        /// previa a una restauración.
        /// </summary>
        Task DeleteScheduledBySystemAsync(string backupId);
    }
}

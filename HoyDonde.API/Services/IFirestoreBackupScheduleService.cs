using System.Threading;
using System.Threading.Tasks;
using HoyDonde.API.DTOs;

namespace HoyDonde.API.Services
{
    public interface IFirestoreBackupScheduleService
    {
        Task<FirestoreBackupScheduleResponseDto> GetAsync();
        Task<FirestoreBackupScheduleResponseDto> UpdateAsync(string actorExternalSubjectId, UpdateFirestoreBackupScheduleRequestDto request);

        /// <summary>
        /// Un "tic" del programador: sondea operaciones en curso, inicia la copia automática si está
        /// vencida y aplica la retención. Nunca lanza: cualquier falla se registra en el log, para
        /// que ni el worker ni la lectura del historial se caigan por un problema de la nube.
        /// </summary>
        Task RunDueAsync(CancellationToken cancellationToken = default);
    }
}

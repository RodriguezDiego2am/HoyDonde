using System;
using System.Threading.Tasks;
using HoyDonde.API.Models;

namespace HoyDonde.API.Repositories
{
    public interface IFirestoreBackupScheduleRepository
    {
        /// <summary>La programación guardada, o null si nunca se configuró.</summary>
        Task<FirestoreBackupSchedule?> GetAsync();

        Task SaveAsync(FirestoreBackupSchedule schedule);

        /// <summary>
        /// Reclama, dentro de una transacción, la ejecución vencida: solo si la programación está
        /// activa y <c>NextRunAt &lt;= nowUtc</c>, registra <c>LastRunAt = nowUtc</c> y avanza
        /// <c>NextRunAt</c> con <paramref name="computeNext"/>. Devuelve false en cualquier otro caso,
        /// incluido el de otra instancia de la API que ya la reclamó: así una ejecución programada
        /// dispara una sola copia aunque haya varias instancias corriendo.
        /// </summary>
        Task<bool> TryClaimDueRunAsync(DateTime nowUtc, Func<FirestoreBackupSchedule, DateTime> computeNext);
    }
}

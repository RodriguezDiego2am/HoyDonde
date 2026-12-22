using System;
using System.Threading.Tasks;

namespace HoyDonde.API.Repositories
{
    /// <summary>
    /// Completa lo que la importación administrada no hace: quitar los datos operativos (eventos,
    /// compras, entradas y asignaciones de Control) que no estaban en la copia restaurada.
    ///
    /// Antes de importar se marcan los documentos candidatos. La importación reemplaza por completo
    /// los que sí están en la copia, y con eso les borra la marca; al terminar, los que la conservan
    /// son exactamente los que la copia no tenía. Así no hace falta leer la exportación ni confiar
    /// en fechas, y no se borra nada hasta que la importación terminó bien.
    /// </summary>
    public interface IRestoreReconciler
    {
        /// <summary>Marca los documentos creados desde <paramref name="desde"/> (inicio de la copia elegida).</summary>
        Task MarkAsync(string restoreId, DateTime desde);

        /// <summary>Borra los que conservan la marca. Idempotente. Devuelve cuántos borró.</summary>
        Task<int> DeleteMarkedAsync(string restoreId);

        /// <summary>Quita la marca sin borrar nada: la importación falló.</summary>
        Task UnmarkAsync(string restoreId);
    }
}

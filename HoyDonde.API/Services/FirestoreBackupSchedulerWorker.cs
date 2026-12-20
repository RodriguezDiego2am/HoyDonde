using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace HoyDonde.API.Services
{
    /// <summary>
    /// Revisa periódicamente si toca una copia automática. Solo despierta al servicio: qué y cuándo
    /// copiar lo decide la programación que el Administrador guardó desde la aplicación.
    /// En Cloud Run esto requiere una instancia siempre activa (min-instances=1, CPU siempre
    /// asignada); si la API se duerme igual, la próxima lectura del historial recupera la ejecución
    /// vencida.
    /// </summary>
    public sealed class FirestoreBackupSchedulerWorker : BackgroundService
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly ILogger<FirestoreBackupSchedulerWorker> _logger;
        private readonly bool _enabled;
        private readonly TimeSpan _interval;

        public FirestoreBackupSchedulerWorker(IServiceScopeFactory scopes, ILogger<FirestoreBackupSchedulerWorker> logger, IConfiguration configuration)
        {
            _scopes = scopes;
            _logger = logger;
            _enabled = configuration.GetValue("FirestoreBackups:SchedulerEnabled", true);
            _interval = TimeSpan.FromSeconds(Math.Max(30, configuration.GetValue("FirestoreBackups:SchedulerIntervalSeconds", 300)));
        }

        protected override async Task ExecuteAsync(CancellationToken token)
        {
            if (!_enabled)
            {
                _logger.LogInformation("Programador de copias automáticas deshabilitado por configuración.");
                return;
            }

            while (!token.IsCancellationRequested)
            {
                // Espera primero: el arranque de la API no compite con una copia.
                try { await Task.Delay(_interval, token); }
                catch (OperationCanceledException) { return; }

                try
                {
                    using var scope = _scopes.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<IFirestoreBackupScheduleService>().RunDueAsync(token);
                }
                catch (Exception exception) when (!token.IsCancellationRequested)
                {
                    _logger.LogError(exception, "Falló un ciclo del programador de copias automáticas.");
                }
            }
        }
    }
}

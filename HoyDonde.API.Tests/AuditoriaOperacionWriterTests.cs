using System;
using System.Threading.Tasks;
using HoyDonde.API.Models;
using HoyDonde.API.Repositories;
using HoyDonde.API.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace HoyDonde.API.Tests
{
    public class AuditoriaOperacionWriterTests
    {
        [Fact]
        public async Task RegistrarAsync_ResolvesTheActorFromTheUid_AndWritesTheEntry()
        {
            var usuarios = new Mock<IUsuarioRepository>();
            usuarios.Setup(r => r.GetUsuarioIdByExternalSubjectAsync(FirebaseIdentityProvider.ProviderName, "uid-1")).ReturnsAsync("usuario-1");
            usuarios.Setup(r => r.GetByIdAsync("usuario-1")).ReturnsAsync(new Usuario { Id = "usuario-1", PersonaId = "persona-1" });
            var audits = new Mock<ISecurityAuditRepository>();
            SecurityAudit? written = null;
            audits.Setup(r => r.RegistrarAsync(It.IsAny<SecurityAudit>())).Callback<SecurityAudit>(a => written = a).Returns(Task.CompletedTask);
            var sut = new AuditoriaOperacionWriter(usuarios.Object, audits.Object, NullLogger<AuditoriaOperacionWriter>.Instance);

            await sut.RegistrarAsync("uid-1", OperacionesAuditoria.EventoPublicar, OperacionesAuditoria.TargetEvento, "event-1", "Evento: Recital");

            Assert.NotNull(written);
            Assert.Equal("usuario-1", written!.ActorUsuarioId);
            Assert.Equal("persona-1", written.ActorPersonaId);
            Assert.Equal("EVENTO_PUBLICAR", written.Operacion);
            Assert.Equal("Evento", written.TargetTipo);
            Assert.Equal("event-1", written.TargetId);
            Assert.Equal("Evento: Recital", written.Detalle);
        }

        [Fact]
        public async Task RegistrarAsync_NeverThrows_WhenTheAuditWriteFails()
        {
            var usuarios = new Mock<IUsuarioRepository>();
            var audits = new Mock<ISecurityAuditRepository>();
            audits.Setup(r => r.RegistrarAsync(It.IsAny<SecurityAudit>())).ThrowsAsync(new InvalidOperationException("firestore down"));
            var sut = new AuditoriaOperacionWriter(usuarios.Object, audits.Object, NullLogger<AuditoriaOperacionWriter>.Instance);

            await sut.RegistrarAsync("uid-1", OperacionesAuditoria.EventoCrear, OperacionesAuditoria.TargetEvento, "event-1", "x");
        }
    }
}

using System;

namespace HoyDonde.API.Exceptions
{
    // La programación de copias automáticas recibida no es válida (hora, día o retención fuera de
    // rango). Mapeada a 400 BACKUP_SCHEDULE_INVALID en ExceptionMiddleware.
    public class BackupProgramacionInvalidaException : Exception
    {
        public BackupProgramacionInvalidaException(string message) : base(message) { }
    }
}

import { ChipOption } from '@/components/reports/ChipSelectRow';
import { ReporteEventoEstado, SecurityAuditTargetTipo } from '@/services/reportService';

/** Categorías reales del enum Event.EventCategory (HoyDonde.API/Models/Event.cs), usadas por los filtros de los reportes de eventos (Organizador/Admin). */
export const REPORT_CATEGORIAS: ChipOption<string>[] = [
  { value: 'Musica', label: 'Música' },
  { value: 'Deportes', label: 'Deportes' },
  { value: 'Tecnologia', label: 'Tecnología' },
  { value: 'Arte', label: 'Arte' },
  { value: 'Otros', label: 'Otros' },
];

/** Estados efectivos (Event.EventEffectiveStatus): incluye "Finalizado", que nunca se persiste pero sí se filtra en el reporte. */
export const REPORT_ESTADOS: ChipOption<ReporteEventoEstado>[] = [
  { value: 'Borrador', label: 'Borrador' },
  { value: 'Publicado', label: 'Publicado' },
  { value: 'Cancelado', label: 'Cancelado' },
  { value: 'Finalizado', label: 'Finalizado' },
];

export type AuditoriaModulo = 'roles' | 'usuarios' | 'eventos' | 'copias';

export interface GrupoOperacionesAuditoria {
  modulo: AuditoriaModulo;
  titulo: string;
  opciones: ChipOption<string>[];
}

/**
 * Operaciones reales que escribe el backend en security_audits, agrupadas por módulo: roles y
 * usuarios (SecurityAdminService), altas de cuentas y Controles (UserService), eventos
 * (EventService) y copias de seguridad (FirestoreBackupService/FirestoreBackupScheduleService).
 * Nunca un valor inventado: cada código existe en el backend.
 */
export const REPORT_GRUPOS_OPERACIONES_AUDITORIA: GrupoOperacionesAuditoria[] = [
  {
    modulo: 'roles',
    titulo: 'Roles',
    opciones: [
      { value: 'ROL_CREAR', label: 'Rol creado' },
      { value: 'ROL_EDITAR', label: 'Rol editado' },
      { value: 'ROL_ACTIVAR', label: 'Rol activado' },
      { value: 'ROL_DESACTIVAR', label: 'Rol desactivado' },
      { value: 'ROL_ELIMINAR', label: 'Rol eliminado' },
      { value: 'ROL_ASIGNAR_ACCION', label: 'Acción asignada a rol' },
      { value: 'ROL_QUITAR_ACCION', label: 'Acción quitada de rol' },
    ],
  },
  {
    modulo: 'usuarios',
    titulo: 'Usuarios',
    opciones: [
      { value: 'USUARIO_ALTA', label: 'Cuenta creada' },
      { value: 'USUARIO_ASIGNAR_ROL', label: 'Rol asignado a usuario' },
      { value: 'USUARIO_QUITAR_ROL', label: 'Rol quitado de usuario' },
      { value: 'USUARIO_ACTIVAR', label: 'Usuario activado' },
      { value: 'USUARIO_DESACTIVAR', label: 'Usuario desactivado' },
      { value: 'USUARIO_GENERAR_RESET_PASSWORD', label: 'Enlace de recuperación generado' },
    ],
  },
  {
    modulo: 'eventos',
    titulo: 'Eventos',
    opciones: [
      { value: 'EVENTO_CREAR', label: 'Evento creado' },
      { value: 'EVENTO_EDITAR', label: 'Evento editado' },
      { value: 'EVENTO_PUBLICAR', label: 'Evento publicado' },
      { value: 'EVENTO_CANCELAR', label: 'Evento cancelado' },
      { value: 'CONTROL_ASIGNAR', label: 'Control asignado a evento' },
    ],
  },
  {
    modulo: 'copias',
    titulo: 'Copias de seguridad',
    opciones: [
      { value: 'BACKUP_CREATE_ATTEMPT', label: 'Copia solicitada' },
      { value: 'BACKUP_CREATE_SUCCEEDED', label: 'Copia completada' },
      { value: 'BACKUP_CREATE_FAILED', label: 'Copia fallida' },
      { value: 'BACKUP_IMPORT_ATTEMPT', label: 'Restauración solicitada' },
      { value: 'BACKUP_IMPORT_SUCCEEDED', label: 'Restauración completada' },
      { value: 'BACKUP_IMPORT_FAILED', label: 'Restauración fallida' },
      { value: 'BACKUP_DELETE_ATTEMPT', label: 'Eliminación de copia solicitada' },
      { value: 'BACKUP_DELETE_SUCCEEDED', label: 'Copia eliminada' },
      { value: 'BACKUP_DELETE_FAILED', label: 'Eliminación de copia fallida' },
      { value: 'BACKUP_SCHEDULE_UPDATE', label: 'Programación de copias modificada' },
    ],
  },
];

/** Filtro "Qué" de la auditoría: un chip por módulo en vez de uno por operación, para que entre en un celular. */
export const REPORT_MODULOS_AUDITORIA: ChipOption<AuditoriaModulo>[] = [
  { value: 'roles', label: 'Roles' },
  { value: 'usuarios', label: 'Usuarios' },
  { value: 'eventos', label: 'Eventos' },
  { value: 'copias', label: 'Copias' },
];

export function labelModuloAuditoria(modulo: AuditoriaModulo): string {
  return REPORT_GRUPOS_OPERACIONES_AUDITORIA.find((g) => g.modulo === modulo)?.titulo ?? modulo;
}

/** true si la operación es del módulo elegido (o si no se eligió ninguno). */
export function perteneceAModuloAuditoria(operacion: string, modulo: AuditoriaModulo | undefined): boolean {
  if (!modulo) return true;
  return REPORT_GRUPOS_OPERACIONES_AUDITORIA.some((g) => g.modulo === modulo && g.opciones.some((o) => o.value === operacion));
}

/** Lista plana de todas las operaciones (mismo orden que los grupos). */
export const REPORT_OPERACIONES_AUDITORIA: ChipOption<string>[] = REPORT_GRUPOS_OPERACIONES_AUDITORIA.flatMap((g) => g.opciones);

/** Espejo de SecurityAuditTargetTipo (ver reportService.ts): roles/usuarios, eventos, asignación de Controles y copias. */
export const REPORT_TARGET_TIPOS: ChipOption<SecurityAuditTargetTipo>[] = [
  { value: 'Rol', label: 'Rol' },
  { value: 'Usuario', label: 'Usuario' },
  { value: 'RolAccion', label: 'Rol ↔ Acción' },
  { value: 'UsuarioRol', label: 'Usuario ↔ Rol' },
  { value: 'Evento', label: 'Evento' },
  { value: 'ControlAsignacion', label: 'Control ↔ Evento' },
  { value: 'FirestoreBackup', label: 'Copia de seguridad' },
  { value: 'FirestoreBackupSchedule', label: 'Programación de copias' },
];

/** Actor de las operaciones que hace la propia aplicación (copias automáticas y su retención). */
export const AUDIT_SYSTEM_ACTOR = 'SISTEMA';

/** Nombre legible de un código de operación; si el código no está en el catálogo, se muestra tal cual. */
export function labelOperacionAuditoria(codigo: string): string {
  return REPORT_OPERACIONES_AUDITORIA.find((o) => o.value === codigo)?.label ?? codigo;
}

/** Nombre legible de un tipo de objetivo; si no está en el catálogo, se muestra tal cual. */
export function labelTargetTipoAuditoria(tipo: string): string {
  return REPORT_TARGET_TIPOS.find((o) => o.value === tipo)?.label ?? tipo;
}

/** Quién hizo la operación: el email si se pudo resolver, "Sistema (automático)" para la app, o el id. */
export function labelActorAuditoria(item: { actorUsuarioId: string; actorEmail: string | null }): string {
  if (item.actorEmail) return item.actorEmail;
  if (item.actorUsuarioId === AUDIT_SYSTEM_ACTOR) return 'Sistema (automático)';
  return item.actorUsuarioId || 'Desconocido';
}

import type { EventResponse, TicketResponse } from '@/services/APIService';
import type { FirestoreBackupResponse } from '@/services/backupService';

/**
 * Filtros en memoria de las listas que ya trae el cliente completas (Mis entradas, Mis eventos del
 * Organizador, historial de copias): ninguno agrega una consulta ni un índice de Firestore, igual que
 * los filtros de Roles/Usuarios.
 */

/** Minúsculas y sin acentos, para que "musica" encuentre "Música". */
export function normalizarTexto(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function coincideTexto(busqueda: string, ...campos: (string | null | undefined)[]): boolean {
  const normalizada = normalizarTexto(busqueda);
  if (!normalizada) return true;
  return campos.some((campo) => campo != null && normalizarTexto(campo).includes(normalizada));
}

// ---------------------------------------------------------------- Mis entradas

export type EntradaFiltroEstado = 'utilizable' | 'usado' | 'anulado' | 'cancelado' | 'finalizado';

/** Estado de la entrada tal como lo muestra la tarjeta: derivado de `utilizable`/`motivoNoUtilizable`, nunca recalculado en el cliente. */
export function entradaFiltroEstado(ticket: TicketResponse): EntradaFiltroEstado | null {
  if (ticket.utilizable) return 'utilizable';
  switch (ticket.motivoNoUtilizable) {
    case 'Usado':
      return 'usado';
    case 'Anulado':
      return 'anulado';
    case 'EventoCancelado':
      return 'cancelado';
    case 'EventoFinalizado':
      return 'finalizado';
    default:
      return null;
  }
}

export interface EntradasFiltro {
  texto: string;
  estado?: EntradaFiltroEstado;
}

export function filtrarEntradas(tickets: TicketResponse[], filtro: EntradasFiltro): TicketResponse[] {
  return tickets.filter((ticket) => {
    if (filtro.estado && entradaFiltroEstado(ticket) !== filtro.estado) return false;
    return coincideTexto(filtro.texto, ticket.eventoNombre, ticket.ticketTypeNombre);
  });
}

// ---------------------------------------------------------------- Mis eventos (Organizador)

export interface EventosFiltro {
  texto: string;
  /** Estado efectivo (`EventResponse.estado`), incluye "Finalizado". */
  estado?: EventResponse['estado'];
  categoria?: string;
}

export function filtrarEventos(eventos: EventResponse[], filtro: EventosFiltro): EventResponse[] {
  return eventos.filter((evento) => {
    if (filtro.estado && evento.estado !== filtro.estado) return false;
    if (filtro.categoria && evento.categoria !== filtro.categoria) return false;
    return coincideTexto(filtro.texto, evento.nombre, evento.ubicacion);
  });
}

// ---------------------------------------------------------------- Historial de copias

export type BackupFiltroTipo = 'manual' | 'programada' | 'previaRestauracion' | 'restauracion';

/** Mismo criterio que la etiqueta de cada tarjeta del historial (`operationLabel`). */
export function backupFiltroTipo(backup: FirestoreBackupResponse): BackupFiltroTipo {
  if (backup.operation === 'Import') return 'restauracion';
  if (backup.kind === 'AutomaticPreRestore') return 'previaRestauracion';
  if (backup.kind === 'Scheduled') return 'programada';
  return 'manual';
}

export interface BackupsFiltro {
  tipo?: BackupFiltroTipo;
  estado?: FirestoreBackupResponse['state'];
}

export function filtrarBackups(backups: FirestoreBackupResponse[], filtro: BackupsFiltro): FirestoreBackupResponse[] {
  return backups.filter((backup) => {
    if (filtro.tipo && backupFiltroTipo(backup) !== filtro.tipo) return false;
    if (filtro.estado && backup.state !== filtro.estado) return false;
    return true;
  });
}

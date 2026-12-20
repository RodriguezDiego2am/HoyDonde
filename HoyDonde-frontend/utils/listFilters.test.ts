import type { EventResponse, TicketResponse } from '@/services/APIService';
import type { FirestoreBackupResponse } from '@/services/backupService';

import {
  backupFiltroTipo,
  entradaFiltroEstado,
  filtrarBackups,
  filtrarEntradas,
  filtrarEventos,
  normalizarTexto,
} from './listFilters';

function ticket(overrides: Partial<TicketResponse> = {}): TicketResponse {
  return {
    id: 't1',
    compraId: 'c1',
    eventoId: 'e1',
    ticketTypeId: 'tt1',
    clientePersonaId: 'p1',
    fechaCompra: '2026-08-01T12:00:00Z',
    estado: 'Emitido',
    utilizable: true,
    motivoNoUtilizable: null,
    eventoNombre: 'Festival de Música',
    ticketTypeNombre: 'General',
    precioPagado: 5000,
    fechaInicio: '2026-12-01T22:00:00Z',
    fechaFin: '2026-12-02T04:00:00Z',
    ...overrides,
  };
}

function evento(overrides: Partial<EventResponse> = {}): EventResponse {
  return {
    id: 'e1',
    nombre: 'Festival de Verano',
    descripcion: '',
    fechaInicio: '2026-12-01T22:00:00Z',
    fechaFin: '2026-12-02T04:00:00Z',
    ubicacion: 'Parque Central',
    categoria: 'Musica',
    estado: 'Borrador',
    ticketGroups: [],
    ...overrides,
  };
}

function backup(overrides: Partial<FirestoreBackupResponse> = {}): FirestoreBackupResponse {
  return {
    id: 'b1',
    kind: 'Manual',
    operation: 'Export',
    state: 'Succeeded',
    createdAt: '2026-06-01T12:00:00Z',
    completedAt: null,
    ...overrides,
  };
}

describe('normalizarTexto', () => {
  it('ignora mayúsculas, acentos y espacios en los extremos', () => {
    expect(normalizarTexto('  Música TECNOLOGÍA ')).toBe('musica tecnologia');
  });
});

describe('filtrarEntradas', () => {
  const tickets = [
    ticket({ id: 'util' }),
    ticket({ id: 'usado', utilizable: false, estado: 'Usado', motivoNoUtilizable: 'Usado', eventoNombre: 'Teatro' }),
    ticket({ id: 'cancel', utilizable: false, motivoNoUtilizable: 'EventoCancelado', ticketTypeNombre: 'VIP' }),
    ticket({ id: 'fin', utilizable: false, motivoNoUtilizable: 'EventoFinalizado' }),
    ticket({ id: 'anul', utilizable: false, estado: 'Anulado', motivoNoUtilizable: 'Anulado' }),
  ];

  it('sin filtros devuelve todas', () => {
    expect(filtrarEntradas(tickets, { texto: '' })).toHaveLength(5);
  });

  it('mapea cada motivo del backend a un único estado de filtro', () => {
    expect(tickets.map(entradaFiltroEstado)).toEqual(['utilizable', 'usado', 'cancelado', 'finalizado', 'anulado']);
  });

  it('filtra por estado', () => {
    expect(filtrarEntradas(tickets, { texto: '', estado: 'usado' }).map((t) => t.id)).toEqual(['usado']);
    expect(filtrarEntradas(tickets, { texto: '', estado: 'utilizable' }).map((t) => t.id)).toEqual(['util']);
  });

  it('busca por nombre de evento o tipo de entrada, sin distinguir acentos', () => {
    expect(filtrarEntradas(tickets, { texto: 'musica' }).map((t) => t.id)).toEqual(['util', 'cancel', 'fin', 'anul']);
    expect(filtrarEntradas(tickets, { texto: 'vip' }).map((t) => t.id)).toEqual(['cancel']);
  });

  it('combina texto y estado', () => {
    expect(filtrarEntradas(tickets, { texto: 'teatro', estado: 'utilizable' })).toEqual([]);
  });
});

describe('filtrarEventos', () => {
  const eventos = [
    evento({ id: 'a' }),
    evento({ id: 'b', estado: 'Publicado', categoria: 'Deportes', nombre: 'Maratón', ubicacion: 'Costanera' }),
    evento({ id: 'c', estado: 'Finalizado', categoria: 'Musica', nombre: 'Recital' }),
  ];

  it('filtra por estado efectivo, incluido Finalizado', () => {
    expect(filtrarEventos(eventos, { texto: '', estado: 'Finalizado' }).map((e) => e.id)).toEqual(['c']);
  });

  it('filtra por categoría', () => {
    expect(filtrarEventos(eventos, { texto: '', categoria: 'Deportes' }).map((e) => e.id)).toEqual(['b']);
  });

  it('busca por nombre o ubicación', () => {
    expect(filtrarEventos(eventos, { texto: 'maraton' }).map((e) => e.id)).toEqual(['b']);
    expect(filtrarEventos(eventos, { texto: 'parque' }).map((e) => e.id)).toEqual(['a', 'c']);
  });

  it('combina todos los criterios', () => {
    expect(filtrarEventos(eventos, { texto: 'parque', estado: 'Borrador', categoria: 'Musica' }).map((e) => e.id)).toEqual(['a']);
  });
});

describe('filtrarBackups', () => {
  const backups = [
    backup({ id: 'manual' }),
    backup({ id: 'prog', kind: 'Scheduled', state: 'Failed' }),
    backup({ id: 'pre', kind: 'AutomaticPreRestore', state: 'Running' }),
    backup({ id: 'rest', kind: 'Restore', operation: 'Import', state: 'Pending' }),
  ];

  it('clasifica el tipo igual que la etiqueta del historial', () => {
    expect(backups.map(backupFiltroTipo)).toEqual(['manual', 'programada', 'previaRestauracion', 'restauracion']);
  });

  it('filtra por tipo y por estado', () => {
    expect(filtrarBackups(backups, { tipo: 'programada' }).map((b) => b.id)).toEqual(['prog']);
    expect(filtrarBackups(backups, { estado: 'Succeeded' }).map((b) => b.id)).toEqual(['manual']);
    expect(filtrarBackups(backups, { tipo: 'manual', estado: 'Failed' })).toEqual([]);
    expect(filtrarBackups(backups, {})).toHaveLength(4);
  });
});

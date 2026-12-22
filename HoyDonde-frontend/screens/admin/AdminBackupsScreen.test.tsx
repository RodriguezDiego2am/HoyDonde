import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

let mockHasAccion: (accion: string) => boolean = () => false;
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ hasAccion: (accion: string) => mockHasAccion(accion) }),
}));

jest.mock('@/services/APIService', () => ({
  ApiError: class ApiError extends Error {
    isUnauthorized = false;
    isForbidden = false;
  },
}));

const mockList = jest.fn();
const mockCreateManual = jest.fn();
const mockRestore = jest.fn();
const mockDelete = jest.fn();
const mockGetSchedule = jest.fn();
const mockUpdateSchedule = jest.fn();
jest.mock('@/services/backupService', () => ({
  backupService: {
    list: (...args: unknown[]) => mockList(...args),
    createManual: (...args: unknown[]) => mockCreateManual(...args),
    restore: (...args: unknown[]) => mockRestore(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    getSchedule: (...args: unknown[]) => mockGetSchedule(...args),
    updateSchedule: (...args: unknown[]) => mockUpdateSchedule(...args),
  },
}));

// eslint-disable-next-line import/first
import AdminBackupsScreen from './AdminBackupsScreen';

const successfulExport = {
  id: 'backup-1',
  kind: 'Manual',
  operation: 'Export',
  state: 'Succeeded',
  createdAt: '2026-06-01T12:00:00.000Z',
  completedAt: '2026-06-01T12:01:00.000Z',
};

const disabledSchedule = {
  enabled: false,
  frequency: 'Daily',
  hourLocal: 3,
  dayOfWeek: null,
  retentionCount: 7,
  nextRunAt: null,
  lastRunAt: null,
  timeZone: 'America/Argentina/Buenos_Aires',
};

describe('AdminBackupsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasAccion = () => false;
    mockList.mockResolvedValue([successfulExport]);
    mockCreateManual.mockResolvedValue(successfulExport);
    mockRestore.mockResolvedValue({ ...successfulExport, id: 'restore-1', operation: 'Import', kind: 'Restore', state: 'Pending' });
    mockDelete.mockResolvedValue(undefined);
    mockGetSchedule.mockResolvedValue(disabledSchedule);
    mockUpdateSchedule.mockImplementation(async (request) => ({
      ...disabledSchedule,
      ...request,
      nextRunAt: request.enabled ? '2026-06-02T09:00:00.000Z' : null,
    }));
  });

  it('no muestra los controles de copia sin BACKUP_ADMINISTRAR', () => {
    const { getByText, queryByText } = render(<AdminBackupsScreen />);

    expect(getByText('Tu cuenta no tiene permiso para administrar copias.')).toBeTruthy();
    expect(queryByText('Crear copia manual')).toBeNull();
  });

  it('crea una copia manual solo con la acción dedicada', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    const { findByText, getByText } = render(<AdminBackupsScreen />);

    await findByText('Copia manual de Firestore');
    fireEvent.press(getByText('Crear copia manual'));

    await waitFor(() => expect(mockCreateManual).toHaveBeenCalledTimes(1));
  });

  it('pide confirmación antes de iniciar una restauración', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    const { findByText, getByText } = render(<AdminBackupsScreen />);

    await findByText('Copia manual de Firestore');
    fireEvent.press(getByText('Restaurar'));
    expect(getByText('Antes de importar se creará una copia automática del estado actual. Después, los eventos, compras, entradas y asignaciones de Control quedan como en la copia elegida: lo que se haya creado o vendido después se pierde. Las cuentas y la auditoría se conservan. Para deshacerlo, restaurá la copia automática previa.')).toBeTruthy();
    fireEvent.press(getByText('Crear copia y restaurar'));

    await waitFor(() => expect(mockRestore).toHaveBeenCalledWith('backup-1'));
  });

  it('advierte que la eliminación borra los archivos en Cloud Storage antes de confirmar', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    const { findByText, getAllByText, getByText } = render(<AdminBackupsScreen />);

    await findByText('Copia manual de Firestore');
    fireEvent.press(getAllByText('Eliminar copia')[0]);

    // La copia deja de existir: el aviso nunca puede decir que Cloud Storage no se toca.
    expect(
      getByText(
        'Esta acción elimina primero los archivos de la copia en Cloud Storage y, solo si eso termina bien, su registro de historial. La copia deja de existir y no se puede recuperar.',
      ),
    ).toBeTruthy();
    fireEvent.press(getByText('Eliminar definitivamente'));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('backup-1'));
  });

  it('activa la copia automática semanal y guarda la programación elegida', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    const { findByText, getByLabelText, getByText } = render(<AdminBackupsScreen />);

    await findByText('Las copias automáticas están desactivadas.');
    fireEvent(getByLabelText('Activar copias automáticas'), 'valueChange', true);
    fireEvent.press(getByText('Semanal'));
    fireEvent.press(getByLabelText('viernes'));
    fireEvent.press(getByLabelText('Aumentar hora'));
    fireEvent.press(getByLabelText('Disminuir copias a conservar'));

    expect(getByText('Todos los viernes a las 04:00 (hora de Argentina). Se conservan las últimas 6 copias automáticas.')).toBeTruthy();
    fireEvent.press(getByText('Guardar programación'));

    await waitFor(() =>
      expect(mockUpdateSchedule).toHaveBeenCalledWith({ enabled: true, frequency: 'Weekly', dayOfWeek: 5, hourLocal: 4, retentionCount: 6 }),
    );
    expect(await findByText('Programación guardada.')).toBeTruthy();
    expect(getByText(/Próxima copia:/)).toBeTruthy();
  });

  it('no permite guardar si la programación no cambió', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    const { findByText, getByText } = render(<AdminBackupsScreen />);

    await findByText('Las copias automáticas están desactivadas.');
    fireEvent.press(getByText('Guardar programación'));

    expect(mockUpdateSchedule).not.toHaveBeenCalled();
  });

  it('identifica las copias automáticas programadas en el historial', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    mockList.mockResolvedValue([{ ...successfulExport, id: 'scheduled-1', kind: 'Scheduled' }]);
    const { findByText } = render(<AdminBackupsScreen />);

    expect(await findByText('Copia automática programada')).toBeTruthy();
  });

  it('muestra el historial aunque falle la carga de la programación', async () => {
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    mockGetSchedule.mockRejectedValue(new Error('network'));
    const { findByText, getByText } = render(<AdminBackupsScreen />);

    expect(await findByText('Copia manual de Firestore')).toBeTruthy();
    expect(getByText('No se pudo completar la operación. Verificá tu conexión.')).toBeTruthy();
  });
});

describe('AdminBackupsScreen - filtros del historial', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasAccion = (accion) => accion === 'BACKUP_ADMINISTRAR';
    mockGetSchedule.mockResolvedValue(disabledSchedule);
    mockList.mockResolvedValue([
      successfulExport,
      { ...successfulExport, id: 'backup-2', kind: 'Scheduled', state: 'Failed' },
    ]);
  });

  it('filtra en memoria por tipo y por estado, sin volver a consultar la API', async () => {
    const { findByText, getByText, getByLabelText, queryByText } = render(<AdminBackupsScreen />);

    await findByText('Copia manual de Firestore');
    expect(getByText('Copia automática programada')).toBeTruthy();

    fireEvent.press(getByLabelText('Programadas'));
    expect(queryByText('Copia manual de Firestore')).toBeNull();
    expect(getByText('Copia automática programada')).toBeTruthy();
    expect(getByText('1 de 2 registros')).toBeTruthy();

    fireEvent.press(getByLabelText('Completadas'));
    expect(getByText('Ningún registro coincide con el filtro.')).toBeTruthy();

    fireEvent.press(getByLabelText('Todos los tipos'));
    expect(getByText('Copia manual de Firestore')).toBeTruthy();
    expect(queryByText('Copia automática programada')).toBeNull();

    expect(mockList).toHaveBeenCalledTimes(1);
  });
});

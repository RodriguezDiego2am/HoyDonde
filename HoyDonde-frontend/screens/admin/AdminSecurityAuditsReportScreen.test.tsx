import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../../config/apiEnv', () => ({ resolveApiUrl: () => 'http://localhost:5053/api' }));
jest.mock('../../config/firebase', () => ({ auth: { currentUser: null } }));
jest.mock('firebase/auth', () => ({ signOut: jest.fn().mockResolvedValue(undefined) }));

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: (...args: unknown[]) => mockBack(...args) },
}));

let mockHasAccion: (accion: string) => boolean = () => true;
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ hasAccion: (accion: string) => mockHasAccion(accion) }),
}));

const mockPrintToFileAsync = jest.fn();
const mockIsAvailableAsync = jest.fn();
const mockShareAsync = jest.fn();
jest.mock('expo-print', () => ({ printToFileAsync: (...args: unknown[]) => mockPrintToFileAsync(...args) }));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: (...args: unknown[]) => mockIsAvailableAsync(...args),
  shareAsync: (...args: unknown[]) => mockShareAsync(...args),
}));

// eslint-disable-next-line import/first -- debe importarse después de los jest.mock de sus dependencias
import { apiClient } from '@/services/APIService';
// eslint-disable-next-line import/first
import type { UsuarioResumenResponse } from '@/services/securityAdminService';
// eslint-disable-next-line import/first
import type { SecurityAuditReporteResponse } from '@/services/reportService';
// eslint-disable-next-line import/first
import AdminSecurityAuditsReportScreen from './AdminSecurityAuditsReportScreen';

function usuario(overrides: Partial<UsuarioResumenResponse> = {}): UsuarioResumenResponse {
  return {
    usuarioId: 'usuario-1',
    personaId: 'persona-1',
    email: 'admin@test.com',
    activo: true,
    rolesActivos: ['ADMINISTRADOR'],
    ...overrides,
  };
}

const REPORT: SecurityAuditReporteResponse = {
  fechaDesde: '2026-05-01T00:00:00Z',
  fechaHasta: '2026-06-01T00:00:00Z',
  auditorias: [
    {
      timestamp: '2026-05-15T12:00:00Z',
      operacion: 'ROL_ASIGNAR_ACCION',
      actorUsuarioId: 'usuario-1',
      actorEmail: 'admin@test.com',
      targetTipo: 'RolAccion',
      targetId: 'ORGANIZADOR/EVENTO_CREAR',
      detalle: 'rol=ORGANIZADOR;accion=EVENTO_CREAR',
    },
  ],
};

function mockApiRoutes(opts: { usuarios?: UsuarioResumenResponse[]; report?: SecurityAuditReporteResponse; reportError?: unknown } = {}) {
  jest.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/security/usuarios') return { data: opts.usuarios ?? [] };
    if (url === '/reports/admin/security-audits') {
      if (opts.reportError) throw opts.reportError;
      return { data: opts.report ?? REPORT };
    }
    throw new Error(`unexpected url ${url}`);
  });
}

describe('AdminSecurityAuditsReportScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHasAccion = () => true;
  });

  it('funciona sin ningún filtro de fecha (el backend aplica el default de 30 días)', async () => {
    mockApiRoutes();
    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Auditorías (1)')).toBeTruthy();
    const getSpy = apiClient.get as jest.Mock;
    const call = getSpy.mock.calls.find((c) => c[0] === '/reports/admin/security-audits');
    expect(call![1].params.fechaDesde).toBeUndefined();
    expect(call![1].params.fechaHasta).toBeUndefined();
  });

  it('rechaza un rango invertido antes de llamar a la API', async () => {
    mockApiRoutes();
    const { getByTestId, getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);

    fireEvent.press(getByText('Elegir fechas'));
    fireEvent.changeText(getByTestId('auditoria-fecha-desde-day'), '01062026');
    fireEvent.changeText(getByTestId('auditoria-fecha-hasta-day'), '01052026');

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('"Desde" no puede ser posterior a "Hasta".')).toBeTruthy();
  });

  it('filtra por módulo: muestra y exporta solo las operaciones del módulo elegido', async () => {
    mockApiRoutes({
      report: {
        ...REPORT,
        auditorias: [
          ...REPORT.auditorias,
          { ...REPORT.auditorias[0], operacion: 'EVENTO_CREAR', targetTipo: 'Evento', targetId: 'evento-1', detalle: 'nombre=Recital' },
        ],
      },
    });
    mockPrintToFileAsync.mockResolvedValue({ uri: 'file://auditoria.pdf' });
    mockIsAvailableAsync.mockResolvedValue(true);
    const { getByText, findByText, queryByText } = render(<AdminSecurityAuditsReportScreen />);

    fireEvent.press(getByText('Eventos'));
    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Auditorías (1)')).toBeTruthy();
    expect(getByText('EVENTO_CREAR')).toBeTruthy();
    expect(queryByText('ROL_ASIGNAR_ACCION')).toBeNull();

    await act(async () => {
      fireEvent.press(getByText('Generar y compartir PDF'));
    });
    const html = mockPrintToFileAsync.mock.calls[0][0].html as string;
    expect(html).toContain('EVENTO_CREAR');
    expect(html).not.toContain('ROL_ASIGNAR_ACCION');
  });

  it.each([
    ['Hoy', 0],
    ['7 días', 6],
  ])('el período "%s" manda días locales completos, con hasta exclusivo', async (label, diasAtras) => {
    mockApiRoutes();
    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);
    const hoy = new Date();

    fireEvent.press(getByText(label));
    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Auditorías (1)')).toBeTruthy();
    const call = (apiClient.get as jest.Mock).mock.calls.find((c) => c[0] === '/reports/admin/security-audits');
    expect(call![1].params.fechaDesde).toBe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - diasAtras).toISOString());
    expect(call![1].params.fechaHasta).toBe(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1).toISOString());
  });

  it('elegir un actor manda su usuarioId como filtro y lo muestra por email en la UI', async () => {
    mockApiRoutes({ usuarios: [usuario()] });
    const { getByText, findByText, getByLabelText } = render(<AdminSecurityAuditsReportScreen />);

    fireEvent.press(getByLabelText('Elegir actor'));
    fireEvent.press(await findByText('admin@test.com'));

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Auditorías (1)')).toBeTruthy();
    const getSpy = apiClient.get as jest.Mock;
    const call = getSpy.mock.calls.find((c) => c[0] === '/reports/admin/security-audits');
    expect(call![1].params.actorUsuarioId).toBe('usuario-1');
  });

  it('oculta el selector de actor cuando la sesión no tiene USUARIO_VER_PERMISOS_EFECTIVOS', () => {
    mockHasAccion = (accion) => accion === 'REPORTE_VER_GLOBAL';
    mockApiRoutes();
    const { queryByLabelText } = render(<AdminSecurityAuditsReportScreen />);

    expect(queryByLabelText('Elegir actor')).toBeNull();
  });

  it('muestra error con reintento si la API falla', async () => {
    mockApiRoutes({ reportError: new Error('network down') });
    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('No se pudo generar el reporte. Verificá tu conexión.')).toBeTruthy();
  });

  it('muestra estado vacío cuando ninguna auditoría coincide', async () => {
    mockApiRoutes({ report: { fechaDesde: '2026-05-01T00:00:00Z', fechaHasta: '2026-06-01T00:00:00Z', auditorias: [] } });
    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Ninguna auditoría coincide con los filtros aplicados.')).toBeTruthy();
  });

  it('exporta el PDF con expo-print/expo-sharing, escapando el detalle y sin datos sensibles', async () => {
    mockApiRoutes();
    mockPrintToFileAsync.mockResolvedValue({ uri: 'file://auditoria.pdf' });
    mockIsAvailableAsync.mockResolvedValue(true);
    mockShareAsync.mockResolvedValue(undefined);

    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);
    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });
    expect(await findByText('Auditorías (1)')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByText('Generar y compartir PDF'));
    });

    expect(mockShareAsync).toHaveBeenCalledTimes(1);
    const html = mockPrintToFileAsync.mock.calls[0][0].html as string;
    expect(html).toContain('ROL_ASIGNAR_ACCION');
    expect(html).toContain('admin@test.com');
    expect(html).not.toContain('firebase-uid');
  });

  it('filtra por texto en el detalle y por el actor Sistema', async () => {
    mockApiRoutes({ usuarios: [usuario()] });
    const { getByText, findByText, getByLabelText, getByPlaceholderText } = render(<AdminSecurityAuditsReportScreen />);

    fireEvent.changeText(getByPlaceholderText('Ej: nombre de un evento o de un rol'), '  recital ');
    fireEvent.press(getByLabelText('Elegir actor'));
    fireEvent.press(await findByText('Sistema (automático)'));

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('Auditorías (1)')).toBeTruthy();
    const call = (apiClient.get as jest.Mock).mock.calls.find((c) => c[0] === '/reports/admin/security-audits');
    expect(call![1].params.texto).toBe('recital');
    expect(call![1].params.actorUsuarioId).toBe('SISTEMA');
  });

  it('muestra la operación con su nombre legible y el actor Sistema como automático', async () => {
    mockApiRoutes({
      report: {
        fechaDesde: '2026-05-01T00:00:00Z',
        fechaHasta: '2026-06-01T00:00:00Z',
        auditorias: [
          {
            timestamp: '2026-05-20T06:00:00Z',
            operacion: 'BACKUP_CREATE_ATTEMPT',
            actorUsuarioId: 'SISTEMA',
            actorEmail: null,
            targetTipo: 'FirestoreBackup',
            targetId: 'backup-1',
            detalle: '',
          },
        ],
      },
    });
    const { getByText, findByText } = render(<AdminSecurityAuditsReportScreen />);

    await act(async () => {
      fireEvent.press(getByText('Aplicar filtros'));
    });

    expect(await findByText('BACKUP_CREATE_ATTEMPT')).toBeTruthy();
    expect(getByText('Copia solicitada')).toBeTruthy();
    expect(getByText('Actor: Sistema (automático)')).toBeTruthy();
    expect(getByText('Objetivo: Copia de seguridad · backup-1')).toBeTruthy();
  });
});

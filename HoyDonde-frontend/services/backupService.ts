import { apiClient } from './APIService';

/** Public history contract for native managed Firestore exports/imports. Provider error details and storage URIs are intentionally never exposed. */
export type FirestoreBackupKind = 'Manual' | 'AutomaticPreRestore' | 'Restore' | 'Scheduled';
export type FirestoreBackupOperation = 'Export' | 'Import';
export type FirestoreBackupState = 'Pending' | 'Running' | 'Succeeded' | 'Failed';

export interface FirestoreBackupResponse {
  id: string;
  kind: FirestoreBackupKind;
  operation: FirestoreBackupOperation;
  state: FirestoreBackupState;
  createdAt: string;
  completedAt: string | null;
}

export type BackupScheduleFrequency = 'Daily' | 'Weekly';

/** Programación de copias automáticas. Hora y día en hora de Argentina; nextRunAt/lastRunAt en UTC (ISO). */
export interface FirestoreBackupScheduleResponse {
  enabled: boolean;
  frequency: BackupScheduleFrequency;
  hourLocal: number;
  /** Solo semanal: 0 = domingo ... 6 = sábado. */
  dayOfWeek: number | null;
  retentionCount: number;
  nextRunAt: string | null;
  lastRunAt: string | null;
  timeZone: string;
}

export interface UpdateFirestoreBackupScheduleRequest {
  enabled: boolean;
  frequency: BackupScheduleFrequency;
  hourLocal: number;
  dayOfWeek: number | null;
  retentionCount: number;
}

/** Administración de copias nativas de Firestore. El actor siempre se resuelve desde el token. */
export const backupService = {
  list: async (): Promise<FirestoreBackupResponse[]> => {
    const response = await apiClient.get<FirestoreBackupResponse[]>('/backups');
    return response.data;
  },

  createManual: async (): Promise<FirestoreBackupResponse> => {
    const response = await apiClient.post<FirestoreBackupResponse>('/backups');
    return response.data;
  },

  restore: async (backupId: string): Promise<FirestoreBackupResponse> => {
    const response = await apiClient.post<FirestoreBackupResponse>(`/backups/${backupId}/restore`);
    return response.data;
  },

  getSchedule: async (): Promise<FirestoreBackupScheduleResponse> => {
    const response = await apiClient.get<FirestoreBackupScheduleResponse>('/backups/schedule');
    return response.data;
  },

  updateSchedule: async (request: UpdateFirestoreBackupScheduleRequest): Promise<FirestoreBackupScheduleResponse> => {
    const response = await apiClient.put<FirestoreBackupScheduleResponse>('/backups/schedule', request);
    return response.data;
  },

  // The backend also validates this flag; a client cannot delete history by omitting confirmation.
  delete: async (backupId: string): Promise<void> => {
    await apiClient.delete(`/backups/${backupId}`, { data: { confirmarEliminacion: true } });
  },
};

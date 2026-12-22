import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { BackupScheduleCard } from '@/components/backups/BackupScheduleCard';
import { ChipOption, ChipSelectRow } from '@/components/reports/ChipSelectRow';
import { ActionButton } from '@/components/ui/ActionButton';
import { AsyncStateView } from '@/components/ui/AsyncStateView';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EditorialHeader } from '@/components/ui/EditorialHeader';
import { SectionDivider } from '@/components/ui/SectionDivider';
import { Surface } from '@/components/ui/Surface';
import { ACCIONES } from '@/constants/acciones';
import { colors, fonts, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/APIService';
import {
  backupService,
  FirestoreBackupResponse,
  FirestoreBackupScheduleResponse,
  UpdateFirestoreBackupScheduleRequest,
} from '@/services/backupService';
import { formatFechaHora } from '@/utils/format';
import { BackupFiltroTipo, filtrarBackups } from '@/utils/listFilters';

const TIPO_OPCIONES: ChipOption<BackupFiltroTipo>[] = [
  { value: 'manual', label: 'Manuales' },
  { value: 'programada', label: 'Programadas' },
  { value: 'previaRestauracion', label: 'Previas a restauración' },
  { value: 'restauracion', label: 'Restauraciones' },
];

const ESTADO_OPCIONES: ChipOption<FirestoreBackupResponse['state']>[] = [
  { value: 'Succeeded', label: 'Completadas' },
  { value: 'Failed', label: 'Fallidas' },
  { value: 'Running', label: 'En curso' },
  { value: 'Pending', label: 'Pendientes' },
];

function operationLabel(backup: FirestoreBackupResponse): string {
  if (backup.operation === 'Import') return 'Restauración';
  if (backup.kind === 'AutomaticPreRestore') return 'Copia automática previa a restauración';
  if (backup.kind === 'Scheduled') return 'Copia automática programada';
  return 'Copia manual de Firestore';
}

function stateLabel(state: FirestoreBackupResponse['state']): string {
  return { Pending: 'Pendiente', Running: 'En curso', Succeeded: 'Completada', Failed: 'Fallida' }[state];
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isUnauthorized) return 'Tu sesión expiró. Iniciá sesión de nuevo.';
    if (error.isForbidden) return 'Tu cuenta no tiene permiso para administrar copias.';
    return error.message || 'No se pudo completar la operación.';
  }
  return 'No se pudo completar la operación. Verificá tu conexión.';
}

/** Copias de Firestore administradas desde la app: copia manual, programación automática, historial, restauración y eliminación. */
export default function AdminBackupsScreen() {
  const { hasAccion } = useAuth();
  const puedeAdministrar = hasAccion(ACCIONES.BACKUP_ADMINISTRAR);
  const [backups, setBackups] = useState<FirestoreBackupResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<FirestoreBackupResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FirestoreBackupResponse | null>(null);
  const [schedule, setSchedule] = useState<FirestoreBackupScheduleResponse | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [scheduleSaved, setScheduleSaved] = useState(false);
  const [tipoFiltro, setTipoFiltro] = useState<BackupFiltroTipo | undefined>(undefined);
  const [estadoFiltro, setEstadoFiltro] = useState<FirestoreBackupResponse['state'] | undefined>(undefined);

  // Filtro en memoria sobre el historial ya cargado: no cambia GET /api/backups (que además refresca operaciones en curso).
  const backupsFiltrados = useMemo(
    () => filtrarBackups(backups, { tipo: tipoFiltro, estado: estadoFiltro }),
    [backups, tipoFiltro, estadoFiltro]
  );

  const load = useCallback(async () => {
    if (!puedeAdministrar) return;
    setLoading(true);
    setError(null);
    // La programación y el historial se cargan por separado: si falla uno, el otro sigue visible.
    const [historial, programacion] = await Promise.allSettled([backupService.list(), backupService.getSchedule()]);
    if (historial.status === 'fulfilled') setBackups(historial.value);
    else setError(errorMessage(historial.reason));
    if (programacion.status === 'fulfilled') {
      setSchedule(programacion.value);
      setScheduleError(null);
    } else {
      setScheduleError(errorMessage(programacion.reason));
    }
    setLoading(false);
  }, [puedeAdministrar]);

  const saveSchedule = async (request: UpdateFirestoreBackupScheduleRequest) => {
    if (savingSchedule) return;
    setSavingSchedule(true);
    setScheduleError(null);
    setScheduleSaved(false);
    try {
      setSchedule(await backupService.updateSchedule(request));
      setScheduleSaved(true);
    } catch (err) {
      setScheduleError(errorMessage(err));
    } finally {
      setSavingSchedule(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const createManual = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      await backupService.createManual();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const restore = async () => {
    if (!restoreTarget || mutatingId) return;
    setMutatingId(restoreTarget.id);
    setError(null);
    try {
      await backupService.restore(restoreTarget.id);
      setRestoreTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMutatingId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget || mutatingId) return;
    setMutatingId(deleteTarget.id);
    setError(null);
    try {
      await backupService.delete(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMutatingId(null);
    }
  };

  if (!puedeAdministrar) {
    return (
      <View style={styles.container}>
        <EditorialHeader eyebrow="ADMINISTRACIÓN" title="Copias de seguridad" subtitle="Acceso restringido." showBack />
        <AsyncStateView variant="error" message="Tu cuenta no tiene permiso para administrar copias." />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <EditorialHeader eyebrow="ADMINISTRACIÓN" title="Copias de seguridad" subtitle="Exportaciones nativas de Firestore." showBack onRefresh={load} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Surface style={styles.intro}>
          <MaterialIcons name="cloud-upload" size={24} color={colors.ink} />
          <View style={styles.introText}>
            <Text style={styles.introTitle}>Copia manual</Text>
            <Text style={styles.introDescription}>La exportación se ejecuta en Google Cloud. No se serializan documentos desde la aplicación.</Text>
          </View>
        </Surface>
        <ActionButton label="Crear copia manual" onPress={createManual} loading={creating} disabled={creating} />

        <SectionDivider index="01" label="Programación" />
        {schedule ? <BackupScheduleCard schedule={schedule} saving={savingSchedule} onSave={saveSchedule} /> : null}
        {scheduleSaved && !scheduleError ? <Text style={styles.saved}>Programación guardada.</Text> : null}
        {scheduleError ? <Text style={styles.scheduleError}>{scheduleError}</Text> : null}
        {!schedule && !scheduleError && loading ? <AsyncStateView variant="loading" message="Cargando la programación" /> : null}

        <SectionDivider index="02" label="Historial" />
        {loading ? (
          <AsyncStateView variant="loading" message="Consultando el estado de las copias" />
        ) : error ? (
          <AsyncStateView variant="error" message={error} onRetry={load} />
        ) : backups.length === 0 ? (
          <AsyncStateView variant="empty" icon="backup" message="Todavía no hay copias registradas." />
        ) : (
          <>
            <View style={styles.filters}>
              <Text style={styles.filterLabel}>TIPO</Text>
              <ChipSelectRow options={TIPO_OPCIONES} selected={tipoFiltro} onSelect={setTipoFiltro} allLabel="Todos los tipos" />
              <Text style={styles.filterLabel}>ESTADO</Text>
              <ChipSelectRow options={ESTADO_OPCIONES} selected={estadoFiltro} onSelect={setEstadoFiltro} allLabel="Todos los estados" />
              <Text style={styles.filterCount}>
                {tipoFiltro || estadoFiltro ? `${backupsFiltrados.length} de ${backups.length} registros` : `${backups.length} registros`}
              </Text>
            </View>
            {backupsFiltrados.length === 0 ? (
              <AsyncStateView variant="empty" icon="filter-alt-off" message="Ningún registro coincide con el filtro." />
            ) : null}
            {backupsFiltrados.map((backup) => {
              const terminalExport = backup.operation === 'Export' && (backup.state === 'Succeeded' || backup.state === 'Failed');
              return (
                <Surface key={backup.id} style={styles.backupCard}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle}>{operationLabel(backup)}</Text>
                    <Text style={[styles.state, backup.state === 'Failed' && styles.stateFailed]}>{stateLabel(backup.state)}</Text>
                  </View>
                  <Text style={styles.meta}>Solicitada: {formatFechaHora(backup.createdAt)}</Text>
                  {backup.completedAt ? <Text style={styles.meta}>Finalizada: {formatFechaHora(backup.completedAt)}</Text> : null}
                  {backup.operation === 'Import' && backup.state === 'Pending' ? <Text style={styles.note}>Esperando que finalice la copia automática previa.</Text> : null}
                  {backup.operation === 'Export' && backup.state === 'Succeeded' ? (
                    <View style={styles.actions}>
                      <View style={styles.action}><ActionButton label="Restaurar" variant="secondary" onPress={() => setRestoreTarget(backup)} disabled={mutatingId !== null} /></View>
                      <View style={styles.action}><ActionButton label="Eliminar copia" variant="danger" onPress={() => setDeleteTarget(backup)} disabled={mutatingId !== null} /></View>
                    </View>
                  ) : terminalExport ? (
                    <View style={styles.actions}><View style={styles.action}><ActionButton label="Eliminar copia" variant="danger" onPress={() => setDeleteTarget(backup)} disabled={mutatingId !== null} /></View></View>
                  ) : null}
                </Surface>
              );
            })}
          </>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={restoreTarget !== null}
        title="Restaurar esta copia"
        message="Antes de importar se creará una copia automática del estado actual. Después, los eventos, compras, entradas y asignaciones de Control quedan como en la copia elegida: lo que se haya creado o vendido después se pierde. Las cuentas y la auditoría se conservan. Para deshacerlo, restaurá la copia automática previa."
        confirmLabel="Crear copia y restaurar"
        loading={mutatingId === restoreTarget?.id}
        onConfirm={restore}
        onCancel={() => !mutatingId && setRestoreTarget(null)}
      />
      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Eliminar esta copia definitivamente"
        message="Esta acción elimina primero los archivos de la copia en Cloud Storage y, solo si eso termina bien, su registro de historial. La copia deja de existir y no se puede recuperar."
        confirmLabel="Eliminar definitivamente"
        variant="danger"
        loading={mutatingId === deleteTarget?.id}
        onConfirm={remove}
        onCancel={() => !mutatingId && setDeleteTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  intro: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  introText: { flex: 1 },
  introTitle: { fontFamily: fonts.bold, color: colors.ink, fontSize: 16 },
  introDescription: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 13, marginTop: 3, lineHeight: 18 },
  saved: { fontFamily: fonts.medium, color: colors.success, fontSize: 13, marginBottom: spacing.md },
  scheduleError: { fontFamily: fonts.medium, color: colors.error, fontSize: 13, marginBottom: spacing.md },
  filters: { gap: spacing.sm, marginBottom: spacing.md },
  filterLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, color: colors.inkSoft },
  filterCount: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft },
  backupCard: { marginBottom: spacing.md },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.xs },
  cardTitle: { flex: 1, fontFamily: fonts.bold, color: colors.ink, fontSize: 15 },
  state: { fontFamily: fonts.bold, color: colors.inkSoft, fontSize: 12, textTransform: 'uppercase' },
  stateFailed: { color: colors.error },
  meta: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 12, marginTop: 2 },
  note: { fontFamily: fonts.medium, color: colors.inkSoft, fontSize: 12, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  action: { flex: 1 },
});

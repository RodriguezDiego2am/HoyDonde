import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { ActionButton } from '@/components/ui/ActionButton';
import { Surface } from '@/components/ui/Surface';
import { borderWidth, colors, fonts, radii, spacing } from '@/constants/theme';
import {
  BackupScheduleFrequency,
  FirestoreBackupScheduleResponse,
  UpdateFirestoreBackupScheduleRequest,
} from '@/services/backupService';
import { formatFechaHora } from '@/utils/format';

export const MIN_RETENTION = 1;
export const MAX_RETENTION = 30;

/** Lunes primero, como lo lee una persona; el valor es el de System.DayOfWeek (0 = domingo). */
const DIAS: { value: number; label: string }[] = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' },
];

const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function toDraft(schedule: FirestoreBackupScheduleResponse): UpdateFirestoreBackupScheduleRequest {
  return {
    enabled: schedule.enabled,
    frequency: schedule.frequency,
    hourLocal: schedule.hourLocal,
    dayOfWeek: schedule.frequency === 'Weekly' ? (schedule.dayOfWeek ?? 1) : null,
    retentionCount: schedule.retentionCount,
  };
}

function sameDraft(a: UpdateFirestoreBackupScheduleRequest, b: UpdateFirestoreBackupScheduleRequest): boolean {
  return (
    a.enabled === b.enabled &&
    a.frequency === b.frequency &&
    a.hourLocal === b.hourLocal &&
    (a.frequency === 'Weekly' ? a.dayOfWeek === b.dayOfWeek : true) &&
    a.retentionCount === b.retentionCount
  );
}

/** Resumen en una línea de lo que quedó programado, para que el Administrador lo lea sin interpretar controles. */
export function describeSchedule(draft: UpdateFirestoreBackupScheduleRequest): string {
  if (!draft.enabled) return 'Las copias automáticas están desactivadas.';
  const hora = `${String(draft.hourLocal).padStart(2, '0')}:00`;
  const cuando = draft.frequency === 'Weekly' ? `Todos los ${DIAS_LARGOS[draft.dayOfWeek ?? 1]} a las ${hora}` : `Todos los días a las ${hora}`;
  const copias = draft.retentionCount === 1 ? 'la última copia' : `las últimas ${draft.retentionCount} copias`;
  return `${cuando} (hora de Argentina). Se conservan ${copias} automáticas.`;
}

interface StepperProps {
  label: string;
  value: string;
  onDecrement: () => void;
  onIncrement: () => void;
  decrementDisabled?: boolean;
  incrementDisabled?: boolean;
  disabled?: boolean;
}

function Stepper({ label, value, onDecrement, onIncrement, decrementDisabled, incrementDisabled, disabled }: StepperProps) {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Disminuir ${label.toLowerCase()}`}
          disabled={disabled || decrementDisabled}
          onPress={onDecrement}
          style={[styles.stepperButton, (disabled || decrementDisabled) && styles.dimmed]}
          hitSlop={6}
        >
          <MaterialIcons name="remove" size={18} color={colors.ink} />
        </Pressable>
        <Text style={styles.stepperValue} accessibilityLabel={`${label}: ${value}`}>{value}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Aumentar ${label.toLowerCase()}`}
          disabled={disabled || incrementDisabled}
          onPress={onIncrement}
          style={[styles.stepperButton, (disabled || incrementDisabled) && styles.dimmed]}
          hitSlop={6}
        >
          <MaterialIcons name="add" size={18} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  );
}

interface Props {
  schedule: FirestoreBackupScheduleResponse;
  saving: boolean;
  onSave: (request: UpdateFirestoreBackupScheduleRequest) => void;
}

/** Programación de copias automáticas: todo se configura desde la app, nunca desde la consola de Google Cloud. */
export function BackupScheduleCard({ schedule, saving, onSave }: Props) {
  const [draft, setDraft] = useState<UpdateFirestoreBackupScheduleRequest>(() => toDraft(schedule));

  useEffect(() => {
    setDraft(toDraft(schedule));
  }, [schedule]);

  const dirty = !sameDraft(draft, toDraft(schedule));
  const update = (patch: Partial<UpdateFirestoreBackupScheduleRequest>) => setDraft((d) => ({ ...d, ...patch }));
  const setFrequency = (frequency: BackupScheduleFrequency) =>
    update({ frequency, dayOfWeek: frequency === 'Weekly' ? (draft.dayOfWeek ?? 1) : null });
  const controlsDisabled = !draft.enabled || saving;

  return (
    <Surface style={styles.card}>
      <View style={styles.header}>
        <MaterialIcons name="schedule" size={24} color={colors.ink} />
        <View style={styles.headerText}>
          <Text style={styles.title}>Copia automática</Text>
          <Text style={styles.subtitle}>La aplicación genera la copia sola en el horario elegido.</Text>
        </View>
        <Switch
          accessibilityLabel="Activar copias automáticas"
          value={draft.enabled}
          onValueChange={(enabled) => update({ enabled })}
          disabled={saving}
          trackColor={{ true: colors.success, false: colors.sand }}
          thumbColor={colors.paperBright}
        />
      </View>

      <Text style={styles.fieldLabel}>Frecuencia</Text>
      <View style={styles.chips}>
        {(['Daily', 'Weekly'] as const).map((frequency) => {
          const active = draft.frequency === frequency;
          return (
            <Pressable
              key={frequency}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: controlsDisabled }}
              disabled={controlsDisabled}
              onPress={() => setFrequency(frequency)}
              style={[styles.chip, active && styles.chipActive, controlsDisabled && styles.dimmed]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{frequency === 'Daily' ? 'Diaria' : 'Semanal'}</Text>
            </Pressable>
          );
        })}
      </View>

      {draft.frequency === 'Weekly' ? (
        <>
          <Text style={styles.fieldLabel}>Día</Text>
          <View style={styles.chips}>
            {DIAS.map((dia) => {
              const active = draft.dayOfWeek === dia.value;
              return (
                <Pressable
                  key={dia.value}
                  accessibilityRole="button"
                  accessibilityLabel={DIAS_LARGOS[dia.value]}
                  accessibilityState={{ selected: active, disabled: controlsDisabled }}
                  disabled={controlsDisabled}
                  onPress={() => update({ dayOfWeek: dia.value })}
                  style={[styles.chip, active && styles.chipActive, controlsDisabled && styles.dimmed]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{dia.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <Stepper
        label="Hora"
        value={`${String(draft.hourLocal).padStart(2, '0')}:00`}
        onDecrement={() => update({ hourLocal: (draft.hourLocal + 23) % 24 })}
        onIncrement={() => update({ hourLocal: (draft.hourLocal + 1) % 24 })}
        disabled={controlsDisabled}
      />
      <Stepper
        label="Copias a conservar"
        value={String(draft.retentionCount)}
        onDecrement={() => update({ retentionCount: Math.max(MIN_RETENTION, draft.retentionCount - 1) })}
        onIncrement={() => update({ retentionCount: Math.min(MAX_RETENTION, draft.retentionCount + 1) })}
        decrementDisabled={draft.retentionCount <= MIN_RETENTION}
        incrementDisabled={draft.retentionCount >= MAX_RETENTION}
        disabled={controlsDisabled}
      />

      <Text style={styles.summary}>{describeSchedule(draft)}</Text>
      {draft.enabled ? (
        <Text style={styles.note}>Las copias automáticas más viejas se eliminan solas. Las copias manuales nunca se eliminan automáticamente.</Text>
      ) : null}
      {schedule.enabled && schedule.nextRunAt && !dirty ? (
        <Text style={styles.meta}>Próxima copia: {formatFechaHora(schedule.nextRunAt)}</Text>
      ) : null}
      {schedule.lastRunAt ? <Text style={styles.meta}>Última copia automática: {formatFechaHora(schedule.lastRunAt)}</Text> : null}

      <View style={styles.save}>
        <ActionButton
          label="Guardar programación"
          variant="secondary"
          onPress={() => onSave(draft)}
          loading={saving}
          disabled={!dirty || saving}
        />
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  headerText: { flex: 1 },
  title: { fontFamily: fonts.bold, color: colors.ink, fontSize: 16 },
  subtitle: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 13, marginTop: 3, lineHeight: 18 },
  fieldLabel: { fontFamily: fonts.semiBold, color: colors.ink, fontSize: 13, marginTop: spacing.sm, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: borderWidth.thin, borderColor: colors.ink, borderRadius: radii.sm, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: colors.paperBright },
  chipActive: { backgroundColor: colors.ink },
  chipText: { fontFamily: fonts.medium, color: colors.ink, fontSize: 13 },
  chipTextActive: { color: colors.paperBright },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepperButton: { width: 36, height: 36, borderRadius: radii.sm, borderWidth: borderWidth.thin, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperBright },
  stepperValue: { minWidth: 56, textAlign: 'center', fontFamily: fonts.bold, color: colors.ink, fontSize: 16 },
  dimmed: { opacity: 0.4 },
  summary: { fontFamily: fonts.medium, color: colors.ink, fontSize: 13, lineHeight: 18, marginTop: spacing.md },
  note: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 12, lineHeight: 17, marginTop: spacing.xs },
  meta: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 12, marginTop: spacing.xs },
  save: { marginTop: spacing.md },
});

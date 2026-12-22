import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { ActionButton } from '@/components/ui/ActionButton';
import { AsyncStateView } from '@/components/ui/AsyncStateView';
import { EditorialHeader } from '@/components/ui/EditorialHeader';
import { SectionDivider } from '@/components/ui/SectionDivider';
import { Surface } from '@/components/ui/Surface';
import { ChipOption, ChipSelectRow } from '@/components/reports/ChipSelectRow';
import FormInput from '@/components/FormInput';
import { SegmentedDateField } from '@/components/forms/SegmentedDateField';
import { ACCIONES } from '@/constants/acciones';
import {
  AUDIT_SYSTEM_ACTOR,
  AuditoriaModulo,
  labelActorAuditoria,
  labelModuloAuditoria,
  labelOperacionAuditoria,
  labelTargetTipoAuditoria,
  perteneceAModuloAuditoria,
  REPORT_MODULOS_AUDITORIA,
} from '@/constants/reportFilterOptions';
import { borderWidth, colors, fonts, radii, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/APIService';
import { securityAdminService, UsuarioResumenResponse } from '@/services/securityAdminService';
import { SecurityAuditReporteResponse, reportService } from '@/services/reportService';
import { isValidLocalDateRange, nextLocalDayExclusive, parseLocalDate, startOfLocalDay, toUtcIso } from '@/utils/datetime';
import { formatFechaHora } from '@/utils/format';
import { generateAndShareReportPdf, wrapReportDocument } from '@/utils/reportPdf';
import { buildSecurityAuditSectionHtml } from '@/utils/reportPdfBuilders';

/** Sin período elegido se usan los últimos 30 días (default del backend). */
type Periodo = 'hoy' | '7dias' | 'fechas';

const PERIODOS: ChipOption<Periodo>[] = [
  { value: '7dias', label: '7 días' },
  { value: 'hoy', label: 'Hoy' },
  { value: 'fechas', label: 'Elegir fechas' },
];

interface AppliedFilters {
  fechaDesde?: string;
  fechaHasta?: string;
  modulo?: AuditoriaModulo;
  actor?: UsuarioResumenResponse;
  texto?: string;
}

/** Entrada fija del selector de actor para las operaciones automáticas de la app (copias programadas). */
const ACTOR_SISTEMA: UsuarioResumenResponse = {
  usuarioId: AUDIT_SYSTEM_ACTOR,
  personaId: AUDIT_SYSTEM_ACTOR,
  email: 'Sistema (automático)',
  activo: true,
  rolesActivos: [],
};

function fetchErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isUnauthorized) return 'Tu sesión expiró. Iniciá sesión de nuevo.';
    if (error.isForbidden) return 'Tu cuenta no tiene permiso para ver este reporte.';
    return error.message || 'No se pudo generar el reporte.';
  }
  return 'No se pudo generar el reporte. Verificá tu conexión.';
}

/**
 * Auditoría de seguridad, primer corte aprobado (docs/api-mvp-plan.md §11.3, GET
 * /reports/admin/security-audits). Sin rango informado, el backend aplica el default de 30
 * días -acá se muestra siempre el rango EFECTIVO que devuelve la respuesta, nunca lo que el
 * usuario tipeó, para no mentir sobre qué período se está mirando realmente.
 */
export default function AdminSecurityAuditsReportScreen() {
  const { hasAccion } = useAuth();
  const puedeListarUsuarios = hasAccion(ACCIONES.USUARIO_VER_PERMISOS_EFECTIVOS);

  const [periodoDraft, setPeriodoDraft] = useState<Periodo | undefined>(undefined);
  const [fechaDesdeDraft, setFechaDesdeDraft] = useState('');
  const [fechaHastaDraft, setFechaHastaDraft] = useState('');
  const [moduloDraft, setModuloDraft] = useState<AuditoriaModulo | undefined>(undefined);
  const [selectedActor, setSelectedActor] = useState<UsuarioResumenResponse | undefined>(undefined);
  const [textoDraft, setTextoDraft] = useState('');
  const [filterError, setFilterError] = useState<string | null>(null);

  const [actorPickerVisible, setActorPickerVisible] = useState(false);
  const [usuarios, setUsuarios] = useState<UsuarioResumenResponse[]>([]);
  const [usuariosLoading, setUsuariosLoading] = useState(false);

  const [applied, setApplied] = useState<AppliedFilters | null>(null);
  const [report, setReport] = useState<SecurityAuditReporteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!puedeListarUsuarios) return;
    let mounted = true;
    setUsuariosLoading(true);
    securityAdminService
      .listUsuarios()
      .then((data) => {
        if (mounted) setUsuarios(data);
      })
      .catch(() => {
        // Comodidad del filtro: si falla, el reporte sigue sin filtro por actor.
      })
      .finally(() => {
        if (mounted) setUsuariosLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [puedeListarUsuarios]);

  const runReport = useCallback(async (filters: AppliedFilters) => {
    setLoading(true);
    setError(null);
    try {
      const data = await reportService.getSecurityAuditsReport({
        fechaDesde: filters.fechaDesde,
        fechaHasta: filters.fechaHasta,
        actorUsuarioId: filters.actor?.usuarioId,
        texto: filters.texto || undefined,
      });
      setReport(data);
    } catch (err) {
      setError(fetchErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const handleApply = () => {
    let desdeDate: Date | null = null;
    let hastaDate: Date | null = null;
    const usaFechas = periodoDraft === 'fechas';
    const desdeProvista = usaFechas && /\d/.test(fechaDesdeDraft);
    const hastaProvista = usaFechas && /\d/.test(fechaHastaDraft);
    if (desdeProvista) desdeDate = parseLocalDate(fechaDesdeDraft.trim());
    if (hastaProvista) hastaDate = parseLocalDate(fechaHastaDraft.trim());
    if (periodoDraft === 'hoy' || periodoDraft === '7dias') {
      hastaDate = new Date();
      desdeDate = new Date(hastaDate.getFullYear(), hastaDate.getMonth(), hastaDate.getDate() - (periodoDraft === 'hoy' ? 0 : 6));
    }

    if (desdeProvista && !desdeDate) {
      setFilterError('Ingresá una fecha "Desde" válida (DD/MM/AAAA).');
      return;
    }
    if (hastaProvista && !hastaDate) {
      setFilterError('Ingresá una fecha "Hasta" válida (DD/MM/AAAA).');
      return;
    }
    if (desdeDate && hastaDate && !isValidLocalDateRange(desdeDate, hastaDate)) {
      setFilterError('"Desde" no puede ser posterior a "Hasta".');
      return;
    }

    setFilterError(null);
    const filters: AppliedFilters = {
      fechaDesde: desdeDate ? toUtcIso(startOfLocalDay(desdeDate)) : undefined,
      fechaHasta: hastaDate ? toUtcIso(nextLocalDayExclusive(hastaDate)) : undefined,
      modulo: moduloDraft,
      actor: selectedActor,
      texto: textoDraft.trim(),
    };
    setApplied(filters);
    runReport(filters);
  };

  const handleClear = () => {
    setPeriodoDraft(undefined);
    setFechaDesdeDraft('');
    setFechaHastaDraft('');
    setModuloDraft(undefined);
    setSelectedActor(undefined);
    setTextoDraft('');
    setFilterError(null);
    setApplied(null);
    setReport(null);
    setError(null);
  };

  const handleRefresh = () => {
    if (applied) runReport(applied);
  };

  // El módulo agrupa varias operaciones, así que se filtra acá sobre lo que ya devolvió la API.
  const auditorias = useMemo(
    () => (report?.auditorias ?? []).filter((item) => perteneceAModuloAuditoria(item.operacion, applied?.modulo)),
    [report, applied]
  );

  const periodoEfectivoLabel = useMemo(() => {
    if (!report) return null;
    return `${formatFechaHora(report.fechaDesde)} – ${formatFechaHora(report.fechaHasta)}`;
  }, [report]);

  const filtrosActivosLabel = useMemo(() => {
    if (!applied) return null;
    const partes: string[] = [];
    if (applied.modulo) partes.push(labelModuloAuditoria(applied.modulo));
    if (applied.actor) partes.push(applied.actor.email);
    if (applied.texto) partes.push(`"${applied.texto}"`);
    return partes.length ? partes.join(' · ') : 'Sin filtros adicionales';
  }, [applied]);

  const handleExportPdf = async () => {
    if (!report || !applied || exporting) return;
    setExporting(true);
    try {
      const filtros = [{ label: 'Período efectivo', value: periodoEfectivoLabel ?? '' }];
      if (applied.modulo) filtros.push({ label: 'Qué', value: labelModuloAuditoria(applied.modulo) });
      if (applied.actor) filtros.push({ label: 'Actor', value: applied.actor.email });
      if (applied.texto) filtros.push({ label: 'Texto en el detalle', value: applied.texto });

      const html = wrapReportDocument({
        eyebrow: 'HOYDONDE · ADMINISTRACIÓN',
        title: 'Auditoría',
        periodoLabel: `Período: ${periodoEfectivoLabel}`,
        filtros,
        bodyHtml: buildSecurityAuditSectionHtml(auditorias),
        disclaimer:
          'Esta auditoría registra quién hizo cada operación de administración (roles, acciones, usuarios y altas de cuentas), del ciclo de vida de eventos, de asignación de Controles y de copias de seguridad. No registra movimientos de dinero.',
      });

      const result = await generateAndShareReportPdf(html, 'Auditoría', 'horizontal');
      if (!result.shared) {
        Alert.alert('PDF generado', `No se pudo abrir el selector para compartir en este dispositivo. El archivo quedó guardado en:\n${result.uri}`);
      }
    } catch {
      Alert.alert('No se pudo generar el PDF', 'Intentá de nuevo en unos segundos.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <EditorialHeader eyebrow="ADMINISTRACIÓN" title="Auditoría" subtitle="Quién hizo qué y cuándo: seguridad, eventos y copias." showBack onRefresh={applied ? handleRefresh : undefined} />

      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionDivider index="01" label="Filtros" />
        <Surface style={styles.card}>
          <Text style={styles.fieldLabel}>Período</Text>
          <ChipSelectRow options={PERIODOS} selected={periodoDraft} onSelect={setPeriodoDraft} allLabel="30 días" />
          {periodoDraft === 'fechas' ? (
            <View style={[styles.dateRow, styles.fieldLabelSpaced]}>
              <View style={styles.dateField}>
                <SegmentedDateField label="Desde" value={fechaDesdeDraft} onChange={setFechaDesdeDraft} testIDPrefix="auditoria-fecha-desde" />
              </View>
              <View style={styles.dateField}>
                <SegmentedDateField label="Hasta" value={fechaHastaDraft} onChange={setFechaHastaDraft} testIDPrefix="auditoria-fecha-hasta" />
              </View>
            </View>
          ) : null}
          {filterError ? (
            <Text style={styles.errorText} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {filterError}
            </Text>
          ) : null}

          <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>Qué</Text>
          <ChipSelectRow options={REPORT_MODULOS_AUDITORIA} selected={moduloDraft} onSelect={setModuloDraft} allLabel="Todo" />

          {puedeListarUsuarios ? (
            <>
              <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>Quién</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Elegir actor"
                onPress={() => setActorPickerVisible(true)}
                style={({ pressed }) => [styles.picker, pressed && styles.pickerPressed]}
              >
                <MaterialIcons name="person" size={18} color={colors.ink} />
                <Text style={styles.pickerText} numberOfLines={1}>
                  {selectedActor ? selectedActor.email : 'Cualquiera'}
                </Text>
                {selectedActor ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Quitar actor seleccionado" hitSlop={10} onPress={() => setSelectedActor(undefined)}>
                    <MaterialIcons name="close" size={18} color={colors.inkSoft} />
                  </Pressable>
                ) : (
                  <MaterialIcons name="chevron-right" size={18} color={colors.inkSoft} />
                )}
              </Pressable>
            </>
          ) : null}

          <View style={styles.fieldLabelSpaced}>
            <FormInput label="Buscar en el detalle" value={textoDraft} onChangeText={setTextoDraft} placeholder="Ej: nombre de un evento o de un rol" />
          </View>

          <View style={styles.footerButtons}>
            <View style={styles.footerButton}>
              <ActionButton label="Limpiar" variant="secondary" onPress={handleClear} />
            </View>
            <View style={styles.footerButton}>
              <ActionButton label="Aplicar filtros" onPress={handleApply} />
            </View>
          </View>
        </Surface>

        {applied ? (
          <View style={styles.appliedBanner}>
            <MaterialIcons name="filter-alt" size={14} color={colors.inkSoft} />
            <Text style={styles.appliedText} numberOfLines={2}>
              {filtrosActivosLabel}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <AsyncStateView variant="loading" message="Generando auditoría" />
        ) : error ? (
          <AsyncStateView variant="error" message={error} onRetry={handleRefresh} />
        ) : !report || !applied ? (
          <AsyncStateView variant="empty" icon="fact-check" message="Aplicá filtros para generar la auditoría." hint="Sin fechas, se muestran los últimos 30 días." />
        ) : (
          <>
            <SectionDivider index="02" label={`Auditorías (${auditorias.length})`} />
            <Text style={styles.periodoEfectivo}>Período efectivo: {periodoEfectivoLabel}</Text>
            {auditorias.length === 0 ? (
              <AsyncStateView variant="empty" icon="fact-check" message="Ninguna auditoría coincide con los filtros aplicados." />
            ) : (
              auditorias.map((item, index) => (
                <Surface key={`${item.timestamp}-${index}`} style={styles.auditCard}>
                  <View style={styles.auditHeader}>
                    <Text style={styles.auditOperacion}>{labelOperacionAuditoria(item.operacion)}</Text>
                    <Text style={styles.auditFecha}>{formatFechaHora(item.timestamp)}</Text>
                  </View>
                  <Text style={styles.auditCodigo}>{item.operacion}</Text>
                  <Text style={styles.auditMeta}>Actor: {labelActorAuditoria(item)}</Text>
                  <Text style={styles.auditMeta}>
                    Objetivo: {labelTargetTipoAuditoria(item.targetTipo)} · {item.targetId}
                  </Text>
                  {item.detalle ? <Text style={styles.auditDetalle}>{item.detalle}</Text> : null}
                </Surface>
              ))
            )}

            <View style={styles.exportRow}>
              <ActionButton label="Generar y compartir PDF" onPress={handleExportPdf} loading={exporting} disabled={exporting} />
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={actorPickerVisible} animationType="slide" transparent onRequestClose={() => setActorPickerVisible(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setActorPickerVisible(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Elegí un actor</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setActorPickerVisible(false)} hitSlop={10}>
                <MaterialIcons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>
            <ScrollView style={styles.sheetList}>
              <Pressable
                style={styles.sheetRow}
                onPress={() => {
                  setSelectedActor(undefined);
                  setActorPickerVisible(false);
                }}
              >
                <Text style={styles.sheetRowText}>Cualquier actor</Text>
              </Pressable>
              <Pressable
                style={styles.sheetRow}
                onPress={() => {
                  setSelectedActor(ACTOR_SISTEMA);
                  setActorPickerVisible(false);
                }}
              >
                <Text style={styles.sheetRowText}>Sistema (automático)</Text>
                <Text style={styles.sheetRowMeta}>Copias automáticas y su retención</Text>
              </Pressable>
              {usuariosLoading ? (
                <Text style={styles.sheetHint}>Cargando usuarios…</Text>
              ) : usuarios.length === 0 ? (
                <Text style={styles.sheetHint}>No hay usuarios registrados.</Text>
              ) : (
                usuarios.map((usuario) => (
                  <Pressable
                    key={usuario.usuarioId}
                    style={styles.sheetRow}
                    onPress={() => {
                      setSelectedActor(usuario);
                      setActorPickerVisible(false);
                    }}
                  >
                    <Text style={styles.sheetRowText} numberOfLines={1}>
                      {usuario.email}
                    </Text>
                    <Text style={styles.sheetRowMeta}>{usuario.rolesActivos.join(', ') || 'Sin roles activos'}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  auditCodigo: { fontFamily: fonts.regular, color: colors.inkSoft, fontSize: 11, marginBottom: 2 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  card: { marginBottom: spacing.md },
  dateRow: { flexDirection: 'row', gap: spacing.md },
  dateField: { flex: 1 },
  errorText: { fontFamily: fonts.medium, color: colors.error, fontSize: 13, marginTop: spacing.sm },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: spacing.xs, color: colors.inkSoft },
  fieldLabelSpaced: { marginTop: spacing.md },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: borderWidth.thin,
    borderColor: colors.ink,
    borderRadius: radii.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  pickerPressed: { backgroundColor: colors.sand },
  pickerText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  footerButtons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  footerButton: { flex: 1 },
  appliedBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  appliedText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft },
  periodoEfectivo: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkSoft, marginBottom: spacing.md },
  auditCard: { marginBottom: spacing.sm, paddingVertical: spacing.sm },
  auditHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  auditOperacion: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink, flexShrink: 1 },
  auditFecha: { fontFamily: fonts.regular, fontSize: 11, color: colors.inkSoft },
  auditMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  auditDetalle: { fontFamily: fonts.regular, fontSize: 12, color: colors.ink, marginTop: spacing.xs, fontStyle: 'italic' },
  exportRow: { marginTop: spacing.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 21, 18, 0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.paper,
    borderTopWidth: borderWidth.thick,
    borderColor: colors.ink,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    maxHeight: '75%',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  sheetTitle: { fontFamily: fonts.black, fontSize: 20, color: colors.ink },
  sheetList: { maxHeight: 360 },
  sheetRow: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.sand },
  sheetRowText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  sheetRowMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  sheetHint: { fontFamily: fonts.regular, fontSize: 13, color: colors.inkSoft, paddingVertical: spacing.md },
});

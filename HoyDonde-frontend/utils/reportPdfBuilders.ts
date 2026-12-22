import { escapeHtml } from './reportPdf';
import { formatFechaHoraCorta, formatNumero, formatPrecio } from './format';
import { labelActorAuditoria, labelOperacionAuditoria, labelTargetTipoAuditoria, REPORT_CATEGORIAS } from '@/constants/reportFilterOptions';
import type {
  ReporteEventoDetalle,
  ReporteAdminEventoDetalle,
  ReporteResumen,
  ReporteDestacados,
  SecurityAuditReporteItem,
} from '@/services/reportService';

/**
 * Cuerpos de tabla específicos de cada reporte, reutilizados por el reporte del Organizador y el
 * reporte global del Administrador (mismo shape de ReporteResumen/ReporteEventoDetalle) — separado
 * de utils/reportPdf.ts (que es genérico: escape/cáscara HTML/generación) para no acoplar ese
 * archivo a los tipos de dominio del módulo de reportes.
 */

const PORC = (n: number) => `${n.toFixed(1)}%`;
const labelCategoria = (c: string) => REPORT_CATEGORIAS.find((o) => o.value === c)?.label ?? c;
/** Anchos fijos por columna: la tabla nunca se pasa del ancho de la hoja, el texto largo baja de renglón. */
const colgroup = (anchos: number[]) => `<colgroup>${anchos.map((a) => `<col style="width:${a}%" />`).join('')}</colgroup>`;

export function buildResumenTableHtml(resumen: ReporteResumen): string {
  return `
  <div class="section-title">Resumen</div>
  <table>
    <tbody>
      <tr><th>Eventos</th><td>${formatNumero(resumen.cantidadEventos)}</td><th>Capacidad inicial</th><td>${formatNumero(resumen.capacidadInicial)}</td></tr>
      <tr><th>Entradas emitidas</th><td>${formatNumero(resumen.entradasEmitidas)}</td><th>Stock disponible</th><td>${formatNumero(resumen.stockDisponible)}</td></tr>
      <tr><th>Entradas usadas</th><td>${formatNumero(resumen.entradasUsadas)}</td><th>Entradas pendientes</th><td>${formatNumero(resumen.entradasPendientes)}</td></tr>
      <tr><th>Entradas anuladas</th><td>${formatNumero(resumen.entradasAnuladas)}</td><th>Importe emitido</th><td>${escapeHtml(formatPrecio(resumen.importeEmitido))}</td></tr>
      <tr><th>% Ocupación</th><td>${PORC(resumen.porcentajeOcupacion)}</td><th>% Asistencia</th><td>${PORC(resumen.porcentajeAsistencia)}</td></tr>
      <tr><th>% Utilización</th><td>${PORC(resumen.porcentajeUtilizacion)}</td><td></td><td></td></tr>
      <tr><th>Entradas no utilizadas (finalizados)</th><td>${formatNumero(resumen.entradasNoUtilizadasFinalizados)}</td><th>% no utilización (finalizados)</th><td>${PORC(resumen.porcentajeNoUtilizacionFinalizados)}</td></tr>
    </tbody>
  </table>`;
}

export function buildDestacadosSectionHtml(destacados: ReporteDestacados): string {
  const items: string[] = [];
  if (destacados.eventoMayorOcupacion) {
    items.push(`<li>Mayor ocupación: <strong>${escapeHtml(destacados.eventoMayorOcupacion.nombre)}</strong> (${PORC(destacados.eventoMayorOcupacion.porcentaje)})</li>`);
  }
  if (destacados.eventoMayorAsistencia) {
    items.push(`<li>Mayor asistencia: <strong>${escapeHtml(destacados.eventoMayorAsistencia.nombre)}</strong> (${PORC(destacados.eventoMayorAsistencia.porcentaje)})</li>`);
  }
  if (destacados.eventoMayorImporte) {
    items.push(`<li>Mayor importe emitido: <strong>${escapeHtml(destacados.eventoMayorImporte.nombre)}</strong> (${escapeHtml(formatPrecio(destacados.eventoMayorImporte.importeEmitido))})</li>`);
  }

  if (items.length === 0 && destacados.top5PorImporte.length === 0) return '';

  const top5Rows = destacados.top5PorImporte
    .map((e) => `<tr><td>${escapeHtml(e.nombre)}</td><td class="num">${escapeHtml(formatPrecio(e.importeEmitido))}</td><td class="num">${formatNumero(e.entradasEmitidas)}</td></tr>`)
    .join('');

  return `
  <div class="section-title">Destacados</div>
  ${items.length > 0 ? `<ul>${items.join('')}</ul>` : ''}
  ${
    destacados.top5PorImporte.length > 0
      ? `<table><thead><tr><th>Top 5 por importe emitido</th><th class="num">Importe emitido</th><th class="num">Entradas</th></tr></thead><tbody>${top5Rows}</tbody></table>`
      : ''
  }`;
}

export function buildEventosSectionHtml(
  eventos: (ReporteEventoDetalle | ReporteAdminEventoDetalle)[],
  opts?: { organizadorNombrePorPersonaId?: Record<string, string> }
): string {
  if (eventos.length === 0) {
    return '<div class="section-title">Eventos</div><p class="empty">Ningún evento coincide con los filtros aplicados.</p>';
  }

  const showOrganizador = eventos.some((e) => 'organizadorPersonaId' in e);

  const filas = eventos
    .map((e) => {
      const organizadorCell = showOrganizador
        ? `<td>${escapeHtml(
            opts?.organizadorNombrePorPersonaId?.[(e as ReporteAdminEventoDetalle).organizadorPersonaId] ??
              (e as ReporteAdminEventoDetalle).organizadorPersonaId
          )}</td>`
        : '';
      return `<tr>
        <td>${escapeHtml(e.nombre)}</td>
        ${organizadorCell}
        <td>${escapeHtml(labelCategoria(e.categoria))}</td>
        <td>${escapeHtml(e.estado)}</td>
        <td>${escapeHtml(formatFechaHoraCorta(e.fechaInicio))}</td>
        <td class="num">${formatNumero(e.entradasEmitidas)}</td>
        <td class="num">${formatNumero(e.entradasUsadas)}</td>
        <td class="num">${formatNumero(e.entradasPendientes)}</td>
        <td class="num">${PORC(e.porcentajeOcupacion)}</td>
        <td class="num">${PORC(e.porcentajeAsistencia)}</td>
        <td class="num">${escapeHtml(formatPrecio(e.importeEmitido))}</td>
        <td class="num">${e.entradasNoUtilizadas !== null ? `${formatNumero(e.entradasNoUtilizadas)}<br/><span class="muted">${PORC(e.porcentajeNoUtilizacion ?? 0)}</span>` : '—'}</td>
      </tr>`;
    })
    .join('');

  const organizadorHeader = showOrganizador ? '<th>Organizador</th>' : '';

  // Una sola tabla agrupada por evento (antes, una tabla por evento): con muchos eventos ocupa
  // mucho menos y las columnas quedan alineadas entre sí.
  const gruposTipos = eventos
    .filter((e) => e.tiposDeEntrada.length > 0)
    .map(
      (e) => `
      <tbody class="bloque"><tr class="grupo"><th colspan="7">${escapeHtml(e.nombre)}</th></tr>
      ${e.tiposDeEntrada
        .map(
          (t) => `<tr>
        <td>${escapeHtml(t.nombre)}</td>
        <td class="num">${formatNumero(t.capacidadInicial)}</td>
        <td class="num">${formatNumero(t.stockDisponible)}</td>
        <td class="num">${formatNumero(t.entradasEmitidas)}</td>
        <td class="num">${formatNumero(t.entradasUsadas)}</td>
        <td class="num">${formatNumero(t.entradasPendientes)}</td>
        <td class="num">${escapeHtml(formatPrecio(t.importeEmitido))}</td>
      </tr>`
        )
        .join('')}</tbody>`
    )
    .join('');
  const tiposDeEntradaSeccion = gruposTipos
    ? `
  <div class="section-title">Detalle por tipo de entrada</div>
  <table class="fija denso">
    ${colgroup([34, 11, 11, 11, 11, 11, 11])}
    <thead>
      <tr><th>Tipo</th><th class="num">Capacidad</th><th class="num">Stock</th><th class="num">Emitidas</th><th class="num">Usadas</th><th class="num">Pendientes</th><th class="num">Importe emitido</th></tr>
    </thead>
    ${gruposTipos}
  </table>`
    : '';

  const anchos = showOrganizador
    ? [18, 15, 7, 7, 10, 6, 6, 7, 5, 5, 8, 6]
    : [28, 8, 8, 11, 7, 7, 7, 5, 5, 8, 6];

  return `
  <div class="section-title">Eventos</div>
  <table class="fija denso filas">
    ${colgroup(anchos)}
    <thead>
      <tr>
        <th>Evento</th>
        ${organizadorHeader}
        <th>Categoría</th>
        <th>Estado</th>
        <th>Inicio</th>
        <th class="num">Emitidas</th>
        <th class="num">Usadas</th>
        <th class="num">Pendientes</th>
        <th class="num">% Ocup.</th>
        <th class="num">% Asist.</th>
        <th class="num">Importe emitido</th>
        <th class="num" style="white-space:normal">No utiliz. (fin.)</th>
      </tr>
    </thead>
    <tbody>${filas}</tbody>
  </table>
  ${tiposDeEntradaSeccion}`;
}

export function buildSecurityAuditSectionHtml(auditorias: SecurityAuditReporteItem[]): string {
  if (auditorias.length === 0) {
    return '<div class="section-title">Auditorías</div><p class="empty">Ninguna auditoría coincide con los filtros aplicados.</p>';
  }

  const filas = auditorias
    .map(
      (a) => `<tr>
        <td>${escapeHtml(formatFechaHoraCorta(a.timestamp))}</td>
        <td>${escapeHtml(labelOperacionAuditoria(a.operacion))}<br/><span class="muted">${escapeHtml(a.operacion)}</span></td>
        <td>${escapeHtml(labelActorAuditoria(a))}</td>
        <td>${escapeHtml(labelTargetTipoAuditoria(a.targetTipo))}<br/><span class="muted">${escapeHtml(a.targetId)}</span></td>
        <td>${escapeHtml(a.detalle.replace(/;(?=\S)/g, '; ').replace(/\|/g, ' | '))}</td>
      </tr>`
    )
    .join('');

  return `
  <div class="section-title">Auditorías (${auditorias.length})</div>
  <table class="fija denso filas">
    ${colgroup([10, 18, 22, 23, 27])}
    <thead>
      <tr><th>Fecha</th><th>Operación</th><th>Actor</th><th>Objetivo</th><th>Detalle</th></tr>
    </thead>
    <tbody>${filas}</tbody>
  </table>`;
}

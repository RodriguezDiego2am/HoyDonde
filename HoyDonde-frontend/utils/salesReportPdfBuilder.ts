import { escapeHtml } from './reportPdf';
import { formatImporteCompacto, formatNumero, formatPrecio } from './format';
import { REPORT_CATEGORIAS } from '@/constants/reportFilterOptions';
import type { VentasReporteResponse } from '@/services/reportService';

/**
 * Cuerpo HTML del PDF de ventas simuladas (docs/api-mvp-plan.md §11, Parte 7): lectura rápida,
 * gráfico temporal y Top 5 en HTML/CSS puro (barras con `width`/`height` en porcentaje, sin
 * canvas ni JavaScript), desglose por categoría/tipo de entrada. Reutiliza escapeHtml de
 * utils/reportPdf.ts; el disclaimer de pagos simulados lo agrega wrapReportDocument.
 */

const PORC = (n: number) => `${n.toFixed(1)}%`;

function buildResumenTableHtml(resumen: VentasReporteResponse['resumen']): string {
  return `
  <div class="section-title">Lectura rápida</div>
  <table>
    <tbody>
      <tr><th>Importe emitido</th><td>${escapeHtml(formatPrecio(resumen.importeEmitido))}</td><th>Compras</th><td>${formatNumero(resumen.cantidadCompras)}</td></tr>
      <tr><th>Entradas</th><td>${formatNumero(resumen.entradasEmitidas)}</td><th>Compra promedio</th><td>${escapeHtml(formatPrecio(resumen.importePromedioPorCompra))}</td></tr>
      <tr><th>Precio promedio</th><td>${escapeHtml(formatPrecio(resumen.precioPromedioEntrada))}</td><th>Clientes únicos</th><td>${formatNumero(resumen.clientesUnicos)}</td></tr>
      <tr><th>Evento destacado</th><td colspan="3">${resumen.eventoConMayorImporte ? escapeHtml(resumen.eventoConMayorImporte.eventoNombre) : '—'}</td></tr>
    </tbody>
  </table>`;
}

function buildSerieTemporalHtml(serie: VentasReporteResponse['serieTemporal']): string {
  if (serie.length === 0) {
    return '<div class="section-title">Evolución temporal</div><p class="empty">Sin datos para el período elegido.</p>';
  }

  const maxImporte = Math.max(0, ...serie.map((b) => b.importeEmitido));
  const columnas = serie
    .map((b) => {
      const alturaPorcentaje = b.importeEmitido <= 0 ? 0 : Math.max(4, (b.importeEmitido / maxImporte) * 100);
      return `<div class="chart-col">
        <div class="chart-value">${b.importeEmitido > 0 ? formatImporteCompacto(b.importeEmitido) : '—'}</div>
        <div class="chart-track">${alturaPorcentaje > 0 ? `<div class="chart-bar-v" style="height:${alturaPorcentaje}%;"></div>` : ''}</div>
        <div class="chart-label">${escapeHtml(b.etiqueta)}</div>
      </div>`;
    })
    .join('');

  return `
  <div class="section-title">Evolución temporal</div>
  <p class="chart-hint">Importe emitido en pesos por período (k = miles, M = millones).</p>
  <div class="chart-row">${columnas}</div>`;
}

function buildTopEventosHtml(top: VentasReporteResponse['topEventos']): string {
  if (top.length === 0) {
    return '<div class="section-title">Top eventos por importe emitido</div><p class="empty">Sin eventos con ventas en el período elegido.</p>';
  }

  const maxImporte = Math.max(0, ...top.map((e) => e.importeEmitido));
  const filas = top
    .map((e) => {
      const anchoPorcentaje = maxImporte <= 0 ? 4 : Math.max(4, (e.importeEmitido / maxImporte) * 100);
      return `<div class="hbar-row">
        <div class="hbar-label">${escapeHtml(e.eventoNombre)}</div>
        <div class="hbar-track"><div class="hbar-fill" style="width:${anchoPorcentaje}%;"></div></div>
        <div class="hbar-value">${escapeHtml(formatPrecio(e.importeEmitido))} · ${formatNumero(e.entradasEmitidas)} ${e.entradasEmitidas === 1 ? 'entrada' : 'entradas'}</div>
      </div>`;
    })
    .join('');

  return `<div class="section-title">Top eventos por importe emitido</div>${filas}`;
}

function buildPorCategoriaHtml(porCategoria: VentasReporteResponse['porCategoria']): string {
  if (porCategoria.length === 0) {
    return '<div class="section-title">Por categoría</div><p class="empty">Sin datos para el período elegido.</p>';
  }
  const filas = porCategoria
    .map((c) => `<tr><td>${escapeHtml(REPORT_CATEGORIAS.find((o) => o.value === c.categoria)?.label ?? c.categoria)}</td><td class="num">${formatNumero(c.cantidadCompras)}</td><td class="num">${formatNumero(c.entradasEmitidas)}</td><td class="num">${escapeHtml(formatPrecio(c.importeEmitido))}</td><td class="num">${PORC(c.porcentajeDelImporteTotal)}</td></tr>`)
    .join('');
  return `
  <div class="section-title">Por categoría</div>
  <table>
    <thead><tr><th>Categoría</th><th class="num">Compras</th><th class="num">Entradas</th><th class="num">Importe emitido</th><th class="num">% del total</th></tr></thead>
    <tbody>${filas}</tbody>
  </table>`;
}

function displayPurchaseStatus(status: string): string {
  return ({ LegacySimulated: 'Compra simulada histórica', Confirmed: 'Pago real confirmado', PendingPayment: 'Pendiente de pago', VerificationException: 'Verificación pendiente', PaymentNotApproved: 'Pago no aprobado', Expired: 'Reserva vencida', RefundRequired: 'Devolución requerida', RefundInProgress: 'Devolución en proceso', RefundPending: 'Devolución pendiente', RefundFailed: 'Devolución fallida', RefundCompleted: 'Devolución completada' } as Record<string, string>)[status] ?? status;
}
function buildPorEstadoCompraHtml(rows: NonNullable<VentasReporteResponse['porEstadoCompra']>): string {
  if (rows.length === 0) return '';
  return `<div class="section-title">Estados de compra</div><table><thead><tr><th>Estado</th><th class="num">Compras</th><th class="num">Importe iniciado</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(displayPurchaseStatus(row.estadoCompra))}</td><td class="num">${formatNumero(row.cantidadCompras)}</td><td class="num">${escapeHtml(formatPrecio(row.importeIniciado))}</td></tr>`).join('')}</tbody></table>`;
}

function buildPorTipoEntradaHtml(porTipo: VentasReporteResponse['porTipoEntrada']): string {
  if (porTipo.length === 0) return '';
  const filas = porTipo
    .map((t) => `<tr><td>${escapeHtml(t.ticketTypeNombre)}</td><td class="num">${formatNumero(t.cantidadComprasDistintas)}</td><td class="num">${formatNumero(t.entradasEmitidas)}</td><td class="num">${escapeHtml(formatPrecio(t.importeEmitido))}</td><td class="num">${PORC(t.porcentajeDelImporteTotal)}</td></tr>`)
    .join('');
  return `
  <div class="section-title">Por tipo de entrada</div>
  <table>
    <thead><tr><th>Tipo</th><th class="num">Compras</th><th class="num">Entradas</th><th class="num">Importe emitido</th><th class="num">% del total</th></tr></thead>
    <tbody>${filas}</tbody>
  </table>`;
}

const CHART_CSS = `
  .chart-row { display: flex; align-items: flex-end; gap: 2px; margin-bottom: 20px; break-inside: avoid; page-break-inside: avoid; }
  .chart-col { display: flex; flex-direction: column; align-items: center; flex: 1 1 0; min-width: 0; }
  .chart-hint { font-size: 9px; color: #6B6357; margin: 0 0 8px; }
  .chart-value { font-size: 7px; color: #6B6357; margin-bottom: 2px; text-align: center; white-space: nowrap; }
  .chart-track { height: 110px; width: 70%; max-width: 32px; display: flex; align-items: flex-end; border-bottom: 1px solid #171512; }
  .chart-bar-v { width: 100%; background: #F04E3E; border: 1px solid #171512; border-bottom: none; }
  .chart-label { font-size: 7px; font-weight: bold; margin-top: 4px; text-align: center; }
  .hbar-row { margin-bottom: 7px; break-inside: avoid; page-break-inside: avoid; }
  .hbar-label { font-size: 11px; font-weight: bold; margin-bottom: 3px; }
  .hbar-track { height: 10px; border: 1px solid #171512; background: #F3EBDD; }
  .hbar-fill { height: 100%; background: #F04E3E; }
  .hbar-value { font-size: 10px; color: #6B6357; margin-top: 2px; }
`;

export function buildVentasBodyHtml(report: VentasReporteResponse): string {
  return `<style>${CHART_CSS}</style>
    ${buildResumenTableHtml(report.resumen)}
    ${buildSerieTemporalHtml(report.serieTemporal)}
    ${buildTopEventosHtml(report.topEventos)}
    ${buildPorCategoriaHtml(report.porCategoria)}
    ${buildPorEstadoCompraHtml(report.porEstadoCompra ?? [])}
    ${buildPorTipoEntradaHtml(report.porTipoEntrada)}`;
}

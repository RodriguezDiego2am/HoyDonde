/**
 * Formato de fechas y precios para Argentina. Solo formatea para mostrar: nunca
 * transforma el valor real enviado/recibido de la API (ISO 8601 UTC / decimal).
 */

const LOCALE = 'es-AR';

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
});

const currencyFormatter = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatFecha(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateFormatter.format(date).replace('.', '').toUpperCase();
}

export function formatHora(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return timeFormatter.format(date);
}

export function formatFechaHora(iso: string): string {
  const fecha = formatFecha(iso);
  const hora = formatHora(iso);
  return hora ? `${fecha} · ${hora}` : fecha;
}

export function formatPrecio(value: number): string {
  return currencyFormatter.format(value);
}

/** Entero con separador de miles (12.825). */
export function formatNumero(n: number): string {
  return n.toLocaleString('es-AR');
}

/** Fecha y hora local en una sola línea (DD/MM/AAAA HH:MM), para columnas angostas de los PDF. */
export function formatFechaHoraCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Importe abreviado para gráficos con muchas columnas: 12,5M / 350k / 900. */
export function formatImporteCompacto(n: number): string {
  const corto = (valor: number, sufijo: string) => {
    const redondeado = valor >= 100 ? Math.round(valor) : Math.round(valor * 10) / 10;
    return `${String(redondeado).replace('.', ',')}${sufijo}`;
  };
  if (n >= 999_500) return corto(n / 1_000_000, 'M');
  if (n >= 1_000) return corto(n / 1_000, 'k');
  return String(Math.round(n));
}

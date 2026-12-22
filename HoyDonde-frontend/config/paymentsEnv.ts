/**
 * Mercado Pago queda fuera del alcance de esta entrega: por defecto la compra es simulada
 * (POST /tickets/buy, sin cobro). El checkout real (POST /purchases) solo se usa si se define
 * EXPO_PUBLIC_MERCADO_PAGO_ENABLED=true, y además requiere MercadoPago:Enabled en la API.
 */
export function mercadoPagoHabilitado(): boolean {
  return process.env.EXPO_PUBLIC_MERCADO_PAGO_ENABLED === 'true';
}

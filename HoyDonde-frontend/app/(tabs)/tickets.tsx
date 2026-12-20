import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { SearchField } from '@/components/admin/SearchField';
import { ChipOption, ChipSelectRow } from '@/components/reports/ChipSelectRow';
import { ActionButton } from '@/components/ui/ActionButton';
import { StampTone, StatusStamp } from '@/components/ui/StatusStamp';
import { TicketCard } from '@/components/ui/TicketCard';
import { TicketQRModal } from '@/components/ui/TicketQRModal';
import { colors, fonts, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError, TicketResponse, ticketService } from '@/services/APIService';
import { formatFechaHora, formatPrecio } from '@/utils/format';
import { EntradaFiltroEstado, filtrarEntradas } from '@/utils/listFilters';

const ESTADO_OPCIONES: ChipOption<EntradaFiltroEstado>[] = [
  { value: 'utilizable', label: 'Utilizables' },
  { value: 'usado', label: 'Usadas' },
  { value: 'finalizado', label: 'Evento finalizado' },
  { value: 'cancelado', label: 'Evento cancelado' },
  { value: 'anulado', label: 'Anuladas' },
];

/** Estado visual del ticket: siempre con texto explícito además del color, nunca solo tono. */
function ticketDisplay(ticket: TicketResponse): { label: string; tone: StampTone } {
  if (ticket.utilizable) return { label: 'Utilizable', tone: 'success' };

  switch (ticket.motivoNoUtilizable) {
    case 'Usado':
      return { label: 'Usado', tone: 'ink' };
    case 'Anulado':
      return { label: 'Anulado', tone: 'error' };
    case 'EventoCancelado':
      return { label: 'Evento cancelado', tone: 'error' };
    case 'EventoFinalizado':
      return { label: 'Evento finalizado', tone: 'cobalt' };
    default:
      return { label: ticket.estado, tone: 'ink' };
  }
}

function fetchErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isUnauthorized) return 'Tu sesión expiró. Iniciá sesión de nuevo para ver tus entradas.';
    if (error.isForbidden) return 'Tu cuenta no tiene permiso para ver entradas.';
    return error.message || 'No se pudieron cargar tus entradas.';
  }
  return 'No se pudieron cargar tus entradas. Verificá tu conexión.';
}

export default function MisEntradasScreen() {
  const { user, initializing, hasAccion } = useAuth();

  const [tickets, setTickets] = useState<TicketResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrTicket, setQrTicket] = useState<TicketResponse | null>(null);
  const [texto, setTexto] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState<EntradaFiltroEstado | undefined>(undefined);

  // Filtro en memoria sobre las entradas ya cargadas: sobrevive al refresh y no consulta al servidor.
  const ticketsFiltrados = useMemo(
    () => filtrarEntradas(tickets, { texto, estado: estadoFiltro }),
    [tickets, texto, estadoFiltro]
  );
  const hayFiltro = texto.trim() !== '' || estadoFiltro !== undefined;
  const limpiarFiltros = () => {
    setTexto('');
    setEstadoFiltro(undefined);
  };

  const puedeVerEntradas = hasAccion('TICKET_VER_PROPIO');

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setLoading(true);
      try {
        const data = await ticketService.getMine();
        setTickets(data);
        setError(null);
      } catch (err) {
        setError(fetchErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (user && puedeVerEntradas) {
      load('initial');
    }
    // Solo se dispara cuando cambia la identidad/permiso efectivo del usuario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, puedeVerEntradas]);

  const onRefresh = () => {
    setRefreshing(true);
    load('refresh');
  };

  if (initializing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.tomato} />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>TU ARCHIVO</Text>
          <Text style={styles.title}>Mis entradas</Text>
        </View>
        <View style={styles.gateWrap}>
          <Text style={styles.gateText}>Iniciá sesión para ver las entradas que compraste.</Text>
          <View style={styles.gateButton}>
            <ActionButton
              label="Iniciar sesión"
              onPress={() => router.push({ pathname: '/login', params: { returnTo: '/(tabs)/tickets' } })}
            />
          </View>
        </View>
      </View>
    );
  }

  if (!puedeVerEntradas) {
    return (
      <View style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>TU ARCHIVO</Text>
          <Text style={styles.title}>Mis entradas</Text>
        </View>
        <View style={styles.gateWrap}>
          <Text style={styles.gateText}>Tu cuenta no tiene permiso para ver entradas.</Text>
        </View>
      </View>
    );
  }

  const renderItem = ({ item }: { item: TicketResponse }) => {
    const display = ticketDisplay(item);

    return (
      <TicketCard
        style={styles.card}
        stub={
          <>
            <MaterialIcons name="confirmation-number" size={20} color={colors.ink} />
            <Text style={styles.stubPrecio}>{formatPrecio(item.precioPagado)}</Text>
          </>
        }
      >
        <View style={styles.cardHeader}>
          <Text style={styles.eventName} numberOfLines={2}>
            {item.eventoNombre}
          </Text>
          <StatusStamp label={display.label} tone={display.tone} />
        </View>

        <Text style={styles.ticketType}>{item.ticketTypeNombre}</Text>
            {item.pagoSimulado ? <Text style={styles.legacyLabel}>COMPRA SIMULADA HISTÓRICA</Text> : null}

        <View style={styles.metaRow}>
          <MaterialIcons name="event" size={14} color={colors.inkSoft} />
          <Text style={styles.metaText}>{formatFechaHora(item.fechaInicio)}</Text>
        </View>
        <View style={styles.metaRow}>
          <MaterialIcons name="receipt-long" size={14} color={colors.inkSoft} />
          <Text style={styles.metaText}>Comprada el {formatFechaHora(item.fechaCompra)}</Text>
        </View>

        <View style={styles.qrButtonRow}>
          <ActionButton label="Ver QR" variant="secondary" onPress={() => setQrTicket(item)} />
        </View>
      </TicketCard>
    );
  };

  return (
    <View style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.eyebrow}>TU ARCHIVO</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Actualizar mis entradas"
            onPress={onRefresh}
            hitSlop={10}
            style={({ pressed }) => [styles.reloadButton, pressed && styles.reloadButtonPressed]}
          >
            <MaterialIcons name="refresh" size={18} color={colors.ink} />
          </Pressable>
        </View>
        <Text style={styles.title}>Mis entradas</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.tomato} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <View style={styles.gateButton}>
            <ActionButton label="Reintentar" variant="secondary" onPress={onRefresh} />
          </View>
        </View>
      ) : tickets.length === 0 ? (
        <View style={styles.gateWrap}>
          <MaterialIcons name="confirmation-number" size={36} color={colors.inkSoft} />
          <Text style={styles.gateText}>Todavía no compraste ninguna entrada.</Text>
        </View>
      ) : (
        <>
          <View style={styles.filters}>
            <SearchField value={texto} onChangeText={setTexto} placeholder="Buscar por evento o tipo de entrada" />
            <ChipSelectRow
              options={ESTADO_OPCIONES}
              selected={estadoFiltro}
              onSelect={setEstadoFiltro}
              allLabel="Todas"
            />
            <Text style={styles.filterCount}>
              {hayFiltro ? `${ticketsFiltrados.length} de ${tickets.length} entradas` : `${tickets.length} entradas`}
            </Text>
          </View>
          {ticketsFiltrados.length === 0 ? (
            <View style={styles.gateWrap}>
              <MaterialIcons name="filter-alt-off" size={36} color={colors.inkSoft} />
              <Text style={styles.gateText}>Ninguna entrada coincide con el filtro.</Text>
              <View style={styles.gateButton}>
                <ActionButton label="Limpiar filtros" variant="secondary" onPress={limpiarFiltros} />
              </View>
            </View>
          ) : (
            <FlatList
              testID="tickets-list"
              data={ticketsFiltrados}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              contentContainerStyle={styles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />}
            />
          )}
        </>
      )}

      {qrTicket ? (
        <TicketQRModal
          visible
          ticketId={qrTicket.id}
          eventId={qrTicket.eventoId}
          eventoNombre={qrTicket.eventoNombre}
          onClose={() => setQrTicket(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  center: {
    flex: 1,
    backgroundColor: colors.paper,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.md,
    borderBottomWidth: 3,
    borderBottomColor: colors.ink,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reloadButton: {
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reloadButtonPressed: {
    backgroundColor: colors.sand,
  },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.2,
    color: colors.inkSoft,
  },
  title: {
    fontFamily: fonts.black,
    fontSize: 32,
    color: colors.ink,
    marginTop: spacing.sm,
  },
  gateWrap: {
    flex: 1,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  gateText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.ink,
    textAlign: 'center',
  },
  gateButton: {
    marginTop: spacing.sm,
    alignSelf: 'stretch',
  },
  errorText: {
    fontFamily: fonts.medium,
    color: colors.error,
    textAlign: 'center',
  },
  filters: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  filterCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.inkSoft,
  },
  list: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    marginBottom: spacing.md,
  },
  stubPrecio: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.ink,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  eventName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink,
    flexShrink: 1,
  },
  legacyLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: colors.cobalt,
    marginTop: spacing.xs,
  },
  ticketType: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.tomato,
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.sm,
  },
  metaText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.inkSoft,
  },
  qrButtonRow: {
    marginTop: spacing.md,
    alignSelf: 'flex-start',
  },
});

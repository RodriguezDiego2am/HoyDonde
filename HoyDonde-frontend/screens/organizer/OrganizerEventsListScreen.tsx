import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Href } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { SearchField } from '@/components/admin/SearchField';
import { ChipSelectRow } from '@/components/reports/ChipSelectRow';
import { ActionButton } from '@/components/ui/ActionButton';
import { AsyncStateView } from '@/components/ui/AsyncStateView';
import { EditorialHeader } from '@/components/ui/EditorialHeader';
import { StatusStamp, eventEstadoTone } from '@/components/ui/StatusStamp';
import { TicketCard } from '@/components/ui/TicketCard';
import { ACCIONES } from '@/constants/acciones';
import { REPORT_CATEGORIAS, REPORT_ESTADOS } from '@/constants/reportFilterOptions';
import { colors, fonts, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError, EventResponse, eventService } from '@/services/APIService';
import { formatFechaHora } from '@/utils/format';
import { filtrarEventos } from '@/utils/listFilters';

function fetchErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isUnauthorized) return 'Tu sesión expiró. Iniciá sesión de nuevo.';
    if (error.isForbidden) return 'Tu cuenta no tiene permiso para ver tus eventos.';
    return error.message || 'No se pudieron cargar tus eventos.';
  }
  return 'No se pudieron cargar tus eventos. Verificá tu conexión.';
}

/** Panel del Organizador (API-MVP 1, GET /events/organizer/me): sus eventos, cualquier estado. */
export default function OrganizerEventsListScreen() {
  const { hasAccion } = useAuth();
  const puedeCrearEvento = hasAccion(ACCIONES.EVENTO_CREAR);
  const puedeVerReportes = hasAccion(ACCIONES.REPORTE_VER_PROPIO);
  const [events, setEvents] = useState<EventResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState<EventResponse['estado'] | undefined>(undefined);
  const [categoriaFiltro, setCategoriaFiltro] = useState<string | undefined>(undefined);

  // Filtro en memoria sobre GET /events/organizer/me (ya trae todos los eventos propios, cualquier estado).
  const eventosFiltrados = useMemo(
    () => filtrarEventos(events, { texto, estado: estadoFiltro, categoria: categoriaFiltro }),
    [events, texto, estadoFiltro, categoriaFiltro]
  );
  const hayFiltro = texto.trim() !== '' || estadoFiltro !== undefined || categoriaFiltro !== undefined;
  const limpiarFiltros = () => {
    setTexto('');
    setEstadoFiltro(undefined);
    setCategoriaFiltro(undefined);
  };

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    try {
      const data = await eventService.getMyEvents();
      setEvents(data);
      setError(null);
    } catch (err) {
      setError(fetchErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load('initial');
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load('refresh');
  };

  const openEvent = (id: string) => {
    router.push({ pathname: '/organizer/[id]', params: { id } } as unknown as Href);
  };

  const renderItem = ({ item }: { item: EventResponse }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ver detalle de ${item.nombre}`}
      onPress={() => openEvent(item.id)}
      style={({ pressed }) => pressed && styles.cardPressed}
    >
      <TicketCard
        style={styles.card}
        stub={
          <>
            <MaterialIcons name="event" size={20} color={colors.ink} />
            <Text style={styles.stubCategoria}>{item.categoria}</Text>
          </>
        }
      >
        <View style={styles.cardHeader}>
          <Text style={styles.eventName} numberOfLines={2}>
            {item.nombre}
          </Text>
          <StatusStamp label={item.estado} tone={eventEstadoTone(item.estado)} />
        </View>
        <View style={styles.metaRow}>
          <MaterialIcons name="place" size={14} color={colors.inkSoft} />
          <Text style={styles.metaText}>{item.ubicacion}</Text>
        </View>
        <View style={styles.metaRow}>
          <MaterialIcons name="event" size={14} color={colors.inkSoft} />
          <Text style={styles.metaText}>{formatFechaHora(item.fechaInicio)}</Text>
        </View>
      </TicketCard>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <EditorialHeader eyebrow="ORGANIZACIÓN" title="Mis eventos" onRefresh={onRefresh} showBack />

      {puedeCrearEvento || puedeVerReportes ? (
        <View style={styles.newButtonRow}>
          {puedeCrearEvento ? <ActionButton label="+ Crear evento" onPress={() => router.push('/organizer/new')} /> : null}
          {puedeVerReportes ? (
            <View style={puedeCrearEvento && styles.secondaryButtonSpacing}>
              <ActionButton label="Reportes" variant="secondary" onPress={() => router.push('/organizer/reports')} />
            </View>
          ) : null}
        </View>
      ) : null}

      {loading ? (
        <AsyncStateView variant="loading" message="Cargando" />
      ) : error ? (
        <AsyncStateView variant="error" message={error} onRetry={onRefresh} />
      ) : events.length === 0 ? (
        <AsyncStateView
          variant="empty"
          icon="event-note"
          message="Todavía no creaste ningún evento."
          hint='Usá "Crear evento" para empezar.'
        />
      ) : (
        <>
          <View style={styles.filters}>
            <SearchField value={texto} onChangeText={setTexto} placeholder="Buscar por nombre o ubicación" />
            <Text style={styles.filterLabel}>ESTADO</Text>
            <ChipSelectRow options={REPORT_ESTADOS} selected={estadoFiltro} onSelect={setEstadoFiltro} allLabel="Todos los estados" />
            <Text style={styles.filterLabel}>CATEGORÍA</Text>
            <ChipSelectRow options={REPORT_CATEGORIAS} selected={categoriaFiltro} onSelect={setCategoriaFiltro} allLabel="Todas las categorías" />
            <Text style={styles.filterCount}>
              {hayFiltro ? `${eventosFiltrados.length} de ${events.length} eventos` : `${events.length} eventos`}
            </Text>
          </View>
          {eventosFiltrados.length === 0 ? (
            <View style={styles.emptyFiltered}>
              <AsyncStateView variant="empty" icon="filter-alt-off" message="Ningún evento coincide con el filtro." />
              <ActionButton label="Limpiar filtros" variant="secondary" onPress={limpiarFiltros} />
            </View>
          ) : (
            <FlatList
              testID="organizer-events-list"
              data={eventosFiltrados}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              contentContainerStyle={styles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  newButtonRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  secondaryButtonSpacing: {
    marginLeft: spacing.sm,
  },
  filters: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  filterLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.inkSoft,
  },
  filterCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.inkSoft,
  },
  emptyFiltered: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  list: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    marginBottom: spacing.md,
  },
  cardPressed: {
    opacity: 0.85,
  },
  stubCategoria: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.5,
    color: colors.inkSoft,
    marginTop: spacing.xs,
    textAlign: 'center',
    textTransform: 'uppercase',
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
});

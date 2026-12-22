/**
 * Carga eventos y compras de ejemplo a través de la API, con las mismas reglas que la app.
 *
 *   node scripts/cargar-datos-ejemplo.mjs     (desde HoyDonde-frontend/, con la API corriendo)
 *
 * Escribe en la base que use esa API: con la configuración normal, la real. Pide la cuenta de un
 * Organizador y la de un Cliente por consola; no guarda ni muestra contraseñas. Se puede volver a
 * correr: saltea los eventos que ya existen y los que ya tienen ventas.
 *
 * Límites de la API: los eventos solo pueden ser futuros, todas las compras quedan con la fecha de
 * hoy y un evento no se puede borrar, solo cancelar.
 */
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const EVENTOS = [
  ['Festival de Música Electrónica de Buenos Aires', 'Musica', 'Costanera Norte'],
  ['Noche de Rock Nacional', 'Musica', 'Estadio Obras'],
  ['Encuentro de Jazz y Blues', 'Musica', 'Teatro Coliseo'],
  ['Gala de Tango y Milonga', 'Musica', 'La Boca'],
  ['Peña Folklórica de Verano', 'Musica', 'Parque Centenario'],
  ['Copa Universitaria de Fútbol 5', 'Deportes', 'Polideportivo Municipal'],
  ['Maratón Ciudad de Buenos Aires 10K', 'Deportes', 'Palermo'],
  ['Final del Torneo de Básquet Amateur', 'Deportes', 'Club Atlético del Sur'],
  ['Abierto de Tenis de Verano', 'Deportes', 'Lawn Tennis Club'],
  ['Exhibición de Patín Artístico', 'Deportes', 'Microestadio Norte'],
  ['Expo Tecnología e Innovación', 'Tecnologia', 'Centro Costa Salguero'],
  ['Jornada de Inteligencia Artificial', 'Tecnologia', 'Facultad de Ingeniería'],
  ['Encuentro de Desarrollo de Videojuegos', 'Tecnologia', 'Centro Cultural de la Ciencia'],
  ['Congreso de Ciberseguridad', 'Tecnologia', 'Hotel Panamericano'],
  ['Taller de Robótica para Principiantes', 'Tecnologia', 'Polo Científico'],
  ['Muestra de Arte Contemporáneo', 'Arte', 'Centro Cultural Recoleta'],
  ['Feria del Libro Independiente', 'Arte', 'La Rural'],
  ['Festival de Teatro Callejero', 'Arte', 'San Telmo'],
  ['Ciclo de Cine al Aire Libre', 'Arte', 'Parque de la Memoria'],
  ['Exposición de Fotografía Urbana', 'Arte', 'Usina del Arte'],
  ['Noche de Stand Up', 'Otros', 'Paseo La Plaza'],
  ['Feria Gastronómica de las Colectividades', 'Otros', 'Plaza de Mayo'],
  ['Encuentro de Autos Clásicos', 'Otros', 'Hipódromo de San Isidro'],
  ['Festival de Cerveza Artesanal', 'Otros', 'Parque Sarmiento'],
  ['Feria de Emprendedores', 'Otros', 'Barrancas de Belgrano'],
].map(([Nombre, Categoria, Ubicacion], i) => {
  const inicio = new Date();
  inicio.setDate(inicio.getDate() + 10 + i * 4);
  inicio.setHours(18 + (i % 4), 0, 0, 0);
  const precio = 5000 + (i % 6) * 2500;
  return {
    Nombre,
    Descripcion: 'Evento de ejemplo cargado para la demostración.',
    Categoria,
    Ubicacion,
    FechaInicio: inicio.toISOString(),
    FechaFin: new Date(inicio.getTime() + 4 * 3_600_000).toISOString(),
    TicketGroups: [
      { Nombre: 'General', Precio: precio, CantidadDisponible: 40 + (i % 5) * 10 },
      { Nombre: 'Platea preferencial', Precio: precio * 2, CantidadDisponible: 20 },
      ...(i % 3 === 0 ? [{ Nombre: 'VIP', Precio: precio * 4, CantidadDisponible: 10 }] : []),
    ],
  };
});

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // Sin .env: se informa abajo si falta la clave.
}
// La URL del .env es la del emulador (10.0.2.2), que no existe desde la PC.
const API = process.env.HOYDONDE_API_URL ?? 'http://localhost:5053/api';
const API_KEY = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const escribir = rl._writeToOutput?.bind(rl);
const lineas = rl[Symbol.asyncIterator]();
async function preguntar(texto, oculto = false) {
  process.stdout.write(texto);
  if (oculto && escribir) rl._writeToOutput = () => {};
  const { value, done } = await lineas.next();
  if (oculto && escribir) {
    rl._writeToOutput = escribir;
    process.stdout.write('\n');
  }
  if (done) throw new Error('Carga cancelada.');
  return oculto ? value : value.trim();
}

async function llamar(token, metodo, ruta, body) {
  const res = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${metodo} ${ruta}: ${res.status} ${data.message ?? ''}`);
  return data;
}

async function ingresar(rol, accion) {
  const email = await preguntar(`Email del ${rol}: `);
  const password = await preguntar(`Contraseña del ${rol} (no se ve al escribir): `, true);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`No se pudo ingresar como ${rol}: ${data.error?.message ?? res.status}`);
  const sesion = await llamar(data.idToken, 'POST', '/auth/sync', {});
  if (!sesion.acciones.includes(accion)) throw new Error(`Esa cuenta no tiene el permiso ${accion}: usá la de un ${rol}.`);
  return data.idToken;
}

async function main() {
  if (!API_KEY) throw new Error('Falta EXPO_PUBLIC_FIREBASE_API_KEY en HoyDonde-frontend/.env.');
  await fetch(`${API}/events`).catch(() => {
    throw new Error(`La API no responde en ${API}. Primero levantala con dotnet run.`);
  });

  console.log(`\nSe van a crear hasta ${EVENTOS.length} eventos de ejemplo, con ventas, en la base de esta API.`);
  console.log('Después no se pueden borrar desde la app, solo cancelar.');
  if ((await preguntar('Escribí SI para seguir: ')).toUpperCase() !== 'SI') throw new Error('Carga cancelada.');

  const organizador = await ingresar('Organizador', 'EVENTO_CREAR');
  const cliente = await ingresar('Cliente', 'TICKET_COMPRAR');

  const existentes = await llamar(organizador, 'GET', '/events/organizer/me');
  let compras = 0;
  for (const [i, datos] of EVENTOS.entries()) {
    let evento = existentes.find((e) => e.nombre === datos.Nombre);
    evento ??= await llamar(organizador, 'POST', '/events', datos);
    if (evento.estado === 'Borrador') {
      await llamar(organizador, 'POST', `/events/${evento.id}/publish`);
    } else if (evento.estado !== 'Publicado') {
      console.log(`${i + 1}/${EVENTOS.length} ${datos.Nombre}: ${evento.estado}, se saltea`);
      continue;
    }

    let nuevas = 0;
    for (const [k, tipo] of evento.ticketGroups.entries()) {
      const original = datos.TicketGroups.find((t) => t.Nombre === tipo.nombre);
      if (!original || tipo.cantidadDisponible !== original.CantidadDisponible) continue; // ya tiene ventas
      for (let n = 0; n < (k === 0 ? 1 + (i % 3) : 1); n++) {
        await llamar(cliente, 'POST', '/tickets/buy', {
          EventoId: evento.id,
          TicketTypeId: tipo.id,
          Cantidad: 1 + ((i * 3 + k * 2 + n) % 8),
        });
        nuevas++;
      }
    }
    compras += nuevas;
    console.log(`${i + 1}/${EVENTOS.length} ${datos.Nombre}: listo, ${nuevas} compras`);
  }
  console.log(`\nTerminado: ${compras} compras nuevas.`);
}

main()
  .catch((error) => {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());

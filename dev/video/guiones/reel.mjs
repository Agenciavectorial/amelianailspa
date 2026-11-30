// Reel para clientas (Instagram, TikTok, estados): la nueva página, cómo reservar, instalar la app y para qué sirve.
// Sin portada: arranca directo con la dirección. iPhone con paso a paso animado (toques visibles).
import * as A from '../acciones.mjs';

const escenas = [
  { id: 'r01', bloque: 'r1', capitulo: 'amelianailspa.com/reservar', texto: '¡Ya tenemos nueva página! Entra a amelianailspa punto com barra reservar.',
    accion: A.reel.direccion },
  { id: 'r02', bloque: 'r1', capitulo: 'Agenda en un minuto', texto: 'Ahí agendas en un minuto: eliges tu servicio, con quién, el día y la hora.',
    accion: A.reel.agendar },
  { id: 'r03', bloque: 'r1', capitulo: 'Cita confirmada', texto: 'Pones tu nombre y celular, ¡y listo!',
    accion: A.reel.datos },
  { id: 'r04', bloque: 'r2', capitulo: 'Instala la app', texto: 'Toca Instalar app. En Android se instala con un toque.',
    accion: A.reel.android },
  { id: 'r05', bloque: 'r2', capitulo: 'Tus citas a la mano', texto: 'Desde la app cambias o cancelas tu cita cuando quieras.',
    accion: A.reel.beneficios },
  { id: 'r06', bloque: 'r2', capitulo: 'Recordatorios', texto: 'Y te recordamos tu cita una hora antes.',
    accion: A.reel.avisos },
  { id: 'r07', bloque: 'r3', capitulo: '¿Tienes iPhone?', texto: '¿Tienes iPhone? En Safari toca Compartir, Agregar a inicio y Agregar. ¡Listo, te esperamos!',
    accion: A.reel.iphone, mantener: true },
];

export default {
  id: 'reel',
  pausa: 0.2,
  dur_inicio: 0,   // sin portada: arranca directo con la página
  dur_cierre: 1.6,
  titulo: 'Ya tenemos nueva página',
  subtitulo: 'Reserva e instala la app',
  para: 'Amelia Nail Spa',
  escenas,
  bloques: [{ id: 'r1', escenas: escenas.slice(0, 3) }, { id: 'r2', escenas: escenas.slice(3, 6) }, { id: 'r3', escenas: escenas.slice(6) }],
};

// Reel para clientas (Instagram, TikTok, estados): la nueva página, cómo reservar, instalar la app y para qué sirve.
// Sin portada: arranca directo con la dirección. iPhone con paso a paso animado (toques visibles).
import * as A from '../acciones.mjs';

const escenas = [
  { id: 'r01', bloque: 'r1', capitulo: 'amelianailspa.com/reservar', texto: '¡Ya tenemos nueva página! Entra a amelianailspa punto com barra reservar.',
    accion: A.reel.direccion },
  { id: 'r02', bloque: 'r1', capitulo: 'Agenda en un minuto', texto: 'Ahí agendas en un minuto: mira los combos y promociones, elige tu servicio, con quién, el día y la hora.',
    accion: A.reel.agendar },
  { id: 'r03', bloque: 'r1', capitulo: 'Cita confirmada', texto: 'Pones tu nombre y tu celular, y tu cita queda confirmada.',
    accion: A.reel.datos },
  { id: 'r04', bloque: 'r2', capitulo: 'Instala la app', texto: 'Ahora toca Instalar app. En Android se instala sola, con un toque.',
    accion: A.reel.android },
  { id: 'r05', bloque: 'r2', capitulo: 'Tus citas a la mano', texto: 'Con la app tienes tus citas a la mano: puedes cambiar el día o la hora, o cancelar, sin tener que escribirnos.',
    accion: A.reel.beneficios },
  { id: 'r06', bloque: 'r2', capitulo: 'Recordatorios', texto: 'Y activa los recordatorios: te avisamos el día de tu cita y una hora antes.',
    accion: A.reel.avisos },
  { id: 'r07', bloque: 'r3', capitulo: '¿Tienes iPhone?', texto: '¿Tienes iPhone? Abre la página en Safari, toca Compartir, luego Agregar a inicio y Agregar. ¡Listo, ya tienes la app! Te esperamos.',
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

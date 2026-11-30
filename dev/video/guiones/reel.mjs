// Reel corto para redes (Instagram, TikTok, estados): "Ya tenemos la app" en menos de 30 segundos.
// Muestra cómo reservar y cómo instalar la app en iPhone y en Android.
import * as A from '../acciones.mjs';

const escenas = [
  { id: 'r01', bloque: 'r1', capitulo: 'Nuestra app', texto: '¡Hola, hermosa! Ya tenemos la app de Amelia Nail Spa.',
    accion: A.reel.hola },
  { id: 'r02', bloque: 'r1', capitulo: 'Reserva en segundos', texto: 'Agenda en segundos: eliges tu servicio, con quién y la hora. ¡Listo!',
    accion: A.reel.agendar },
  { id: 'r03', bloque: 'r1', capitulo: 'En iPhone', texto: 'En iPhone: abre amelianailspa punto com en Safari, toca Compartir y luego Agregar a inicio.',
    accion: A.reel.iphone },
  { id: 'r04', bloque: 'r1', capitulo: 'En Android', texto: 'En Android: toca Instalar, o el menú de tres puntos y Agregar a pantalla principal.',
    accion: A.reel.android },
  { id: 'r05', bloque: 'r1', capitulo: 'amelianailspa.com', texto: '¡Descárgala y te esperamos para consentirte!', mantener: true,
    accion: A.reel.cierre },
];

export default {
  id: 'reel',
  pausa: 0.15,
  dur_inicio: 1.8,
  dur_cierre: 1.6,  // menos de 30 s en total
  titulo: 'Ya tenemos nuestra app',
  subtitulo: 'Reserva e instálala en segundos',
  para: 'Amelia Nail Spa',
  escenas,
  bloques: [{ id: 'r1', escenas }],
};

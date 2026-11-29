// Fidelización: a quién le toca volver (ciclo de retorno del servicio), cumpleaños e inactivas para recuperar.
import { api, html, crudo, pintar, $, $$, fechaLarga, celularBonito, ICONOS, SITIO } from '/app-citas/js/util.js?v=618d04f7df';
import { S, esDuena } from './estado.js?v=618d04f7df';
import { enviar, textoPlantilla } from './mensajes.js?v=618d04f7df';
import { enlaceRepetir } from './inicio.js?v=618d04f7df';

let pestana = 'contactar';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export async function vista(v) {
  const d = await api('/api/panel/fidelizacion');
  const listas = {
    contactar: d.a_contactar.map((c) => ({ ...c, motivo: `${c.servicios} · última vez ${fechaLarga(c.ultima)} con ${c.colaboradora}`, extra: c.toca <= S.hoy ? 'Le toca ya' : `Le toca el ${fechaLarga(c.toca)}`, tipo: 'vuelve' })),
    cumple: d.cumpleanos.map((c) => ({ ...c, motivo: `Cumpleaños: ${Number(c.cumpleanos.slice(3))} de ${MESES[Number(c.cumpleanos.slice(0, 2)) - 1]}`, extra: c.faltan === 0 ? '¡Es hoy! 🎂' : c.faltan === 1 ? 'Mañana' : `En ${c.faltan} días`, tipo: 'cumpleanos' })),
    recurrentes: d.recurrentes.map((c) => ({ ...c, motivo: `${c.visitas} visitas · última ${fechaLarga(c.ultima)}${c.colaboradora ? ` con ${c.colaboradora}` : ''}`, extra: c.proxima ? `Próxima cita: ${fechaLarga(c.proxima)}` : 'Sin cita agendada', tipo: 'gracias' })),
    inactivas: d.inactivas.map((c) => ({ ...c, motivo: `${c.visitas} visita${c.visitas > 1 ? 's' : ''} · última hace ${c.dias} días (${c.servicios})`, tipo: 'recuperar' })),
  };
  pintar(v, html`
    <header class="cabeza-vista"><div><span class="script">Que vuelvan</span><h1>Fidelización</h1></div></header>
    <div class="stats mini fid-stats">
      <button type="button" class="stat" data-p="contactar"><span>Les toca volver</span><strong>${listas.contactar.length}</strong></button>
      <button type="button" class="stat" data-p="recurrentes"><span>Recurrentes</span><strong>${listas.recurrentes.length}</strong></button>
      <button type="button" class="stat" data-p="inactivas"><span>Inactivas (+${d.dias_inactiva} días)</span><strong>${listas.inactivas.length}</strong></button>
    </div>
    <p class="muted small espacio-arriba">Cada servicio tiene un "ciclo de retorno" (Servicios → editar). Cuando a una clienta le toca volver y no tiene cita, aparece aquí con el mensaje listo para WhatsApp. Al escribirle sale de la lista.</p>
    <div class="segmentado ancho">${[['contactar', 'Les toca volver'], ['recurrentes', 'Recurrentes'], ['cumple', 'Cumpleaños'], ['inactivas', 'Recuperar']].map(([k, t]) => html`<button data-p="${k}" aria-pressed="${k === pestana}">${t} (${listas[k].length})</button>`)}</div>
    <div class="lista-citas">${listas[pestana].length ? listas[pestana].map((c, i) => html`
      <div class="fila-gestionar tarjeta">
        <span class="fg-texto"><strong>${c.nombre}</strong><span>${c.motivo}</span>${c.extra ? html`<small>${c.extra}</small>` : html`<small>${celularBonito(c.celular)}</small>`}</span>
        ${esDuena() ? html`<button class="btn wa chico" data-i="${i}">${crudo(ICONOS.whatsapp)} Escribir</button>` : ''}
      </div>`) : html`<div class="vacio">${crudo(ICONOS.chispa)}<p>Nadie en esta lista por ahora.</p></div>`}</div>`);
  for (const b of $$('[data-p]', v)) b.onclick = () => { pestana = b.dataset.p; vista(v); };
  v.querySelector('.lista-citas').onclick = (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const c = listas[pestana][Number(b.dataset.i)];
    const nombre = c.nombre.split(' ')[0];
    let texto;
    if (c.tipo === 'cumpleanos') texto = `¡Feliz cumpleaños, ${nombre}! 🎂💜 Todo el equipo de ${S.ajustes.nombre_spa || 'Amelia Nail Spa'} te desea un día precioso. Te esperamos para consentirte: ${SITIO}/reservar/`;
    else if (c.tipo === 'gracias') texto = `¡Hola ${nombre}! 💜 Gracias por confiar siempre en ${S.ajustes.nombre_spa || 'Amelia Nail Spa'}. Nos encanta consentirte. Cuando quieras tu próxima cita, reservas en un toque: ${enlaceRepetir(c)}`;
    else if (c.tipo === 'recuperar') texto = `¡Hola ${nombre}! 💜 Te extrañamos en ${S.ajustes.nombre_spa || 'Amelia Nail Spa'}. ¿Te animas a consentirte esta semana? Reserva en un toque: ${enlaceRepetir(c)}`;
    else texto = textoPlantilla('vuelve', { nombre, servicio: c.servicios, colaboradora: c.colaboradora, enlace: enlaceRepetir(c), spa: S.ajustes.nombre_spa });
    enviar(c.celular, texto, { clienta_id: c.clienta_id, tipo: c.tipo });
    b.closest('.fila-gestionar').classList.add('hecha');
  };
  void $;
}

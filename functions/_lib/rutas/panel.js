// Endpoints del panel (Erika y colaboradoras). Cada ruta revisa rol y permisos en el servidor.
import { falla } from '../http.js';
import * as v from '../validar.js';
import { puede, hashPin, tokenAleatorio } from '../auth.js';
import { yoPublico } from './auth.js';
import {
  leerAjustes, disponibilidad, cargarServicios, clientaPorCelular, insertarCita, moverCita,
  cancelarCita, cambiarEstado, detalleCita, ESTADOS_ACTIVOS, sentenciaSlots, esChoque,
} from '../reservas.js';
import { seCruza } from '../disponibilidad.js';
import { recalcularComisionesCita } from './cuentas.js';
import { ahoraBogota, difDias, sumarDias, aMinutos } from '../tiempo.js';
import { avisarEquipo, avisarClienta } from '../notificaciones.js';
import { fidelidad } from './clientas.js';

const PERMISOS = ['gestionar_citas', 'gestionar_bloqueos', 'editar_horario', 'ver_agenda_equipo', 'ver_clientas'];
const AJUSTES_EDITABLES = {
  anticipacion_min: [0, 10080], ventana_dias: [1, 365], intervalo_min: [5, 120],
  cancelacion_horas: [0, 168], max_citas_por_celular: [1, 20], dias_inactiva: [15, 730],
  max_reservas_celular_dia: [1, 50], hormiga_umbral: [1000, 1_000_000], hormiga_alerta: [1000, 100_000_000],
};
// Módulos que Erika puede mostrar u ocultar en el panel (Ajustes → Módulos).
export const MODULOS = ['cuentas', 'fidelizacion', 'promociones', 'notas', 'analitica'];
const AJUSTES_TEXTO = { whatsapp: 20, nombre_spa: 80, direccion: 200, politica_texto: 600, resena_url: 300, bienvenida_titulo: 60, bienvenida_texto: 200, portada_url: 600 };
const ACENTOS = ['lavanda', 'ciruela', 'rosa', 'malva'];

function permisosLimpios(p = {}) {
  return Object.fromEntries(PERMISOS.map((k) => [k, v.bool(p[k])]));
}

function exigir(sesion, permiso) {
  if (!puede(sesion, permiso)) falla(403, 'No tienes permiso para hacer esto. Pídeselo a Erika.');
}

/** Una colaboradora solo actúa sobre sí misma; la propietaria sobre cualquiera. */
function exigirPropia(sesion, colaboradoraId) {
  if (!sesion.esPropietaria && Number(colaboradoraId) !== sesion.id) falla(403, 'Solo puedes gestionar tu propia agenda.');
}

function minutos(v1, campo) {
  if (typeof v1 === 'number') return v.entero(v1, campo, { min: 0, max: 1440 });
  const m = aMinutos(v1);
  if (m == null) falla(400, `${campo}: hora inválida.`);
  return m;
}

async function citaDe(db, id) {
  const c = await db.prepare('SELECT * FROM citas WHERE id = ?').bind(v.entero(Number(id), 'cita', { min: 1 })).first();
  if (!c) falla(404, 'La cita no existe.');
  return c;
}

async function colaboradoraDe(db, id) {
  const c = await db.prepare('SELECT * FROM colaboradoras WHERE id = ?').bind(v.entero(Number(id), 'colaboradora', { min: 1 })).first();
  if (!c) falla(404, 'La colaboradora no existe.');
  return c;
}

function quien(sesion) { return `${sesion.nombre} (#${sesion.id})`; }

function duracionLinea(x) {
  const d = v.entero(Number(x || 0), 'duración', { min: 0, max: 600 });
  if (d % 5) falla(400, 'La duración va de 5 en 5 minutos.');
  return d;
}

/**
 * Reemplaza los servicios de una cita. Erika puede cambiar precio y duración de cada uno; las chicas agregan o quitan
 * servicios del catálogo (con su precio) y adicionales con su valor. Si la duración cambia, la cita se alarga o acorta
 * (salvo que se pida no tocar la hora) sin cruzarse nunca con otra cita. Las comisiones de lo ya cobrado se recalculan.
 */
async function cambiarServicios(db, sesion, cita, body) {
  if (cita.estado === 'cancelada') falla(409, 'La cita está cancelada. Reactívala primero.');
  const lineas = Array.isArray(body.lineas) ? body.lineas : [];
  if (!lineas.length) falla(400, 'La cita debe tener al menos un servicio.');
  if (lineas.length > 15) falla(400, 'Máximo 15 servicios en una cita.');
  const { results: actuales } = await db.prepare('SELECT servicio_id, nombre, precio, duracion FROM cita_servicios WHERE cita_id = ? ORDER BY orden').bind(cita.id).all();
  const ids = [...new Set(lineas.filter((l) => l && l.servicio_id).map((l) => v.entero(Number(l.servicio_id), 'servicio', { min: 1 })))];
  const cat = new Map();
  if (ids.length) {
    const { results } = await db.prepare(`SELECT id, nombre, precio, duracion FROM servicios WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    for (const s of results) cat.set(s.id, s);
  }
  const precioDe = (x, campo) => (x === '' || x == null ? null : v.entero(Number(x), campo, { min: 0, max: 50_000_000 }));
  const nuevas = lineas.map((l) => {
    if (l && l.servicio_id) {
      const s = cat.get(Number(l.servicio_id));
      if (!s) falla(400, 'Alguno de los servicios ya no existe.');
      const antes = actuales.find((a) => a.servicio_id === s.id);
      const precio = sesion.esPropietaria && 'precio' in l ? precioDe(l.precio, `precio de ${s.nombre}`) : (antes ? antes.precio : s.precio);
      const duracion = sesion.esPropietaria && l.duracion != null && l.duracion !== '' ? duracionLinea(l.duracion) : (antes ? antes.duracion : s.duracion);
      return { servicio_id: s.id, nombre: s.nombre, precio, duracion };
    }
    const precio = precioDe(l?.precio, 'valor del adicional');
    if (precio == null) falla(400, 'Escribe el valor del adicional.');
    return { servicio_id: null, nombre: v.texto(l?.nombre, 'nombre del adicional', { min: 2, max: 80 }), precio, duracion: duracionLinea(l?.duracion) };
  });
  const total = nuevas.reduce((a, x) => a + x.duracion, 0);
  const ajustar = body.ajustar_hora !== false && total > 0;
  const fin = ajustar ? cita.inicio + total : cita.fin;
  if (fin > 1440) falla(400, 'Con esa duración la cita pasaría de medianoche.');
  const precioTotal = nuevas.every((x) => x.precio != null) ? nuevas.reduce((a, x) => a + x.precio, 0) : null;
  const forzar = sesion.esPropietaria && v.bool(body.forzar);
  if (fin > cita.fin && !forzar) {
    const { results } = await db.prepare('SELECT inicio, fin FROM bloqueos WHERE fecha = ? AND (colaboradora_id IS NULL OR colaboradora_id = ?)').bind(cita.fecha, cita.colaboradora_id).all();
    if (seCruza(cita.fin, fin, results)) falla(409, 'El tiempo extra cae en un horario bloqueado. Puedes guardar sin alargar la cita.', { codigo: 'bloqueado', puede_forzar: sesion.esPropietaria });
  }
  const tieneSlots = (await db.prepare('SELECT COUNT(*) AS n FROM cita_slots WHERE cita_id = ?').bind(cita.id).first()).n > 0;
  const texto = (l) => l.map((x) => x.nombre).join(' + ');
  const sent = [
    db.prepare('DELETE FROM cita_servicios WHERE cita_id = ?').bind(cita.id),
    ...nuevas.map((x, i) => db.prepare('INSERT INTO cita_servicios (cita_id, servicio_id, nombre, precio, duracion, orden) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(cita.id, x.servicio_id, x.nombre, x.precio, x.duracion, i)),
    db.prepare(`UPDATE citas SET fin = ?, precio_total = ?, actualizado = datetime('now') WHERE id = ?`).bind(fin, precioTotal, cita.id),
  ];
  if (tieneSlots && fin !== cita.fin) {
    sent.push(db.prepare('DELETE FROM cita_slots WHERE cita_id = ?').bind(cita.id));
    sent.push(sentenciaSlots(db, cita.colaboradora_id, cita.fecha, cita.inicio, fin, 'citas.id = ?5', cita.id));
  }
  sent.push(db.prepare(`INSERT INTO registro (quien, accion, cita_id, detalle) VALUES (?, 'servicios', ?, ?)`)
    .bind(quien(sesion), cita.id, `${texto(actuales)} → ${texto(nuevas)}${precioTotal != null ? ` · total ${precioTotal}` : ''}`.slice(0, 500)));
  try {
    await db.batch(sent);
  } catch (e) {
    if (esChoque(e)) falla(409, 'No cabe: el tiempo extra se cruza con la siguiente cita. Puedes guardar sin alargar la cita o mover la otra.', { codigo: 'ocupado' });
    throw e;
  }
  await recalcularComisionesCita(db, cita.id);
  const pagado = (await db.prepare('SELECT COALESCE(SUM(monto), 0) AS t FROM pagos WHERE cita_id = ?').bind(cita.id).first()).t;
  return { ok: true, fin, precio_total: precioTotal, pagado, falta: precioTotal != null ? Math.max(0, precioTotal - pagado) : null };
}

export function rutasPanel(r) {
  // ---------- arranque: todo lo que el panel necesita en una sola llamada ----------
  // Novedades para el panel abierto (se consulta cada 30 s): citas nuevas, movidas o canceladas por otras
  // personas (clientas en línea o compañeras). La dueña ve todas; cada colaboradora, las suyas.
  // Sincronización entre dispositivos (el panel abierto pregunta cada 20 s y al volver a la pantalla).
  // Cualquier cambio (citas, cobros, estados, ventas, gastos, metas…) sube `ultimo`: el panel recarga la vista
  // abierta. Antes solo contaban citas creadas/movidas/canceladas y además se ignoraban los cambios hechos por la
  // misma persona en otro celular: por eso un cobro registrado no aparecía en los demás dispositivos.
  r.get('/api/panel/novedades', 'sesion', async ({ db, sesion, q }) => {
    const desde = Number(q.get('desde') || 0);
    const ultimo = (await db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM registro').first()).id;
    if (!desde || desde >= ultimo) return { ultimo, cambios: false, novedades: [] };
    const filtro = sesion.esPropietaria ? '' : 'AND (ci.colaboradora_id = ? OR (r.cita_id IS NULL AND r.quien = ?))';
    const { results } = await db.prepare(
      `SELECT r.id, r.accion, r.quien, ci.id AS cita_id, ci.fecha, ci.inicio, ci.origen, cl.nombre AS clienta, co.nombre AS colaboradora
         FROM registro r LEFT JOIN citas ci ON ci.id = r.cita_id LEFT JOIN clientas cl ON cl.id = ci.clienta_id LEFT JOIN colaboradoras co ON co.id = ci.colaboradora_id
        WHERE r.id > ? ${filtro} ORDER BY r.id LIMIT 50`
    ).bind(desde, ...(sesion.esPropietaria ? [] : [sesion.id, quien(sesion)])).all();
    const avisos = results.filter((x) => x.cita_id && ['creada', 'movida', 'cancelada', 'cobro'].includes(x.accion) && x.quien !== quien(sesion)).slice(-20);
    return {
      ultimo,
      // Las colaboradoras recargan solo si el cambio les toca; Erika con cualquier cambio.
      cambios: results.length > 0,
      novedades: avisos.map(({ quien: _q, ...x }) => ({ ...x, clienta: sesion.esPropietaria || x.colaboradora === sesion.nombre ? x.clienta : (x.clienta || '').split(' ')[0] })),
    };
  });

  r.get('/api/panel/arranque', 'sesion', async ({ db, sesion }) => {
    const ajustes = await leerAjustes(db);
    const hoy = ahoraBogota().fecha;
    const [serv, colab, cs, hc, spa, fest, plant, hf] = await db.batch([
      db.prepare('SELECT * FROM servicios ORDER BY orden, nombre'),
      db.prepare('SELECT id, slug, nombre, rol, cargo, bio, foto, color, activa, agenda, permisos, ics_token, orden, pin_hash IS NOT NULL AS tiene_pin FROM colaboradoras ORDER BY activa DESC, orden, nombre'),
      db.prepare('SELECT colaboradora_id, servicio_id FROM colaboradora_servicios'),
      db.prepare('SELECT colaboradora_id, dia, trabaja, abre, cierra FROM horario_colaboradora'),
      db.prepare('SELECT dia, abierto, abre, cierra FROM horario_spa ORDER BY dia'),
      db.prepare('SELECT fecha, motivo FROM festivos WHERE fecha >= ? ORDER BY fecha').bind(sumarDias(hoy, -1)),
      db.prepare('SELECT clave, titulo, texto FROM plantillas ORDER BY orden'),
      db.prepare('SELECT colaboradora_id, fecha, trabaja, abre, cierra FROM horario_fecha WHERE fecha BETWEEN ? AND ?').bind(sumarDias(hoy, -45), sumarDias(hoy, 120)),
    ]);
    const verEquipo = puede(sesion, 'ver_agenda_equipo');
    let colaboradoras = colab.results.map((c) => ({
      ...c,
      permisos: JSON.parse(c.permisos || '{}'),
      servicios: cs.results.filter((x) => x.colaboradora_id === c.id).map((x) => x.servicio_id),
      horario: hc.results.filter((x) => x.colaboradora_id === c.id),
      horario_fechas: hf.results.filter((x) => x.colaboradora_id === c.id),
    }));
    if (!sesion.esPropietaria) {
      colaboradoras = colaboradoras
        .filter((c) => c.activa && (c.id === sesion.id || (verEquipo && c.agenda)))
        .map((c) => ({
          id: c.id, slug: c.slug, nombre: c.nombre, rol: c.rol, cargo: c.cargo, foto: c.foto, color: c.color,
          activa: c.activa, agenda: c.agenda, servicios: c.servicios, horario: c.horario, horario_fechas: c.horario_fechas,
          ...(c.id === sesion.id ? { ics_token: c.ics_token, permisos: c.permisos } : {}),
        }));
    }
    return {
      yo: yoPublico(sesion), hoy,
      ajustes: sesion.esPropietaria ? ajustes : { intervalo_min: ajustes.intervalo_min, whatsapp: ajustes.whatsapp, nombre_spa: ajustes.nombre_spa, direccion: ajustes.direccion, resena_url: ajustes.resena_url, modulos: ajustes.modulos },
      plantillas: plant.results,
      servicios: sesion.esPropietaria ? serv.results : serv.results.filter((s) => s.visible || colaboradoras.some((c) => c.servicios.includes(s.id))),
      colaboradoras, horario_spa: spa.results, festivos: fest.results,
    };
  });

  // ---------- agenda ----------
  r.get('/api/panel/agenda', 'sesion', async ({ db, sesion, q }) => {
    const desde = v.fecha(q.get('desde'), 'desde');
    const hasta = v.fecha(q.get('hasta') || desde, 'hasta');
    if (difDias(desde, hasta) < 0 || difDias(desde, hasta) > 42) falla(400, 'Rango de fechas inválido (máximo 6 semanas).');
    let filtro = q.get('colaboradora') ? v.entero(Number(q.get('colaboradora')), 'colaboradora', { min: 1 }) : null;
    const verEquipo = puede(sesion, 'ver_agenda_equipo');
    if (!verEquipo) filtro = sesion.id;
    const condC = filtro ? 'AND ci.colaboradora_id = ?' : '';
    const condB = filtro ? 'AND (b.colaboradora_id IS NULL OR b.colaboradora_id = ?)' : '';
    const extra = filtro ? [filtro] : [];
    const [citas, serv, bloq] = await db.batch([
      db.prepare(
        `SELECT ci.id, ci.codigo, ci.colaboradora_id, ci.fecha, ci.inicio, ci.fin, ci.estado, ci.origen, ci.notas, ci.precio_total,
                ci.clienta_id, cl.nombre AS clienta_nombre, cl.celular AS clienta_celular
           FROM citas ci JOIN clientas cl ON cl.id = ci.clienta_id
          WHERE ci.fecha BETWEEN ? AND ? ${condC} ORDER BY ci.fecha, ci.inicio`
      ).bind(desde, hasta, ...extra),
      db.prepare(
        `SELECT cs.cita_id, cs.servicio_id, cs.nombre, cs.precio, cs.duracion FROM cita_servicios cs JOIN citas ci ON ci.id = cs.cita_id
          WHERE ci.fecha BETWEEN ? AND ? ${condC} ORDER BY cs.orden`
      ).bind(desde, hasta, ...extra),
      db.prepare(`SELECT b.* FROM bloqueos b WHERE b.fecha BETWEEN ? AND ? ${condB} ORDER BY b.fecha, b.inicio`).bind(desde, hasta, ...extra),
    ]);
    const porCita = {};
    for (const s of serv.results) (porCita[s.cita_id] ||= []).push(s);
    const lista = citas.results.map((c) => {
      const propia = sesion.esPropietaria || c.colaboradora_id === sesion.id;
      const base = { ...c, servicios: porCita[c.id] || [], propia };
      if (!propia) { // compañeras: sin datos de contacto
        base.clienta_nombre = c.clienta_nombre.split(' ')[0];
        base.clienta_celular = '';
        base.notas = '';
      }
      return base;
    });
    return { citas: lista, bloqueos: bloq.results };
  });

  r.get('/api/panel/disponibilidad', 'sesion', async ({ db, sesion, q }) => {
    const servicioIds = v.listaIds(q.get('servicios'));
    const fecha = v.fecha(q.get('fecha'));
    let con = q.get('con') || 'cualquiera';
    if (!sesion.esPropietaria) con = String(sesion.id);
    const ignorar = q.get('ignorar') ? Number(q.get('ignorar')) : undefined;
    const d = await disponibilidad(db, { servicioIds, con, fechas: [fecha], personal: true, soloVisibles: false, ignorarCita: ignorar });
    return { fecha, duracion: d.duracion, candidatas: d.candidatas, turnos: d.porFecha[fecha] };
  });

  // ---------- citas ----------
  r.get('/api/panel/citas/:id', 'sesion', async ({ db, sesion, params }) => {
    const c = await detalleCita(db, 'id', v.entero(Number(params.id), 'cita', { min: 1 }));
    if (!c) falla(404, 'La cita no existe.');
    if (!sesion.esPropietaria && c.colaboradora_id !== sesion.id) falla(403, 'Esta cita no es tuya.');
    const { results } = await db.prepare('SELECT fecha, quien, accion, detalle FROM registro WHERE cita_id = ? ORDER BY id DESC LIMIT 30').bind(c.id).all();
    // El token (enlace privado de la clienta) solo se entrega a quien puede ver la cita, para enviárselo.
    return { ...c, registro: results };
  });

  r.post('/api/panel/citas', 'sesion', async ({ db, env, sesion, body, enSegundoPlano }) => {
    exigir(sesion, 'gestionar_citas');
    const colaboradoraId = v.entero(body.colaboradora_id, 'colaboradora', { min: 1 });
    exigirPropia(sesion, colaboradoraId);
    const servicioIds = v.listaIds(body.servicios);
    const fecha = v.fecha(body.fecha);
    const inicio = minutos(body.inicio, 'hora');
    // Clienta existente por id (las colaboradoras no ven celulares) o nueva por nombre + celular
    const clientaExistente = body.clienta_id ? v.entero(Number(body.clienta_id), 'clienta', { min: 1 }) : null;
    const nombre = clientaExistente ? '' : v.texto(body.nombre, 'nombre de la clienta', { min: 2, max: 80 });
    const celular = clientaExistente ? '' : v.celular(body.celular);
    const notas = v.texto(body.notas, 'notas', { max: 400, opcional: true });
    const forzar = sesion.esPropietaria && v.bool(body.forzar);
    let servicios;
    if (forzar) {
      servicios = await cargarServicios(db, servicioIds);
      await colaboradoraDe(db, colaboradoraId);
    } else {
      const d = await disponibilidad(db, { servicioIds, con: String(colaboradoraId), fechas: [fecha], personal: true, soloVisibles: false });
      if (!d.candidatas.length) falla(409, 'Esa colaboradora no tiene asignados todos esos servicios.');
      if (!d.porFecha[fecha].some((t) => t.inicio === inicio)) {
        falla(409, 'Ese horario no está libre (fuera de horario, bloqueado u ocupado).', { codigo: 'ocupado', puede_forzar: sesion.esPropietaria });
      }
      servicios = d.servicios;
    }
    let clientaId;
    if (clientaExistente) {
      const cl = await db.prepare('SELECT id FROM clientas WHERE id = ?').bind(clientaExistente).first();
      if (!cl) falla(404, 'La clienta no existe.');
      clientaId = cl.id;
    } else clientaId = await clientaPorCelular(db, nombre, celular);
    const c = await insertarCita(db, { clientaId, colaboradoraId, fecha, inicio, servicios, origen: 'panel', notas, quien: quien(sesion), forzar });
    enSegundoPlano(avisarEquipo(env, c.id, 'nueva', { excluirId: sesion.id }));
    enSegundoPlano(avisarClienta(env, c.id, 'nueva'));
    return { id: c.id, codigo: c.codigo };
  });

  r.patch('/api/panel/citas/:id', 'sesion', async ({ db, env, sesion, params, body, enSegundoPlano }) => {
    exigir(sesion, 'gestionar_citas');
    const cita = await citaDe(db, params.id);
    exigirPropia(sesion, cita.colaboradora_id);
    const accion = body.accion;
    if (accion === 'cancelar') {
      if (cita.estado === 'cancelada') return { ok: true };
      await cancelarCita(db, cita.id, quien(sesion), v.texto(body.motivo, 'motivo', { max: 200, opcional: true }));
      enSegundoPlano(avisarEquipo(env, cita.id, 'cancelada', { excluirId: sesion.id }));
      enSegundoPlano(avisarClienta(env, cita.id, 'cancelada'));
    } else if (accion === 'estado') {
      const estado = body.estado;
      if (!['asistio', 'no_asistio', 'confirmada'].includes(estado)) falla(400, 'Estado inválido.');
      if (cita.estado === 'cancelada') {
        if (estado !== 'confirmada') falla(409, 'Primero reactiva la cita.');
        await moverCita(db, cita, { colaboradoraId: cita.colaboradora_id, fecha: cita.fecha, inicio: cita.inicio, quien: quien(sesion), forzar: true, estado });
      } else {
        await cambiarEstado(db, cita.id, estado, quien(sesion));
      }
    } else if (accion === 'notas') {
      await db.prepare(`UPDATE citas SET notas = ?, actualizado = datetime('now') WHERE id = ?`)
        .bind(v.texto(body.notas, 'notas', { max: 400, opcional: true }), cita.id).run();
    } else if (accion === 'mover') {
      const fecha = v.fecha(body.fecha);
      const inicio = minutos(body.inicio, 'hora');
      const colaboradoraId = body.colaboradora_id ? v.entero(body.colaboradora_id, 'colaboradora', { min: 1 }) : cita.colaboradora_id;
      exigirPropia(sesion, colaboradoraId);
      const forzar = sesion.esPropietaria && v.bool(body.forzar);
      if (!forzar) {
        const { results } = await db.prepare('SELECT servicio_id FROM cita_servicios WHERE cita_id = ?').bind(cita.id).all();
        const ids = results.map((x) => x.servicio_id).filter(Boolean);
        const libre = ids.length === results.length && ids.length > 0 && (await disponibilidad(db, {
          servicioIds: ids, con: String(colaboradoraId), fechas: [fecha], personal: true, soloVisibles: false, ignorarCita: cita.id,
        })).porFecha[fecha].some((t) => t.inicio === inicio);
        if (!libre) falla(409, 'Ese horario no está libre (fuera de horario, bloqueado u ocupado).', { codigo: 'ocupado', puede_forzar: sesion.esPropietaria });
      }
      await moverCita(db, cita, { colaboradoraId, fecha, inicio, quien: quien(sesion), forzar });
      enSegundoPlano(avisarEquipo(env, cita.id, 'movida', { excluirId: sesion.id }));
      enSegundoPlano(avisarClienta(env, cita.id, 'movida'));
    } else if (accion === 'servicios') {
      // Cambiar, quitar o agregar servicios (también adicionales que la clienta pide en el momento).
      return await cambiarServicios(db, sesion, cita, body);
    } else if (accion === 'clienta') {
      // La cita quedó a nombre de otra persona: Erika la pasa a la clienta correcta (existente o nueva).
      if (!sesion.esPropietaria) falla(403, 'Solo Erika puede cambiar la clienta de una cita.');
      let clientaId;
      if (body.clienta_id) {
        const cl = await db.prepare("SELECT id FROM clientas WHERE id = ? AND celular NOT LIKE 'eliminada-%'").bind(v.entero(Number(body.clienta_id), 'clienta', { min: 1 })).first();
        if (!cl) falla(404, 'La clienta no existe.');
        clientaId = cl.id;
      } else clientaId = await clientaPorCelular(db, v.texto(body.nombre, 'nombre de la clienta', { min: 2, max: 80 }), v.celular(body.celular));
      await db.batch([
        db.prepare(`UPDATE citas SET clienta_id = ?, actualizado = datetime('now') WHERE id = ?`).bind(clientaId, cita.id),
        db.prepare(`INSERT INTO registro (quien, accion, cita_id, detalle) VALUES (?, 'clienta', ?, ?)`).bind(quien(sesion), cita.id, `${cita.clienta_id} → ${clientaId}`),
      ]);
    } else {
      falla(400, 'Acción inválida.');
    }
    return { ok: true };
  });

  // ---------- bloqueos ----------
  r.post('/api/panel/bloqueos', 'sesion', async ({ db, sesion, body }) => {
    exigir(sesion, 'gestionar_bloqueos');
    const general = body.colaboradora_id == null || body.colaboradora_id === '';
    if (general && !sesion.esPropietaria) falla(403, 'Solo Erika puede bloquear a todo el spa.');
    const colaboradoraId = general ? null : v.entero(Number(body.colaboradora_id), 'colaboradora', { min: 1 });
    if (!general) exigirPropia(sesion, colaboradoraId);
    const fecha = v.fecha(body.fecha);
    const hasta = body.fecha_hasta ? v.fecha(body.fecha_hasta, 'hasta') : fecha;
    const dias = difDias(fecha, hasta);
    if (dias < 0 || dias > 62) falla(400, 'El rango de días es inválido (máximo 2 meses).');
    const todoElDia = v.bool(body.todo_el_dia);
    const inicio = todoElDia ? 0 : minutos(body.inicio, 'desde');
    const fin = todoElDia ? 1440 : minutos(body.fin, 'hasta');
    if (fin <= inicio) falla(400, 'La hora final debe ser después de la inicial.');
    const motivo = v.texto(body.motivo, 'motivo', { max: 120, opcional: true });
    const sentencias = [];
    for (let i = 0; i <= dias; i++) {
      sentencias.push(db.prepare('INSERT INTO bloqueos (colaboradora_id, fecha, inicio, fin, motivo, creado_por) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(colaboradoraId, sumarDias(fecha, i), inicio, fin, motivo, sesion.id));
    }
    await db.batch(sentencias);
    const cruces = await db.prepare(
      `SELECT COUNT(*) AS n FROM citas WHERE fecha BETWEEN ? AND ? AND estado = 'confirmada' AND inicio < ? AND fin > ? ${general ? '' : 'AND colaboradora_id = ?'}`
    ).bind(fecha, hasta, fin, inicio, ...(general ? [] : [colaboradoraId])).first();
    return { ok: true, creados: sentencias.length, citas_afectadas: cruces.n };
  });

  r.delete('/api/panel/bloqueos/:id', 'sesion', async ({ db, sesion, params }) => {
    exigir(sesion, 'gestionar_bloqueos');
    const b = await db.prepare('SELECT * FROM bloqueos WHERE id = ?').bind(v.entero(Number(params.id), 'bloqueo', { min: 1 })).first();
    if (!b) falla(404, 'El bloqueo no existe.');
    if (b.colaboradora_id == null && !sesion.esPropietaria) falla(403, 'Solo Erika puede quitar bloqueos generales.');
    if (b.colaboradora_id != null) exigirPropia(sesion, b.colaboradora_id);
    await db.prepare('DELETE FROM bloqueos WHERE id = ?').bind(b.id).run();
    return { ok: true };
  });

  // ---------- horario semanal de una colaboradora ----------
  r.put('/api/panel/horario/:id', 'sesion', async ({ db, sesion, params, body }) => {
    const id = v.entero(Number(params.id), 'colaboradora', { min: 1 });
    exigirPropia(sesion, id);
    if (!sesion.esPropietaria) exigir(sesion, 'editar_horario');
    if (!Array.isArray(body.dias)) falla(400, 'Faltan los días.');
    const sentencias = [db.prepare('DELETE FROM horario_colaboradora WHERE colaboradora_id = ?').bind(id)];
    for (const d of body.dias) {
      if (d.usar_spa) continue; // sin renglón = horario del spa
      const dia = v.entero(d.dia, 'día', { min: 0, max: 6 });
      const trabaja = v.bool(d.trabaja) ? 1 : 0;
      const abre = trabaja ? minutos(d.abre, 'entrada') : 0;
      const cierra = trabaja ? minutos(d.cierra, 'salida') : 0;
      if (trabaja && cierra <= abre) falla(400, 'La hora de salida debe ser después de la entrada.');
      sentencias.push(db.prepare('INSERT INTO horario_colaboradora (colaboradora_id, dia, trabaja, abre, cierra) VALUES (?, ?, ?, ?, ?)').bind(id, dia, trabaja, abre, cierra));
    }
    await db.batch(sentencias);
    return { ok: true };
  });

  // ---------- horario del mes (día por día) ----------
  // Erika arma el horario de cada chica para el mes; una chica con el permiso "editar_horario" puede ajustar el suyo.
  r.get('/api/panel/horario-mes', 'sesion', async ({ db, sesion, q }) => {
    const id = v.entero(Number(q.get('colaboradora')), 'colaboradora', { min: 1 });
    exigirPropia(sesion, id);
    const mes = String(q.get('mes') || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) falla(400, 'Mes inválido (AAAA-MM).');
    const [sem, dias, fest] = await db.batch([
      db.prepare('SELECT dia, trabaja, abre, cierra FROM horario_colaboradora WHERE colaboradora_id = ?').bind(id),
      db.prepare('SELECT fecha, trabaja, abre, cierra FROM horario_fecha WHERE colaboradora_id = ? AND fecha BETWEEN ? AND ? ORDER BY fecha').bind(id, mes + '-01', mes + '-31'),
      db.prepare('SELECT fecha, motivo FROM festivos WHERE fecha BETWEEN ? AND ?').bind(mes + '-01', mes + '-31'),
    ]);
    return { mes, colaboradora_id: id, semanal: sem.results, dias: dias.results, festivos: fest.results };
  });

  r.put('/api/panel/horario-mes/:id', 'sesion', async ({ db, sesion, params, body }) => {
    const id = v.entero(Number(params.id), 'colaboradora', { min: 1 });
    exigirPropia(sesion, id);
    if (!sesion.esPropietaria) exigir(sesion, 'editar_horario');
    const cambios = Array.isArray(body.cambios) ? body.cambios : falla(400, 'Faltan los días.');
    if (!cambios.length || cambios.length > 93) falla(400, 'Elige entre 1 y 93 días.');
    const sentencias = cambios.map((c) => {
      const fecha = v.fecha(c.fecha);
      if (c.modo === 'semana') return db.prepare('DELETE FROM horario_fecha WHERE colaboradora_id = ? AND fecha = ?').bind(id, fecha);
      const trabaja = c.modo === 'trabaja' ? 1 : c.modo === 'libre' ? 0 : falla(400, 'Modo inválido.');
      const abre = trabaja ? minutos(c.abre, 'entrada') : 0;
      const cierra = trabaja ? minutos(c.cierra, 'salida') : 0;
      if (trabaja && cierra <= abre) falla(400, 'La hora de salida debe ser después de la entrada.');
      return db.prepare(
        `INSERT INTO horario_fecha (colaboradora_id, fecha, trabaja, abre, cierra) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(colaboradora_id, fecha) DO UPDATE SET trabaja = excluded.trabaja, abre = excluded.abre, cierra = excluded.cierra, actualizado = datetime('now')`
      ).bind(id, fecha, trabaja, abre, cierra);
    });
    sentencias.push(db.prepare("INSERT INTO registro (quien, accion, detalle) VALUES (?, 'horario', ?)").bind(quien(sesion), `${id}: ${cambios.length} días`));
    await db.batch(sentencias);
    return { ok: true };
  });

  // Copia el horario de un mes al siguiente, día de la semana por día de la semana (1.er lunes → 1.er lunes…).
  r.post('/api/panel/horario-mes/:id/copiar', 'sesion', async ({ db, sesion, params, body }) => {
    const id = v.entero(Number(params.id), 'colaboradora', { min: 1 });
    exigirPropia(sesion, id);
    if (!sesion.esPropietaria) exigir(sesion, 'editar_horario');
    const de = String(body.de || ''), a = String(body.a || '');
    if (![de, a].every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))) falla(400, 'Mes inválido.');
    const { results } = await db.prepare('SELECT fecha, trabaja, abre, cierra FROM horario_fecha WHERE colaboradora_id = ? AND fecha BETWEEN ? AND ?').bind(id, de + '-01', de + '-31').all();
    const clave = (f) => { const d = new Date(f + 'T12:00:00Z'); return `${d.getUTCDay()}-${Math.ceil(d.getUTCDate() / 7)}`; };
    const origen = new Map(results.map((x) => [clave(x.fecha), x]));
    const sentencias = [db.prepare('DELETE FROM horario_fecha WHERE colaboradora_id = ? AND fecha BETWEEN ? AND ?').bind(id, a + '-01', a + '-31')];
    for (let d = 1; d <= 31; d++) {
      const f = `${a}-${String(d).padStart(2, '0')}`;
      if (new Date(f + 'T12:00:00Z').toISOString().slice(0, 10) !== f) break;
      const x = origen.get(clave(f));
      if (x) sentencias.push(db.prepare('INSERT INTO horario_fecha (colaboradora_id, fecha, trabaja, abre, cierra) VALUES (?, ?, ?, ?, ?)').bind(id, f, x.trabaja, x.abre, x.cierra));
    }
    sentencias.push(db.prepare("INSERT INTO registro (quien, accion, detalle) VALUES (?, 'horario', ?)").bind(quien(sesion), `${id}: copiar ${de} a ${a}`));
    await db.batch(sentencias);
    return { ok: true, dias: sentencias.length - 2 };
  });

  // ---------- equipo (solo Erika) ----------
  async function guardarColaboradora(db, id, body) {
    const nombre = v.texto(body.nombre, 'nombre', { min: 2, max: 40 });
    const datos = {
      nombre,
      cargo: v.texto(body.cargo, 'cargo', { max: 60, opcional: true }),
      bio: v.texto(body.bio, 'bio', { max: 600, opcional: true }),
      foto: v.url(body.foto),
      color: v.color(body.color),
      agenda: v.bool(body.agenda) ? 1 : 0,
      orden: v.entero(body.orden ?? 0, 'orden', { min: 0, max: 999 }),
      permisos: JSON.stringify(permisosLimpios(body.permisos)),
    };
    const servicios = Array.isArray(body.servicios) ? body.servicios.map((x) => v.entero(Number(x), 'servicio', { min: 1 })) : [];
    if (id == null) {
      let slug = v.slugDe(nombre);
      const existe = await db.prepare('SELECT 1 FROM colaboradoras WHERE slug = ?').bind(slug).first();
      if (existe) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const f = await db.prepare(
        `INSERT INTO colaboradoras (slug, nombre, cargo, bio, foto, color, agenda, orden, permisos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
      ).bind(slug, datos.nombre, datos.cargo, datos.bio, datos.foto, datos.color, datos.agenda, datos.orden, datos.permisos).first();
      id = f.id;
    } else {
      await db.prepare(
        'UPDATE colaboradoras SET nombre = ?, cargo = ?, bio = ?, foto = ?, color = ?, agenda = ?, orden = ?, permisos = ? WHERE id = ?'
      ).bind(datos.nombre, datos.cargo, datos.bio, datos.foto, datos.color, datos.agenda, datos.orden, datos.permisos, id).run();
    }
    await db.batch([
      db.prepare('DELETE FROM colaboradora_servicios WHERE colaboradora_id = ?').bind(id),
      ...servicios.map((s) => db.prepare('INSERT OR IGNORE INTO colaboradora_servicios (colaboradora_id, servicio_id) SELECT ?, id FROM servicios WHERE id = ?').bind(id, s)),
    ]);
    return id;
  }

  r.post('/api/panel/colaboradoras', 'propietaria', async ({ db, body }) => {
    const id = await guardarColaboradora(db, null, body);
    if (body.pin) await db.prepare('UPDATE colaboradoras SET pin_hash = ?, pin_seis = 1 WHERE id = ?').bind(await hashPin(String(body.pin)), id).run();
    return { id };
  });

  r.put('/api/panel/colaboradoras/:id', 'propietaria', async ({ db, params, body }) => {
    const c = await colaboradoraDe(db, params.id);
    await guardarColaboradora(db, c.id, body);
    if (body.activa !== undefined && c.rol !== 'propietaria') {
      const activa = v.bool(body.activa) ? 1 : 0;
      await db.prepare('UPDATE colaboradoras SET activa = ? WHERE id = ?').bind(activa, c.id).run();
      if (!activa) await db.prepare('DELETE FROM sesiones WHERE colaboradora_id = ?').bind(c.id).run();
    }
    return { ok: true };
  });

  r.post('/api/panel/colaboradoras/:id/pin', 'propietaria', async ({ db, params, body }) => {
    const c = await colaboradoraDe(db, params.id);
    if (body.quitar) {
      if (c.rol === 'propietaria') falla(400, 'No puedes quitar el PIN de la propietaria.');
      await db.batch([
        db.prepare('UPDATE colaboradoras SET pin_hash = NULL WHERE id = ?').bind(c.id),
        db.prepare('DELETE FROM sesiones WHERE colaboradora_id = ?').bind(c.id),
      ]);
      return { ok: true };
    }
    const hash = await hashPin(String(body.pin ?? ''));
    await db.batch([
      db.prepare('UPDATE colaboradoras SET pin_hash = ?, pin_seis = 1 WHERE id = ?').bind(hash, c.id),
      db.prepare('DELETE FROM sesiones WHERE colaboradora_id = ?').bind(c.id),
    ]);
    return { ok: true };
  });

  // Erika cierra todas las sesiones de una persona (celular perdido, salió del equipo…).
  r.post('/api/panel/colaboradoras/:id/cerrar-sesiones', 'propietaria', async ({ db, sesion, params }) => {
    const c = await colaboradoraDe(db, params.id);
    const r2 = c.id === sesion.id
      ? await db.prepare('DELETE FROM sesiones WHERE colaboradora_id = ? AND token_hash <> ?').bind(c.id, sesion.token_hash).run()
      : await db.prepare('DELETE FROM sesiones WHERE colaboradora_id = ?').bind(c.id).run();
    return { ok: true, cerradas: r2.meta.changes || 0 };
  });

  r.post('/api/panel/colaboradoras/:id/ics', 'propietaria', async ({ db, params, body }) => {
    const c = await colaboradoraDe(db, params.id);
    const token = body.quitar ? null : tokenAleatorio(24);
    await db.prepare('UPDATE colaboradoras SET ics_token = ? WHERE id = ?').bind(token, c.id).run();
    return { ics_token: token };
  });

  r.post('/api/panel/ics-general', 'propietaria', async ({ db, body }) => {
    const token = body.quitar ? '' : tokenAleatorio(24);
    await db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('ics_token_general', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`).bind(token).run();
    return { ics_token: token || null };
  });

  // ---------- servicios ----------
  async function guardarServicio(db, id, body) {
    const nombre = v.texto(body.nombre, 'nombre', { min: 2, max: 80 });
    const duracion = v.entero(Number(body.duracion), 'duración', { min: 5, max: 720 });
    if (duracion % 5) falla(400, 'La duración debe ser múltiplo de 5 minutos.');
    const d = [
      nombre,
      v.texto(body.categoria, 'categoría', { max: 40, opcional: true }) || 'Otros',
      v.texto(body.descripcion, 'descripción', { max: 500, opcional: true }),
      v.url(body.foto),
      body.precio === '' || body.precio == null ? null : v.entero(Number(body.precio), 'precio', { min: 0, max: 100_000_000 }),
      v.bool(body.precio_desde) ? 1 : 0,
      duracion,
      body.visible === undefined ? 1 : (v.bool(body.visible) ? 1 : 0),
      v.entero(Number(body.orden ?? 0), 'orden', { min: 0, max: 9999 }),
      body.ciclo_dias === '' || body.ciclo_dias == null ? null : v.entero(Number(body.ciclo_dias), 'ciclo de retorno', { min: 1, max: 365 }),
      body.tipo === 'combo' ? 'combo' : 'servicio',
      v.texto(body.incluye, 'incluye', { max: 600, opcional: true }),
      body.precio_antes === '' || body.precio_antes == null ? null : v.entero(Number(body.precio_antes), 'precio antes', { min: 0, max: 100_000_000 }),
      body.costo === '' || body.costo == null ? 0 : v.entero(Number(body.costo), 'costo de materiales', { min: 0, max: 100_000_000 }),
      v.bool(body.destacado) ? 1 : 0,
    ];
    if (id == null) {
      let slug = v.slugDe(nombre);
      if (await db.prepare('SELECT 1 FROM servicios WHERE slug = ?').bind(slug).first()) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      id = (await db.prepare(
        'INSERT INTO servicios (nombre, categoria, descripcion, foto, precio, precio_desde, duracion, visible, orden, ciclo_dias, tipo, incluye, precio_antes, costo, destacado, slug) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id'
      ).bind(...d, slug).first()).id;
    } else {
      await db.prepare(
        'UPDATE servicios SET nombre = ?, categoria = ?, descripcion = ?, foto = ?, precio = ?, precio_desde = ?, duracion = ?, visible = ?, orden = ?, ciclo_dias = ?, tipo = ?, incluye = ?, precio_antes = ?, costo = ?, destacado = ? WHERE id = ?'
      ).bind(...d, id).run();
    }
    if (Array.isArray(body.colaboradoras)) {
      const ids = body.colaboradoras.map((x) => v.entero(Number(x), 'colaboradora', { min: 1 }));
      await db.batch([
        db.prepare('DELETE FROM colaboradora_servicios WHERE servicio_id = ?').bind(id),
        ...ids.map((c) => db.prepare('INSERT OR IGNORE INTO colaboradora_servicios (colaboradora_id, servicio_id) SELECT id, ? FROM colaboradoras WHERE id = ?').bind(id, c)),
      ]);
    }
    return id;
  }

  r.post('/api/panel/servicios', 'propietaria', async ({ db, body }) => ({ id: await guardarServicio(db, null, body) }));

  r.put('/api/panel/servicios/:id', 'propietaria', async ({ db, params, body }) => {
    const s = await db.prepare('SELECT id FROM servicios WHERE id = ?').bind(v.entero(Number(params.id), 'servicio', { min: 1 })).first();
    if (!s) falla(404, 'El servicio no existe.');
    await guardarServicio(db, s.id, body);
    return { ok: true };
  });

  // Renombrar una categoría (p. ej. una mal escrita). Si el nombre nuevo ya existe, los servicios se unen a esa.
  r.put('/api/panel/categorias', 'propietaria', async ({ db, sesion, body }) => {
    const de = v.texto(body.de, 'categoría actual', { min: 1, max: 40 });
    const a = v.texto(body.a, 'nombre nuevo', { min: 2, max: 40 }).replace(/\s+/g, ' ').trim();
    const r2 = await db.prepare('UPDATE servicios SET categoria = ? WHERE categoria = ?').bind(a, de).run();
    if (!r2.meta.changes) falla(404, 'No hay servicios en esa categoría.');
    await db.prepare("INSERT INTO registro (quien, accion, detalle) VALUES (?, 'categoria', ?)").bind(quien(sesion), `${de} → ${a}`).run();
    return { ok: true, servicios: r2.meta.changes };
  });

  r.delete('/api/panel/servicios/:id', 'propietaria', async ({ db, params }) => {
    const id = v.entero(Number(params.id), 'servicio', { min: 1 });
    const usado = await db.prepare('SELECT 1 FROM cita_servicios WHERE servicio_id = ? LIMIT 1').bind(id).first();
    if (usado) {
      await db.prepare('UPDATE servicios SET visible = 0 WHERE id = ?').bind(id).run();
      return { ok: true, archivado: true };
    }
    await db.prepare('DELETE FROM servicios WHERE id = ?').bind(id).run();
    return { ok: true };
  });

  // ---------- spa: horario, festivos, ajustes ----------
  r.put('/api/panel/spa', 'propietaria', async ({ db, body }) => {
    if (!Array.isArray(body.horario) || body.horario.length !== 7) falla(400, 'Se esperan los 7 días.');
    const sentencias = body.horario.map((h) => {
      const dia = v.entero(h.dia, 'día', { min: 0, max: 6 });
      const abierto = v.bool(h.abierto) ? 1 : 0;
      const abre = minutos(h.abre, 'apertura'), cierra = minutos(h.cierra, 'cierre');
      if (abierto && cierra <= abre) falla(400, 'El cierre debe ser después de la apertura.');
      return db.prepare('INSERT INTO horario_spa (dia, abierto, abre, cierra) VALUES (?, ?, ?, ?) ON CONFLICT(dia) DO UPDATE SET abierto = excluded.abierto, abre = excluded.abre, cierra = excluded.cierra')
        .bind(dia, abierto, abre, cierra);
    });
    await db.batch(sentencias);
    return { ok: true };
  });

  r.post('/api/panel/festivos', 'propietaria', async ({ db, body }) => {
    const fecha = v.fecha(body.fecha);
    await db.prepare('INSERT INTO festivos (fecha, motivo) VALUES (?, ?) ON CONFLICT(fecha) DO UPDATE SET motivo = excluded.motivo')
      .bind(fecha, v.texto(body.motivo, 'motivo', { max: 80, opcional: true })).run();
    return { ok: true };
  });

  r.delete('/api/panel/festivos/:fecha', 'propietaria', async ({ db, params }) => {
    await db.prepare('DELETE FROM festivos WHERE fecha = ?').bind(v.fecha(params.fecha)).run();
    return { ok: true };
  });

  r.put('/api/panel/ajustes', 'propietaria', async ({ db, body }) => {
    const sentencias = [];
    const up = (k, val) => db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').bind(k, String(val));
    for (const [k, [min, max]] of Object.entries(AJUSTES_EDITABLES)) {
      if (body[k] !== undefined) sentencias.push(up(k, v.entero(Number(body[k]), k, { min, max })));
    }
    for (const [k, max] of Object.entries(AJUSTES_TEXTO)) {
      if (body[k] === undefined) continue;
      let val = v.texto(body[k], k, { max, opcional: k !== 'nombre_spa' });
      if (k === 'whatsapp') val = v.celular(val, 'WhatsApp');
      if (k === 'bienvenida_titulo' && !val) val = 'Reserva tu momento';
      sentencias.push(up(k, val));
    }
    if (body.color_acento !== undefined) {
      if (!ACENTOS.includes(body.color_acento)) falla(400, 'Color de acento inválido.');
      sentencias.push(up('color_acento', body.color_acento));
    }
    if (body.modulos !== undefined) {
      const m = body.modulos && typeof body.modulos === 'object' ? body.modulos : falla(400, 'Módulos inválidos.');
      sentencias.push(up('modulos', JSON.stringify(Object.fromEntries(MODULOS.map((k) => [k, m[k] !== false])))));
    }
    if (body.portada_url) { const p = String(body.portada_url); if (!/^\/(img|api\/medios)\/[\w./-]+$/.test(p)) v.url(p, 'portada'); }
    if (body.intervalo_min !== undefined && Number(body.intervalo_min) % 5) falla(400, 'El intervalo debe ser múltiplo de 5.');
    if (sentencias.length) await db.batch(sentencias);
    return { ok: true };
  });

  // ---------- clientas ----------
  r.get('/api/panel/clientas', 'sesion', async ({ db, sesion, q }) => {
    exigir(sesion, 'ver_clientas');
    const texto = v.texto(q.get('q'), 'búsqueda', { max: 60, opcional: true });
    const pagina = v.entero(Number(q.get('pagina') || 0), 'página', { min: 0, max: 1000 });
    const digitos = texto.replace(/\D/g, '');
    const conds = [], bind = [];
    if (texto) {
      conds.push(digitos.length >= 3 ? '(cl.nombre LIKE ? OR cl.celular LIKE ?)' : 'cl.nombre LIKE ?');
      bind.push(`%${texto}%`);
      if (digitos.length >= 3) bind.push(`%${digitos}%`);
    }
    if (!sesion.esPropietaria) { conds.push('EXISTS (SELECT 1 FROM citas x WHERE x.clienta_id = cl.id AND x.colaboradora_id = ?)'); bind.push(sesion.id); }
    const etiqueta = q.get('etiqueta') ? v.entero(Number(q.get('etiqueta')), 'etiqueta', { min: 1 }) : null;
    if (etiqueta) { conds.push('EXISTS (SELECT 1 FROM clienta_etiquetas ce WHERE ce.clienta_id = cl.id AND ce.etiqueta_id = ?)'); bind.push(etiqueta); }
    conds.push("cl.celular NOT LIKE 'eliminada-%'");
    const { results } = await db.prepare(
      `SELECT cl.id, cl.nombre, cl.celular, cl.notas, cl.cumpleanos,
              (SELECT GROUP_CONCAT(etiqueta_id) FROM clienta_etiquetas ce WHERE ce.clienta_id = cl.id) AS etiquetas,
              (SELECT COUNT(*) FROM citas c WHERE c.clienta_id = cl.id AND c.estado <> 'cancelada') AS citas,
              (SELECT COUNT(*) FROM citas c WHERE c.clienta_id = cl.id AND c.estado = 'no_asistio') AS faltas,
              (SELECT MAX(fecha) FROM citas c WHERE c.clienta_id = cl.id AND c.estado <> 'cancelada') AS ultima
         FROM clientas cl ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}
        ORDER BY ultima IS NULL, ultima DESC, cl.nombre LIMIT 51 OFFSET ?`
    ).bind(...bind, pagina * 50).all();
    return { clientas: results.slice(0, 50).map((c) => ({ ...c, etiquetas: c.etiquetas ? c.etiquetas.split(',').map(Number) : [] })), hay_mas: results.length > 50 };
  });

  r.get('/api/panel/clientas/:id', 'sesion', async ({ db, sesion, params }) => {
    exigir(sesion, 'ver_clientas');
    const id = v.entero(Number(params.id), 'clienta', { min: 1 });
    const cl = await db.prepare('SELECT * FROM clientas WHERE id = ?').bind(id).first();
    if (!cl) falla(404, 'La clienta no existe.');
    const filtro = sesion.esPropietaria ? '' : 'AND ci.colaboradora_id = ?';
    const { results } = await db.prepare(
      `SELECT ci.id, ci.codigo, ci.fecha, ci.inicio, ci.fin, ci.estado, ci.precio_total, co.nombre AS colaboradora,
              (SELECT GROUP_CONCAT(nombre, ' + ') FROM cita_servicios cs WHERE cs.cita_id = ci.id) AS servicios
         FROM citas ci JOIN colaboradoras co ON co.id = ci.colaboradora_id
        WHERE ci.clienta_id = ? ${filtro} ORDER BY ci.fecha DESC, ci.inicio DESC LIMIT 200`
    ).bind(id, ...(sesion.esPropietaria ? [] : [sesion.id])).all();
    if (!sesion.esPropietaria && !results.length) falla(403, 'No has atendido a esta clienta.');
    const { results: et } = await db.prepare('SELECT etiqueta_id FROM clienta_etiquetas WHERE clienta_id = ?').bind(id).all();
    return {
      clienta: { ...cl, etiquetas: et.map((x) => x.etiqueta_id) }, citas: results,
      fidelidad: fidelidad(results.filter((x) => x.estado === 'asistio').map((x) => x.fecha), ahoraBogota().fecha),
    };
  });

  r.put('/api/panel/clientas/:id', 'propietaria', async ({ db, params, body }) => {
    const id = v.entero(Number(params.id), 'clienta', { min: 1 });
    try {
      // El selector de calendario manda AAAA-MM-DD; se guarda solo mes y día (MM-DD).
      let cumple = String(body.cumpleanos || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cumple)) cumple = cumple.slice(5);
      if (cumple && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(cumple)) falla(400, 'Cumpleaños: usa el formato MM-DD.');
      await db.prepare('UPDATE clientas SET nombre = ?, celular = ?, email = ?, notas = ?, preferencias = ?, cumpleanos = ? WHERE id = ?').bind(
        v.texto(body.nombre, 'nombre', { min: 2, max: 80 }), v.celular(body.celular), v.email(body.email),
        v.texto(body.notas, 'notas', { max: 1000, opcional: true }), v.texto(body.preferencias, 'preferencias', { max: 500, opcional: true }), cumple, id,
      ).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) falla(409, 'Ya existe otra clienta con ese celular.');
      throw e;
    }
    return { ok: true };
  });

  // Las chicas también anotan lo que saben de sus clientas (preferencias, notas, cumpleaños); nombre y celular solo Erika.
  r.patch('/api/panel/clientas/:id', 'sesion', async ({ db, sesion, params, body }) => {
    exigir(sesion, 'ver_clientas');
    const id = v.entero(Number(params.id), 'clienta', { min: 1 });
    if (!sesion.esPropietaria) {
      const atendida = await db.prepare('SELECT 1 FROM citas WHERE clienta_id = ? AND colaboradora_id = ? LIMIT 1').bind(id, sesion.id).first();
      if (!atendida) falla(403, 'No has atendido a esta clienta.');
    }
    let cumple = String(body.cumpleanos || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cumple)) cumple = cumple.slice(5);
    if (cumple && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(cumple)) falla(400, 'Cumpleaños: usa el formato MM-DD.');
    const r1 = await db.prepare('UPDATE clientas SET notas = ?, preferencias = ?, cumpleanos = ? WHERE id = ?').bind(
      v.texto(body.notas, 'notas', { max: 1000, opcional: true }), v.texto(body.preferencias, 'preferencias', { max: 500, opcional: true }), cumple, id,
    ).run();
    if (!r1.meta.changes) falla(404, 'La clienta no existe.');
    return { ok: true };
  });

  // ---------- resumen ----------
  r.get('/api/panel/resumen', 'sesion', async ({ db, sesion }) => {
    const hoy = ahoraBogota().fecha;
    const inicioMes = hoy.slice(0, 8) + '01';
    const filtro = sesion.esPropietaria ? '' : 'AND colaboradora_id = ?';
    const b = sesion.esPropietaria ? [] : [sesion.id];
    const [dia, semana, mes] = await db.batch([
      db.prepare(`SELECT COUNT(*) AS citas, SUM(CASE WHEN estado = 'asistio' THEN 1 ELSE 0 END) AS atendidas, COALESCE(SUM(precio_total), 0) AS valor FROM citas WHERE fecha = ? AND estado IN ${ESTADOS_ACTIVOS} ${filtro}`).bind(hoy, ...b),
      db.prepare(`SELECT COUNT(*) AS citas, COALESCE(SUM(precio_total), 0) AS valor FROM citas WHERE fecha BETWEEN ? AND ? AND estado IN ${ESTADOS_ACTIVOS} ${filtro}`).bind(hoy, sumarDias(hoy, 6), ...b),
      db.prepare(`SELECT SUM(CASE WHEN estado = 'no_asistio' THEN 1 ELSE 0 END) AS faltas, SUM(CASE WHEN estado = 'cancelada' THEN 1 ELSE 0 END) AS canceladas, SUM(CASE WHEN origen = 'web' THEN 1 ELSE 0 END) AS web, COUNT(*) AS total FROM citas WHERE fecha BETWEEN ? AND ? ${filtro}`).bind(inicioMes, hoy, ...b),
    ]);
    return { hoy, dia: dia.results[0], semana: semana.results[0], mes: mes.results[0] };
  });
}

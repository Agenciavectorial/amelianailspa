// Cuentas del spa: comisiones por chica y por servicio, ingresos repartidos por servicio y resúmenes.
// Funciones puras (sin base de datos) para poder probarlas solas; las rutas están en rutas/cuentas.js.

/** % que le toca a una chica por un servicio: el del servicio si Erika lo definió, si no el general. */
export function pctDe(tabla, colaboradoraId, servicioId) {
  const c = tabla.get(colaboradoraId);
  if (!c) return 0;
  if (servicioId != null && c.servicios.has(servicioId)) return c.servicios.get(servicioId);
  return c.general;
}

/**
 * Reparte un cobro entre los servicios de la cita. Con precios, en proporción a cada precio; sin precios, en partes iguales.
 * Devuelve [{servicio_id, nombre, monto}] con montos enteros que suman exactamente `monto`.
 */
export function repartir(monto, lineas) {
  if (!lineas.length) return [{ servicio_id: null, nombre: 'Venta', monto }];
  const conPrecio = lineas.every((l) => l.precio > 0);
  const base = conPrecio ? lineas.reduce((a, l) => a + l.precio, 0) : lineas.length;
  let asignado = 0;
  return lineas.map((l, i) => {
    const parte = i === lineas.length - 1 ? monto - asignado : Math.round((monto * (conPrecio ? l.precio : 1)) / base);
    asignado += parte;
    return { servicio_id: l.servicio_id ?? null, nombre: l.nombre, monto: parte };
  });
}

/** Comisión en pesos (redondeada a pesos enteros) de un cobro. */
export function calcularComision(tabla, colaboradoraId, monto, lineas) {
  return Math.round(repartir(monto, lineas).reduce((a, p) => a + (p.monto * pctDe(tabla, colaboradoraId, p.servicio_id)) / 100, 0));
}

/** Arma la tabla de porcentajes a partir de las filas de la base. */
export function tablaComisiones(colaboradoras, porServicio) {
  const t = new Map();
  for (const c of colaboradoras) t.set(c.id, { general: Number(c.comision_pct) || 0, servicios: new Map() });
  for (const x of porServicio) t.get(x.colaboradora_id)?.servicios.set(x.servicio_id, Number(x.pct));
  return t;
}

/** Lunes (AAAA-MM-DD) de la semana de una fecha. */
export function lunesDe(fecha) {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Resumen a partir de los ingresos ya repartidos por servicio y de los gastos.
 * @param {{fecha, colaboradora_id, servicio_id, nombre, monto, comision, costo, propina, metodo, ticket}[]} partes
 */
export function resumir(partes, gastos = [], { agrupar = 'dia' } = {}) {
  const sum = (l, k) => l.reduce((a, x) => a + (x[k] || 0), 0);
  const clave = (f) => (agrupar === 'mes' ? f.slice(0, 7) : agrupar === 'semana' ? lunesDe(f) : f);
  const serie = new Map();
  for (const p of partes) {
    const k = clave(p.fecha);
    const s = serie.get(k) || { periodo: k, ingresos: 0, gastos: 0 };
    s.ingresos += p.monto;
    serie.set(k, s);
  }
  for (const g of gastos) {
    const k = clave(g.fecha);
    const s = serie.get(k) || { periodo: k, ingresos: 0, gastos: 0 };
    s.gastos += g.monto;
    serie.set(k, s);
  }
  const porServicio = new Map();
  for (const p of partes) {
    const k = p.servicio_id ?? 'x:' + p.nombre;
    const s = porServicio.get(k) || { servicio_id: p.servicio_id ?? null, nombre: p.nombre, cantidad: 0, ingresos: 0, costo: 0, comision: 0 };
    s.cantidad++; s.ingresos += p.monto; s.costo += p.costo || 0; s.comision += p.comision || 0;
    porServicio.set(k, s);
  }
  const servicios = [...porServicio.values()].map((s) => ({ ...s, utilidad: s.ingresos - s.costo - s.comision }))
    .sort((a, b) => b.ingresos - a.ingresos);
  const porChica = new Map();
  for (const p of partes) {
    const s = porChica.get(p.colaboradora_id) || { colaboradora_id: p.colaboradora_id, ingresos: 0, comision: 0, propinas: 0, servicios: 0 };
    s.ingresos += p.monto; s.comision += p.comision || 0; s.propinas += p.propina || 0; s.servicios++;
    porChica.set(p.colaboradora_id, s);
  }
  const porMetodo = {};
  for (const p of partes) porMetodo[p.metodo] = (porMetodo[p.metodo] || 0) + p.monto;
  const tickets = new Set(partes.map((p) => p.ticket));
  const ingresos = sum(partes, 'monto');
  const comisiones = sum(partes, 'comision');
  const costos = sum(partes, 'costo');
  const totalGastos = sum(gastos, 'monto');
  const masRentable = servicios.filter((s) => s.servicio_id != null).sort((a, b) => b.utilidad - a.utilidad)[0] || null;
  return {
    ingresos, propinas: sum(partes, 'propina'), comisiones, costos, gastos: totalGastos,
    utilidad: ingresos - comisiones - costos - totalGastos,
    tickets: tickets.size, ticket_promedio: tickets.size ? Math.round(ingresos / tickets.size) : 0,
    serie: [...serie.values()].sort((a, b) => a.periodo.localeCompare(b.periodo)),
    servicios, chicas: [...porChica.values()].sort((a, b) => b.ingresos - a.ingresos),
    metodos: Object.entries(porMetodo).map(([metodo, total]) => ({ metodo, total })).sort((a, b) => b.total - a.total),
    mas_rentable: masRentable,
  };
}

/** Gastos hormiga: muchos gastos pequeños que juntos pesan. */
export function gastosHormiga(gastos, { umbral = 20000, alerta = 150000 } = {}) {
  const chicos = gastos.filter((g) => g.monto <= umbral);
  const total = chicos.reduce((a, g) => a + g.monto, 0);
  const porConcepto = new Map();
  for (const g of chicos) {
    const k = (g.concepto || '').trim().toLowerCase();
    const x = porConcepto.get(k) || { concepto: g.concepto, veces: 0, total: 0 };
    x.veces++; x.total += g.monto;
    porConcepto.set(k, x);
  }
  return {
    umbral, total, cantidad: chicos.length, alerta: total >= alerta,
    top: [...porConcepto.values()].sort((a, b) => b.total - a.total).slice(0, 5),
  };
}

export const TIPOS_AJUSTE = { bono: 1, descuento: -1, adelanto: -1 };

/**
 * Nómina de cada chica en un periodo: lo que generó, su comisión, propinas, bonos, descuentos, adelantos,
 * lo ya pagado y lo que falta por pagar.
 *   a_pagar = comisión + propinas + bonos − descuentos − adelantos − cuotas de préstamos (los sábados)
 *   le_deja_al_spa = generado − comisión − costo de materiales
 * @param {{colaboradora_id, servicio_id, nombre, monto, comision, costo, propina, ticket}[]} partes
 * @param {{colaboradora_id, tipo, monto}[]} ajustes
 * @param {{colaboradora_id, monto}[]} pagos
 * @param {number[]} ids chicas que deben salir aunque no tengan movimientos
 */
export function liquidar(partes, ajustes = [], pagos = [], ids = []) {
  const m = new Map();
  const de = (id) => {
    if (!m.has(id)) {
      m.set(id, {
        colaboradora_id: id, servicios: 0, clientas: new Set(), generado: 0, comision: 0, propinas: 0, costo: 0,
        bonos: 0, descuentos: 0, adelantos: 0, prestamos: 0, pagado: 0, por_servicio: new Map(),
      });
    }
    return m.get(id);
  };
  for (const id of ids) de(id);
  for (const p of partes) {
    if (p.colaboradora_id == null) continue;
    const x = de(p.colaboradora_id);
    x.servicios++; x.clientas.add(p.ticket); x.generado += p.monto; x.comision += p.comision || 0;
    x.propinas += p.propina || 0; x.costo += p.costo || 0;
    const k = p.servicio_id ?? 'x:' + p.nombre;
    const s = x.por_servicio.get(k) || { nombre: p.nombre, cantidad: 0, generado: 0, comision: 0 };
    s.cantidad++; s.generado += p.monto; s.comision += p.comision || 0;
    x.por_servicio.set(k, s);
  }
  for (const a of ajustes) {
    const x = de(a.colaboradora_id);
    if (a.tipo === 'bono') x.bonos += a.monto;
    else if (a.tipo === 'descuento') x.descuentos += a.monto;
    else if (a.tipo === 'adelanto') x.adelantos += a.monto;
    else if (a.tipo === 'prestamo') x.prestamos += a.monto;
  }
  for (const p of pagos) de(p.colaboradora_id).pagado += p.monto;
  return [...m.values()].map((x) => {
    const a_pagar = x.comision + x.propinas + x.bonos - x.descuentos - x.adelantos - x.prestamos;
    return {
      colaboradora_id: x.colaboradora_id, servicios: x.servicios, clientas: x.clientas.size, generado: x.generado,
      ticket_promedio: x.clientas.size ? Math.round(x.generado / x.clientas.size) : 0,
      comision: x.comision, propinas: x.propinas, bonos: x.bonos, descuentos: x.descuentos, adelantos: x.adelantos, prestamos: x.prestamos,
      a_pagar, pagado: x.pagado, pendiente: a_pagar - x.pagado,
      le_deja_al_spa: x.generado - x.comision - x.costo,
      por_servicio: [...x.por_servicio.values()].sort((a, b) => b.generado - a.generado),
    };
  }).sort((a, b) => b.generado - a.generado);
}

// ---------- préstamos al equipo: cuota fija cada sábado ----------
const msDia = 864e5;
const aFecha = (ms) => new Date(ms).toISOString().slice(0, 10);
const deFecha = (f) => Date.parse(f + 'T12:00:00Z');

/** Primer sábado en o después de una fecha. */
export function primerSabado(fecha) {
  const d = new Date(deFecha(fecha));
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Cuotas de un préstamo que caen entre dos fechas (inclusive): [{fecha, monto, numero}].
 * La última cuota es lo que falte para completar el total.
 */
export function cuotasPrestamo(p, desde, hasta) {
  const inicio = primerSabado(p.inicio);
  const n = Math.ceil(p.total / p.cuota);
  const i0 = Math.max(0, Math.ceil((deFecha(desde) - deFecha(inicio)) / (7 * msDia)));
  const i1 = Math.min(n - 1, Math.floor((deFecha(hasta) - deFecha(inicio)) / (7 * msDia)));
  const out = [];
  for (let i = i0; i <= i1; i++) {
    out.push({ fecha: aFecha(deFecha(inicio) + i * 7 * msDia), monto: i === n - 1 ? p.total - p.cuota * (n - 1) : p.cuota, numero: i + 1 });
  }
  return out;
}

/** Estado de un préstamo a una fecha: lo descontado, el saldo, cuántas cuotas van y la próxima. */
export function estadoPrestamo(p, hoy) {
  const n = Math.ceil(p.total / p.cuota);
  const hechas = cuotasPrestamo(p, p.inicio, hoy);
  const descontado = hechas.reduce((a, c) => a + c.monto, 0);
  const proxima = descontado < p.total ? cuotasPrestamo(p, aFecha(deFecha(hoy) + msDia), aFecha(deFecha(hoy) + 8 * msDia))[0] || null : null;
  return { descontado, saldo: p.total - descontado, cuotas: n, cuotas_hechas: hechas.length, proxima, terminado: descontado >= p.total };
}

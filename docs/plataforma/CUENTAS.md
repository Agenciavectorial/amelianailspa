# Cuentas (reemplaza el Excel de Erika)

Panel → **Cuentas**. Los datos viven en la base (D1) y se ven iguales en todos los celulares y computadores.

## Quién ve qué

| | Erika (propietaria) | Cada chica |
|---|---|---|
| Ingresos | Todo el spa, por día/semana/mes, por servicio, por chica y por método de pago | Solo lo suyo: hoy, semana, mes |
| Comisiones | Las define (general y por servicio) y ve las de todas | Ve su % y cuánto gana |
| Nómina (Equipo) | Lo que genera y gana cada chica, bonos, descuentos, adelantos y pagos | "Tu pago": lo suyo del periodo, con sus bonos, descuentos y pagos recibidos |
| Corregir cobros y comisiones | Sí (valor, propina, método y comisión a mano) | No |
| Cambiar servicios de una cita | Sí, con precio especial por servicio | En sus citas: agrega o quita servicios del catálogo y adicionales con su valor |
| Gastos, metas, deudas | Sí | No |
| Ventas sin cita | Para cualquier chica y cualquier fecha | Solo a su nombre, de hoy o de los 2 días anteriores |

## Comisiones

- Cada chica tiene un **% general** y, si Erika quiere, un **% por servicio** (ese manda).
- Se calculan en **pesos enteros** al registrar el cobro y quedan guardadas ("congeladas"): si Erika cambia un
  porcentaje, lo ya cobrado no cambia. Para recalcular un mes con los % nuevos: Comisiones → "Recalcular este mes".
- En una cita con varios servicios, el cobro se reparte en proporción al precio de cada uno (sin precios, en partes iguales).
- Las propinas son 100 % de la chica y se muestran aparte.

## Utilidad

`utilidad = ingresos − comisiones − costo de materiales − gastos`

El **costo de materiales** se pone en cada servicio (Servicios y combos → editar). Con eso Cuentas muestra la utilidad por
servicio y el **servicio más rentable**. El **ticket promedio** es ingresos ÷ clientas atendidas (cada cita cobrada o venta).

## Gastos hormiga

Gastos pequeños (por defecto de $20.000 o menos) que juntos pesan. Si en el periodo suman más del tope
(por defecto $150.000) sale un aviso con lo que más se repite (ej. "Tinto 12×"). Ambos valores se cambian en
Reglas y módulos.

## Metas y deudas

- **Metas** de ahorro o inversión (ej. "Máquina de pedicure"): objetivo, fecha opcional, aportes (y retiros en negativo).
  Si tiene fecha, dice cuánto ahorrar al mes.
- **Deudas y préstamos** ("yo debo" o "me deben"): total, número de cuotas, día de pago. Muestra saldo, cuotas pagadas y la
  próxima fecha (avisa 3 días antes). Se cierra sola al pagar el total.

## Sincronización

Cada cambio (cobro, venta, gasto, cita…) queda en el registro; los paneles abiertos preguntan cada 20 s y al volver a la app,
y recargan la pantalla. Antes solo se avisaban citas nuevas/movidas/canceladas de *otras* personas: por eso un cobro hecho en un
celular no aparecía en los demás (ni en el computador de la misma persona). Corregido en `/api/panel/novedades`.

## Nómina del equipo (Cuentas → Equipo)

Usa el mismo periodo de arriba (día, semana, mes, año o fechas libres), así Erika paga por semana, quincena o mes.

- **Quién genera más:** lo que generó cada chica y cuánto *le deja al spa* (generado − su comisión − costo de materiales).
- **Tarjeta de cada chica:** servicios, clientas, generado, ticket promedio y la cuenta de su pago:

  `total a pagar = comisión + propinas + bonos − descuentos − adelantos`

- **Bonos, descuentos y adelantos/vales:** "+ Bono o descuento". Quedan con fecha y concepto, y la chica los ve.
- **Registrar pago:** valor, método y periodo pagado. "Falta por pagar" resta los pagos cuyo periodo cabe completo en el
  que se está viendo (un pago semanal sí cuenta al ver el mes; un pago mensual no cuenta al ver una sola semana).
- **Ver detalle y corregir:** cada servicio de la chica con ✎ para corregir valor, propina, método o **comisión a mano**.
  La comisión vacía vuelve a ser automática. Una comisión puesta a mano no la cambian "Recalcular" ni los cambios de servicios.

## Cambios en la cita (servicios y adicionales)

En la cita → **Cambiar o agregar servicios**:

- Quitar o cambiar un servicio (la clienta cambió de idea) y agregar otros del catálogo.
- **Adicional** que no está en el catálogo (ej. "Diseño en 2 uñas"): nombre, valor y minutos.
- Erika puede poner **precio especial** a cada servicio de esa cita (no cambia el catálogo).
- Por defecto la hora de salida se ajusta a la nueva duración. Si el tiempo extra se cruza con la siguiente cita, no deja
  guardar así: se desmarca "Ajustar la hora de salida" o se mueve la otra cita. Nunca quedan dos citas encimadas.
- Si ya se había cobrado, la comisión del cobro se recalcula con los servicios nuevos y la cita muestra lo que falta por cobrar.
- Cada cambio queda en el historial de la cita.

Erika también puede **cambiar la clienta** de una cita (quedó a nombre de otra persona). Las chicas pueden anotar
preferencias, notas y cumpleaños de las clientas que han atendido (si tienen el permiso de ver clientas); nombre y celular solo Erika.

## Ahorro de los domingos (Cuentas → Metas)

Interruptor "Ahorro de los domingos" (viene **activado** desde la migración 0019, a pedido de Erika). Activado:

- Se crea (una sola vez) la meta **Ahorro domingos**, que se llena sola con lo que le queda al spa cada domingo:
  `entró − comisiones − materiales − gastos de ese domingo`. Cuenta desde el día de activación.
- Las comisiones del domingo se pagan normal: Cuentas → Equipo sigue mostrando la semana completa (lunes a domingo).
- En Resumen, Ventas y Gastos la **semana va de lunes a sábado**, y el Resumen muestra el domingo aparte con lo que va al ahorro.
- Al apagarlo, lo acumulado queda guardado como un aporte de la meta (no se pierde) y la semana vuelve a ser de lunes a domingo.

## Préstamos al equipo (Cuentas → Comisiones)

Zona desplegable **Préstamos al equipo**: Erika presta a una chica un valor y fija una **cuota que se descuenta cada sábado**
de lo que se le paga, desde el primer sábado de la fecha de inicio, hasta completar el total (la última cuota es lo que falte).

- Las cuotas no se guardan una por una: se calculan con total, cuota e inicio. Salen en Equipo (fila "Cuota de préstamo")
  y en "Tu pago" de la chica, con su saldo y la próxima cuota.
- Si se cambia el valor o la cuota cuando ya hubo descuentos, lo descontado se respeta: el préstamo se cierra en lo ya
  descontado y el saldo sigue en uno nuevo desde el día siguiente. Así las semanas ya pagadas no cambian.
- "Ya pagó todo" deja de descontar desde ese momento.
- Si en una semana los descuentos superan lo ganado, la tarjeta dice "Queda debiendo".

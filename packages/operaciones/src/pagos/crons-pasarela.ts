/**
 * @module @ruiz/operaciones/pagos/crons-pasarela
 * Tareas automáticas de cobranza digital Quentli: generación anticipada de facturas,
 * actualización de recargos en cobros vencidos, conciliación contra Quentli y
 * reprocesamiento de webhooks fallidos.
 */

import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { hoyMx, sumarDias } from '@ruiz/dominio'
import { type ClienteQuentli, validarIdQuentli } from '@ruiz/quentli'
import { and, asc, count, eq, gt, gte, inArray, isNotNull, isNull, like, lt, lte, notExists, or, sql } from 'drizzle-orm'
import { type Contexto } from '../contexto'
import type { ServicioCorreo } from '../infra/correo'
import { logger } from '../infra/logger'
import { type AvanceRecorrido, type OpcionesRecorrido, recorrerPorPaginas } from '../jobs'
import { enTransaccion } from '../transaccion'
import { cargarEstadoCuentaEnDb } from './estado-cuenta'
import { procesarWebhookQuentli, registrarPagoDePasarela } from './pasarela'

const { clientes, cobros, cuotas, eventosPasarela, pagos, ventas } = esquema

function exigirCron(ctx: Contexto) {
  if (ctx.actor.tipo !== 'sistema' || ctx.actor.proceso !== 'cron') {
    throw new ErrorDePermiso('cancelar_apartado')
  }
}

/**
 * Detecta ventas en estado `en_enganche` cuya `enganche_vence_fecha` ya venció sin cubrir
 * el enganche o sin formalizarse. Por política operativa, nunca cancela ventas ni libera lotes
 * automáticamente: únicamente registra alerta para revisión y cancelación manual del personal.
 */
export async function vencerEnganches(
  ctx: Contexto,
): Promise<{ vencidos: number; requierenRevisionStaff: number; ventasPendientesIds: number[] }> {
  exigirCron(ctx)
  const hoy = hoyMx(ctx.ahora)
  const candidatas = await ctx.db
    .select({ id: ventas.id })
    .from(ventas)
    .where(and(eq(ventas.estado, 'en_enganche'), lt(ventas.engancheVenceFecha, hoy)))
    .orderBy(asc(ventas.id))
    .limit(500)

  const ventasPendientesIds: number[] = []
  for (const { id: ventaId } of candidatas) {
    const cuenta = await cargarEstadoCuentaEnDb(ctx.db, ventaId, ctx.ahora)
    if (cuenta.venta.estado !== 'en_enganche' || !cuenta.venta.engancheVenceFecha || cuenta.venta.engancheVenceFecha >= hoy) {
      continue
    }
    const enganchePendiente = cuenta.saldos.filter((c) => c.tipo === 'enganche').reduce((s, c) => s + c.pendienteTotalCentavos, 0)
    if (cuenta.venta.formalizadaAt === null || enganchePendiente > 0) {
      ventasPendientesIds.push(ventaId)
    }
  }

  if (ventasPendientesIds.length > 0) {
    logger.warn(
      { cantidad: ventasPendientesIds.length, ventasPendientesIds },
      'Ventas en_enganche con plazo vencido requieren revisión y cancelación manual del personal',
    )
  }

  return { vencidos: 0, requierenRevisionStaff: ventasPendientesIds.length, ventasPendientesIds }
}

/**
 * Crea cobros y facturas en Quentli para cuotas vigentes de ventas activas que vencen
 * en los próximos 7 días y aún no tienen cobro pendiente.
 *
 * F-16: las cuotas que ya tienen cobro pendiente se descartan en la consulta y el resto se recorre
 * por páginas con cursor (`opciones.desdeId` continúa donde se quedó la corrida anterior).
 */
export async function prepararCobrosProximos(
  ctx: Contexto,
  quentli: ClienteQuentli,
  opciones?: OpcionesRecorrido,
): Promise<{ creados: number; errores: number } & AvanceRecorrido> {
  exigirCron(ctx)
  const hoy = hoyMx(ctx.ahora)
  const limite = sumarDias(hoy, 7)

  const sinCobroPendiente = notExists(
    ctx.db
      .select({ uno: sql`1` })
      .from(cobros)
      .where(and(eq(cobros.ventaId, cuotas.ventaId), eq(cobros.estado, 'pendiente'), or(eq(cobros.cuotaId, cuotas.id), isNull(cobros.cuotaId)))),
  )
  const filtro = and(
    eq(ventas.estado, 'activa'),
    eq(cuotas.estado, 'vigente'),
    inArray(cuotas.tipo, ['mensualidad', 'convenio']),
    gte(cuotas.fechaVencimiento, hoy),
    lte(cuotas.fechaVencimiento, limite),
    sinCobroPendiente,
  )

  let creados = 0
  let errores = 0
  const avance = await recorrerPorPaginas(
    opciones,
    {
      pagina: (despuesDeId, n) =>
        ctx.db
          .select({ id: cuotas.id, ventaId: cuotas.ventaId, numero: cuotas.numero, fechaVencimiento: cuotas.fechaVencimiento })
          .from(cuotas)
          .innerJoin(ventas, eq(ventas.id, cuotas.ventaId))
          .where(and(filtro, gt(cuotas.id, despuesDeId)))
          .orderBy(asc(cuotas.id))
          .limit(n),
      contarDespuesDe: async (id) => {
        const [r] = await ctx.db
          .select({ n: count() })
          .from(cuotas)
          .innerJoin(ventas, eq(ventas.id, cuotas.ventaId))
          .where(and(filtro, gt(cuotas.id, id)))
        return r?.n ?? 0
      },
    },
    async (c) => {
      try {
        const hecho = await enTransaccion(ctx, async (tx) => {
          // F-15: bloquear la venta ANTES de revisar si ya existe el cobro. Así dos corridas encimadas
          // se forman en fila y la segunda ve el cobro que creó la primera.
          const cuenta = await cargarEstadoCuentaEnDb(tx, c.ventaId, ctx.ahora, { bloquear: true })
          const yaExiste = await tx
            .select({ id: cobros.id })
            .from(cobros)
            .where(
              and(
                eq(cobros.ventaId, c.ventaId),
                eq(cobros.estado, 'pendiente'),
                or(eq(cobros.cuotaId, c.id), isNull(cobros.cuotaId)),
              ),
            )
            .limit(1)
          if (yaExiste.length > 0) return false

          const saldo = cuenta.saldos.find((s) => s.cuotaId === c.id)
          if (!saldo || saldo.pendienteTotalCentavos <= 0) return false

          const [cli] = await tx.select().from(clientes).where(eq(clientes.id, cuenta.venta.clienteId))
          let qCus = cli?.quentliCustomerId ?? null
          if (!qCus) {
            qCus = await quentli.buscarOCrearCliente({
              externalId: String(cuenta.venta.clienteId),
              nombre: cuenta.clienteNombre,
              email: cli?.email,
              telefono: cli?.telefono,
            })
            await tx.update(clientes).set({ quentliCustomerId: qCus, updatedAt: ctx.ahora }).where(eq(clientes.id, cuenta.venta.clienteId))
          }

          const desglose = {
            capital: saldo.capitalPendienteCentavos,
            recargo: saldo.recargoPendienteCentavos,
            cargosExtra: saldo.cargosPendientesCentavos,
            cargosDetalle: saldo.cargosDetalle.filter((x) => x.pendienteCentavos > 0).map((x) => ({ cargoExtraId: x.cargoExtraId, montoCentavos: x.pendienteCentavos })),
          }

          const [nuevoCobro] = await tx
            .insert(cobros)
            .values({
              ventaId: cuenta.venta.id,
              clienteId: cuenta.venta.clienteId,
              tipo: 'cuota',
              cuotaId: c.id,
              montoCentavos: saldo.pendienteTotalCentavos,
              desglose,
              createdAt: ctx.ahora,
              updatedAt: ctx.ahora,
            })
            .returning()

          const fac = await quentli.crearFactura({
            customerId: qCus,
            dueDateISO: c.fechaVencimiento,
            items: [{ nombre: `Cuota ${c.numero} · Lote ${cuenta.lote.clave} (Venta #${cuenta.venta.id})`, montoCentavos: saldo.pendienteTotalCentavos }],
            metadata: { cobro_id: String(nuevoCobro!.id), cuota_id: String(c.id), venta_id: String(cuenta.venta.id), cliente_id: String(cuenta.venta.clienteId) },
          })

          await tx.update(cobros).set({ pasarelaObjetoId: fac.id, urlPago: fac.url, updatedAt: ctx.ahora }).where(eq(cobros.id, nuevoCobro!.id))
          return true
        })
        if (hecho) creados++
      } catch (e) {
        errores++
        logger.error({ cuotaId: c.id, ventaId: c.ventaId, err: e instanceof Error ? e.message : 'error' }, 'Error al preparar cobro próximo en Quentli')
      }
    },
  )
  return { creados, errores, ...avance }
}

/**
 * Recalcula los cobros pendientes vencidos y actualiza su monto en Quentli (recargo del día).
 * Para facturas individuales (`inv_*`) actualiza el monto o registra el pago (N-01); para sesiones
 * multi-cuota (`ps_*`, `cuotaId = null`) reconcilia si ya están pagadas o las cancela si su monto quedó desfasado.
 *
 * F-16: recorre TODOS los cobros pendientes por páginas con cursor. Antes tomaba siempre los 200 más
 * antiguos (los de clientes morosos permanentes) y los demás nunca recibían el recargo ni el sondeo
 * de pago, que es la red de seguridad si se pierde el webhook.
 */
export async function actualizarCobrosVencidos(
  ctx: Contexto,
  quentli: ClienteQuentli,
  correo?: ServicioCorreo,
  opciones?: OpcionesRecorrido,
): Promise<{ actualizados: number; registrados: number; errores: number } & AvanceRecorrido> {
  exigirCron(ctx)
  const filtro = and(eq(cobros.estado, 'pendiente'), inArray(cobros.tipo, ['cuota', 'apartado', 'enganche']), isNotNull(cobros.pasarelaObjetoId))

  let actualizados = 0
  let registrados = 0
  let errores = 0
  const avance = await recorrerPorPaginas(
    opciones,
    {
      pagina: (despuesDeId, n) =>
        ctx.db
          .select()
          .from(cobros)
          .where(and(filtro, gt(cobros.id, despuesDeId)))
          .orderBy(asc(cobros.id))
          .limit(n),
      contarDespuesDe: async (id) => {
        const [r] = await ctx.db
          .select({ n: count() })
          .from(cobros)
          .where(and(filtro, gt(cobros.id, id)))
        return r?.n ?? 0
      },
    },
    async (cobro) => {
      if (!cobro.pasarelaObjetoId) return
      try {
        if ((cobro.tipo === 'apartado' || cobro.tipo === 'enganche') && cobro.pasarelaObjetoId.startsWith('ps_')) {
          const ses = await quentli.obtenerSesionPago(cobro.pasarelaObjetoId)
          if (!ses) return
          if (ses.pagada) {
            const r = await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
            if (r.resultado === 'registrado') registrados++
          } else if (ses.status === 'CANCELED' || ses.status === 'EXPIRED') {
            await ctx.db
              .update(cobros)
              .set({ estado: 'cancelado', motivoRevision: `Sesión ${ses.status} en pasarela`, updatedAt: ctx.ahora })
              .where(eq(cobros.id, cobro.id))
            actualizados++
          }
          return
        }

        if (cobro.cuotaId === null && cobro.pasarelaObjetoId.startsWith('ps_')) {
          const ses = await quentli.obtenerSesionPago(cobro.pasarelaObjetoId)
          if (!ses) return
          if (ses.pagada) {
            const r = await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
            if (r.resultado === 'registrado') registrados++
            return
          }
          const cuenta = await cargarEstadoCuentaEnDb(ctx.db, cobro.ventaId, ctx.ahora)
          const cerrada = cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada'
          let sigueVigente = false
          if (!cerrada) {
            const cuotasPendientes = cuenta.saldos.filter((s) => s.pendienteTotalCentavos > 0)
            let acumTotal = 0
            let acumRecargo = 0
            let acumCargos = 0
            for (const s of cuotasPendientes) {
              acumTotal += s.pendienteTotalCentavos
              acumRecargo += s.recargoPendienteCentavos
              acumCargos += s.cargosPendientesCentavos
              if (
                acumTotal === cobro.montoCentavos &&
                acumRecargo === cobro.desglose.recargo &&
                acumCargos === cobro.desglose.cargosExtra
              ) {
                sigueVigente = true
                break
              }
              if (acumTotal > cobro.montoCentavos) break
            }
          }
          if (!sigueVigente) {
            await ctx.db.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, cobro.id))
            actualizados++
          }
          return
        }

        if (!cobro.cuotaId || !cobro.pasarelaObjetoId.startsWith('inv_')) return
        const fac = await quentli.obtenerFactura(cobro.pasarelaObjetoId)
        if (!fac) return
        if (fac.isPaid) {
          const r = await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
          if (r.resultado === 'registrado') registrados++
          return
        }
        if (fac.canceledAt !== null) {
          await ctx.db.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, cobro.id))
          actualizados++
          return
        }

        const accionInv = await enTransaccion(ctx, async (tx) => {
          const [cobroBloq] = await tx.select().from(cobros).where(eq(cobros.id, cobro.id)).for('update')
          if (!cobroBloq || cobroBloq.estado !== 'pendiente' || !cobroBloq.cuotaId || !cobroBloq.pasarelaObjetoId) {
            return 'ignorar' as const
          }
          const cuenta = await cargarEstadoCuentaEnDb(tx, cobroBloq.ventaId, ctx.ahora, { bloquear: true })
          const saldo = cuenta.saldos.find((s) => s.cuotaId === cobroBloq.cuotaId)
          const cerrada = cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada'
          if (cerrada || !saldo || saldo.pendienteTotalCentavos <= 0) {
            await tx
              .update(cobros)
              .set({ estado: 'cancelado', motivoRevision: cerrada ? 'Venta cerrada' : 'Cuota cubierta previamente', updatedAt: ctx.ahora })
              .where(eq(cobros.id, cobroBloq.id))
            return 'cancelar_en_pasarela' as const
          }
          if (saldo.pendienteTotalCentavos === cobroBloq.montoCentavos) return 'ignorar' as const

          await quentli.actualizarFactura(cobroBloq.pasarelaObjetoId, [
            { nombre: `Cuota ${saldo.numero} · Lote ${cuenta.lote.clave} (Venta #${cuenta.venta.id})`, montoCentavos: saldo.pendienteTotalCentavos },
          ])
          await tx
            .update(cobros)
            .set({
              montoCentavos: saldo.pendienteTotalCentavos,
              desglose: {
                capital: saldo.capitalPendienteCentavos,
                recargo: saldo.recargoPendienteCentavos,
                cargosExtra: saldo.cargosPendientesCentavos,
                cargosDetalle: saldo.cargosDetalle.filter((x) => x.pendienteCentavos > 0).map((x) => ({ cargoExtraId: x.cargoExtraId, montoCentavos: x.pendienteCentavos })),
              },
              updatedAt: ctx.ahora,
            })
            .where(eq(cobros.id, cobroBloq.id))
          return 'actualizado' as const
        })
        if (accionInv === 'cancelar_en_pasarela') {
          await quentli.cancelarFactura(cobro.pasarelaObjetoId).catch(() => {})
          actualizados++
        } else if (accionInv === 'actualizado') {
          actualizados++
        }
      } catch (e) {
        errores++
        logger.error({ cobroId: cobro.id, err: e instanceof Error ? e.message : 'error' }, 'Error al actualizar cobro vencido en Quentli')
      }
    },
  )

  return { actualizados, registrados, errores, ...avance }
}

export interface ReporteConciliacionQuentli {
  ok: boolean
  revisadosQuentli: number
  revisadosBase: number
  pagadoEnQuentliNoRegistrado: { objetoId: string; montoCentavos: number }[]
  registradoNoPagadoEnQuentli: { pagoId: number; objetoId: string | null; montoCentavos: number }[]
  montoDistinto: { objetoId: string; montoQuentli: number; montoBase: number }[]
  enRevision: { objetoId: string; cobroId: number }[]
}

/**
 * Conciliación diaria (PQ-18): compara todo lo pagado en Quentli contra `cobros` y `pagos`.
 */
export async function conciliarQuentli(ctx: Contexto, quentli: ClienteQuentli): Promise<ReporteConciliacionQuentli> {
  exigirCron(ctx)
  const [facturas, sesiones] = await Promise.all([quentli.listarFacturas(), quentli.listarSesiones()])
  const pagadosQuentli = new Map<string, number>()
  for (const f of facturas) if (f.isPaid) pagadosQuentli.set(f.id, f.amountPaidCentavos)
  for (const s of sesiones) if (s.pagada) pagadosQuentli.set(s.id, s.amountPaidCentavos)

  const [pagosPasarela, cobrosRevision] = await Promise.all([
    ctx.db
      .select({ id: pagos.id, montoCentavos: pagos.montoCentavos, referencia: pagos.referenciaExterna })
      .from(pagos)
      .where(and(eq(pagos.origen, 'pasarela'), eq(pagos.estado, 'vigente'))),
    ctx.db
      .select({ id: cobros.id, objetoId: cobros.pasarelaObjetoId })
      .from(cobros)
      .where(
        or(
          eq(cobros.estado, 'en_revision'),
          eq(cobros.estado, 'reembolsado'),
          eq(cobros.revisarReembolso, true),
          and(
            eq(cobros.estado, 'cancelado'),
            or(like(cobros.motivoRevision, '[Cancelado tras revisión]%'), like(cobros.motivoRevision, '[Revisión cerrada]%')),
          ),
        ),
      ),
  ])

  const cobroRevisionPorObj = new Map<string, number>()
  for (const cr of cobrosRevision) {
    if (cr.objetoId) cobroRevisionPorObj.set(cr.objetoId, cr.id)
  }

  const pagosPorRef = new Map<string, { pagoId: number; montoCentavos: number }>()
  const pagadoEnQuentliNoRegistrado: ReporteConciliacionQuentli['pagadoEnQuentliNoRegistrado'] = []
  const registradoNoPagadoEnQuentli: ReporteConciliacionQuentli['registradoNoPagadoEnQuentli'] = []
  const montoDistinto: ReporteConciliacionQuentli['montoDistinto'] = []
  const enRevision: ReporteConciliacionQuentli['enRevision'] = []

  for (const p of pagosPasarela) {
    if (!p.referencia) {
      registradoNoPagadoEnQuentli.push({ pagoId: p.id, objetoId: null, montoCentavos: p.montoCentavos })
      continue
    }
    pagosPorRef.set(p.referencia, { pagoId: p.id, montoCentavos: p.montoCentavos })
    const qMonto = pagadosQuentli.get(p.referencia)
    if (qMonto === undefined) {
      registradoNoPagadoEnQuentli.push({ pagoId: p.id, objetoId: p.referencia, montoCentavos: p.montoCentavos })
    } else if (qMonto !== p.montoCentavos) {
      montoDistinto.push({ objetoId: p.referencia, montoQuentli: qMonto, montoBase: p.montoCentavos })
    }
  }

  for (const [objetoId, montoCentavos] of pagadosQuentli) {
    if (!pagosPorRef.has(objetoId)) {
      const revId = cobroRevisionPorObj.get(objetoId)
      if (revId !== undefined) {
        enRevision.push({ objetoId, cobroId: revId })
      } else {
        pagadoEnQuentliNoRegistrado.push({ objetoId, montoCentavos })
      }
    }
  }

  const ok = pagadoEnQuentliNoRegistrado.length === 0 && registradoNoPagadoEnQuentli.length === 0 && montoDistinto.length === 0
  if (!ok) {
    logger.error(
      {
        noRegistrados: pagadoEnQuentliNoRegistrado.length,
        noPagadosEnPasarela: registradoNoPagadoEnQuentli.length,
        montosDistintos: montoDistinto.length,
        enRevision: enRevision.length,
      },
      'Diferencias detectadas en conciliación diaria de Quentli',
    )
  }

  return {
    ok,
    revisadosQuentli: pagadosQuentli.size,
    revisadosBase: pagosPasarela.length,
    pagadoEnQuentliNoRegistrado,
    registradoNoPagadoEnQuentli,
    montoDistinto,
    enRevision,
  }
}

export async function reprocesarEventosPasarela(
  ctx: Contexto,
  quentli: ClienteQuentli,
  secretoWebhook: string,
  correo?: ServicioCorreo,
): Promise<{ procesados: number; errores: number }> {
  exigirCron(ctx)
  const pendientes = await ctx.db
    .select()
    .from(eventosPasarela)
    .where(and(eq(eventosPasarela.firmaValida, true), isNull(eventosPasarela.procesadoAt), lt(eventosPasarela.intentos, 5)))
    .orderBy(asc(eventosPasarela.id))
    .limit(100)

  let procesados = 0
  let errores = 0
  for (const ev of pendientes) {
    const payload = ev.payload as { data?: { invoiceId?: string; sessionId?: string; invoice?: { id?: string }; session?: { id?: string } } }
    const objetoIdRaw = payload.data?.invoiceId ?? payload.data?.invoice?.id ?? payload.data?.sessionId ?? payload.data?.session?.id
    if (!objetoIdRaw) {
      await ctx.db
        .update(eventosPasarela)
        .set({ procesadoAt: ctx.ahora, resultado: 'ignorado_reproceso', error: null })
        .where(eq(eventosPasarela.id, ev.id))
      procesados++
      continue
    }

    let objetoId: string
    try {
      objetoId = validarIdQuentli(objetoIdRaw)
    } catch {
      await ctx.db
        .update(eventosPasarela)
        .set({ procesadoAt: ctx.ahora, resultado: 'objeto_invalido', error: 'ID de objeto Quentli inválido' })
        .where(eq(eventosPasarela.id, ev.id))
      procesados++
      continue
    }

    const [cobro] = await ctx.db.select({ id: cobros.id }).from(cobros).where(and(eq(cobros.pasarela, 'quentli'), eq(cobros.pasarelaObjetoId, objetoId)))
    if (cobro) {
      try {
        const r = await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
        await ctx.db
          .update(eventosPasarela)
          .set({ procesadoAt: ctx.ahora, intentos: ev.intentos + 1, resultado: r.resultado, error: null })
          .where(eq(eventosPasarela.id, ev.id))
        procesados++
      } catch (e) {
        errores++
        const msg = e instanceof Error ? `${e.name}: ${e.message}` : 'error desconocido'
        await ctx.db
          .update(eventosPasarela)
          .set({ intentos: ev.intentos + 1, resultado: 'error_pendiente', error: msg.slice(0, 400) })
          .where(eq(eventosPasarela.id, ev.id))
      }
    } else {
      await ctx.db
        .update(eventosPasarela)
        .set({ intentos: ev.intentos + 1, error: 'Cobro aún no localizado en BD' })
        .where(eq(eventosPasarela.id, ev.id))
    }
    void secretoWebhook
  }
  return { procesados, errores }
}

export { procesarWebhookQuentli }

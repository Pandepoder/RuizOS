/**
 * @module @ruiz/operaciones/posventa/convenios
 * Negociación y registro de convenios de reestructura / prórroga de adeudos,
 * aplicando reglas de quita o congelamiento de recargos y sincronización automática.
 */

import { ErrorDePermiso, alcanceDe, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import {
  type EstadoConvenio,
  ErrorDeNegocio,
  type FechaISO,
  type PlanConvenio,
  calcularConvenio,
  esFechaISO,
  evaluarEstadoConvenio,
  hoyMx,
  validarLimiteConvenios,
} from '@ruiz/dominio'
import type { ClienteQuentli } from '@ruiz/quentli'
import { and, asc, count, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import { z } from 'zod'
import { id, pesos, texto } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import { logger } from '../infra/logger'
import { type AvanceRecorrido, type OpcionesRecorrido, recorrerPorPaginas } from '../jobs'
import { enTransaccion } from '../transaccion'
import { actualizarEstadoVentaPorPagos } from '../pagos/caja'
import { cargarEstadoCuentaEnDb } from '../pagos/estado-cuenta'
import { cancelarFacturasQuentli } from '../pagos/soporte-pasarela'

const { ajustes, aplicacionesPago, cobros, convenios, cuotas, pagos, ventas } = esquema

export type Convenio = typeof convenios.$inferSelect

const fecha = z.string().refine(esFechaISO, 'La fecha no es válida.') as unknown as z.ZodType<FechaISO>

const EntradaCrearConvenio = z.strictObject({
  ventaId: id,
  fechaInicio: fecha,
  meses: z.coerce.number().int().min(1).max(60),
  recargoAcordado: pesos,
  motivo: texto(300).min(5, 'Explica el motivo del convenio.'),
  soloVistaPrevia: z.boolean().default(false),
})

export interface ResultadoCrearConvenio {
  plan: PlanConvenio
  cuotasIncluidasIds: number[]
  convenio: Convenio | null
}

/**
 * Renegocia cuotas vencidas impagas en un convenio a N meses (A-15, A-16):
 * - Límite de 3 convenios en 12 meses móviles (sin contar cancelados).
 * - Reemplaza las cuotas vencidas incluidas para no duplicar deuda.
 * - Si el recargo acordado es menor al original, registra la condonación en `ajustes`.
 */
export async function crearConvenio(
  ctx: Contexto,
  entrada: unknown,
  quentli?: ClienteQuentli | null,
): Promise<ResultadoCrearConvenio> {
  const datos = EntradaCrearConvenio.parse(entrada)
  autorizar(ctx.actor, 'crear_convenio')
  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('crear_convenio')

  const hoy = hoyMx(ctx.ahora)
  if (datos.fechaInicio < hoy) {
    throw new ErrorDeNegocio('fecha_pasada', 'La fecha de inicio del convenio no puede ser anterior a hoy.')
  }

  const res = await enTransaccion(ctx, async (tx) => {
    const cuenta = await cargarEstadoCuentaEnDb(tx, datos.ventaId, ctx.ahora, { bloquear: true })
    if (cuenta.venta.estado !== 'activa' && cuenta.venta.estado !== 'en_enganche') {
      throw new ErrorDeNegocio('venta_no_elegible', `Solo se pueden crear convenios en ventas activas o en enganche (estado actual: ${cuenta.venta.estado}).`)
    }

    const previos = await tx.select().from(convenios).where(eq(convenios.ventaId, datos.ventaId))
    validarLimiteConvenios({
      conveniosExistentes: previos.map((c) => ({ fechaInicio: c.fechaInicio as FechaISO, estado: c.estado })),
      fechaNuevoConvenio: datos.fechaInicio,
      politica: cuenta.venta.politicaSnapshot?.convenios,
    })

    const vencidas = cuenta.saldos.filter((s) => s.tipo === 'mensualidad' && s.pendienteTotalCentavos > 0 && s.fechaVencimiento < hoy)
    if (vencidas.length === 0) {
      throw new ErrorDeNegocio('sin_cuotas_vencidas', 'Esta venta no tiene mensualidades vencidas pendientes para convenir.')
    }

    const deudaCuotasCentavos = vencidas.reduce((s, c) => s + c.capitalPendienteCentavos + c.cargosPendientesCentavos, 0)
    const recargoOriginalCentavos = vencidas.reduce((s, c) => s + c.recargoPendienteCentavos, 0)
    const plan = calcularConvenio({
      deudaCuotasCentavos,
      recargoOriginalCentavos,
      recargoAcordadoCentavos: datos.recargoAcordado,
      meses: datos.meses,
      fechaInicio: datos.fechaInicio,
    })
    const cuotasIncluidasIds = vencidas.map((c) => c.cuotaId)

    if (datos.soloVistaPrevia) {
      return { plan, cuotasIncluidasIds, convenio: null, facturasCancelarIds: [] as (string | null)[] }
    }

    const [creado] = await tx
      .insert(convenios)
      .values({
        ventaId: cuenta.venta.id,
        estado: 'vigente',
        fechaInicio: datos.fechaInicio,
        meses: datos.meses,
        deudaCuotasCentavos: plan.deudaCuotasCentavos,
        recargoOriginalCentavos: plan.recargoOriginalCentavos,
        recargoAcordadoCentavos: plan.recargoAcordadoCentavos,
        montoMensualCentavos: plan.montoMensualCentavos,
        fechaFinEstimada: plan.fechaFinEstimada,
        motivo: datos.motivo,
        autorizadoPor: responsable,
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()

    // Marcar cuotas vencidas incluidas como reemplazadas ligadas al convenio para trazabilidad al cancelar.
    await tx.update(cuotas).set({ estado: 'reemplazada', convenioId: creado!.id }).where(inArray(cuotas.id, cuotasIncluidasIds))
    const cobrosCancelados = await tx
      .update(cobros)
      .set({ estado: 'cancelado', motivoRevision: 'Cuota reemplazada por convenio', updatedAt: ctx.ahora })
      .where(and(eq(cobros.ventaId, cuenta.venta.id), eq(cobros.estado, 'pendiente'), or(inArray(cobros.cuotaId, cuotasIncluidasIds), isNull(cobros.cuotaId))))
      .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })

    await tx.insert(cuotas).values(
      plan.cuotas.map((c) => ({
        ventaId: cuenta.venta.id,
        convenioId: creado!.id,
        tipo: 'convenio' as const,
        numero: c.numero,
        fechaVencimiento: c.fechaVencimiento,
        montoCentavos: c.montoCentavos,
        createdAt: ctx.ahora,
      })),
    )

    if (plan.condonacionRecargoCentavos > 0) {
      await tx.insert(ajustes).values({
        ventaId: cuenta.venta.id,
        cuotaId: null,
        tipo: 'condonacion_recargo',
        montoCentavos: plan.condonacionRecargoCentavos,
        motivo: `Condonación por convenio #${creado!.id}: ${datos.motivo}`,
        autorizadoPor: responsable,
        convenioId: creado!.id,
        createdAt: ctx.ahora,
      })
    }

    return { plan, cuotasIncluidasIds, convenio: creado!, facturasCancelarIds: cobrosCancelados.map((c) => c.pasarelaObjetoId) }
  })
  await cancelarFacturasQuentli(quentli, res.facturasCancelarIds)
  return { plan: res.plan, cuotasIncluidasIds: res.cuotasIncluidasIds, convenio: res.convenio }
}

async function restaurarCuotasConvenioEnTx(tx: Tx, ctx: Contexto, conv: Convenio, motivoCobro: string): Promise<(string | null)[]> {
  const cuotasConvenio = await tx
    .select({ id: cuotas.id })
    .from(cuotas)
    .where(and(eq(cuotas.convenioId, conv.id), eq(cuotas.tipo, 'convenio')))
  const cuotasConvenioIds = cuotasConvenio.map((c) => c.id)

  let reemplazadas = await tx
    .select({ id: cuotas.id, montoCentavos: cuotas.montoCentavos })
    .from(cuotas)
    .where(and(eq(cuotas.ventaId, conv.ventaId), eq(cuotas.estado, 'reemplazada'), eq(cuotas.convenioId, conv.id)))
    .orderBy(asc(cuotas.numero), asc(cuotas.id))
  if (reemplazadas.length === 0) {
    reemplazadas = await tx
      .select({ id: cuotas.id, montoCentavos: cuotas.montoCentavos })
      .from(cuotas)
      .where(and(eq(cuotas.ventaId, conv.ventaId), eq(cuotas.estado, 'reemplazada'), isNull(cuotas.convenioId)))
      .orderBy(asc(cuotas.numero), asc(cuotas.id))
  }

  let facturasCancelarIds: (string | null)[] = []
  if (cuotasConvenioIds.length > 0) {
    const cobrosCancelados = await tx
      .update(cobros)
      .set({ estado: 'cancelado', motivoRevision: motivoCobro, updatedAt: ctx.ahora })
      .where(
        and(
          eq(cobros.ventaId, conv.ventaId),
          eq(cobros.estado, 'pendiente'),
          or(inArray(cobros.cuotaId, cuotasConvenioIds), isNull(cobros.cuotaId)),
        ),
      )
      .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })
    facturasCancelarIds = cobrosCancelados.map((c) => c.pasarelaObjetoId)

    const appsConvenio = await tx
      .select({
        id: aplicacionesPago.id,
        pagoId: aplicacionesPago.pagoId,
        concepto: aplicacionesPago.concepto,
        montoCentavos: aplicacionesPago.montoCentavos,
        cargoExtraId: aplicacionesPago.cargoExtraId,
        createdAt: aplicacionesPago.createdAt,
        pagoEstado: pagos.estado,
      })
      .from(aplicacionesPago)
      .innerJoin(pagos, eq(pagos.id, aplicacionesPago.pagoId))
      .where(inArray(aplicacionesPago.cuotaId, cuotasConvenioIds))
      .orderBy(asc(aplicacionesPago.id))

    if (appsConvenio.length > 0) {
      const disponiblePorCuota = new Map<number, number>()
      if (reemplazadas.length > 0) {
        const repIds = reemplazadas.map((r) => r.id)
        const [appsPrevias, descPrevios] = await Promise.all([
          tx
            .select({ cuotaId: aplicacionesPago.cuotaId, montoCentavos: aplicacionesPago.montoCentavos })
            .from(aplicacionesPago)
            .innerJoin(pagos, eq(pagos.id, aplicacionesPago.pagoId))
            .where(
              and(
                inArray(aplicacionesPago.cuotaId, repIds),
                eq(pagos.estado, 'vigente'),
                inArray(aplicacionesPago.concepto, ['capital', 'apartado', 'enganche']),
              ),
            ),
          tx
            .select({ cuotaId: ajustes.cuotaId, montoCentavos: ajustes.montoCentavos })
            .from(ajustes)
            .where(and(inArray(ajustes.cuotaId, repIds), eq(ajustes.estado, 'vigente'), eq(ajustes.tipo, 'descuento'))),
        ])
        for (const r of reemplazadas) {
          const pagado = appsPrevias.filter((a) => a.cuotaId === r.id).reduce((s, a) => s + a.montoCentavos, 0)
          const descontado = descPrevios.filter((d) => d.cuotaId === r.id).reduce((s, d) => s + d.montoCentavos, 0)
          disponiblePorCuota.set(r.id, Math.max(0, r.montoCentavos - pagado - descontado))
        }
      }

      for (const app of appsConvenio) {
        if (reemplazadas.length === 0) {
          await tx.update(aplicacionesPago).set({ cuotaId: null }).where(eq(aplicacionesPago.id, app.id))
          continue
        }
        if (app.pagoEstado !== 'vigente' || (app.concepto !== 'capital' && app.concepto !== 'apartado' && app.concepto !== 'enganche')) {
          await tx.update(aplicacionesPago).set({ cuotaId: reemplazadas[0]!.id }).where(eq(aplicacionesPago.id, app.id))
          continue
        }

        const segmentos: { cuotaId: number; concepto: (typeof aplicacionesPago.$inferSelect)['concepto']; montoCentavos: number }[] = []
        let restante = app.montoCentavos
        for (const r of reemplazadas) {
          if (restante <= 0) break
          const disp = disponiblePorCuota.get(r.id) ?? 0
          if (disp <= 0) continue
          const tomar = Math.min(restante, disp)
          segmentos.push({ cuotaId: r.id, concepto: 'capital', montoCentavos: tomar })
          disponiblePorCuota.set(r.id, disp - tomar)
          restante -= tomar
        }
        if (restante > 0) {
          segmentos.push({ cuotaId: reemplazadas[0]!.id, concepto: 'recargo', montoCentavos: restante })
        }

        const primero = segmentos[0]!
        await tx
          .update(aplicacionesPago)
          .set({ cuotaId: primero.cuotaId, concepto: primero.concepto, montoCentavos: primero.montoCentavos })
          .where(eq(aplicacionesPago.id, app.id))
        if (segmentos.length > 1) {
          await tx.insert(aplicacionesPago).values(
            segmentos.slice(1).map((seg) => ({
              pagoId: app.pagoId,
              cuotaId: seg.cuotaId,
              concepto: seg.concepto,
              montoCentavos: seg.montoCentavos,
              cargoExtraId: app.cargoExtraId,
              createdAt: app.createdAt,
            })),
          )
        }
      }
    }

    await tx.update(cuotas).set({ estado: 'cancelada' }).where(inArray(cuotas.id, cuotasConvenioIds))
  }

  if (reemplazadas.length > 0) {
    await tx
      .update(cuotas)
      .set({ estado: 'vigente', convenioId: null })
      .where(inArray(cuotas.id, reemplazadas.map((r) => r.id)))
  }

  await tx
    .update(ajustes)
    .set({ estado: 'cancelado' })
    .where(and(eq(ajustes.convenioId, conv.id), eq(ajustes.estado, 'vigente')))

  await actualizarEstadoVentaPorPagos(tx, ctx, conv.ventaId, { permitirReversion: true })
  return facturasCancelarIds
}

/**
 * Cancela un convenio vigente con bloqueo `FOR UPDATE`, cancela sus cobros online pendientes,
 * reubica aplicaciones de pago registradas sin exceder el capital de cada cuota y restaura las cuotas originales.
 */
export async function cancelarConvenio(ctx: Contexto, entrada: unknown, quentli?: ClienteQuentli | null): Promise<Convenio> {
  const datos = z.strictObject({ convenioId: id, motivo: texto(300).min(5, 'Explica el motivo de la cancelación.') }).parse(entrada)
  autorizar(ctx.actor, 'crear_convenio')

  const { cancelado, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
    const [conv] = await tx.select().from(convenios).where(eq(convenios.id, datos.convenioId)).for('update')
    if (!conv) throw new ErrorDeNegocio('convenio_no_encontrado', 'El convenio no existe.')
    if (conv.estado === 'cancelado') throw new ErrorDeNegocio('convenio_cancelado', 'El convenio ya está cancelado.')
    if (conv.estado === 'cumplido') throw new ErrorDeNegocio('convenio_cumplido', 'Un convenio ya cumplido no se puede cancelar.')

    const [venta] = await tx.select({ estado: ventas.estado }).from(ventas).where(eq(ventas.id, conv.ventaId)).for('update')
    if (!venta || venta.estado === 'cancelada' || venta.estado === 'liquidada') {
      throw new ErrorDeNegocio('venta_cerrada', `No se puede cancelar un convenio sobre una venta ${venta?.estado ?? 'inexistente'}.`)
    }

    const [actualizado] = await tx
      .update(convenios)
      .set({ estado: 'cancelado', canceladoMotivo: datos.motivo, canceladoPor: idDelActor(ctx.actor), canceladoAt: ctx.ahora, updatedAt: ctx.ahora })
      .where(eq(convenios.id, conv.id))
      .returning()

    const idsCancelar = await restaurarCuotasConvenioEnTx(tx, ctx, conv, 'Convenio cancelado')
    return { cancelado: actualizado!, facturasCancelarIds: idsCancelar }
  })
  await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  return cancelado
}

/** Lista convenios visibles según el alcance RBAC (`todos` o `propios`) y filtro opcional por venta. */
export async function listarConvenios(ctx: Contexto, filtro?: unknown): Promise<Convenio[]> {
  const f = z.strictObject({ ventaId: id.optional() }).parse(filtro ?? {})
  const alcance = alcanceDe(ctx.actor, 'ver_ventas')
  if (alcance === 'ninguno') throw new ErrorDePermiso('ver_ventas')

  if (alcance === 'propios') {
    const filas = await ctx.db
      .select({ convenio: convenios })
      .from(convenios)
      .innerJoin(ventas, eq(ventas.id, convenios.ventaId))
      .where(and(eq(ventas.vendedorUsuarioId, idDelActor(ctx.actor) ?? ''), f.ventaId ? eq(convenios.ventaId, f.ventaId) : undefined))
      .orderBy(desc(convenios.id))
      .limit(200)
    return filas.map((r) => r.convenio)
  }

  return ctx.db
    .select()
    .from(convenios)
    .where(f.ventaId ? eq(convenios.ventaId, f.ventaId) : undefined)
    .orderBy(desc(convenios.id))
    .limit(200)
}

/**
 * Cron (A-16): evalúa convenios vigentes revisando sus pagos reales antes de marcarlos
 * como `cumplido` o `incumplido`. Nunca marca incumplido solo por fecha si están pagados.
 *
 * F-16: recorre todos los convenios vigentes por páginas con cursor (antes, siempre los mismos 200).
 * M-35: un convenio que falla se registra como error y no detiene a los demás.
 */
export async function sincronizarConvenios(
  ctx: Contexto,
  quentli?: ClienteQuentli | null,
  opciones?: OpcionesRecorrido,
): Promise<{ cumplidos: number; incumplidos: number; errores: number } & AvanceRecorrido> {
  if (ctx.actor.tipo !== 'sistema' || ctx.actor.proceso !== 'cron') throw new ErrorDePermiso('crear_convenio')
  const hoy = hoyMx(ctx.ahora)

  let cumplidos = 0
  let incumplidos = 0
  let errores = 0
  const avance = await recorrerPorPaginas(
    opciones,
    {
      pagina: (despuesDeId, n) =>
        ctx.db
          .select()
          .from(convenios)
          .where(and(eq(convenios.estado, 'vigente'), gt(convenios.id, despuesDeId)))
          .orderBy(asc(convenios.id))
          .limit(n),
      contarDespuesDe: async (idConvenio) => {
        const [r] = await ctx.db
          .select({ n: count() })
          .from(convenios)
          .where(and(eq(convenios.estado, 'vigente'), gt(convenios.id, idConvenio)))
        return r?.n ?? 0
      },
    },
    async (conv) => {
      try {
        await sincronizarUnConvenio(conv)
      } catch (e) {
        errores++
        logger.error({ convenioId: conv.id, err: e instanceof Error ? e.message : 'error' }, 'Error al sincronizar convenio')
      }
    },
  )
  return { cumplidos, incumplidos, errores, ...avance }

  async function sincronizarUnConvenio(conv: Convenio): Promise<void> {
    const { estado: nuevo, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
      const [bloqueado] = await tx.select().from(convenios).where(eq(convenios.id, conv.id)).for('update')
      if (!bloqueado || bloqueado.estado !== 'vigente') return { estado: 'vigente' as EstadoConvenio, facturasCancelarIds: [] as (string | null)[] }

      const cuenta = await cargarEstadoCuentaEnDb(tx, bloqueado.ventaId, ctx.ahora, { bloquear: true })
      const cuotasConvIds = new Set(
        (await tx.select({ id: cuotas.id }).from(cuotas).where(and(eq(cuotas.convenioId, bloqueado.id), eq(cuotas.estado, 'vigente')))).map((c) => c.id),
      )
      const saldosConv = cuenta.saldos.filter((s) => cuotasConvIds.has(s.cuotaId))
      const evaluado = evaluarEstadoConvenio({
        estadoActual: bloqueado.estado,
        saldosCuotasConvenio: saldosConv,
        hoy,
        diasTolerancia: cuenta.venta.diasTolerancia ?? 0,
      })

      let idsCancelar: (string | null)[] = []
      if (evaluado !== bloqueado.estado) {
        await tx.update(convenios).set({ estado: evaluado, updatedAt: ctx.ahora }).where(eq(convenios.id, bloqueado.id))
        if (evaluado === 'incumplido') {
          idsCancelar = await restaurarCuotasConvenioEnTx(tx, ctx, bloqueado, 'Convenio incumplido')
        }
      }
      return { estado: evaluado, facturasCancelarIds: idsCancelar }
    })
    if (nuevo === 'cumplido') cumplidos++
    else if (nuevo === 'incumplido') incumplidos++
    await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  }
}

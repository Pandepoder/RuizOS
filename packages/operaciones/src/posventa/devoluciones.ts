/**
 * @module @ruiz/operaciones/posventa/devoluciones
 * Cancelación de ventas formalizadas y cálculo de devolución/penalización de saldos
 * conforme a las políticas financieras de `@ruiz/dominio`.
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import { ErrorDeNegocio, type FechaISO, type PoliticaDevolucion, calcularDevolucion, esFechaISO, hoyMx } from '@ruiz/dominio'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, texto } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'

const { devoluciones, devolucionParcialidades, pagos } = esquema

export type Devolucion = typeof devoluciones.$inferSelect
export type ParcialidadDevolucion = typeof devolucionParcialidades.$inferSelect

/**
 * Genera el registro y calendario de parcialidades de devolución dentro de la transacción de
 * cancelación cuando una venta formalizada resulta con saldo reembolsable según política.
 */
export async function crearDevolucionPorCancelacionEnTx(
  tx: Tx,
  ctx: Contexto,
  p: {
    ventaId: number
    precioCentavos: number
    formalizada: boolean
    motivo: string
    numeroParcialidades?: number
    primeraFecha?: FechaISO
    politicaDevolucion?: PoliticaDevolucion
  },
): Promise<{ devolucion: Devolucion; parcialidades: ParcialidadDevolucion[] } | null> {
  // Apartados/enganches sin formalizar no generan devolución automática (pregunta 12 confirmada).
  if (!p.formalizada) return null

  const [suma] = await tx
    .select({ total: sql<number>`coalesce(sum(${pagos.montoCentavos}), 0)::bigint` })
    .from(pagos)
    .where(and(eq(pagos.ventaId, p.ventaId), eq(pagos.estado, 'vigente')))
  const totalPagado = Number(suma?.total ?? 0)

  const plan = calcularDevolucion({
    precioCentavos: p.precioCentavos,
    totalPagadoCentavos: totalPagado,
    numeroParcialidades: p.numeroParcialidades ?? 1,
    primeraFecha: p.primeraFecha ?? hoyMx(ctx.ahora),
    politica: p.politicaDevolucion,
  })
  if (!plan.aplica) return null

  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('cancelar_venta')

  const [dev] = await tx
    .insert(devoluciones)
    .values({
      ventaId: p.ventaId,
      montoTotalCentavos: plan.montoTotalCentavos,
      reglaAplicada: plan.reglaAplicada,
      motivo: p.motivo,
      autorizadoPor: responsable,
      createdAt: ctx.ahora,
      updatedAt: ctx.ahora,
    })
    .returning()

  const parcialidades = await tx
    .insert(devolucionParcialidades)
    .values(
      plan.parcialidades.map((par) => ({
        devolucionId: dev!.id,
        numero: par.numero,
        montoCentavos: par.montoCentavos,
        fechaProgramada: par.fechaProgramada,
        createdAt: ctx.ahora,
      })),
    )
    .returning()

  return { devolucion: dev!, parcialidades }
}

export async function obtenerDevolucionDeVenta(ctx: Contexto, entrada: unknown) {
  const ventaId = id.parse(entrada)
  autorizar(ctx.actor, 'ver_pagos')
  const [dev] = await ctx.db.select().from(devoluciones).where(eq(devoluciones.ventaId, ventaId))
  if (!dev) return null
  const parcialidades = await ctx.db
    .select()
    .from(devolucionParcialidades)
    .where(eq(devolucionParcialidades.devolucionId, dev.id))
    .orderBy(asc(devolucionParcialidades.numero))
  return { devolucion: dev, parcialidades }
}

export async function listarDevoluciones(ctx: Contexto) {
  autorizar(ctx.actor, 'ver_pagos')
  return ctx.db.select().from(devoluciones).orderBy(desc(devoluciones.id)).limit(200)
}

/** Marca una parcialidad de devolución pendiente como pagada bajo bloqueo `FOR UPDATE`. */
export async function pagarParcialidadDevolucion(ctx: Contexto, entrada: unknown): Promise<ParcialidadDevolucion> {
  const datos = z
    .strictObject({
      parcialidadId: id,
      referencia: opcional(texto(120)),
      fechaPago: opcional(z.string().refine(esFechaISO, 'Fecha inválida')),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'cancelar_venta')
  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('cancelar_venta')

  return enTransaccion(ctx, async (tx) => {
    const [par] = await tx.select().from(devolucionParcialidades).where(eq(devolucionParcialidades.id, datos.parcialidadId)).for('update')
    if (!par) throw new ErrorDeNegocio('parcialidad_no_encontrada', 'La parcialidad no existe.')
    if (par.estado !== 'pendiente') throw new ErrorDeNegocio('parcialidad_cerrada', 'Esta parcialidad ya no está pendiente.')
    await tx.select({ id: devoluciones.id }).from(devoluciones).where(eq(devoluciones.id, par.devolucionId)).for('update')

    const fechaEfectiva = datos.fechaPago ?? hoyMx(ctx.ahora)
    const [actualizada] = await tx
      .update(devolucionParcialidades)
      .set({ estado: 'pagada', pagadaAt: ctx.ahora, fechaPago: fechaEfectiva, pagadaPor: responsable, referencia: datos.referencia })
      .where(eq(devolucionParcialidades.id, par.id))
      .returning()

    const todas = await tx.select().from(devolucionParcialidades).where(eq(devolucionParcialidades.devolucionId, par.devolucionId))
    const todasPagadas = todas.every((x) => x.estado === 'pagada')
    await tx
      .update(devoluciones)
      .set({ estado: todasPagadas ? 'pagada' : 'parcial', updatedAt: ctx.ahora })
      .where(eq(devoluciones.id, par.devolucionId))

    return actualizada!
  })
}

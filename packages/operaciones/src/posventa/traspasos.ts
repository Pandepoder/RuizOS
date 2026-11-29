/**
 * @module @ruiz/operaciones/posventa/traspasos
 * Cesión de derechos y traspasos de titularidad de ventas activas entre clientes,
 * preservando historial de cuotas pagadas, recargos y bitácora legal.
 */

import { ErrorDePermiso, alcanceDe, autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, type FechaISO, esFechaISO, hoyMx } from '@ruiz/dominio'
import type { ClienteQuentli } from '@ruiz/quentli'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, textoLargo } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import { cancelarFacturasQuentli } from '../pagos/soporte-pasarela'
import { enTransaccion } from '../transaccion'

const { clientes, cobros, contratos, traspasos, ventas } = esquema

export type Traspaso = typeof traspasos.$inferSelect

const fecha = z.string().refine(esFechaISO, 'La fecha no es válida.') as unknown as z.ZodType<FechaISO>

/**
 * Transfiere la titularidad de una venta activa/en enganche hacia otro cliente activo bajo
 * bloqueo `FOR UPDATE`, cancelando cobros online pendientes del titular anterior para evitar
 * pagos cruzados en pasarela.
 */
export async function traspasarVenta(ctx: Contexto, entrada: unknown, quentli?: ClienteQuentli | null): Promise<Traspaso> {
  const datos = z
    .strictObject({
      ventaId: id,
      clienteNuevoId: id,
      fecha: opcional(fecha),
      notas: textoLargo(500).min(5, 'Captura las notas o fundamento del traspaso.'),
    })
    .parse(entrada)

  autorizar(ctx.actor, 'traspasar_venta')
  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('traspasar_venta')

  const { traspaso, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
    const [venta] = await tx.select().from(ventas).where(eq(ventas.id, datos.ventaId)).for('update')
    if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')
    if (venta.estado === 'cancelada' || venta.estado === 'liquidada') {
      throw new ErrorDeNegocio('venta_cerrada', `Una venta ${venta.estado} no se puede traspasar.`)
    }
    if (venta.clienteId === datos.clienteNuevoId) {
      throw new ErrorDeNegocio('mismo_cliente', 'El nuevo titular debe ser distinto al actual.')
    }

    const [nuevo] = await tx.select().from(clientes).where(eq(clientes.id, datos.clienteNuevoId)).for('update')
    if (!nuevo || nuevo.estado !== 'activo') throw new ErrorDeNegocio('cliente_invalido', 'El cliente nuevo no existe o no está activo.')

    const clienteAnteriorId = venta.clienteId
    await tx.update(ventas).set({ clienteId: datos.clienteNuevoId, updatedAt: ctx.ahora }).where(eq(ventas.id, venta.id))
    // Cancela cobros pendientes y contratos del titular anterior para evitar cobros cruzados o exposición PII.
    const cobrosCancelados = await tx
      .update(cobros)
      .set({ estado: 'cancelado', updatedAt: ctx.ahora })
      .where(and(eq(cobros.ventaId, venta.id), eq(cobros.estado, 'pendiente')))
      .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })
    await tx
      .update(contratos)
      .set({
        estado: 'cancelado',
        canceladoAt: ctx.ahora,
        canceladoMotivo: 'Traspaso de titularidad',
        canceladoPor: responsable,
      })
      .where(and(eq(contratos.ventaId, venta.id), inArray(contratos.estado, ['borrador', 'generado', 'firmado'])))

    const [creado] = await tx
      .insert(traspasos)
      .values({
        ventaId: venta.id,
        clienteAnteriorId,
        clienteNuevoId: datos.clienteNuevoId,
        fecha: datos.fecha ?? hoyMx(ctx.ahora),
        notas: datos.notas,
        registradoPor: responsable,
        createdAt: ctx.ahora,
      })
      .returning()

    return { traspaso: creado!, facturasCancelarIds: cobrosCancelados.map((c) => c.pasarelaObjetoId) }
  })
  await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  return traspaso
}

export async function listarTraspasos(ctx: Contexto, filtro?: unknown): Promise<Traspaso[]> {
  const f = z.strictObject({ ventaId: id.optional() }).parse(filtro ?? {})
  const alcance = alcanceDe(ctx.actor, 'ver_ventas')
  if (alcance === 'ninguno') throw new ErrorDePermiso('ver_ventas')

  if (alcance === 'propios') {
    const filas = await ctx.db
      .select({ traspaso: traspasos })
      .from(traspasos)
      .innerJoin(ventas, eq(ventas.id, traspasos.ventaId))
      .where(and(eq(ventas.vendedorUsuarioId, idDelActor(ctx.actor) ?? ''), f.ventaId ? eq(traspasos.ventaId, f.ventaId) : undefined))
      .orderBy(desc(traspasos.id))
      .limit(200)
    return filas.map((r) => r.traspaso)
  }

  return ctx.db
    .select()
    .from(traspasos)
    .where(f.ventaId ? eq(traspasos.ventaId, f.ventaId) : undefined)
    .orderBy(desc(traspasos.id))
    .limit(200)
}

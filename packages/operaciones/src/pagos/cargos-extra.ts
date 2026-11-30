/**
 * @module @ruiz/operaciones/pagos/cargos-extra
 * Alta y consulta de cargos extraordinarios (mantenimiento, penalizaciones, servicios)
 * vinculados a cuotas o ventas activas dentro del plan de pagos.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, type FechaISO, esFechaISO, hoyMx } from '@ruiz/dominio'
import type { ClienteQuentli } from '@ruiz/quentli'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, pesos, texto } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'
import { actualizarEstadoVentaPorPagos } from './caja'
import { cancelarFacturasQuentli } from './soporte-pasarela'

const { aplicacionesPago, cargosExtra, cobros, desarrollos, lotes, pagos, ventas } = esquema

export type CargoExtra = typeof cargosExtra.$inferSelect

const fecha = z.string().refine(esFechaISO, 'La fecha no es válida.') as unknown as z.ZodType<FechaISO>

const EntradaCrearCargo = z.strictObject({
  loteId: id,
  ventaId: opcional(id),
  concepto: texto(160).min(2, 'Captura el concepto del cargo.'),
  monto: pesos.refine((c) => c > 0, 'El monto debe ser mayor que cero.'),
  fechaInicio: fecha,
  fechaFin: opcional(fecha),
})

export interface CargoExtraEnLista extends CargoExtra {
  loteClave: string
  desarrolloNombre: string
}

export async function listarCargosExtra(ctx: Contexto, filtro?: unknown): Promise<CargoExtraEnLista[]> {
  const f = z.strictObject({ loteId: id.optional() }).parse(filtro ?? {})
  try {
    autorizar(ctx.actor, 'gestionar_cargos_extra')
  } catch {
    autorizar(ctx.actor, 'ver_pagos')
  }

  return ctx.db
    .select({
      id: cargosExtra.id,
      loteId: cargosExtra.loteId,
      ventaId: cargosExtra.ventaId,
      concepto: cargosExtra.concepto,
      montoCentavos: cargosExtra.montoCentavos,
      fechaInicio: cargosExtra.fechaInicio,
      fechaFin: cargosExtra.fechaFin,
      estado: cargosExtra.estado,
      motivoCancelacion: cargosExtra.motivoCancelacion,
      canceladoPor: cargosExtra.canceladoPor,
      canceladoAt: cargosExtra.canceladoAt,
      createdAt: cargosExtra.createdAt,
      createdBy: cargosExtra.createdBy,
      loteClave: lotes.clave,
      desarrolloNombre: desarrollos.nombre,
    })
    .from(cargosExtra)
    .innerJoin(lotes, eq(lotes.id, cargosExtra.loteId))
    .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
    .where(f.loteId ? eq(cargosExtra.loteId, f.loteId) : undefined)
    .orderBy(desc(cargosExtra.id))
    .limit(200)
}

export async function crearCargoExtra(ctx: Contexto, entrada: unknown, quentli?: ClienteQuentli | null): Promise<CargoExtra> {
  const datos = EntradaCrearCargo.parse(entrada)
  autorizar(ctx.actor, 'gestionar_cargos_extra')
  // F-02 / decisión D2 (29 nov 2026): un cargo retroactivo reabría cuotas pagadas a tiempo y les
  // cobraba recargo desde su vencimiento original. El cargo solo puede empezar hoy o después.
  if (datos.fechaInicio < hoyMx(ctx.ahora)) {
    throw new ErrorDeNegocio('fecha_inicio_pasada', 'La fecha de inicio del cargo no puede ser anterior a hoy.')
  }
  if (datos.fechaFin && datos.fechaFin < datos.fechaInicio) {
    throw new ErrorDeNegocio('fechas_invalidas', 'La fecha fin no puede ser anterior a la fecha inicio.')
  }

  const { creado, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
    const [lote] = await tx.select({ id: lotes.id }).from(lotes).where(eq(lotes.id, datos.loteId)).for('update')
    if (!lote) throw new ErrorDeNegocio('lote_no_encontrado', 'El lote no existe.')

    let ventaAfectadaId: number | null = datos.ventaId ?? null
    if (datos.ventaId) {
      const [venta] = await tx
        .select({ id: ventas.id, loteId: ventas.loteId, estado: ventas.estado })
        .from(ventas)
        .where(eq(ventas.id, datos.ventaId))
        .for('update')
      if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta indicada no existe.')
      if (venta.loteId !== datos.loteId) throw new ErrorDeNegocio('venta_lote_no_coincide', 'La venta indicada no corresponde a ese lote.')
      if (venta.estado === 'cancelada' || venta.estado === 'liquidada') {
        throw new ErrorDeNegocio('venta_cerrada', 'No se pueden agregar cargos a una venta cerrada.')
      }
    } else {
      const [ventaLote] = await tx
        .select({ id: ventas.id, estado: ventas.estado })
        .from(ventas)
        .where(and(eq(ventas.loteId, datos.loteId), inArray(ventas.estado, ['apartada', 'en_enganche', 'activa', 'liquidada'])))
        .for('update')
      if (ventaLote?.estado === 'liquidada') {
        throw new ErrorDeNegocio('venta_liquidada', 'No se pueden agregar cargos por lote sobre una venta ya liquidada.')
      }
      ventaAfectadaId = ventaLote?.id ?? null
    }

    const [nuevo] = await tx
      .insert(cargosExtra)
      .values({
        loteId: datos.loteId,
        ventaId: datos.ventaId,
        concepto: datos.concepto,
        montoCentavos: datos.monto,
        fechaInicio: datos.fechaInicio,
        fechaFin: datos.fechaFin,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()

    let idsCancelar: (string | null)[] = []
    if (ventaAfectadaId) {
      const cancelados = await tx
        .update(cobros)
        .set({ estado: 'cancelado', motivoRevision: 'Cargo extra agregado a la venta', updatedAt: ctx.ahora })
        .where(and(eq(cobros.ventaId, ventaAfectadaId), eq(cobros.estado, 'pendiente')))
        .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })
      idsCancelar = cancelados.map((c) => c.pasarelaObjetoId)
    }

    return { creado: nuevo!, facturasCancelarIds: idsCancelar }
  })
  await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  return creado
}

export async function cancelarCargoExtra(ctx: Contexto, entrada: unknown, quentli?: ClienteQuentli | null): Promise<CargoExtra> {
  const datos = z.strictObject({ cargoId: id, motivo: texto(300).min(5, 'Explica el motivo de la cancelación.') }).parse(entrada)
  autorizar(ctx.actor, 'gestionar_cargos_extra')

  const { actualizado, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
    const [actual] = await tx.select().from(cargosExtra).where(eq(cargosExtra.id, datos.cargoId)).for('update')
    if (!actual) throw new ErrorDeNegocio('cargo_no_encontrado', 'El cargo extra no existe.')
    if (actual.estado === 'cancelado') throw new ErrorDeNegocio('cargo_ya_cancelado', 'Este cargo ya fue cancelado.')

    const [pagoAplicado] = await tx
      .select({ id: aplicacionesPago.id })
      .from(aplicacionesPago)
      .innerJoin(pagos, eq(pagos.id, aplicacionesPago.pagoId))
      .where(and(eq(aplicacionesPago.cargoExtraId, actual.id), eq(pagos.estado, 'vigente')))
      .limit(1)
    if (pagoAplicado) {
      throw new ErrorDeNegocio('cargo_con_pagos', 'Este cargo extra ya tiene pagos vigentes aplicados; cancela primero el pago.')
    }

    const [modificado] = await tx
      .update(cargosExtra)
      .set({
        estado: 'cancelado',
        motivoCancelacion: datos.motivo,
        canceladoPor: idDelActor(ctx.actor),
        canceladoAt: ctx.ahora,
      })
      .where(and(eq(cargosExtra.id, datos.cargoId), eq(cargosExtra.estado, 'activo')))
      .returning()

    const [ventaAfectada] = actual.ventaId
      ? await tx.select({ id: ventas.id, estado: ventas.estado }).from(ventas).where(eq(ventas.id, actual.ventaId)).for('update')
      : await tx
          .select({ id: ventas.id, estado: ventas.estado })
          .from(ventas)
          .where(and(eq(ventas.loteId, actual.loteId), inArray(ventas.estado, ['apartada', 'en_enganche', 'activa'])))
          .for('update')

    let idsCancelar: (string | null)[] = []
    if (ventaAfectada && ventaAfectada.estado !== 'cancelada') {
      const cancelados = await tx
        .update(cobros)
        .set({ estado: 'cancelado', motivoRevision: 'Cargo extra cancelado', updatedAt: ctx.ahora })
        .where(and(eq(cobros.ventaId, ventaAfectada.id), eq(cobros.estado, 'pendiente')))
        .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })
      idsCancelar = cancelados.map((c) => c.pasarelaObjetoId)
      await actualizarEstadoVentaPorPagos(tx, ctx, ventaAfectada.id)
    }

    return { actualizado: modificado!, facturasCancelarIds: idsCancelar }
  })
  await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  return actualizado
}

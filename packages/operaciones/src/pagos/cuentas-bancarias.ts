/**
 * @module @ruiz/operaciones/pagos/cuentas-bancarias
 * Administración de cuentas bancarias receptoras (CLABE, banco, referencia) para
 * pagos vía transferencia SPEI y conciliación de ingresos.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, texto } from '../catalogo/esquemas'
import { restriccionDe } from '../catalogo/lotes'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'

const { cuentasBancarias } = esquema

export type CuentaBancaria = typeof cuentasBancarias.$inferSelect

const Campos = z.strictObject({
  nombre: texto(120).min(2, 'Captura el nombre de la cuenta.'),
  banco: texto(80).min(2, 'Captura el banco.'),
  clabe: z.string().trim().regex(/^\d{18}$/, 'La CLABE interbancaria debe tener 18 dígitos.'),
  numeroCuenta: opcional(texto(40)),
  desarrolloId: opcional(id),
  activa: z.coerce.boolean().default(true),
})

export async function listarCuentasBancarias(ctx: Contexto, soloActivas = false): Promise<CuentaBancaria[]> {
  // C-10: anónimos y clientes nunca ven cuentas bancarias internas por aquí salvo staff autorizado.
  if (ctx.actor.tipo !== 'staff') autorizar(ctx.actor, 'ver_pagos')
  else {
    try {
      autorizar(ctx.actor, 'gestionar_cuentas_bancarias')
    } catch {
      autorizar(ctx.actor, 'ver_pagos')
    }
  }
  return ctx.db
    .select()
    .from(cuentasBancarias)
    .where(soloActivas ? eq(cuentasBancarias.activa, true) : undefined)
    .orderBy(asc(cuentasBancarias.banco), asc(cuentasBancarias.nombre))
}

export async function crearCuentaBancaria(ctx: Contexto, entrada: unknown): Promise<CuentaBancaria> {
  const datos = Campos.parse(entrada)
  autorizar(ctx.actor, 'gestionar_cuentas_bancarias')
  try {
    return await enTransaccion(ctx, async (tx) => {
      const [creada] = await tx
        .insert(cuentasBancarias)
        .values({
          nombre: datos.nombre,
          banco: datos.banco,
          clabe: datos.clabe,
          numeroCuenta: datos.numeroCuenta,
          desarrolloId: datos.desarrolloId,
          activa: datos.activa,
          createdBy: idDelActor(ctx.actor),
          createdAt: ctx.ahora,
          updatedAt: ctx.ahora,
        })
        .returning()
      return creada!
    })
  } catch (e) {
    if (restriccionDe(e) === 'cuentas_bancarias_clabe_unica') throw new ErrorDeNegocio('clabe_duplicada', 'Ya existe una cuenta registrada con esa CLABE.')
    throw e
  }
}

export async function editarCuentaBancaria(ctx: Contexto, entrada: unknown): Promise<CuentaBancaria> {
  const crudo = typeof entrada === 'object' && entrada !== null ? (entrada as Record<string, unknown>) : {}
  const tieneNumeroCuenta = Object.hasOwn(crudo, 'numeroCuenta')
  const tieneDesarrolloId = Object.hasOwn(crudo, 'desarrolloId')
  const datos = Campos.extend({ id }).parse(entrada)
  autorizar(ctx.actor, 'gestionar_cuentas_bancarias')
  try {
    return await enTransaccion(ctx, async (tx) => {
      const [actualizada] = await tx
        .update(cuentasBancarias)
        .set({
          nombre: datos.nombre,
          banco: datos.banco,
          clabe: datos.clabe,
          ...(tieneNumeroCuenta ? { numeroCuenta: datos.numeroCuenta } : {}),
          ...(tieneDesarrolloId ? { desarrolloId: datos.desarrolloId } : {}),
          activa: datos.activa,
          updatedAt: ctx.ahora,
        })
        .where(eq(cuentasBancarias.id, datos.id))
        .returning()
      if (!actualizada) throw new ErrorDeNegocio('cuenta_no_encontrada', 'La cuenta bancaria no existe.')
      return actualizada
    })
  } catch (e) {
    if (restriccionDe(e) === 'cuentas_bancarias_clabe_unica') throw new ErrorDeNegocio('clabe_duplicada', 'Ya existe una cuenta registrada con esa CLABE.')
    throw e
  }
}

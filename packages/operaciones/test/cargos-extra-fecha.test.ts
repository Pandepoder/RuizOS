/**
 * F-02 / decisión D2 (29 nov 2026): un cargo extra no puede tener fecha de inicio anterior a hoy.
 * Antes se aceptaba, y un cargo retroactivo reabría mensualidades pagadas a tiempo y les cobraba
 * recargo desde su vencimiento original (un cargo de $200 generó $6,900 de recargo).
 */
import { esquema } from '@ruiz/db'
import { hoyMx, sumarDias } from '@ruiz/dominio'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { crearCargoExtra } from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const HOY = hoyMx(AHORA)

async function prepararLote() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin)
  const lote = await crearLoteDePrueba(db, admin, des.id)
  return { admin, lote }
}

describe('F-02: cargos extra sin fecha de inicio pasada (D2)', () => {
  it('rechaza un cargo con fecha de inicio de ayer y no guarda nada', async () => {
    const { admin, lote } = await prepararLote()
    await expect(
      crearCargoExtra(contexto(db, admin), { loteId: lote.id, concepto: 'Mantenimiento', monto: '200.00', fechaInicio: sumarDias(HOY, -1) }),
    ).rejects.toMatchObject({ name: 'ErrorDeNegocio', codigo: 'fecha_inicio_pasada' })
    expect(await db.select().from(esquema.cargosExtra).where(eq(esquema.cargosExtra.loteId, lote.id))).toHaveLength(0)
  })

  it('rechaza también un inicio muy atrás (el caso del hallazgo: cargo "desde enero")', async () => {
    const { admin, lote } = await prepararLote()
    await expect(
      crearCargoExtra(contexto(db, admin), { loteId: lote.id, concepto: 'Mantenimiento', monto: '200.00', fechaInicio: '2026-01-01' }),
    ).rejects.toMatchObject({ codigo: 'fecha_inicio_pasada' })
  })

  it('acepta un cargo que empieza hoy', async () => {
    const { admin, lote } = await prepararLote()
    const cargo = await crearCargoExtra(contexto(db, admin), { loteId: lote.id, concepto: 'Mantenimiento', monto: '200.00', fechaInicio: HOY })
    expect(cargo.fechaInicio).toBe(HOY)
  })

  it('acepta un cargo que empieza en el futuro', async () => {
    const { admin, lote } = await prepararLote()
    const inicio = sumarDias(HOY, 30)
    const cargo = await crearCargoExtra(contexto(db, admin), { loteId: lote.id, concepto: 'Mantenimiento', monto: '200.00', fechaInicio: inicio })
    expect(cargo.fechaInicio).toBe(inicio)
  })
})

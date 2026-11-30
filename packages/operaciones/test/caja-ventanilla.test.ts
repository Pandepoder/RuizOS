/**
 * F-04 (docs/hallazgos-revision-independiente-2026-11.md), parte restante:
 * - Dos envíos simultáneos con la misma llave de idempotencia deben devolver el MISMO pago, no un
 *   error (antes la llave se revisaba antes de bloquear la venta).
 * - Desde la ventanilla del admin (`{ ventanilla: true }`) la llave es obligatoria, y transferencia,
 *   depósito y cheque exigen la cuenta que recibió el dinero y la referencia (sin cuenta, el índice
 *   anti-duplicados de referencias no aplica).
 */
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { apartarLote, crearCliente, crearCuentaBancaria, formalizarVenta, registrarPagoCaja } from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const VENTANILLA = { ventanilla: true } as const

async function ventaFormalizada() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), { nombre: 'Vera', apellidoPaterno: 'Ventanilla' })
  const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
  await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
  return { admin, ventaId: ap.id }
}

async function pagosDeVenta(ventaId: number) {
  return db.select().from(esquema.pagos).where(eq(esquema.pagos.ventaId, ventaId))
}

describe('F-04: idempotencia ante envíos simultáneos', () => {
  it('dos registros simultáneos con la misma llave devuelven el mismo pago y solo se guarda uno', async () => {
    const { admin, ventaId } = await ventaFormalizada()
    const entrada = { ventaId, monto: '1,000.00', formaPago: 'efectivo', llaveIdempotencia: 'llave-simultanea-1' }
    const resultados = await Promise.allSettled([
      registrarPagoCaja(contexto(db, admin), entrada),
      registrarPagoCaja(contexto(db, admin), entrada),
    ])
    expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled'])
    const ids = resultados.map((r) => (r.status === 'fulfilled' ? r.value.pago.id : null))
    expect(ids[0]).toBe(ids[1])
    expect(await pagosDeVenta(ventaId)).toHaveLength(1)
  })
})

describe('F-04: controles de la ventanilla', () => {
  it('sin llave de idempotencia se rechaza y no se guarda nada', async () => {
    const { admin, ventaId } = await ventaFormalizada()
    await expect(registrarPagoCaja(contexto(db, admin), { ventaId, monto: '1,000.00', formaPago: 'efectivo' }, undefined, undefined, VENTANILLA)).rejects.toMatchObject({
      codigo: 'llave_requerida',
    })
    expect(await pagosDeVenta(ventaId)).toHaveLength(0)
  })

  it.each(['transferencia', 'deposito', 'cheque'] as const)('%s sin cuenta o sin referencia se rechaza', async (formaPago) => {
    const { admin, ventaId } = await ventaFormalizada()
    const cuenta = await crearCuentaBancaria(contexto(db, admin), { nombre: 'Concentradora', banco: 'Banco Prueba', clabe: '012345678901234567' })
    const base = { ventaId, monto: '1,000.00', formaPago, llaveIdempotencia: `llave-${formaPago}` }
    await expect(registrarPagoCaja(contexto(db, admin), { ...base, referenciaExterna: 'REF-1' }, undefined, undefined, VENTANILLA)).rejects.toMatchObject({
      codigo: 'referencia_requerida',
    })
    await expect(registrarPagoCaja(contexto(db, admin), { ...base, cuentaBancariaId: cuenta.id }, undefined, undefined, VENTANILLA)).rejects.toMatchObject({
      codigo: 'referencia_requerida',
    })
    expect(await pagosDeVenta(ventaId)).toHaveLength(0)
  })

  it('transferencia con cuenta y referencia se registra', async () => {
    const { admin, ventaId } = await ventaFormalizada()
    const cuenta = await crearCuentaBancaria(contexto(db, admin), { nombre: 'Concentradora', banco: 'Banco Prueba', clabe: '012345678901234568' })
    const r = await registrarPagoCaja(
      contexto(db, admin),
      { ventaId, monto: '1,000.00', formaPago: 'transferencia', cuentaBancariaId: cuenta.id, referenciaExterna: 'SPEI-001', llaveIdempotencia: 'llave-ok-1' },
      undefined,
      undefined,
      VENTANILLA,
    )
    expect(r.pago.referenciaExterna).toBe('SPEI-001')
  })

  it('efectivo con llave se registra sin pedir cuenta ni referencia', async () => {
    const { admin, ventaId } = await ventaFormalizada()
    const r = await registrarPagoCaja(contexto(db, admin), { ventaId, monto: '1,000.00', formaPago: 'efectivo', llaveIdempotencia: 'llave-ok-2' }, undefined, undefined, VENTANILLA)
    expect(r.pago.formaPago).toBe('efectivo')
  })
})

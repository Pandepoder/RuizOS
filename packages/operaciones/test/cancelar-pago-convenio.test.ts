/**
 * F-03 (docs/hallazgos-revision-independiente-2026-11.md): cancelar un pago aplicado a cuotas que un
 * convenio ya reemplazó hacía desaparecer esa deuda. El convenio se calculó descontando ese pago, y
 * el estado de cuenta solo calcula cuotas vigentes, así que el monto cancelado no volvía a deberse.
 * Regla: ese pago no se puede cancelar mientras el convenio exista; primero se cancela el convenio.
 */
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  apartarLote,
  cancelarConvenio,
  cancelarPago,
  cargarEstadoCuentaEnDb,
  crearCliente,
  crearConvenio,
  formalizarVenta,
  registrarPagoCaja,
} from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const DIC_05 = new Date('2026-12-05T18:00:00Z')
const DIC_20 = new Date('2026-12-20T18:00:00Z')
const DIC_21 = new Date('2026-12-21T18:00:00Z')

/** Abono parcial a la mensualidad 1 (vence 2026-12-01) y, después, un convenio que la reemplaza. */
async function pagoParcialYConvenio() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), { nombre: 'Pablo', apellidoPaterno: 'Parcial', email: 'pablo.parcial@ruiz.test' })
  const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
  await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
  await registrarPagoCaja(contexto(db, admin), { ventaId: ap.id, monto: '60,000.00', formaPago: 'efectivo' })

  const cuenta = await cargarEstadoCuentaEnDb(db, ap.id, DIC_05)
  const mens1 = cuenta.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 1)!
  const abono = await registrarPagoCaja(contexto(db, admin, DIC_05), {
    ventaId: ap.id,
    monto: '3,000.00',
    formaPago: 'efectivo',
    fechaPago: '2026-12-05',
    cuotaObjetivoId: mens1.cuotaId,
  })

  const conv = await crearConvenio(contexto(db, admin, DIC_20), {
    ventaId: ap.id,
    fechaInicio: '2027-01-01',
    meses: 2,
    recargoAcordado: '0.00',
    motivo: 'Prueba F-03 cancelación de pago',
  })
  return { admin, ventaId: ap.id, pagoId: abono.pago.id, convenioId: conv.convenio!.id, mens1CuotaId: mens1.cuotaId }
}

describe('F-03: no se cancela un pago aplicado a cuotas reemplazadas por un convenio', () => {
  it('rechaza la cancelación con un mensaje claro y la deuda no cambia', async () => {
    const { admin, ventaId, pagoId } = await pagoParcialYConvenio()
    const antes = await cargarEstadoCuentaEnDb(db, ventaId, DIC_21)

    await expect(cancelarPago(contexto(db, admin, DIC_21), { pagoId, motivo: 'Error de captura' })).rejects.toMatchObject({
      name: 'ErrorDeNegocio',
      codigo: 'pago_en_cuota_reemplazada',
    })

    const [pago] = await db.select().from(esquema.pagos).where(eq(esquema.pagos.id, pagoId))
    expect(pago?.estado).toBe('vigente')
    const despues = await cargarEstadoCuentaEnDb(db, ventaId, DIC_21)
    expect(despues.resumen.saldoTotalRestanteCentavos).toBe(antes.resumen.saldoTotalRestanteCentavos)
  })

  it('camino correcto: primero se cancela el convenio y después el pago; la deuda del abono vuelve a la mensualidad', async () => {
    const { admin, ventaId, pagoId, convenioId, mens1CuotaId } = await pagoParcialYConvenio()
    await cancelarConvenio(contexto(db, admin, DIC_21), { convenioId, motivo: 'Se rehace el acuerdo' })
    const conConvenioCancelado = await cargarEstadoCuentaEnDb(db, ventaId, DIC_21)
    const pendienteAntes = conConvenioCancelado.saldos.find((s) => s.cuotaId === mens1CuotaId)!.pendienteTotalCentavos

    await expect(cancelarPago(contexto(db, admin, DIC_21), { pagoId, motivo: 'Error de captura' })).resolves.toMatchObject({ estado: 'cancelado' })

    const despues = await cargarEstadoCuentaEnDb(db, ventaId, DIC_21)
    const pendienteDespues = despues.saldos.find((s) => s.cuotaId === mens1CuotaId)!.pendienteTotalCentavos
    expect(pendienteDespues).toBeGreaterThan(pendienteAntes)
  })
})

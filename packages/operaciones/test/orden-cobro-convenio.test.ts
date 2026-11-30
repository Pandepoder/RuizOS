/**
 * F-01 / D1 de punta a punta: con un convenio vigente, el estado de cuenta, la caja en modo
 * "Automático (más antigua pendiente)" y el portal cubren primero lo que vence antes.
 */
import { describe, expect, it } from 'vitest'
import {
  apartarLote,
  cargarEstadoCuentaEnDb,
  crearCliente,
  crearConvenio,
  formalizarVenta,
  listarMisLotesPortal,
  registrarPagoCaja,
} from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { db } = usarBase()

/** Venta con mensualidades desde 2026-12-01 y convenio de 2 meses desde 2027-01-01 sobre la cuota 1 vencida. */
async function ventaConConvenio() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), { nombre: 'Olga', apellidoPaterno: 'Orden', email: 'olga.orden@ruiz.test' })
  const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
  await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
  await registrarPagoCaja(contexto(db, admin), { ventaId: ap.id, monto: '60,000.00', formaPago: 'efectivo' })
  await crearConvenio(contexto(db, admin, new Date('2026-12-20T18:00:00Z')), {
    ventaId: ap.id,
    fechaInicio: '2027-01-01',
    meses: 2,
    recargoAcordado: '50.00',
    motivo: 'Prueba de orden de cobro F-01',
  })
  return { admin, cli, ventaId: ap.id }
}

const ENERO_20 = new Date('2027-01-20T18:00:00Z')

describe('F-01 de punta a punta: convenio vigente + mensualidades', () => {
  it('el estado de cuenta ordena por vencimiento: convenio 1 y mensualidad 2 (ambos 1 ene) antes que convenio 2 (1 feb)', async () => {
    const { ventaId } = await ventaConConvenio()
    const cuenta = await cargarEstadoCuentaEnDb(db, ventaId, ENERO_20)
    // Apartado y enganche (ya pagados) van primero por regla; aquí interesa convenio vs mensualidad.
    const primeras = cuenta.saldos
      .filter((s) => s.tipo === 'convenio' || s.tipo === 'mensualidad')
      .slice(0, 4)
      .map((s) => `${s.tipo}#${s.numero}@${s.fechaVencimiento}`)
    expect(primeras).toEqual(['convenio#1@2027-01-01', 'mensualidad#2@2027-01-01', 'convenio#2@2027-02-01', 'mensualidad#3@2027-02-01'])
  })

  it('caja en automático: pagar "convenio del mes + mensualidad del mes" liquida ambas y no adelanta el convenio siguiente', async () => {
    const { admin, ventaId } = await ventaConConvenio()
    const antes = await cargarEstadoCuentaEnDb(db, ventaId, ENERO_20)
    const conv1 = antes.saldos.find((s) => s.tipo === 'convenio' && s.numero === 1)!
    const conv2 = antes.saldos.find((s) => s.tipo === 'convenio' && s.numero === 2)!
    const mens2 = antes.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 2)!
    const monto = conv1.pendienteTotalCentavos + mens2.pendienteTotalCentavos

    await registrarPagoCaja(contexto(db, admin, ENERO_20), { ventaId, monto: (monto / 100).toFixed(2), formaPago: 'efectivo', fechaPago: '2027-01-20' })

    const despues = await cargarEstadoCuentaEnDb(db, ventaId, ENERO_20)
    const de = (tipo: string, numero: number) => despues.saldos.find((s) => s.tipo === tipo && s.numero === numero)!
    expect(de('convenio', 1).pendienteTotalCentavos).toBe(0)
    expect(de('mensualidad', 2).pendienteTotalCentavos).toBe(0)
    expect(de('convenio', 2).pendienteTotalCentavos).toBe(conv2.pendienteTotalCentavos)
  })

  it('portal: después de pagar el convenio 1, la siguiente cuota a pagar es la mensualidad 2, no el convenio 2', async () => {
    const { admin, cli, ventaId } = await ventaConConvenio()
    const antes = await cargarEstadoCuentaEnDb(db, ventaId, ENERO_20)
    const conv1 = antes.saldos.find((s) => s.tipo === 'convenio' && s.numero === 1)!
    await registrarPagoCaja(contexto(db, admin, ENERO_20), {
      ventaId,
      monto: (conv1.pendienteTotalCentavos / 100).toFixed(2),
      formaPago: 'efectivo',
      fechaPago: '2027-01-20',
      cuotaObjetivoId: conv1.cuotaId,
    })

    const usuarioId = await crearUsuarioDePrueba(db, 'Olga Orden')
    const lotes = await listarMisLotesPortal(contexto(db, { tipo: 'cliente', usuarioId, clienteId: cli.id }, ENERO_20))
    const venta = lotes.find((l) => l.ventaId === ventaId)
    expect(venta?.primeraCuotaPendiente?.tipo).toBe('mensualidad')
  })
})

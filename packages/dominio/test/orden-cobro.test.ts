/**
 * F-01 / decisión D1 (29 nov 2026): con un convenio vigente, un pago cubre primero la cuota con
 * vencimiento más antiguo, sea mensualidad o convenio. Apartado y enganche conservan su prioridad.
 * Antes, todas las cuotas de convenio (incluso futuras) iban antes que la mensualidad vencida.
 */
import { describe, expect, it } from 'vitest'
import {
  type CuotaParaCalculo,
  POLITICA_RECARGO_ACTUAL,
  calcularSaldoCuota,
  fechaISO,
  ordenarCuotasParaCobro,
  repartirPagoEnCuotas,
} from '../src'

const mensualidad5: CuotaParaCalculo = { id: 5, tipo: 'mensualidad', numero: 5, fechaVencimiento: fechaISO('2026-12-15'), montoCentavos: 796_875 }
const convenio1: CuotaParaCalculo = { id: 21, tipo: 'convenio', numero: 1, fechaVencimiento: fechaISO('2027-01-01'), montoCentavos: 551_250 }
const convenio2: CuotaParaCalculo = { id: 22, tipo: 'convenio', numero: 2, fechaVencimiento: fechaISO('2027-02-01'), montoCentavos: 551_250 }
const convenio3: CuotaParaCalculo = { id: 23, tipo: 'convenio', numero: 3, fechaVencimiento: fechaISO('2027-03-01'), montoCentavos: 551_250 }

describe('F-01: orden de cobro con convenio vigente (D1: lo más antiguo primero)', () => {
  it('una mensualidad que vence antes que el convenio se cobra primero', () => {
    const orden = ordenarCuotasParaCobro([convenio1, convenio2, convenio3, mensualidad5]).map((c) => c.id)
    expect(orden).toEqual([5, 21, 22, 23])
  })

  it('caso dorado "mensualidad + convenio": el pago acordado cubre la mensualidad y la cuota de convenio del periodo', () => {
    const hoy = fechaISO('2026-12-15')
    const saldos = ordenarCuotasParaCobro([convenio1, convenio2, convenio3, mensualidad5]).map((cuota) =>
      calcularSaldoCuota({ cuota, hoy, diasTolerancia: 0, politicaRecargo: POLITICA_RECARGO_ACTUAL }),
    )
    const apps = repartirPagoEnCuotas({ montoCentavos: 1_348_125, saldosOrdenados: saldos })
    expect(apps).toEqual([
      { cuotaId: 5, concepto: 'capital', montoCentavos: 796_875, cargoExtraId: null },
      { cuotaId: 21, concepto: 'capital', montoCentavos: 551_250, cargoExtraId: null },
    ])
  })

  it('apartado y enganche conservan su prioridad aunque venzan después', () => {
    const enganche: CuotaParaCalculo = { id: 2, tipo: 'enganche', numero: 1, fechaVencimiento: fechaISO('2027-06-01'), montoCentavos: 1_000_000 }
    const apartado: CuotaParaCalculo = { id: 1, tipo: 'apartado', numero: 1, fechaVencimiento: fechaISO('2027-07-01'), montoCentavos: 200_000 }
    const orden = ordenarCuotasParaCobro([mensualidad5, convenio1, enganche, apartado]).map((c) => c.id)
    expect(orden).toEqual([1, 2, 5, 21])
  })

  it('con la misma fecha de vencimiento, el convenio va antes que la mensualidad (desempate por tipo)', () => {
    const mismaFecha: CuotaParaCalculo = { ...mensualidad5, id: 6, numero: 6, fechaVencimiento: convenio1.fechaVencimiento }
    expect(ordenarCuotasParaCobro([mismaFecha, convenio1]).map((c) => c.id)).toEqual([21, 6])
  })

  it('sin convenio el orden no cambia: mensualidades por fecha y número', () => {
    const m6: CuotaParaCalculo = { ...mensualidad5, id: 6, numero: 6, fechaVencimiento: fechaISO('2027-01-15') }
    const m7: CuotaParaCalculo = { ...mensualidad5, id: 7, numero: 7, fechaVencimiento: fechaISO('2027-02-15') }
    expect(ordenarCuotasParaCobro([m7, m6, mensualidad5]).map((c) => c.id)).toEqual([5, 6, 7])
  })
})

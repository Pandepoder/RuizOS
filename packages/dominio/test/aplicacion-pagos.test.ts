import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  POLITICA_FINANCIERA_VIGENTE,
  POLITICA_RECARGO_ACTUAL,
  calcularSaldoCuota,
  fechaISO,
  repartirPagoEnCuotas,
  sumarDias,
} from '../src'

describe('aplicación de pagos (casos dorados)', () => {
  const cuotaDorada = {
    id: 1,
    tipo: 'mensualidad' as const,
    numero: 1,
    fechaVencimiento: fechaISO('2026-10-26'),
    montoCentavos: 796_875,
  }
  const cargoDorado = {
    id: 10,
    concepto: 'Mantenimiento',
    montoCentavos: 25_000,
    fechaInicio: fechaISO('2026-10-01'),
    fechaFin: null,
  }
  const hoy = fechaISO('2026-11-11') // 16 días de atraso -> $450 (45,000 cts)

  it('cuota con capital 796,875, cargo 25,000 y recargo 45,000 → exigible 866,875', () => {
    const saldo = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
    })
    expect(saldo).toMatchObject({
      capitalPendienteCentavos: 796_875,
      cargosPendientesCentavos: 25_000,
      recargoDevengadoCentavos: 45_000,
      recargoPendienteCentavos: 45_000,
      pendienteTotalCentavos: 866_875,
      estado: 'vencida',
    })
  })

  it('abono parcial de $5,000: aplica recargo 45,000 · cargo 25,000 · capital 430,000 y queda parcial', () => {
    const saldoInicial = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
    })
    const apps = repartirPagoEnCuotas({ montoCentavos: 500_000, saldosOrdenados: [saldoInicial] })
    expect(apps).toEqual([
      { cuotaId: 1, concepto: 'recargo', montoCentavos: 45_000, cargoExtraId: null },
      { cuotaId: 1, concepto: 'cargo_extra', montoCentavos: 25_000, cargoExtraId: 10 },
      { cuotaId: 1, concepto: 'capital', montoCentavos: 430_000, cargoExtraId: null },
    ])

    const despues = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
      aplicaciones: apps.map((a) => ({ ...a, fechaPago: hoy })),
    })
    expect(despues).toMatchObject({
      capitalPendienteCentavos: 366_875,
      cargosPendientesCentavos: 0,
      recargoPendienteCentavos: 0,
      pendienteTotalCentavos: 366_875,
      estado: 'parcial',
    })

    // N-05: si pasan 7 días más con saldo vencido sin cubrir, el recargo sigue creciendo (60,000 - 45,000 = 15,000)
    const semanaDespues = sumarDias(hoy, 7)
    const trasUnaSemana = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy: semanaDespues,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
      aplicaciones: apps.map((a) => ({ ...a, fechaPago: hoy })),
    })
    expect(trasUnaSemana.recargoDevengadoCentavos).toBe(60_000)
    expect(trasUnaSemana.recargoPendienteCentavos).toBe(15_000)
    expect(trasUnaSemana.pendienteTotalCentavos).toBe(381_875)
  })

  it('pago exacto de 866,875 liquida la cuota y no vuelve a generar recargo meses después', () => {
    const saldoInicial = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
    })
    const apps = repartirPagoEnCuotas({ montoCentavos: 866_875, saldosOrdenados: [saldoInicial] })
    const unMesDespues = sumarDias(hoy, 35)
    const saldoDespues = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy: unMesDespues,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
      aplicaciones: apps.map((a) => ({ ...a, fechaPago: hoy })),
    })
    expect(saldoDespues.pendienteTotalCentavos).toBe(0)
    expect(saldoDespues.recargoPendienteCentavos).toBe(0)
    expect(saldoDespues.estado).toBe('pagada')
  })

  it('pago de 900,000 aplica excedente (33,125) a la siguiente cuota vigente', () => {
    const c1 = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado],
    })
    const c2 = calcularSaldoCuota({
      cuota: { id: 2, tipo: 'mensualidad', numero: 2, fechaVencimiento: fechaISO('2026-11-26'), montoCentavos: 796_875 },
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
    })
    const apps = repartirPagoEnCuotas({ montoCentavos: 900_000, saldosOrdenados: [c1, c2] })
    expect(apps).toEqual([
      { cuotaId: 1, concepto: 'recargo', montoCentavos: 45_000, cargoExtraId: null },
      { cuotaId: 1, concepto: 'cargo_extra', montoCentavos: 25_000, cargoExtraId: 10 },
      { cuotaId: 1, concepto: 'capital', montoCentavos: 796_875, cargoExtraId: null },
      { cuotaId: 2, concepto: 'capital', montoCentavos: 33_125, cargoExtraId: null },
    ])
    expect(apps.reduce((s, a) => s + a.montoCentavos, 0)).toBe(900_000)
  })

  it('propiedad: Σ aplicaciones = monto del pago para cualquier monto válido', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_663_750 }), (monto) => {
        const c1 = calcularSaldoCuota({
          cuota: cuotaDorada,
          hoy,
          diasTolerancia: 0,
          politicaRecargo: POLITICA_RECARGO_ACTUAL,
          cargosExtra: [cargoDorado],
        })
        const c2 = calcularSaldoCuota({
          cuota: { id: 2, tipo: 'mensualidad', numero: 2, fechaVencimiento: fechaISO('2026-11-26'), montoCentavos: 796_875 },
          hoy,
          diasTolerancia: 0,
          politicaRecargo: POLITICA_RECARGO_ACTUAL,
        })
        const apps = repartirPagoEnCuotas({
          montoCentavos: monto,
          saldosOrdenados: [c1, c2],
          politicaFinanciera: POLITICA_FINANCIERA_VIGENTE,
        })
        expect(apps.reduce((s, a) => s + a.montoCentavos, 0)).toBe(monto)
        expect(apps.every((a) => a.montoCentavos > 0)).toBe(true)
      }),
    )
  })

  it('distribuye aplicaciones previas a cargo_extra sin cargoExtraId dentro de cargosDetalle', () => {
    const saldoConPagoHistorico = calcularSaldoCuota({
      cuota: { id: 1, tipo: 'mensualidad', numero: 1, fechaVencimiento: fechaISO('2026-10-26'), montoCentavos: 100_000 },
      hoy: fechaISO('2026-10-26'),
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [cargoDorado], // $250 (25,000 cts)
      aplicaciones: [{ cuotaId: 1, concepto: 'cargo_extra', montoCentavos: 15_000, cargoExtraId: null, fechaPago: fechaISO('2026-10-26') }],
    })
    expect(saldoConPagoHistorico.cargosPendientesCentavos).toBe(10_000)
    expect(saldoConPagoHistorico.cargosDetalle[0]).toMatchObject({ pagadoCentavos: 15_000, pendienteCentavos: 10_000 })

    // Pagar el saldo restante exacto ($1,000 capital + $100 cargo restante = 110,000 cts)
    const apps = repartirPagoEnCuotas({ montoCentavos: 110_000, saldosOrdenados: [saldoConPagoHistorico] })
    expect(apps).toEqual([
      { cuotaId: 1, concepto: 'cargo_extra', montoCentavos: 10_000, cargoExtraId: 10 },
      { cuotaId: 1, concepto: 'capital', montoCentavos: 100_000, cargoExtraId: null },
    ])
  })

  it('mantiene estaVencida=true cuando hay abono parcial sobre cuota vencida y no oculta mora al condonar recargo', () => {
    const saldoParcialVencida = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      aplicaciones: [{ cuotaId: 1, concepto: 'capital', montoCentavos: 100_000, cargoExtraId: null, fechaPago: hoy }],
    })
    expect(saldoParcialVencida.estado).toBe('parcial')
    expect(saldoParcialVencida.estaVencida).toBe(true)

    const saldoFuturaParcial = calcularSaldoCuota({
      cuota: { id: 2, tipo: 'mensualidad', numero: 2, fechaVencimiento: fechaISO('2026-12-26'), montoCentavos: 796_875 },
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      aplicaciones: [{ cuotaId: 2, concepto: 'capital', montoCentavos: 50_000, cargoExtraId: null, fechaPago: hoy }],
    })
    expect(saldoFuturaParcial.estado).toBe('parcial')
    expect(saldoFuturaParcial.estaVencida).toBe(false)

    const saldoCondonadoSinPagos = calcularSaldoCuota({
      cuota: cuotaDorada,
      hoy,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      ajustes: [{ cuotaId: 1, tipo: 'condonacion_recargo', montoCentavos: 15_000 }],
    })
    expect(saldoCondonadoSinPagos.estado).toBe('vencida')
    expect(saldoCondonadoSinPagos.estaVencida).toBe(true)
  })
})

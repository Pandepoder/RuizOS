import { describe, expect, it } from 'vitest'
import { POLITICA_RECARGO_ACTUAL, calcularConvenio, calcularSaldoCuota, evaluarEstadoConvenio, fechaISO, validarLimiteConvenios } from '../src'

describe('convenios (casos dorados, A-15 y A-16)', () => {
  it('caso dorado: deuda 1,593,750, recargo original 105,000, acordado 60,000, 3 meses', () => {
    const plan = calcularConvenio({
      deudaCuotasCentavos: 1_593_750,
      recargoOriginalCentavos: 105_000,
      recargoAcordadoCentavos: 60_000,
      meses: 3,
      fechaInicio: fechaISO('2027-01-31'),
    })
    expect(plan).toMatchObject({
      deudaCuotasCentavos: 1_593_750,
      recargoOriginalCentavos: 105_000,
      recargoAcordadoCentavos: 60_000,
      condonacionRecargoCentavos: 45_000,
      deudaTotalCentavos: 1_653_750,
      montoMensualCentavos: 551_250,
      fechaFinEstimada: '2027-03-31',
    })
    expect(plan.cuotas).toEqual([
      { numero: 1, fechaVencimiento: '2027-01-31', montoCentavos: 551_250 },
      { numero: 2, fechaVencimiento: '2027-02-28', montoCentavos: 551_250 },
      { numero: 3, fechaVencimiento: '2027-03-31', montoCentavos: 551_250 },
    ])
  })

  it('límite A-15: 3 en 12 meses móviles sin contar cancelados', () => {
    const hoy = fechaISO('2026-11-15')
    // 3 cancelados dentro de la ventana no bloquean uno nuevo
    expect(() =>
      validarLimiteConvenios({
        conveniosExistentes: [
          { fechaInicio: fechaISO('2026-02-01'), estado: 'cancelado' },
          { fechaInicio: fechaISO('2026-05-01'), estado: 'cancelado' },
          { fechaInicio: fechaISO('2026-08-01'), estado: 'cancelado' },
        ],
        fechaNuevoConvenio: hoy,
      }),
    ).not.toThrow()

    // 1 fuera de la ventana (>12 meses) + 2 vigentes tampoco bloquean
    expect(() =>
      validarLimiteConvenios({
        conveniosExistentes: [
          { fechaInicio: fechaISO('2025-10-01'), estado: 'cumplido' },
          { fechaInicio: fechaISO('2026-01-10'), estado: 'vigente' },
          { fechaInicio: fechaISO('2026-06-10'), estado: 'cumplido' },
        ],
        fechaNuevoConvenio: hoy,
      }),
    ).not.toThrow()

    // 3 vigentes/cumplidos dentro de los últimos 12 meses sí bloquean
    expect(() =>
      validarLimiteConvenios({
        conveniosExistentes: [
          { fechaInicio: fechaISO('2026-01-10'), estado: 'cumplido' },
          { fechaInicio: fechaISO('2026-04-10'), estado: 'incumplido' },
          { fechaInicio: fechaISO('2026-09-10'), estado: 'vigente' },
        ],
        fechaNuevoConvenio: hoy,
      }),
    ).toThrow(/máximo de 3 convenios/)
  })

  it('estado A-16: vencido pero pagado = cumplido; con cuota vencida sin pagar = incumplido', () => {
    const cuota = { id: 9, tipo: 'convenio' as const, numero: 1, fechaVencimiento: fechaISO('2026-10-15'), montoCentavos: 551_250 }
    const pagada = calcularSaldoCuota({
      cuota,
      hoy: fechaISO('2026-11-20'),
      diasTolerancia: 5,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      aplicaciones: [{ cuotaId: 9, concepto: 'capital', montoCentavos: 551_250, cargoExtraId: null, fechaPago: fechaISO('2026-10-14') }],
    })
    expect(evaluarEstadoConvenio({ estadoActual: 'vigente', saldosCuotasConvenio: [pagada], hoy: fechaISO('2026-11-20'), diasTolerancia: 5 })).toBe('cumplido')

    const sinPagar = calcularSaldoCuota({
      cuota,
      hoy: fechaISO('2026-11-20'),
      diasTolerancia: 5,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
    })
    expect(evaluarEstadoConvenio({ estadoActual: 'vigente', saldosCuotasConvenio: [sinPagar], hoy: fechaISO('2026-11-20'), diasTolerancia: 5 })).toBe('incumplido')
  })
})

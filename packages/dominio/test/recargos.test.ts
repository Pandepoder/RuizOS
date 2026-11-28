import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { POLITICA_RECARGO_ACTUAL, calcularRecargo, fechaISO, sumarDias } from '../src'

const recargo = (vencimiento: string, hoy: string, diasTolerancia: number) =>
  calcularRecargo({ vencimiento: fechaISO(vencimiento), hoy: fechaISO(hoy), diasTolerancia, politica: POLITICA_RECARGO_ACTUAL })

describe('recargo (casos dorados: $150 por cada 7 días después de la tolerancia)', () => {
  it.each([
    ['2026-11-10', '2026-11-10', 0, 0],
    ['2026-11-10', '2026-11-11', 0, 15_000],
    ['2026-11-10', '2026-11-17', 0, 15_000],
    ['2026-11-10', '2026-11-18', 0, 30_000],
    ['2026-11-10', '2026-11-15', 5, 0],
    ['2026-11-10', '2026-11-16', 5, 15_000],
    ['2026-10-26', '2026-11-11', 0, 45_000], // caso R2 de la auditoría
    ['2026-09-26', '2026-11-12', 0, 105_000], // caso A03 de la auditoría (el SQL viejo daba $1,200)
  ])('vence %s, hoy %s, tolerancia %i → %i', (v, h, t, esperado) => {
    expect(recargo(v, h, t)).toBe(esperado)
  })

  it('pago anticipado no genera recargo', () => expect(recargo('2026-11-10', '2026-10-01', 0)).toBe(0))
})

describe('recargo (propiedades)', () => {
  it('nunca baja cuando avanza hoy', () => {
    fc.assert(
      fc.property(fc.integer({ min: -30, max: 400 }), fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 30 }), (dias, extra, tol) => {
        const v = fechaISO('2026-06-15')
        const p = { vencimiento: v, diasTolerancia: tol, politica: POLITICA_RECARGO_ACTUAL }
        const antes = calcularRecargo({ ...p, hoy: sumarDias(v, dias) })
        const despues = calcularRecargo({ ...p, hoy: sumarDias(v, dias + extra) })
        expect(despues).toBeGreaterThanOrEqual(antes)
        expect(antes % POLITICA_RECARGO_ACTUAL.tarifaCentavos).toBe(0)
      }),
    )
  })
})

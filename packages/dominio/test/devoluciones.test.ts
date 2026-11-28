import { describe, expect, it } from 'vitest'
import { calcularDevolucion, fechaISO } from '../src'

describe('devoluciones (casos dorados)', () => {
  const primeraFecha = fechaISO('2027-01-31')

  it('7,000,000 sobre 30,000,000 (23.3%) → sí, 6,000,000 en 4 de 1,500,000', () => {
    const r = calcularDevolucion({ precioCentavos: 30_000_000, totalPagadoCentavos: 7_000_000, numeroParcialidades: 4, primeraFecha })
    expect(r.aplica).toBe(true)
    expect(r.montoTotalCentavos).toBe(6_000_000)
    expect(r.parcialidades.map((p) => p.montoCentavos)).toEqual([1_500_000, 1_500_000, 1_500_000, 1_500_000])
  })

  it('6,000,000 sobre 30,000,000 (20.0% exacto) → NO aplica (es "más de 20%")', () => {
    const r = calcularDevolucion({ precioCentavos: 30_000_000, totalPagadoCentavos: 6_000_000, numeroParcialidades: 4, primeraFecha })
    expect(r).toMatchObject({ aplica: false, montoTotalCentavos: 0, parcialidades: [] })
  })

  it('6,000,001 sobre 30,000,000 → SÍ aplica, 6,000,000', () => {
    const r = calcularDevolucion({ precioCentavos: 30_000_000, totalPagadoCentavos: 6_000_001, numeroParcialidades: 4, primeraFecha })
    expect(r.aplica).toBe(true)
    expect(r.montoTotalCentavos).toBe(6_000_000)
  })

  it('reparto con residuo: 6,000,000 / 7 → 857,143 × 6 + 857,142', () => {
    const r = calcularDevolucion({ precioCentavos: 30_000_000, totalPagadoCentavos: 7_000_000, numeroParcialidades: 7, primeraFecha })
    expect(r.parcialidades.map((p) => p.montoCentavos)).toEqual([857_143, 857_143, 857_143, 857_143, 857_143, 857_143, 857_142])
    expect(r.parcialidades.reduce((s, p) => s + p.montoCentavos, 0)).toBe(6_000_000)
  })
})

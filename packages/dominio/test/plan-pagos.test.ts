import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ErrorDeNegocio, fechaISO, formatearMxn, generarMensualidades, repartir, saldoAFinanciar, sumar } from '../src'

describe('plan de mensualidades (casos dorados)', () => {
  it.each([
    [30_000_000, 1_500_000, 36, 791_667, 791_655],
    [20_000_000, 1_500_000, 3, 6_166_667, 6_166_666],
    [12_000_000, 0, 12, 1_000_000, 1_000_000],
  ])('precio %i, enganche %i, %i meses', (precio, enganche, plazo, base, ultima) => {
    const saldo = saldoAFinanciar(precio, enganche)
    const plan = generarMensualidades(saldo, plazo, fechaISO('2027-01-15'))
    expect(plan).toHaveLength(plazo)
    expect(plan[0]?.montoCentavos).toBe(base)
    expect(plan.at(-1)?.montoCentavos).toBe(ultima)
    expect(sumar(plan.map((c) => c.montoCentavos))).toBe(saldo)
  })

  it('reparto de devolución: 6,000,000 en 7', () => {
    expect(repartir(6_000_000, 7)).toEqual([857_143, 857_143, 857_143, 857_143, 857_143, 857_143, 857_142])
  })

  it('rechaza entradas inválidas', () => {
    expect(() => repartir(1, 3)).toThrow(ErrorDeNegocio) // la última quedaría ≤ 0
    expect(() => repartir(100, 0)).toThrow(ErrorDeNegocio)
    expect(() => repartir(100.5, 2)).toThrow(ErrorDeNegocio)
    expect(() => saldoAFinanciar(100, 100)).toThrow(ErrorDeNegocio)
    expect(() => saldoAFinanciar(100, -1)).toThrow(ErrorDeNegocio)
  })

  it('formatea solo para mostrar', () => {
    expect(formatearMxn(791_667)).toBe('$7,916.67')
  })
})

describe('plan de mensualidades (propiedades)', () => {
  it('suma exacta, cuotas positivas y fechas crecientes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5_000_000_000 }),
        fc.integer({ min: 1, max: 360 }),
        fc.integer({ min: 1, max: 31 }),
        (saldo, plazo, dia) => {
          const primera = fechaISO(`2027-01-${String(dia).padStart(2, '0')}`)
          let plan
          try {
            plan = generarMensualidades(saldo, plazo, primera)
          } catch (e) {
            // Solo se permite rechazar cuando el saldo no alcanza para cuotas positivas.
            expect(e).toBeInstanceOf(ErrorDeNegocio)
            expect(saldo).toBeLessThan(plazo * plazo)
            return
          }
          expect(sumar(plan.map((c) => c.montoCentavos))).toBe(saldo)
          expect(plan.every((c) => c.montoCentavos > 0)).toBe(true)
          for (let i = 1; i < plan.length; i++) {
            expect(plan[i]!.fechaVencimiento > plan[i - 1]!.fechaVencimiento).toBe(true)
          }
        },
      ),
    )
  })
})

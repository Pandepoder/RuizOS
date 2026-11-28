import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ErrorDeNegocio, type TerminosVenta, calcularPlanDeVenta, enmascarar, fechaISO, normalizarClaveElector, normalizarCurp, normalizarRfc, sumar } from '../src'

const base: TerminosVenta = {
  precioLista: 30_000_000,
  descuento: 0,
  enganche: 1_500_000,
  apartado: 200_000,
  engancheMinimo: 1_500_000,
  plazoMeses: 36,
  fechaPrimeraCuota: fechaISO('2027-01-31'),
  tasaInteres: 0,
}

describe('plan de una venta (casos dorados)', () => {
  it('$300,000 con $15,000 de enganche a 36 meses; el apartado cuenta para el enganche', () => {
    const plan = calcularPlanDeVenta(base)
    expect(plan).toMatchObject({ precio: 30_000_000, engancheRestante: 1_300_000, saldoFinanciado: 28_500_000 })
    expect(plan.mensualidades).toHaveLength(36)
    expect(plan.mensualidades[0]).toEqual({ numero: 1, fechaVencimiento: '2027-01-31', montoCentavos: 791_667 })
    expect(plan.mensualidades[1]?.fechaVencimiento).toBe('2027-02-28') // no se salta febrero (A-04)
    expect(plan.mensualidades[35]).toEqual({ numero: 36, fechaVencimiento: '2029-12-31', montoCentavos: 791_655 })
  })

  it('el descuento baja el precio de venta, no el de lista, y el saldo se recalcula', () => {
    const plan = calcularPlanDeVenta({ ...base, descuento: 1_000_000, plazoMeses: 3 })
    expect(plan.precio).toBe(29_000_000)
    expect(plan.saldoFinanciado).toBe(27_500_000)
    expect(plan.mensualidades.map((m) => m.montoCentavos)).toEqual([9_166_667, 9_166_667, 9_166_666])
  })

  it('si el apartado cubre todo el enganche, no queda enganche por pagar', () => {
    expect(calcularPlanDeVenta({ ...base, enganche: 200_000, engancheMinimo: 0 }).engancheRestante).toBe(0)
  })

  it.each<[string, Partial<TerminosVenta>]>([
    ['interés distinto de 0 (no definido por negocio)', { tasaInteres: 0.12 }],
    ['descuento igual al precio', { descuento: 30_000_000 }],
    ['descuento negativo', { descuento: -1 }],
    ['enganche menor que el mínimo del desarrollo', { enganche: 1_499_999 }],
    ['enganche menor que el apartado', { enganche: 100_000, engancheMinimo: 0 }],
    ['enganche igual al precio', { enganche: 30_000_000 }],
    ['plazo cero', { plazoMeses: 0 }],
    ['plazo de 361 meses', { plazoMeses: 361 }],
    ['plazo con decimales', { plazoMeses: 12.5 }],
    ['montos con decimales', { enganche: 1_500_000.5 }],
  ])('rechaza: %s', (_caso, cambio) => {
    expect(() => calcularPlanDeVenta({ ...base, ...cambio })).toThrow(ErrorDeNegocio)
  })

  it('propiedad: apartado + enganche restante + Σ mensualidades = precio de venta, siempre', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_000_000, max: 5_000_000_000 }),
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 1, max: 360 }),
        fc.integer({ min: 1, max: 31 }),
        (lista, pctDescuento, pctEnganche, plazo, dia) => {
          const descuento = Math.floor((lista * pctDescuento) / 100)
          const enganche = Math.floor(((lista - descuento) * pctEnganche) / 100)
          const apartado = Math.min(200_000, enganche)
          const plan = calcularPlanDeVenta({
            precioLista: lista,
            descuento,
            enganche,
            apartado,
            engancheMinimo: 0,
            plazoMeses: plazo,
            fechaPrimeraCuota: fechaISO(`2027-03-${String(dia).padStart(2, '0')}`),
            tasaInteres: 0,
          })
          expect(apartado + plan.engancheRestante + sumar(plan.mensualidades.map((m) => m.montoCentavos))).toBe(lista - descuento)
          expect(plan.mensualidades.every((m) => m.montoCentavos > 0)).toBe(true)
        },
      ),
    )
  })
})

describe('identificaciones (solo formato)', () => {
  it('normaliza y valida CURP, RFC y clave de elector', () => {
    expect(normalizarCurp(' gode561231hdfxxx09 ')).toBe('GODE561231HDFXXX09')
    expect(normalizarRfc('gode-561231-gr8')).toBe('GODE561231GR8')
    expect(normalizarRfc('ABC010203AB1')).toBe('ABC010203AB1') // persona moral
    expect(normalizarClaveElector('gmvldn80070209h400')).toBe('GMVLDN80070209H400')
  })
  it.each(['', 'GODE561231HDFXXX0', 'GODE561331HDFXXX09', 'GODE561231HZZXXX09', '<script>alert(1)</script>'])('CURP inválida: "%s"', (v) => {
    expect(() => normalizarCurp(v)).toThrow(ErrorDeNegocio)
  })
  it('RFC y clave de elector inválidos', () => {
    for (const v of ['GODE561231', 'GODE561331GR8', '1234567890123']) expect(() => normalizarRfc(v)).toThrow(ErrorDeNegocio)
    for (const v of ['GMVLDN80070209X400', 'ABC']) expect(() => normalizarClaveElector(v)).toThrow(ErrorDeNegocio)
  })
  it('enmascarar deja ver solo el final', () => {
    expect(enmascarar('GODE561231HDFXXX09')).toBe('••••••••••••••XX09')
    expect(enmascarar('AB')).toBe('AB')
  })
})

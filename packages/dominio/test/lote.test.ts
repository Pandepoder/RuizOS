import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  ESTADOS_LOTE,
  ErrorDeNegocio,
  bloqueoVencido,
  calcularPrecioLote,
  centavosAPesos,
  centesimasASuperficie,
  estadoEfectivoLote,
  estadoPublicoLote,
  pesosACentavos,
  puedeTransitarLote,
  superficieACentesimas,
  validarTransicionLote,
} from '../src'

describe('estados del lote', () => {
  it('apartado y vendido no se alcanzan desde un bloqueo ni desde "no disponible"', () => {
    for (const de of ['bloqueado', 'no_disponible'] as const) {
      expect(puedeTransitarLote(de, 'apartado')).toBe(false)
      expect(puedeTransitarLote(de, 'vendido')).toBe(false)
      expect(puedeTransitarLote(de, 'disponible')).toBe(true)
    }
  })
  it('un lote disponible no se vende sin pasar por el apartado; uno vendido no se bloquea', () => {
    expect(puedeTransitarLote('disponible', 'vendido')).toBe(false)
    expect(puedeTransitarLote('vendido', 'bloqueado')).toBe(false)
    expect(() => validarTransicionLote('vendido', 'apartado')).toThrow(ErrorDeNegocio)
  })
  it('ningún estado transita a sí mismo', () => {
    for (const e of ESTADOS_LOTE) expect(puedeTransitarLote(e, e)).toBe(false)
  })

  const ahora = new Date('2026-11-12T18:00:00Z')
  it('un bloqueo nunca libera el lote por sí solo aunque venza su vigencia (solo admin desbloquea o extiende)', () => {
    const vencido = { estado: 'bloqueado' as const, bloqueadoHasta: new Date('2026-11-12T17:59:59Z') }
    const enLimite = { estado: 'bloqueado' as const, bloqueadoHasta: ahora }
    const vigente = { estado: 'bloqueado' as const, bloqueadoHasta: new Date('2026-11-12T18:00:01Z') }
    const sinVigencia = { estado: 'bloqueado' as const, bloqueadoHasta: null }

    expect(estadoEfectivoLote(vencido, ahora)).toBe('bloqueado')
    expect(estadoEfectivoLote(enLimite, ahora)).toBe('bloqueado')
    expect(estadoEfectivoLote(vigente, ahora)).toBe('bloqueado')
    expect(estadoEfectivoLote(sinVigencia, ahora)).toBe('bloqueado')

    expect(bloqueoVencido(vencido, ahora)).toBe(true)
    expect(bloqueoVencido(enLimite, ahora)).toBe(true)
    expect(bloqueoVencido(vigente, ahora)).toBe(false)
    expect(bloqueoVencido(sinVigencia, ahora)).toBe(false)
    expect(bloqueoVencido({ estado: 'disponible', bloqueadoHasta: vencido.bloqueadoHasta }, ahora)).toBe(false)
  })
  it('al público no se le dice que un lote está bloqueado', () => {
    expect(estadoPublicoLote({ estado: 'bloqueado', bloqueadoHasta: null }, ahora)).toBe('no_disponible')
    expect(estadoPublicoLote({ estado: 'apartado', bloqueadoHasta: null }, ahora)).toBe('apartado')
  })
})

describe('captura de montos y superficies sin punto flotante', () => {
  it.each([
    ['1250', 125_000],
    ['1250.5', 125_050],
    ['1,250.50', 125_050],
    ['$ 1,250,000.07', 125_000_007],
    ['0.10', 10],
    ['19.99', 1_999], // 19.99 * 100 en flotante da 1998.9999999999998
  ])('pesosACentavos(%s) = %i', (texto, esperado) => expect(pesosACentavos(texto)).toBe(esperado))

  it.each(['', 'abc', '12.345', '-5', '1.2.3', '1e5', '12,34'])('rechaza "%s"', (texto) => expect(() => pesosACentavos(texto)).toThrow(ErrorDeNegocio))

  it('ida y vuelta', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 9_999_999_999_999 }), (c) => {
        expect(pesosACentavos(centavosAPesos(c))).toBe(c)
      }),
    )
    fc.assert(fc.property(fc.integer({ min: 1, max: 999_999_999 }), (c) => {
        expect(superficieACentesimas(centesimasASuperficie(c))).toBe(c)
      }),
    )
  })

  it('superficie', () => {
    expect(superficieACentesimas('120.5')).toBe(12_050)
    expect(superficieACentesimas(' 1,200 ')).toBe(120_000)
    for (const mala of ['0', '-3', '12.345', 'x']) expect(() => superficieACentesimas(mala)).toThrow(ErrorDeNegocio)
  })
})

describe('precio del lote = superficie × precio por m²', () => {
  it.each([
    [12_000, 250_000, 30_000_000], // 120.00 m² × $2,500.00 = $300,000.00
    [12_050, 199_999, 24_099_880], // 120.50 × 1,999.99 = 240,998.795 → 240,998.80
    [1, 1, 0],
  ])('%i centésimas × %i centavos', (sup, m2, esperado) => {
    if (esperado === 0) return expect(() => calcularPrecioLote(sup, m2)).not.toThrow()
    expect(calcularPrecioLote(sup, m2)).toBe(esperado)
  })

  it('redondea al centavo más cercano y nunca pierde más de medio centavo', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 99_999_999 }), fc.integer({ min: 1, max: 100_000_000 }), (sup, m2) => {
        const precio = calcularPrecioLote(sup, m2)
        const exacto = BigInt(sup) * BigInt(m2) // en centésimas de centavo
        const diferencia = exacto - BigInt(precio) * 100n
        expect(diferencia >= -50n && diferencia < 50n).toBe(true)
      }),
    )
  })

  it('rechaza ceros y negativos', () => {
    expect(() => calcularPrecioLote(0, 100)).toThrow(ErrorDeNegocio)
    expect(() => calcularPrecioLote(100, 0)).toThrow(ErrorDeNegocio)
  })
})

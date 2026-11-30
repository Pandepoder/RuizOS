import { describe, expect, it } from 'vitest'
import { centavosALetrasMxn } from '../src'

describe('centavosALetrasMxn', () => {
  it.each([
    [0, 'CERO PESOS 00/100 M.N.'],
    [100, 'UN PESO 00/100 M.N.'],
    [791_667, 'SIETE MIL NOVECIENTOS DIECISÉIS PESOS 67/100 M.N.'],
    [30_000_000, 'TRESCIENTOS MIL PESOS 00/100 M.N.'],
    // M-03 (R4): esta línea fijaba la forma incorrecta "UN MILLÓN PESOS"; con millones exactos va "DE".
    [100_000_000, 'UN MILLÓN DE PESOS 00/100 M.N.'],
    [250_000_050, 'DOS MILLONES QUINIENTOS MIL PESOS 50/100 M.N.'],
  ])('%i → %s', (monto, esperado) => {
    expect(centavosALetrasMxn(monto)).toBe(esperado)
  })
})

describe('M-03: redacción correcta en montos del contrato', () => {
  it.each([
    [2_100, 'VEINTIÚN PESOS 00/100 M.N.'],
    [2_200, 'VEINTIDÓS PESOS 00/100 M.N.'],
    [2_300, 'VEINTITRÉS PESOS 00/100 M.N.'],
    [2_600, 'VEINTISÉIS PESOS 00/100 M.N.'],
    [2_100_000, 'VEINTIÚN MIL PESOS 00/100 M.N.'],
    [200_000_000, 'DOS MILLONES DE PESOS 00/100 M.N.'],
    [2_100_000_000, 'VEINTIÚN MILLONES DE PESOS 00/100 M.N.'],
    [150_000_000, 'UN MILLÓN QUINIENTOS MIL PESOS 00/100 M.N.'],
    [100_002_100, 'UN MILLÓN VEINTIÚN PESOS 00/100 M.N.'],
    [100_000_000_000, 'MIL MILLONES DE PESOS 00/100 M.N.'],
    [250_000_000_000, 'DOS MIL QUINIENTOS MILLONES DE PESOS 00/100 M.N.'],
    [100_100_000_000, 'MIL UN MILLONES DE PESOS 00/100 M.N.'],
  ])('%i → %s', (monto, esperado) => {
    expect(centavosALetrasMxn(monto)).toBe(esperado)
  })

  it('desde un billón de pesos rechaza el monto en lugar de escribir texto sin sentido', () => {
    expect(() => centavosALetrasMxn(100_000_000_000_000)).toThrow(RangeError)
  })
})

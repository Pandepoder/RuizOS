import { describe, expect, it } from 'vitest'
import { centavosALetrasMxn } from '../src'

describe('centavosALetrasMxn', () => {
  it.each([
    [0, 'CERO PESOS 00/100 M.N.'],
    [100, 'UN PESO 00/100 M.N.'],
    [791_667, 'SIETE MIL NOVECIENTOS DIECISÉIS PESOS 67/100 M.N.'],
    [30_000_000, 'TRESCIENTOS MIL PESOS 00/100 M.N.'],
    [100_000_000, 'UN MILLÓN PESOS 00/100 M.N.'],
    [250_000_050, 'DOS MILLONES QUINIENTOS MIL PESOS 50/100 M.N.'],
  ])('%i → %s', (monto, esperado) => {
    expect(centavosALetrasMxn(monto)).toBe(esperado)
  })
})

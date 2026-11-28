import { describe, expect, it } from 'vitest'
import { ESTADOS_VENTA, ErrorDeNegocio, puedeTransitarVenta, validarTransicionVenta } from '../src'

describe('máquina de estados de la venta', () => {
  it('camino feliz', () => {
    expect(puedeTransitarVenta('apartada', 'en_enganche')).toBe(true)
    expect(puedeTransitarVenta('en_enganche', 'activa')).toBe(true)
    expect(puedeTransitarVenta('activa', 'liquidada')).toBe(true)
  })
  it('cancelada y liquidada son finales (C-06: ventas canceladas reactivadas)', () => {
    for (const a of ESTADOS_VENTA) {
      expect(puedeTransitarVenta('cancelada', a)).toBe(false)
      expect(puedeTransitarVenta('liquidada', a)).toBe(false)
    }
    expect(() => validarTransicionVenta('cancelada', 'activa')).toThrow(ErrorDeNegocio)
  })
  it('no se salta pasos', () => {
    expect(puedeTransitarVenta('apartada', 'activa')).toBe(false)
    expect(puedeTransitarVenta('apartada', 'liquidada')).toBe(false)
  })
})

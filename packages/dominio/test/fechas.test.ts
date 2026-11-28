import { describe, expect, it } from 'vitest'
import { diasEntre, esFechaISO, fechaISO, hoyMx, sumarDias, sumarMesesAnclado } from '../src'

const f = fechaISO

describe('hoyMx (casos dorados)', () => {
  it.each([
    ['2026-11-12T05:30:00Z', '2026-11-11'], // 23:30 del 11 en CDMX; el sistema viejo decía 12
    ['2026-11-12T06:00:00Z', '2026-11-12'],
    ['2027-01-01T03:00:00Z', '2026-12-31'],
  ])('%s → %s', (ahora, esperado) => {
    expect(hoyMx(new Date(ahora))).toBe(esperado)
  })
})

describe('sumarMesesAnclado (casos dorados)', () => {
  const serie = (primera: string, plazo: number) => Array.from({ length: plazo }, (_, i) => sumarMesesAnclado(f(primera), i))
  it('31 de enero no se salta febrero (A-04)', () => {
    expect(serie('2027-01-31', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('bisiesto', () => expect(serie('2028-01-31', 2)).toEqual(['2028-01-31', '2028-02-29']))
  it('día 30', () => expect(serie('2027-01-30', 3)).toEqual(['2027-01-30', '2027-02-28', '2027-03-30']))
  it('cruza de año', () => expect(serie('2026-12-15', 3)).toEqual(['2026-12-15', '2027-01-15', '2027-02-15']))
  it('meses negativos', () => expect(sumarMesesAnclado(f('2027-03-31'), -1)).toBe('2027-02-28'))
})

describe('utilidades de fecha', () => {
  it('diasEntre y sumarDias', () => {
    expect(diasEntre(f('2026-09-26'), f('2026-11-12'))).toBe(47)
    expect(diasEntre(f('2026-11-12'), f('2026-09-26'))).toBe(-47)
    expect(sumarDias(f('2026-12-31'), 1)).toBe('2027-01-01')
  })
  it('rechaza fechas imposibles', () => {
    expect(esFechaISO('2027-02-30')).toBe(false)
    expect(esFechaISO('2027-2-3')).toBe(false)
    expect(esFechaISO('2028-02-29')).toBe(true)
    expect(() => fechaISO('ayer')).toThrow()
  })
})

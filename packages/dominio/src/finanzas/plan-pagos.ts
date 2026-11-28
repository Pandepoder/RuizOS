/**
 * @module @ruiz/dominio/finanzas/plan-pagos
 * Generador determinista del calendario de mensualidades sin interés con anclaje de días y redondeo exacto.
 */
import { type Centavos, centavos, repartir } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import { type FechaISO, sumarMesesAnclado } from '../fechas'

export interface Mensualidad {
  numero: number
  fechaVencimiento: FechaISO
  montoCentavos: Centavos
}

/**
 * Plan sin interés: el saldo (precio − enganche) en `plazo` mensualidades.
 * La última absorbe el residuo del redondeo, así Σ mensualidades = saldo exacto (M-17).
 * Cada fecha se calcula desde la PRIMERA, no desde la anterior (A-04).
 */
export function generarMensualidades(saldo: Centavos, plazoMeses: number, primera: FechaISO): Mensualidad[] {
  return repartir(saldo, plazoMeses).map((montoCentavos, i) => ({
    numero: i + 1,
    fechaVencimiento: sumarMesesAnclado(primera, i),
    montoCentavos,
  }))
}

/** Calcula el saldo neto a financiar (`precio - enganche`) validando no negatividad (M-17). */
export function saldoAFinanciar(precio: Centavos, enganche: Centavos): Centavos {
  centavos(precio)
  centavos(enganche)
  if (precio <= 0) throw new ErrorDeNegocio('precio_invalido', 'El precio debe ser mayor que cero.')
  if (enganche < 0 || enganche >= precio) {
    throw new ErrorDeNegocio('enganche_invalido', 'El enganche debe ser menor que el precio y no negativo.')
  }
  return precio - enganche
}

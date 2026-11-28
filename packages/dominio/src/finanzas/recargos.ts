/**
 * @module @ruiz/dominio/finanzas/recargos
 * Cálculo de moratorios por periodos vencidos posteriores a los días de tolerancia de la venta.
 */
import { type Centavos, centavos } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import { type FechaISO, diasEntre } from '../fechas'

/**
 * Parámetros del recargo por mora. Son decisión de negocio (preguntas abiertas 9 y 10):
 * llegan como argumento, nunca como número fijo dentro del cálculo.
 */
export interface PoliticaRecargo {
  version: string
  tarifaCentavos: Centavos
  periodoDias: number
}

/** Regla vigente en el sistema actual: $150 por cada 7 días después de la tolerancia. */
export const POLITICA_RECARGO_ACTUAL: PoliticaRecargo = { version: 'actual-2026-11', tarifaCentavos: 15_000, periodoDias: 7 }

/**
 * Calcula el recargo moratorio acumulativo en centavos por periodos vencidos posteriores
 * a `diasTolerancia` conforme a la política explícita parametrizada en la venta.
 */
export function calcularRecargo(p: {
  vencimiento: FechaISO
  hoy: FechaISO
  diasTolerancia: number
  politica: PoliticaRecargo
}): Centavos {
  const { tarifaCentavos, periodoDias } = p.politica
  centavos(tarifaCentavos)
  if (tarifaCentavos < 0 || !Number.isSafeInteger(periodoDias) || periodoDias <= 0) {
    throw new ErrorDeNegocio('politica_recargo_invalida', 'La política de recargos no es válida.')
  }
  if (!Number.isSafeInteger(p.diasTolerancia) || p.diasTolerancia < 0) {
    throw new ErrorDeNegocio('tolerancia_invalida', 'Los días de tolerancia deben ser un entero no negativo.')
  }
  const atraso = diasEntre(p.vencimiento, p.hoy) - p.diasTolerancia
  return atraso <= 0 ? 0 : Math.ceil(atraso / periodoDias) * tarifaCentavos
}

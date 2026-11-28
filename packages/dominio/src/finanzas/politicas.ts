/**
 * @module @ruiz/dominio/finanzas/politicas
 * Políticas financieras versionadas que parametriza el motor puro de cobranza, devoluciones y convenios.
 */
import type { Centavos } from '../dinero'

export type PoliticaRecargoParcial = 'recalcular_sobre_saldo' | 'congelar_en_primer_abono'
export type OrdenAplicacionPago = 'recargo_cargos_capital' | 'capital_primero'
export type PoliticaExcedente = 'aplicar_siguientes_cuotas' | 'saldo_a_favor'

export interface PoliticaDevolucion {
  version: string
  umbralPctSobrePrecio: number
  porcentajeDevolucionSobrePrecio: number
  base: 'precio' | 'pagado'
  devolverApartadoVencido: boolean
  devolverEngancheVencido: boolean
}

export interface PoliticaConvenios {
  maxConveniosEnVentana: number
  ventanaMesesMoviles: number
  contarCancelados: boolean
}

export interface PoliticaFinanciera {
  version: string
  recargoEnAbonosParciales: PoliticaRecargoParcial
  ordenAplicacion: OrdenAplicacionPago
  excedentePago: PoliticaExcedente
  diasPorVencer: number
  devolucion: PoliticaDevolucion
  convenios: PoliticaConvenios
}

/**
 * Política financiera confirmada por negocio el 16 nov 2026:
 * - Abonos parciales: el recargo sigue recalculándose sobre el saldo vencido pendiente.
 * - Orden de aplicación: recargo → cargos extra → capital → siguiente cuota.
 * - Pagos adelantados / excedentes: aplican en orden a las siguientes cuotas sin recalcular plazo.
 * - Devolución al cancelar: si pagó > 20% del precio, se devuelve 20% del precio (parametrizable).
 * - Convenios: máximo 3 en 12 meses móviles, sin contar cancelados.
 */
export const POLITICA_FINANCIERA_VIGENTE: PoliticaFinanciera = {
  version: 'v2-2026-11',
  recargoEnAbonosParciales: 'recalcular_sobre_saldo',
  ordenAplicacion: 'recargo_cargos_capital',
  excedentePago: 'aplicar_siguientes_cuotas',
  diasPorVencer: 7,
  devolucion: {
    version: 'v1: 20% del precio si pagado > 20%',
    umbralPctSobrePrecio: 20,
    porcentajeDevolucionSobrePrecio: 20,
    base: 'precio',
    devolverApartadoVencido: false,
    devolverEngancheVencido: false,
  },
  convenios: {
    maxConveniosEnVentana: 3,
    ventanaMesesMoviles: 12,
    contarCancelados: false,
  },
}

export interface ParametrosDesglose {
  capital: Centavos
  recargo: Centavos
  cargosExtra: Centavos
}

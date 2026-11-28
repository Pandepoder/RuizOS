/**
 * @module @ruiz/dominio/finanzas/terminos-venta
 * Transformación única de términos comerciales (lista, descuento, apartado, enganche, plazo) al plan de venta.
 */
import { type Centavos, centavos } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import type { FechaISO } from '../fechas'
import { type Mensualidad, generarMensualidades } from './plan-pagos'

export const PLAZO_MAXIMO_MESES = 360

export interface TerminosVenta {
  precioLista: Centavos
  /** Descuento autorizado sobre el precio de lista (0 si no hay). */
  descuento: Centavos
  /** Enganche TOTAL pactado. El apartado ya pagado cuenta como parte de él. */
  enganche: Centavos
  apartado: Centavos
  engancheMinimo: Centavos
  plazoMeses: number
  fechaPrimeraCuota: FechaISO
  /** Hoy solo se admite 0: el plan con interés no está definido por negocio. */
  tasaInteres: number
}

export interface PlanDeVenta {
  precio: Centavos
  /** Lo que falta del enganche después del apartado. 0 = el apartado cubre el enganche. */
  engancheRestante: Centavos
  saldoFinanciado: Centavos
  mensualidades: Mensualidad[]
}

/**
 * De los términos pactados al plan de pagos. Es la ÚNICA función que decide cuánto se debe
 * y cuándo: la usan la formalización, la vista previa y, más adelante, el contrato.
 *
 *   precio = lista − descuento
 *   enganche restante = enganche − apartado
 *   saldo = precio − enganche  →  mensualidades (la última absorbe el redondeo)
 */
export function calcularPlanDeVenta(t: TerminosVenta): PlanDeVenta {
  for (const monto of [t.precioLista, t.descuento, t.enganche, t.apartado, t.engancheMinimo]) centavos(monto)

  if (t.tasaInteres !== 0) throw new ErrorDeNegocio('interes_no_soportado', 'Por ahora solo se pueden formalizar ventas sin interés (tasa 0).')
  if (t.precioLista <= 0) throw new ErrorDeNegocio('precio_invalido', 'El precio de lista debe ser mayor que cero.')
  if (t.descuento < 0 || t.descuento >= t.precioLista) throw new ErrorDeNegocio('descuento_invalido', 'El descuento debe ser menor que el precio de lista y no negativo.')
  const precio = t.precioLista - t.descuento

  if (t.apartado < 0) throw new ErrorDeNegocio('apartado_invalido', 'El apartado no puede ser negativo.')
  if (t.enganche < t.apartado) throw new ErrorDeNegocio('enganche_invalido', 'El enganche no puede ser menor que el apartado ya pactado.')
  if (t.enganche < t.engancheMinimo) throw new ErrorDeNegocio('enganche_insuficiente', 'El enganche es menor que el mínimo del desarrollo.')
  if (t.enganche >= precio) throw new ErrorDeNegocio('enganche_invalido', 'El enganche debe ser menor que el precio de venta.')

  if (!Number.isSafeInteger(t.plazoMeses) || t.plazoMeses < 1 || t.plazoMeses > PLAZO_MAXIMO_MESES) {
    throw new ErrorDeNegocio('plazo_invalido', `El plazo debe ser de 1 a ${PLAZO_MAXIMO_MESES} meses.`)
  }

  const saldoFinanciado = precio - t.enganche
  return {
    precio,
    engancheRestante: t.enganche - t.apartado,
    saldoFinanciado,
    mensualidades: generarMensualidades(saldoFinanciado, t.plazoMeses, t.fechaPrimeraCuota),
  }
}

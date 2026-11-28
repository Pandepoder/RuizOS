/**
 * @module @ruiz/dominio/estados/venta
 * Máquina de estados de la venta inmobiliaria (`apartada → en_enganche → activa → liquidada | cancelada`).
 * Impide reabrir ventas terminales (`liquidada` o `cancelada`) conforme a invariante C-06 / N-03.
 */
import { ErrorDeNegocio } from '../errores'

export const ESTADOS_VENTA = ['apartada', 'en_enganche', 'activa', 'liquidada', 'cancelada'] as const
export type EstadoVenta = (typeof ESTADOS_VENTA)[number]

/** Transiciones permitidas. Una venta cancelada o liquidada no vuelve atrás (C-06). */
const TRANSICIONES: Record<EstadoVenta, readonly EstadoVenta[]> = {
  apartada: ['en_enganche', 'cancelada'],
  en_enganche: ['activa', 'cancelada'],
  activa: ['liquidada', 'cancelada'],
  liquidada: [],
  cancelada: [],
}

export const ESTADOS_VENTA_VIGENTES: readonly EstadoVenta[] = ['apartada', 'en_enganche', 'activa']

/** Indica si la transición entre estados de una venta es válida; estados terminales devuelven `false`. */
export function puedeTransitarVenta(de: EstadoVenta, a: EstadoVenta): boolean {
  return TRANSICIONES[de].includes(a)
}

/** Exige una transición válida de venta conforme al ciclo de vida `C-06` / `N-03`. */
export function validarTransicionVenta(de: EstadoVenta, a: EstadoVenta): void {
  if (!puedeTransitarVenta(de, a)) {
    throw new ErrorDeNegocio('transicion_invalida', `Una venta ${de} no puede pasar a ${a}.`)
  }
}

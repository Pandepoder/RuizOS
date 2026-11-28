/**
 * @module @ruiz/dominio/estados/lote
 * Máquina de estados del inventario de lotes, derivación en vivo de bloqueos vencidos
 * y proyección de estado público seguro sin filtrar bloqueos internos (A-07, A-08).
 */
import { ErrorDeNegocio } from '../errores'

export const ESTADOS_LOTE = ['disponible', 'apartado', 'vendido', 'bloqueado', 'no_disponible'] as const
export type EstadoLote = (typeof ESTADOS_LOTE)[number]

/**
 * Transiciones permitidas. `apartado` y `vendido` solo los mueven las operaciones de
 * venta (apartar, formalizar, cancelar); nadie los edita a mano (A-08).
 */
const TRANSICIONES: Record<EstadoLote, readonly EstadoLote[]> = {
  disponible: ['apartado', 'bloqueado', 'no_disponible'],
  apartado: ['vendido', 'disponible'],
  vendido: ['disponible'], // solo al cancelar la venta
  bloqueado: ['disponible'],
  no_disponible: ['disponible'],
}

/** Indica si la transición de estado del lote está permitida por la máquina de estados (A-08). */
export function puedeTransitarLote(de: EstadoLote, a: EstadoLote): boolean {
  return TRANSICIONES[de].includes(a)
}

/** Valida la transición entre estados de lote o lanza `ErrorDeNegocio('transicion_invalida')`. */
export function validarTransicionLote(de: EstadoLote, a: EstadoLote): void {
  if (!puedeTransitarLote(de, a)) {
    throw new ErrorDeNegocio('transicion_invalida', `Un lote ${ETIQUETA_ESTADO_LOTE[de].toLowerCase()} no puede pasar a ${ETIQUETA_ESTADO_LOTE[a].toLowerCase()}.`)
  }
}

export const ETIQUETA_ESTADO_LOTE: Record<EstadoLote, string> = {
  disponible: 'Disponible',
  apartado: 'Apartado',
  vendido: 'Vendido',
  bloqueado: 'Bloqueado',
  no_disponible: 'No disponible',
}

/**
 * Estado efectivo de operación: un bloqueo manual NO libera el terreno automáticamente aunque
 * su vigencia (`bloqueadoHasta`) haya vencido. Únicamente un usuario `admin` puede quitar el bloqueo
 * (`desbloquear_lote`) o aprobar una extensión/vigencia (`aprobar_extension_vigencia`).
 */
export function estadoEfectivoLote(lote: { estado: EstadoLote; bloqueadoHasta: Date | null }, _ahora: Date): EstadoLote {
  return lote.estado
}

/** Indica si un lote bloqueado manualmente ya rebasó su vigencia sin haber sido desbloqueado ni extendido por admin. */
export function bloqueoVencido(lote: { estado: EstadoLote; bloqueadoHasta: Date | null }, ahora: Date): boolean {
  return lote.estado === 'bloqueado' && lote.bloqueadoHasta !== null && lote.bloqueadoHasta.getTime() <= ahora.getTime()
}

export type EstadoLotePublico = 'disponible' | 'apartado' | 'vendido' | 'no_disponible'

/** Lo que ve un visitante: no se revela que un lote está bloqueado internamente (A-07). */
export function estadoPublicoLote(lote: { estado: EstadoLote; bloqueadoHasta: Date | null }, ahora: Date): EstadoLotePublico {
  const estado = estadoEfectivoLote(lote, ahora)
  return estado === 'bloqueado' ? 'no_disponible' : estado
}

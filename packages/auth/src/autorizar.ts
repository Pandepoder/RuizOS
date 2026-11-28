/**
 * @module @ruiz/auth/autorizar
 * Motor central de evaluación RBAC *fail-closed* con soporte de alcance `todos | propios | ninguno`.
 */
import { type Alcance, type Capacidad, type RolStaff, alcanceDeRol } from './capacidades'

export type Actor =
  | { tipo: 'staff'; usuarioId: string; rol: RolStaff; activo: true }
  | { tipo: 'cliente'; usuarioId: string; clienteId: number }
  | { tipo: 'sistema'; proceso: 'webhook' | 'cron' | 'migracion' }

/** Lo mínimo que una operación debe decir del registro para evaluar el alcance `propios`. */
export interface Recurso {
  /** Usuario del staff dueño del registro (p. ej. `ventas.vendedor_usuario_id`). */
  propietarioUsuarioId: string | null
}

/** Excepción lanzada al denegar una capacidad RBAC o aislamiento de recurso (`A-02`, fail-closed). */
export class ErrorDePermiso extends Error {
  override readonly name = 'ErrorDePermiso'
  constructor(readonly capacidad: Capacidad) {
    super('No tienes permiso para realizar esta acción.')
  }
}

/**
 * Alcance del actor para una capacidad del staff. Las consultas de listado lo usan
 * para filtrar EN LA CONSULTA (`propios` → `WHERE vendedor_usuario_id = actor.usuarioId`).
 * Clientes y procesos del sistema no tienen capacidades del staff.
 */
export function alcanceDe(actor: Actor, capacidad: Capacidad): Alcance {
  if (actor.tipo !== 'staff' || actor.activo !== true) return 'ninguno'
  return alcanceDeRol(actor.rol, capacidad)
}

/** Para mostrar u ocultar en la UI. Ocultar no es proteger: la operación vuelve a autorizar. */
export function puede(actor: Actor, capacidad: Capacidad): boolean {
  return alcanceDe(actor, capacidad) !== 'ninguno'
}

/**
 * Lanza `ErrorDePermiso` si el actor no puede ejercer la capacidad sobre el recurso.
 * Con alcance `propios` el recurso es obligatorio: sin él se niega (falla cerrado).
 */
export function autorizar(actor: Actor, capacidad: Capacidad, recurso?: Recurso): void {
  const alcance = alcanceDe(actor, capacidad)
  if (alcance === 'todos') return
  if (
    alcance === 'propios' &&
    actor.tipo === 'staff' &&
    recurso?.propietarioUsuarioId != null &&
    recurso.propietarioUsuarioId === actor.usuarioId
  ) {
    return
  }
  throw new ErrorDePermiso(capacidad)
}

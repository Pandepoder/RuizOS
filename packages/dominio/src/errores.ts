/**
 * @module @ruiz/dominio/errores
 * Definición de `ErrorDeNegocio`, excepción controlada de dominio cuyo código y mensaje
 * pueden mostrarse de forma segura al usuario final en Admin y Portal.
 */

/** Regla de negocio violada. `mensaje` sí se le puede mostrar al usuario. */
export class ErrorDeNegocio extends Error {
  override readonly name = 'ErrorDeNegocio'
  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje)
  }
}

/**
 * @module @ruiz/auth/capacidades
 * Matriz ÚNICA de roles y capacidades. El servidor decide con ella en cada operación;
 * la UI la consulta solo para mostrar u ocultar (ocultar no es proteger).
 *
 * La tabla legible está en `docs/matriz-permisos.md` y `test/matriz.test.ts` exige que
 * ambas coincidan: no se cambia un permiso sin cambiar el documento.
 *
 * Este módulo no tiene secretos ni I/O: se puede importar desde componentes.
 */

export const ROLES_STAFF = ['admin', 'finanzas', 'vendedor', 'vendedor_externo', 'contratos', 'cobranza_caja', 'desarrollo_ri'] as const
export type RolStaff = (typeof ROLES_STAFF)[number]

/** `todos` = cualquier registro · `propios` = solo los ligados al actor · `ninguno` = sin acceso. */
export type Alcance = 'todos' | 'propios' | 'ninguno'

const T = 'todos'
const P = 'propios'
const N = 'ninguno'

// Columnas en el orden de ROLES_STAFF:
//                                 admin fin vend vExt contr cobr desRI
const MATRIZ = {
  ver_desarrollos:             [T, T, T, T, T, T, T],
  editar_desarrollos:          [T, N, N, N, N, N, T],
  ver_lotes:                   [T, T, T, T, T, T, T],
  ver_datos_internos_lote:     [T, T, T, N, T, T, T],
  editar_lotes:                [T, N, N, N, N, N, T],
  bloquear_lote:               [T, T, T, N, T, N, T],
  desbloquear_lote:            [T, N, N, N, N, N, N],
  aprobar_extension_vigencia:  [T, N, N, N, N, N, N],
  apartar_lote:                [T, T, T, P, T, N, T],
  cancelar_apartado:           [T, T, N, N, N, N, T],
  ver_clientes:                [T, T, T, P, T, T, T],
  editar_clientes:             [T, N, T, P, T, N, T],
  ver_datos_sensibles:         [T, N, N, P, T, N, N],
  ver_ventas:                  [T, T, T, P, T, T, N],
  crear_venta:                 [T, N, T, N, T, N, N],
  formalizar_venta:            [T, N, T, N, T, N, N],
  autorizar_descuento:         [T, N, N, N, N, N, N],
  cancelar_venta:              [T, T, N, N, N, N, N],
  traspasar_venta:             [T, N, N, N, N, N, N],
  ver_pagos:                   [T, T, N, N, T, T, N],
  ver_estado_cuenta:           [T, T, N, N, T, T, N],
  registrar_pago:              [T, T, N, N, N, T, N],
  cancelar_pago:               [T, T, N, N, N, N, N],
  condonar_recargo:            [T, N, N, N, N, N, N],
  crear_convenio:              [T, N, N, N, N, N, N],
  gestionar_cargos_extra:      [T, N, N, N, N, N, N],
  gestionar_cuentas_bancarias: [T, N, N, N, N, N, N],
  generar_contrato:            [T, N, N, N, T, N, N],
  invitar_cliente_portal:      [T, N, N, N, T, N, N],
  administrar_usuarios:        [T, N, N, N, N, N, N],
  ver_bitacora:                [T, N, N, N, N, N, N],
  gestionar_arco:              [T, N, N, N, N, N, N],
  exportar_datos:              [T, T, N, N, N, N, N],
  importar_lotes:              [T, N, N, N, N, N, T],
  atender_soporte:               [T, T, T, N, T, T, T],
  gestionar_cotizaciones:        [T, T, T, P, T, N, T],
  gestionar_configuracion_sistema: [T, N, N, N, N, N, N],
  gestionar_contenido_portal:    [T, N, N, N, N, N, T],
  ver_auditoria_catalogo:        [T, T, N, N, N, N, T],
} as const satisfies Record<string, readonly [Alcance, Alcance, Alcance, Alcance, Alcance, Alcance, Alcance]>

export type Capacidad = keyof typeof MATRIZ
export const CAPACIDADES = Object.keys(MATRIZ) as Capacidad[]

export function alcanceDeRol(rol: RolStaff, capacidad: Capacidad): Alcance {
  const fila: readonly Alcance[] | undefined = MATRIZ[capacidad]
  // Falla cerrado ante un rol o capacidad desconocidos (datos viejos, typos en JS).
  return fila?.[ROLES_STAFF.indexOf(rol)] ?? N
}

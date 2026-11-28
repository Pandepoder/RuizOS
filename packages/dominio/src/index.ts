/**
 * @module @ruiz/dominio
 * Núcleo de dominio puro de Ruiz Inmobiliaria (libre de I/O, base de datos y reloj global).
 * Centraliza aritmética entera en centavos (`Centavos`), calendario CDMX (`hoyMx`),
 * políticas financieras configurables, cálculo de saldos/recargos y máquinas de estado.
 */
export * from './errores'
export * from './dinero'
export * from './fechas'
export * from './finanzas/politicas'
export * from './finanzas/plan-pagos'
export * from './finanzas/recargos'
export * from './finanzas/terminos-venta'
export * from './finanzas/aplicacion-pagos'
export * from './finanzas/convenios'
export * from './finanzas/devoluciones'
export * from './estados/venta'
export * from './estados/lote'
export * from './catalogo/precio-lote'
export * from './personas/identificaciones'
export * from './texto/numero-a-letras'

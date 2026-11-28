/**
 * @module @ruiz/migracion
 * Paquete ETL de migración desde PostgreSQL legado hacia `ruiz-v2` con perfilado previo,
 * mapeo idempotente (`migracion_ids`), cuarentena de anomalías (`migracion_incidencias`) y cuadre contable.
 */
export * from './tipos'
export * from './mapeo'
export * from './perfilado'
export * from './migrar'
export * from './extraer-pg'
export * from './cli'

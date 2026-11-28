/**
 * @module @ruiz/db
 * Acceso tipado a PostgreSQL mediante Drizzle ORM (`postgres-js`) y exportación unificada del esquema.
 * Nota arquitectónica: ESLint prohíbe importar `@ruiz/db` directamente desde `apps/*`;
 * toda escritura de negocio debe pasar por `@ruiz/operaciones` dentro de `enTransaccion`.
 */
export * from './cliente'
export * as esquema from './esquema/index'

/**
 * @module @ruiz/auth
 * Contrato de autorización RBAC del sistema (`ROLES_STAFF`, `CAPACIDADES`, `autorizar`, `puede`, `alcanceDe`).
 * Seguro para importar en componentes de cliente sin filtrar secretos ni dependencias de servidor.
 */
export * from './capacidades'
export * from './autorizar'

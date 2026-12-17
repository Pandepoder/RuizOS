---
name: ruizos-migraciones-drizzle-sql
description: >-
  Procedimiento seguro para modificar el esquema PostgreSQL 17, generar migraciones
  Drizzle, mantener los 19 triggers inmutables y sincronizar el rol de mínimo privilegio
  ruiz_app en RuizOS. Usar cuando se agreguen o alteren tablas, columnas, índices,
  constraints CHECK, triggers SQL o al diagnosticar drizzle-kit check.
---

# Migraciones Drizzle y Esquema PostgreSQL 17 en RuizOS

Flujo obligatorio para cambiar la base de datos en `packages/db/` sin corromper snapshots, triggers forenses ni permisos de producción.

## 1. Reglas inquebrantables

1. **Nunca editar ninguna migración ya aplicada** en `packages/db/migraciones/` (`0000` en adelante) ni sus snapshots en `packages/db/migraciones/meta/`. Todo cambio va en una nueva migración.
2. **Conservar los 19 triggers inmutables** verificados en vivo por `auditarIntegridadSistema` (`TRIGGERS_INMUTABLES_REQUERIDOS` en `packages/operaciones/src/infra/respaldo.ts`): `audit_log_solo_insercion`, `audit_log_sin_truncate`, `consentimientos_solo_insercion`, `*_sin_borrado`, `pagos_suma_aplicaciones_chk`, `aplicaciones_sin_sobrepago_capital_chk`, entre otros.
3. **No crear políticas `DELETE` abiertas en tablas financieras o forenses:** el rol runtime `ruiz_app` ([scripts/hardening-roles-db.sql](../../../scripts/hardening-roles-db.sql)) solo tiene `SELECT, INSERT, UPDATE` globales y `DELETE` explícito en 6 tablas efímeras (`limites_peticiones`, `sesiones`, `verificaciones`, `beneficiarios`, `cuentas`, `dos_factores`).

## 2. Procedimiento paso a paso

1. Editar el esquema TypeScript en `packages/db/src/esquema/` (respetando `bigint` en centavos para dinero y `timestamptz` para fechas con hora).
2. Generar la migración y su snapshot:
   ```bash
   pnpm db:generate
   ```
3. Si la migración requiere triggers, `CHECK` parciales o índices únicos condicionales que Drizzle no expresa de forma declarativa, añadir el SQL al archivo recién generado **antes** de aplicarlo (nunca en uno viejo).
4. Si se agregó una tabla nueva **efímera** que requiera `DELETE` desde la app en runtime, añadirla explícitamente al `GRANT DELETE ON TABLE ... TO ruiz_app;` de [scripts/hardening-roles-db.sql](../../../scripts/hardening-roles-db.sql).
5. Si se creó un nuevo trigger obligatorio de integridad, registrarlo también en `TRIGGERS_INMUTABLES_REQUERIDOS` (`packages/operaciones/src/infra/respaldo.ts`) y actualizar su conteo en las pruebas de integridad.
6. Aplicar y verificar integridad completa:
   ```bash
   pnpm db:up
   pnpm --filter @ruiz/db exec drizzle-kit check
   pnpm db:migrate
   pnpm test
   ```
   *(En Windows PowerShell sin `DATABASE_URL` exportada en la sesión, ejecutar `.\node_modules\.bin\dotenv.cmd -e .env -- pnpm --filter @ruiz/db exec drizzle-kit check`.)*

## 3. Criterio de éxito

- `drizzle-kit check` imprime `Everything's fine`.
- `pnpm db:migrate` aplica limpio tanto sobre la BD existente como sobre una BD vacía (CI).
- `auditarIntegridadSistema` en pruebas y `/integridad` reporta `6/6` auditorías en verde con todos los triggers activos.
- Documentar nuevas tablas o migraciones en [docs/manual-tecnico-codigo.md](../../../docs/manual-tecnico-codigo.md).

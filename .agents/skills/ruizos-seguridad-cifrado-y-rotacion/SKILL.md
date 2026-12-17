---
name: ruizos-seguridad-cifrado-y-rotacion
description: >-
  Runbook operativo de ciberseguridad para RuizOS: rotación sin caída de LLAVES_CIFRADO
  (PII y documentos RUIZDOC1), migración de archivos legados en reposo, calibración de
  umbrales anti-filtración (ANTIFILTRACION_*) y respuesta ante alertas alerta_exfiltracion
  o incidentes de credenciales. Usar ante tareas de criptografía, llaves, privacidad o incidentes.
---

# Seguridad, Cifrado `RUIZDOC1`, Rotación de Llaves y Anti-Filtración

Procedimiento para operar las capas criptográficas y de contención interna de **RuizOS** sin pérdida de datos ni interrupción del servicio.

## 1. Rotación sin interrupción de `LLAVES_CIFRADO` (PII + `.storage`/MinIO)

`LLAVES_CIFRADO` protege simultáneamente CURP/RFC/clave de elector en PostgreSQL y todos los binarios cifrados con `RUIZDOC1` (`AES-256-GCM` con AAD `RUIZDOC1:<version>:<clave>`) en `.storage` o MinIO.

1. **Respaldar antes de tocar llaves:** ejecutar `pnpm backup:run -- --verificar` y confirmar custodia "Doble Sobre" de la llave actual.
2. Generar una nueva llave de 32 bytes base64:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
3. **Añadirla al final** en `.env` (nunca reemplazar `v1` todavía):
   ```env
   LLAVES_CIFRADO=v1:<llave_anterior>,v2:<llave_nueva>
   ```
4. Reiniciar `admin` y `portal` para que todo lo nuevo ya se cifre con `v2` mientras `v1` sigue descifrando.
5. Auditar pendientes en modo solo lectura y luego migrar en sitio (sin alterar `clientes.updated_at` ni `sha256` de archivos):
   ```bash
   pnpm privacidad:recifrar -- --dry-run
   pnpm privacidad:recifrar
   pnpm privacidad:recifrar -- --dry-run
   ```
   *(También corre de forma idempotente cada madrugada en `/api/cron/mantenimiento`; para migrar solo documentos legados usar `pnpm docs:recifrar`.)*
6. Confirmar `clientesPendientes: 0`, `documentosPendientes: 0` y `/integridad` en verde (`6/6`). Solo entonces retirar `v1:` de `LLAVES_CIFRADO` y reiniciar apps.

> **Advertencia crítica sobre `LLAVE_HMAC`:** nunca rotar `LLAVE_HMAC` en caliente; rompería `curp_indice` y `rfc_indice`. Requiere ventana de mantenimiento recalculando índices desde PII descifrado.

## 2. Calibración anti-filtración y atención a `alerta_exfiltracion`

- **Umbrales por defecto** (`packages/operaciones/src/privacidad/antifiltracion.ts`):
  - `pii_expediente`: `15/min`, `60/hora`.
  - `exportacion_masiva`: `10/15min`, `25/hora`.
- **Ajuste sin recompilar** (p. ej. cierres de mes en Finanzas): definir en `.env` dentro de los límites acotados en `packages/config/src/env.ts`:
  - `ANTIFILTRACION_PII_POR_MIN` (`1..120`), `ANTIFILTRACION_PII_POR_HORA` (`1..600`)
  - `ANTIFILTRACION_EXPORT_POR_15M` (`1..100`), `ANTIFILTRACION_EXPORT_POR_HORA` (`1..250`)
  - Siempre debe cumplirse `HORA >= RAFAGA`.
- **Investigación de alertas:** revisar banner en `/integridad` → `/bitacora?accion=alerta_exfiltracion` (registra `usuarioId`, `rol`, `categoria`, `ventana` e `ip` real en transacción independiente aunque la descarga haya sido bloqueada).

## 3. Respuesta inmediata ante incidentes (< 5 minutos)

- **Baja urgente o cuenta comprometida:** desactivar en `/usuarios` (efecto inmediato en la siguiente petición porque Better Auth opera con `cookieCache: false` consultando `perfiles_staff.activo`).
- **Exposición de `BETTER_AUTH_SECRET`:** rotar secreto (>= 32 chars) y reiniciar `admin` + `portal` (cierra todas las sesiones al instante).
- **Exposición de `CRON_SECRET` / `STORAGE_URL_SECRET` / `QUENTLI_*`:** rotar siguiendo la tabla en [docs/infraestructura-y-operacion.md](../../../docs/infraestructura-y-operacion.md).
- **Auditoría post-incidente:** revisar `audit_log` por `usuarioId` e `ip` y ejecutar `pnpm prod:check -- --estricto`.

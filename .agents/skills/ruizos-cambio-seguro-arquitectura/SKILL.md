---
name: ruizos-cambio-seguro-arquitectura
description: >-
  Guía de mantenimiento diario para implementar cambios, corregir bugs o refactorizar
  código en RuizOS respetando invariantes financieras, fronteras arquitectónicas, RBAC,
  arquitectura stateless y la batería de verificación. Usar siempre que se modifique
  código en apps/admin, apps/portal, packages/dominio, packages/operaciones o packages/auth.
---

# Cambio Seguro y Arquitectura en RuizOS

Procedimiento obligatorio para evolucionar el código de **RuizOS** sin introducir regresiones financieras, de permisos, de seguridad ni de escalabilidad horizontal.

## 1. Fronteras arquitectónicas exigidas por ESLint (`eslint.config.mjs`)

- **`@ruiz/dominio`:** lógica financiera pura. Prohibido importar cualquier paquete `@ruiz/*` y prohibido llamar `new Date()` o `Date.now()` sin parámetro (recibir fecha explícita y operar con `hoyMx()` / `sumarMesesAnclado()`).
- **`apps/admin` y `apps/portal`:** prohibido importar `@ruiz/db` en runtime (solo `import type`). Toda lectura/escritura de negocio pasa por `@ruiz/operaciones`.
- **Reglas globales (`eslint . --max-warnings 0`):** cero `any`, cero `dangerouslySetInnerHTML`, cero `.toISOString().split('T')[0]` (trunca en UTC y rompe cierres en `America/Mexico_City`) y cero asignaciones sin uso.

## 2. Invariantes de dominio y seguridad que nunca se deben romper

1. **Dinero:** siempre en centavos enteros (`bigint`). Nunca aritmética flotante en montos ni planes; usar una sola fuente (`calcularPlanDeVenta` y `cargarEstadoCuentaEnDb`).
2. **Propiedad y liberación de inventario:** ningún cron ni proceso automático puede cancelar ventas ni liberar lotes; **solo el personal autorizado** cancela ventas o libera terrenos, y **solo `admin`** modifica vigencias o desbloquea lotes.
3. **Transacciones y bitácora:** toda escritura en `@ruiz/operaciones` debe ejecutar `autorizar(ctx.actor, ...)` / validar alcance por vendedor y correr dentro de `enTransaccion(ctx, ...)` para propagar contexto hacia `audit_log`.
4. **Anti-filtración y custodia:** toda operación nueva que exponga PII restringida, documentos sensibles o exportaciones CSV para staff debe invocar `controlarAccesoSensibleStaff(...)` (`packages/operaciones/src/privacidad/antifiltracion.ts`). Nunca modificar PDFs almacenados en `contratos` para no invalidar `contratos.pdf_sha256`.
5. **Stateless para escalado multi-réplica:** prohibido guardar sesiones, contadores o caché mutable en variables de módulo (`Map`/`Set` globales). Las sesiones viven en PostgreSQL (`cookieCache: false`), los límites en `limites_peticiones` y los archivos en `.storage`/MinIO.

## 3. Verificación obligatoria antes de cerrar el cambio

1. Revisar referencias clave si el cambio toca contratos o permisos:
   - [docs/manual-tecnico-codigo.md](../../../docs/manual-tecnico-codigo.md)
   - [docs/matriz-permisos.md](../../../docs/matriz-permisos.md)
   - [CONTRIBUTING.md](../../../CONTRIBUTING.md)
2. Ejecutar en orden (en Windows PowerShell 5.1 usar `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }` en lugar de `&&`):
   ```bash
   pnpm git:check
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm build
   pnpm audit --prod
   ```
3. Si el cambio tocó UI, rutas API, Better Auth, Quentli, PDFs o almacenamiento, ejecutar además:
   ```bash
   pnpm test:e2e
   ```
4. Confirmar en pruebas que no existen regresiones ni pruebas omitidas (`0 failed`, `0 skipped`).

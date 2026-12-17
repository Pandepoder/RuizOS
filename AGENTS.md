# RuizOS — Reglas del Repositorio

Sistema propio de **Ruiz Inmobiliaria** (monorepo pnpm 11 / Turborepo / Node 24 / Next.js 16 / Drizzle ORM / PostgreSQL 17 / Better Auth / Docker Compose).

## 1. Fronteras arquitectónicas (`eslint.config.mjs`)

- **`@ruiz/dominio`:** lógica financiera pura. Prohibido importar cualquier `@ruiz/*` y prohibido llamar `new Date()` o `Date.now()` sin parámetro; operar siempre en **centavos enteros (`bigint`)** con `hoyMx()` y `sumarMesesAnclado()`.
- **`apps/admin` y `apps/portal`:** prohibido importar `@ruiz/db` en runtime (solo `import type`). Toda lectura o escritura de negocio pasa por `@ruiz/operaciones`.
- **Lint estricto (`eslint . --max-warnings 0`):** cero `any`, cero `dangerouslySetInnerHTML`, cero `.toISOString().split('T')[0]` (trunca en UTC y rompe cierres en `America/Mexico_City`).

## 2. Invariantes de negocio, seguridad y escalado

- **Propiedad e inventario:** ningún cron ni proceso automático cancela ventas ni libera lotes. Solo personal autorizado cancela/libera, y solo `admin` modifica vigencias o desbloquea lotes.
- **Permisos y bitácora:** toda escritura en `@ruiz/operaciones` valida `autorizar(ctx.actor, ...)` / alcance `propios` y corre dentro de `enTransaccion(ctx, ...)` para propagar contexto a `audit_log` (protegido por 19 triggers inmutables y rol runtime `ruiz_app` sin DDL ni `DELETE` financiero/forense).
- **Custodia y privacidad:** toda consulta PII restringida o exportación masiva de staff invoca `controlarAccesoSensibleStaff(...)`. Los PDFs en `contratos` son inmutables (`pdf_sha256`).
- **Stateless multi-réplica:** prohibido guardar estado mutable en memoria (`Map`/`Set` globales). Sesiones en PostgreSQL (`cookieCache: false`), límites en `limites_peticiones` y archivos cifrados `RUIZDOC1` en `.storage` o MinIO.

## 3. Producción (VPS) y operación diaria

- **Dominios:** portal `https://ruizinmobiliaria.com` (redirección `PORTAL_WWW_DOMAIN=www.ruizinmobiliaria.com`), panel interno `https://admin.ruizinmobiliaria.com`.
- **Servidor Ubuntu:** instalado con `deploy/ubuntu/instalar.sh` y administrado con `sudo ruizos <estado|dns|actualizar|editar-config|verificar|respaldar|respaldos|restaurar|registros>`. Nunca subir `.env*`, `.produccion/`, `.storage/` ni `.backups/`.

## 4. Entorno Windows y finales de línea Linux

- En **Windows PowerShell 5.1**, no usar `&&` ni `||` (usar `;` y verificar `$LASTEXITCODE`) y envolver rutas con paréntesis en comillas simples (ej. `'apps/admin/src/app/(panel)/page.tsx'`).
- Mantener **LF puro (`\n`)** en `*.sh`, `deploy/ubuntu/ruizos`, `*.service`, `*.rules`, `Caddyfile`, `Dockerfile`, `.githooks/*`, `*.sql` y `*.yml` (validado por `pnpm git:check`).

## 5. Skills bajo demanda (`.agents/skills/`)

Lee la skill correspondiente antes de tocar su área:

| Área | Skill |
|---|---|
| Código diario, dominio, RBAC y arquitectura | `ruizos-cambio-seguro-arquitectura` |
| Esquema PostgreSQL 17, Drizzle y `ruiz_app` | `ruizos-migraciones-drizzle-sql` |
| Pasarela Quentli, webhooks, identidad visual y planos | `ruizos-pasarela-quentli-y-ux` |
| VPS Ubuntu, `ruizos` CLI, Caddy TLS y escalado | `ruizos-despliegue-autonomo-y-escalado` |
| Respaldos 3-2-1-1-0, `.ruizbackup.enc` y DR | `ruizos-respaldos-dr-y-soberania` |
| Rotación `LLAVES_CIFRADO`, `RUIZDOC1` e incidentes | `ruizos-seguridad-cifrado-y-rotacion` |
| Git, hooks, Dependabot, CI/Playwright y releases | `ruizos-mantenimiento-git-y-releases` |

## 6. Verificación obligatoria antes de push

```text
pnpm git:check -> pnpm lint -> pnpm typecheck -> pnpm test -> pnpm build -> pnpm audit --prod
```

Ejecutar también `pnpm test:e2e` cuando cambien UI, rutas API, Better Auth, Quentli, PDFs o almacenamiento.

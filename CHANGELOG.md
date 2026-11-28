# Changelog

Todos los cambios relevantes de **RuizOS** se documentan en este archivo siguiendo [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [1.0.1] - 2026-11-28

### CI/CD, seguridad de cadena de suministro y repositorio
- Fijadas todas las GitHub Actions (`checkout`, `setup-node`, `upload-artifact`, `cache`, `pnpm/action-setup`) por **commit SHA completo** en versiones nativas Node 24 (`ci.yml`, `security.yml` y `release.yml`).
- Añadido workflow `release.yml` en etiquetas `v*.*.*` que verifica `git:check`, `pnpm audit --prod`, compilación de imágenes `Dockerfile` (`migrator` y `runner`) y publica automáticamente el GitHub Release.
- Añadida caché de Chromium para Playwright en `ci.yml`, healthchecks de PostgreSQL explícitos (`-d ruiz_ci` / `-d ruiz_e2e`) y espera determinista de hidratación SSR en `e2e/fases-cierre.spec.ts`.
- Configurado `.github/dependabot.yml` con agrupación de actualizaciones menores/parches y bloqueo de saltos mayores de Node (`24 → 26`).
- Añadido `pnpm git:bundle` (`scripts/respaldo-repo-git.mjs`) para generar respaldos soberanos offline verificados del repositorio Git completo (`.bundle` + `.sha256`).
- Optimizadas las imágenes `.jpg` públicas (JPEG progresivo sin metadatos EXIF manteniendo rutas intactas) y excluidos `apps/*/AGENTS.md` autogenerados por Next.js.

## [1.0.0] - 2026-11-28

### Plataforma y dominio financiero
- Monorepo modular con Turborepo (`@ruiz/admin`, `@ruiz/portal`, `@ruiz/dominio`, `@ruiz/db`, `@ruiz/auth`, `@ruiz/config`, `@ruiz/operaciones`, `@ruiz/quentli`, `@ruiz/ui`, `@ruiz/migracion`).
- Catálogo de desarrollos y lotes con mapas CAD/SVG interactivos, importación masiva CSV con validación atómica y política de solo-personal para liberación de terrenos.
- Gestión integral de ventas (apartados, formalización con plan de pagos en centavos `bigint`, cobranza en caja, cargos extra, convenios de reestructura, devoluciones y traspasos), CRM de prospectos, cotizador con sellos HMAC-SHA256 y generación de PDFs en servidor.
- Portal público y privado para clientes con acceso por invitación de un solo uso, pagos en línea vía pasarela Quentli (webhooks HMAC-SHA256 + conciliación automática), bóveda documental y derechos ARCO (LFPDPPP).
- Migrador `READ ONLY` idempotente (`@ruiz/migracion`) con cuarentena preventiva de incidencias.

### Seguridad, privacidad y soberanía de datos
- PostgreSQL 17 con 39 tablas, 15 migraciones verificadas, **19 triggers inmutables** y rol runtime de mínimo privilegio (`ruiz_app` vía `scripts/hardening-roles-db.sql`).
- Autenticación aislada con Better Auth (`cookieCache: false`), 2FA TOTP obligatorio en staff, cambio forzoso de contraseña inicial, CSP estricta con `nonce` dinámico y defensa anti-spoofing de IP (`Caddyfile` + `normalizarIp`).
- Cifrado autenticado **AES-256-GCM** con versión en AAD tanto en PII (CURP, RFC, clave de elector) como en archivos binarios de `.storage`/MinIO (`RUIZDOC1`), más CLI `pnpm privacidad:recifrar` / `pnpm docs:recifrar` y rotación automática en `/api/cron/mantenimiento`.
- Defensa anti-filtración interna (`antifiltracion.ts`) con umbrales calibrables (`ANTIFILTRACION_*`), alerta forense inmutable `alerta_exfiltracion` visible en `/integridad` y pie de custodia en PDFs dinámicos de staff.

### Operación autónoma, escalabilidad y CI/CD
- Orquestación 100 % autoalojada (`docker-compose.prod.yml` + `docker-compose.scale.yml`) con Caddy TLS (`lb_policy least_conn`, healthchecks `/api/salud`, bloqueo externo `/api/cron/*`), PgBouncer (`scram-sha-256`, `transaction` pooling), MinIO endurecido (`cgr.dev/chainguard/minio:latest`) y cron autónomo (`deploy/cron-runner.mjs`).
- Respaldos `3-2-1-1-0` firmados con HMAC-SHA256, paquetes portátiles cifrados `.ruizbackup.enc` (`AES-256-GCM + scrypt`), sincronización externa en modo *pull* y scripts de endurecimiento Linux (`deploy/endurecer-servidor-linux.sh`).
- Guardrails Git anti-filtración (`.githooks/`, `scripts/verificar-higiene-git.mjs`), flujos CI/Security, Dependabot, plantillas de PR/Issues, `CODEOWNERS`, `SECURITY.md` y `CONTRIBUTING.md`.

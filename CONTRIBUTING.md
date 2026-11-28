# Guía de Contribución y Escalabilidad del Equipo (`ruiz-v2`)

Esta guía define el flujo estándar para que varios desarrolladores puedan escalar el sistema sin introducir regresiones financieras, de seguridad ni de entorno.

## 1. Arranque en una máquina nueva

Requisitos: **Node 24** (`.nvmrc`), **pnpm 11.9.0** (`corepack enable`), **Docker** (PostgreSQL 17).

```bash
pnpm install --frozen-lockfile
pnpm git:hooks          # Activa hooks pre-commit y pre-push anti-filtración
pnpm setup              # Genera .env local único, levanta Postgres, migra y siembra datos ficticios
```

## 2. Flujo de ramas y commits

- **`main`** es siempre desplegable y protegida por CI; no se hacen commits directos con cambios de producto en equipo.
- Crea ramas descriptivas por tarea: `feat/<tema>`, `fix/<tema>`, `ops/<tema>`, `docs/<tema>`.
- Usa mensajes claros estilo *Conventional Commits* (`feat:`, `fix:`, `refactor:`, `ops:`, `docs:`, `test:`).
- Configura tu identidad corporativa local antes del primer commit:
  ```bash
  git config user.name "Tu Nombre"
  git config user.email "tu.correo@tudominio.mx"
  ```

## 3. Fronteras arquitectónicas (verificadas por `pnpm lint`)

- **`@ruiz/dominio`:** lógica financiera pura (dinero en centavos `bigint`, fechas con `hoyMx()`). Prohibidos imports `@ruiz/*` y llamadas sin parámetro a `new Date()` / `Date.now()`.
- **`@ruiz/db`:** esquema Drizzle, triggers e invariantes SQL. **Nunca** se importa directo desde `apps/admin` o `apps/portal` (salvo tipos); toda escritura pasa por `@ruiz/operaciones` dentro de `enTransaccion`.
- **`@ruiz/operaciones`:** casos de uso con RBAC (`autorizar`), cifrado PII/documentos (`RUIZDOC1`), anti-filtración (`controlarAccesoSensibleStaff`) y bitácora inmutable.
- **`apps/admin` y `apps/portal`:** UI y endpoints HTTP; deben mantenerse **100 % stateless** (sin caché mutable en memoria entre peticiones) para escalar horizontalmente con `docker-compose.scale.yml`.
- **Migraciones:** nunca edites una migración ya aplicada. Genera siempre una nueva con `pnpm db:generate` y valida con `pnpm --filter @ruiz/db exec drizzle-kit check`.

## 4. Verificación obligatoria antes de abrir Pull Request

```bash
pnpm git:check
pnpm lint
pnpm typecheck
pnpm --filter @ruiz/db exec drizzle-kit check
pnpm test
pnpm build
pnpm audit --prod
```

Si modificaste flujos UI, autenticación, pasarela o rutas API, corre también `pnpm test:e2e`.

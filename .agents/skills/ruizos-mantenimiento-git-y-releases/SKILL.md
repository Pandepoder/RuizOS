---
name: ruizos-mantenimiento-git-y-releases
description: >-
  Procedimiento de mantenimiento del repositorio Git/GitHub de RuizOS: higiene
  anti-filtración, revisión de PRs de Dependabot, actualización de GitHub Actions fijadas
  por commit SHA, diagnóstico de CI/Playwright y publicación de nuevas versiones SemVer
  (CHANGELOG + etiqueta vX.Y.Z + workflow Release). Usar en tareas de Git, CI/CD o releases.
---

# Mantenimiento Git, CI/CD, Dependabot y Releases en RuizOS

Procedimiento para mantener el repositorio de **RuizOS** limpio, libre de vulnerabilidades y con despliegues reproducibles a largo plazo.

## 1. Higiene Git y hooks obligatorios

1. Al clonar en cualquier máquina nueva:
   ```bash
   pnpm install --frozen-lockfile
   pnpm git:hooks
   pnpm git:check
   ```
2. Los hooks `.githooks/pre-commit` y `.githooks/pre-push` ejecutan `scripts/verificar-higiene-git.mjs`, bloqueando `.env`, llaves privadas, `.ruizbackup.enc`, `.bundle`, secretos filtrados, CRLF en archivos Linux (`*.sh`, `deploy/ubuntu/ruizos`, `*.service`, `*.rules`, `Caddyfile`, `Dockerfile`, `.githooks/*`, `*.yml`) y archivos `> 5 MB`.
3. En Windows PowerShell 5.1, entrecomillar siempre rutas con paréntesis (ej. `'apps/admin/src/app/(panel)/page.tsx'`) y mantener autoría limpia sin coautorías de IA (`git config user.name` / `user.email` locales del repo).

## 2. Política de GitHub Actions y Dependabot

- **Pinning estricto por SHA:** toda directiva `uses:` en `.github/workflows/{ci,security,release}.yml` **debe** fijarse a un commit SHA completo de 40 caracteres hexadecimales con comentario `# vX.Y.Z`. Esta regla está protegida por prueba automatizada en `packages/operaciones/test/fase1-produccion-seguridad.test.ts` (test #10).
- **Rama LTS de Node:** mantener **Node 24** fijado en `.nvmrc`, `package.json` (`engines`) y `Dockerfile`. `.github/dependabot.yml` agrupa parches/menores e ignora saltos mayores de `node`.
- **Al revisar PRs de Dependabot:**
  1. Confirmar que `CI` (`verificar` + `e2e`) esté en verde.
  2. Confirmar que `pnpm audit --prod` siga en **`No known vulnerabilities found`** (`0` totales).
  3. Verificar `pnpm --filter @ruiz/db exec drizzle-kit check` si se tocó `drizzle-orm`, `drizzle-kit` o `better-auth` (conservar el override de `esbuild` en `pnpm-workspace.yaml` mientras `@esbuild-kit/core-utils` siga transitivo).

## 3. Diagnóstico rápido de fallos en CI

- Si falla `docker compose ... config`: recordar que los runners no tienen `.env`; el paso debe usar copia temporal `cp .env.example .env && trap 'rm -f .env' EXIT`.
- Si falla `drizzle-kit check` en un workflow sin BD: pasar `DATABASE_URL` ficticia en `env:` del paso (`drizzle.config.ts` exige la variable aunque no conecte).
- Si falla una prueba Playwright solo en Ubuntu CI (2 vCPU): revisar hidratación SSR (usar `waitUntil: 'networkidle'` + `expect(...).toPass()`) y diferencias de ancho de fuente Linux vs Windows.

## 4. Publicación de una nueva versión (`vX.Y.Z`)

1. Actualizar [CHANGELOG.md](../../../CHANGELOG.md) moviendo los cambios a la nueva sección `## [X.Y.Z] - YYYY-MM-DD`.
2. Ejecutar verificación completa en local:
   ```bash
   pnpm git:check
   pnpm lint
   pnpm typecheck
   pnpm audit --prod
   pnpm test
   pnpm test:e2e
   ```
3. Commitear en `main`, crear la etiqueta anotada y subir ambos:
   ```bash
   git add -A
   git commit -m "chore(release): preparar RuizOS vX.Y.Z"
   git tag -a vX.Y.Z -m "RuizOS vX.Y.Z"
   git push origin main
   git push origin vX.Y.Z
   ```
4. Verificar en GitHub Actions que los 3 workflows pasen en verde: `CI`, `Security Audit` y `Release` (que compila `Dockerfile` targets `migrator`/`runner` y crea el GitHub Release).
5. Generar respaldo offline soberano del repo si hubo un hito mayor: `pnpm git:bundle`.

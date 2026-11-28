# Política de Seguridad (`ruiz-v2`)

Este repositorio aloja el código fuente del sistema de gestión inmobiliaria, cobranza y portal de clientes de **Ruiz Inmobiliaria**. Debe mantenerse **estrictamente privado** (GitHub privado, GitLab o Gitea/Forgejo autoalojado).

## 1. Reglas absolutas del repositorio

1. **Nunca versionar secretos ni datos reales:** `.env`, `.storage/`, `.backups/`, `*.ruizbackup.enc`, llaves privadas (`*.key`, `*.pem`, `*.p12`, `id_ed25519`), volcados SQL (`*.dump`, `*.sql.gz`) ni PII real de clientes.
2. **Activar los hooks locales obligatorios al clonar:**
   ```bash
   pnpm git:hooks
   ```
   Los hooks `.githooks/pre-commit` y `.githooks/pre-push` ejecutan `scripts/verificar-higiene-git.mjs` automáticamente para bloquear filtraciones, saltos CRLF en scripts Linux y binarios sobredimensionados.
3. **Protección de rama `main`:** exigir Pull Request con al menos 1 revisión aprobada (ver `.github/CODEOWNERS`) y el workflow `CI` en verde (`git:check`, `typecheck`, `lint`, `drizzle-kit check`, `docker compose config`, `test`, `build`, `audit --prod`, `e2e`).

## 2. Respuesta ante filtración accidental de secretos

Si una credencial real llega a un commit o se filtra en logs/tickets:

1. **Rotar el secreto el mismo día** siguiendo la tabla de rotación en [`docs/infraestructura-y-operacion.md`](./docs/infraestructura-y-operacion.md#5-procedimiento-de-rotación-de-llaves-y-secretos) y [`docs/guia-despliegue-autonomo-y-escalabilidad.md`](./docs/guia-despliegue-autonomo-y-escalabilidad.md#7-operación-día-2-y-respuesta-ante-incidentes-de-seguridad).
2. Si fue `LLAVES_CIFRADO`: agregar nueva versión `,v2:<nueva>` al final, desplegar, ejecutar `pnpm privacidad:recifrar -- --dry-run` y `pnpm privacidad:recifrar`, confirmar `/integridad` 6/6 y retirar `v1`.
3. Auditar `audit_log` (`/bitacora?accion=alerta_exfiltracion`) y revocar sesiones activas rotando `BETTER_AUTH_SECRET` si aplica.

## 3. Reporte interno de vulnerabilidades

No abras issues públicos ni pegues trazas con datos personales, tokens o encabezados `Cookie`/`Authorization`. Reporta cualquier hallazgo de seguridad directamente al responsable técnico y a Dirección por canal cifrado interno.

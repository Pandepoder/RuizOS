## Resumen del cambio

<!-- Describe brevemente qué problema resuelve este PR y qué módulos toca. -->

## Tipo de cambio

- [ ] Nueva funcionalidad (`feat`)
- [ ] Corrección de bug (`fix`)
- [ ] Infraestructura / escalabilidad / seguridad (`ops`)
- [ ] Documentación / pruebas (`docs` / `test`)

## Lista de verificación obligatoria

- [ ] **Seguridad y privacidad:** sin secretos, PII real ni archivos sensibles (`pnpm git:check` OK).
- [ ] **RBAC y auditoría:** toda operación nueva valida permisos (`autorizar` / alcance) y escribe dentro de `enTransaccion`.
- [ ] **Stateless / escalabilidad:** no se introdujo estado mutable en memoria entre peticiones (compatible con múltiples réplicas en `docker-compose.scale.yml`).
- [ ] **Base de datos (si aplica):** migración nueva sin modificar históricas + `drizzle-kit check` en verde.
- [ ] **Calidad local:** `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` y `pnpm audit --prod` pasaron en verde.
- [ ] **E2E (si tocó UI/auth/API):** `pnpm test:e2e` en verde.
- [ ] **Documentación:** actualicé `docs/` o `.env.example` si cambiaron variables, permisos o flujos operativos.

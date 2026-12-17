---
name: ruizos-despliegue-autonomo-y-escalado
description: >-
  Guía operativa para aprovisionar servidores Linux, desplegar RuizOS con Docker Compose
  autoalojado (Caddy TLS, PgBouncer, MinIO endurecido), escalar horizontalmente con
  múltiples réplicas (docker-compose.scale.yml) y diagnosticar sondas de salud o proxy.
  Usar en despliegues a staging/producción, escalamiento o troubleshooting de infraestructura.
---

# Despliegue Autónomo y Escalamiento Horizontal de RuizOS

Runbook para levantar, actualizar y escalar **RuizOS** 100 % en infraestructura propia sin depender de PaaS ni nubes cerradas.

## 1. Despliegue y operación estándar en servidor Ubuntu / VPS

El flujo oficial para servidor propio o VPS (ej. Hostinger Ubuntu 24.04) es el instalador interactivo y el CLI `ruizos`:

1. **Instalación inicial (Día 0):**
   ```bash
   sudo bash deploy/ubuntu/instalar.sh --vps   # modo VPS (o sin bandera para servidor de oficina)
   ```
   *(Configura UFW `22/80/443`, `fail2ban`, `chrony`, Docker, `.env.produccion` con `chmod 600`, `PORTAL_WWW_DOMAIN=www.<dominio>` automático para dominios raíz, unidad `systemd` `ruizos.service` y comando `/usr/local/bin/ruizos`.)*
2. **Operación diaria con el CLI (`deploy/ubuntu/ruizos`):**
   - `sudo ruizos estado` — salud de contenedores, HTTP local de `admin`/`portal`, certificados Let's Encrypt, último respaldo y disco.
   - `sudo ruizos dns` — verifica registros `A` (y advierte registros `AAAA`) de `PORTAL_DOMAIN`, `ADMIN_DOMAIN` y `PORTAL_WWW_DOMAIN`.
   - `sudo ruizos editar-config` — edita `.env.produccion` (`Quentli`, `SMTP`, `PORTAL_WWW_DOMAIN`, `ADMIN_REDES_PERMITIDAS`, `DB_MAX_CONNECTIONS`) y reinicia servicios.
   - `sudo ruizos actualizar` — genera respaldo cifrado, hace `git pull --ff-only`, actualiza `/usr/local/bin/ruizos`, recompila, aplica migraciones, reinicia Caddy si cambió `deploy/Caddyfile` y espera salud.
   - `sudo ruizos verificar --estricto` — pre-vuelo de producción (llaves, HTTPS, Quentli, correo, respaldos).
   - `sudo ruizos registros [admin|portal|cron|caddy|db]` — logs en vivo.
3. **Endurecimiento manual alternativo:** si se despliega fuera de `deploy/ubuntu/instalar.sh`, usar `sudo bash deploy/endurecer-servidor-linux.sh --dry-run` / `--aplicar` y `pnpm setup:server` + `pnpm prod:check -- --estricto`.
4. **Cuidado obligatorio en Windows:** todos los archivos de `deploy/ubuntu/*`, `deploy/Caddyfile` y `docker-compose.*.yml` deben guardarse con **LF puro (`\n`)** (validado por `pnpm git:check` y `vps-despliegue.test.ts`).

## 2. Perfiles de `docker-compose.prod.yml` y escalado multi-réplica

| Modo | Comando exacto | Requisitos clave en `.env` |
|---|---|---|
| **Estándar con TLS (1 nodo)** | `docker compose -f docker-compose.prod.yml --profile tls up -d --build` | `STORAGE_PROVIDER=local`, `STORAGE_ENCRYPT_AT_REST=true` |
| **Pooler propio (`PgBouncer`)** | `docker compose -f docker-compose.prod.yml --profile tls --profile scale up -d --build` | `DATABASE_URL=postgres://ruiz_app:<clave>@pgbouncer:6432/ruiz`, `DATABASE_URL_MIGRACIONES=postgres://ruiz:<clave>@db:5432/ruiz`, `DB_PREPARE=false` |
| **Multi-réplica horizontal completa** | `ADMIN_REPLICAS=2 PORTAL_REPLICAS=3 docker compose -f docker-compose.prod.yml -f docker-compose.scale.yml --profile tls --profile scale --profile minio up -d --build` | Sumar `STORAGE_PROVIDER=s3`, `STORAGE_S3_ENDPOINT=http://minio:9000`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `STORAGE_ENCRYPT_AT_REST=true` |

### Detalles críticos ya validados en contenedores reales
- **MinIO:** usa `${MINIO_IMAGE:-cgr.dev/chainguard/minio:latest}` (nunca volver a `minio/minio:latest` ni `quay.io/minio/minio`, que requieren login / fueron retiradas). Con `STORAGE_ENCRYPT_AT_REST=true`, MinIO solo almacena bytes cifrados `RUIZDOC1` y las descargas pasan por `/api/documentos/[token]`.
- **PgBouncer (`edoburu/pgbouncer`):** soporta `scram-sha-256` en modo `transaction` tanto para `ruiz` como para el rol de mínimo privilegio `ruiz_app`; exige `DB_PREPARE=false` en `admin`/`portal` y mantener `DATABASE_URL_MIGRACIONES` directo a `db:5432`.
- **Pool de conexiones (`DB_MAX_CONNECTIONS`):** `docker-compose.prod.yml` fija `DB_MAX_CONNECTIONS=${DB_MAX_CONNECTIONS:-15}` en `admin` y `portal` para evitar agotar `max_connections` de PostgreSQL; si se escalan réplicas, activar `--profile scale` (`PgBouncer`).
- **Caddy ([deploy/Caddyfile](../../../deploy/Caddyfile)):** incluye bloque de redirección HTTPS permanente (`308`) para `{$PORTAL_WWW_DOMAIN:http://www.portal.localhost}` hacia `PORTAL_DOMAIN`, bloquea `/api/cron/*` externamente (`403`), limpia `-CF-Connecting-IP`, redacta secretos en logs y balancea réplicas con `lb_policy least_conn` + healthchecks activos `/api/salud`. Antes de aplicar cambios en `Caddyfile`, validar sintaxis en vivo:
  ```bash
  docker run --rm -e ADMIN_DOMAIN=admin.ejemplo.mx -e PORTAL_DOMAIN=ejemplo.mx -e PORTAL_WWW_DOMAIN=www.ejemplo.mx \
    -v "${PWD}/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" \
    caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
  ```
- **Override [docker-compose.scale.yml](../../../docker-compose.scale.yml):** elimina con `ports: !reset []` los puertos fijos en loopback de `admin`/`portal` para evitar colisión al escalar `N` réplicas detrás de Caddy.

## 3. Validación post-despliegue

1. `docker compose -f docker-compose.prod.yml ps` (todos en estado `healthy`, `migrate` en `Exited (0)`).
2. Consultar `/api/salud` en Admin y Portal (`ok: true`, `db: "ok"`).
3. Verificar desde internet que `https://<ADMIN_DOMAIN>/api/cron/vencer-apartados` responde `403`.
4. Confirmar `/integridad` (`6/6`, `19/19 triggers`) y ejecución de los 9 crons en `deploy/cron-runner.mjs`.

Referencia detallada: [docs/guia-despliegue-autonomo-y-escalabilidad.md](../../../docs/guia-despliegue-autonomo-y-escalabilidad.md).

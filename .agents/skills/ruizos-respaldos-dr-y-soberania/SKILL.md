---
name: ruizos-respaldos-dr-y-soberania
description: >-
  Runbook de respaldos 3-2-1-1-0, exportación/importación cifrada AES-256-GCM
  (.ruizbackup.enc), sincronización externa en modo pull, respaldo offline del
  repositorio Git (pnpm git:bundle) y simulacros trimestrales de recuperación ante
  desastres (DR) en RuizOS. Usar para respaldos, restauraciones o auditorías DR.
---

# Respaldos `3-2-1-1-0`, Recuperación ante Desastres (DR) y Soberanía

Procedimiento operativo para garantizar continuidad del negocio con **cero dependencia de terceros** en **RuizOS**.

## 1. Regla de custodia ("Doble Sobre")

Los paquetes `.ruizbackup.enc` y los archivos `.storage` (`RUIZDOC1`) son irrecuperables sin sus llaves:
- Guardar **`LLAVES_CIFRADO`**, **`LLAVE_HMAC`** y **`BACKUP_EXPORT_PASSPHRASE`** (>= 16 caracteres) en gestor de contraseñas cifrado y copia física sellada (caja fuerte), **nunca dentro de `.backups/` ni en Git**.

## 2. Comandos operativos de respaldo (`sudo ruizos` y `scripts/respaldo-sistema.mjs`)

En servidor Ubuntu/VPS (vía CLI `/usr/local/bin/ruizos`):

```bash
sudo ruizos respaldar                  # respaldo verificado ahora + paquete .ruizbackup.enc
sudo ruizos respaldos                  # lista paquetes cifrados y muestra el comando scp de descarga
sudo ruizos restaurar [paquete]        # descifra, verifica y restaura en base temporal segura
sudo ruizos copiar-respaldos-a <ruta>  # copia paquetes a otro disco o NAS montado
sudo ruizos copiar-usb                 # (oficina) copia al USB RUIZRESP
sudo ruizos copiar-llaves              # (oficina) copia .env.produccion al USB RUIZLLAVES
```

Comandos directos del monorepo (`scripts/respaldo-sistema.mjs`):

```bash
# 1. Respaldo lógico completo (pg_dump custom + .storage + manifiesto HMAC-SHA256) con verificación y retención
pnpm backup:run -- --verificar --retener-dias 14

# 2. Verificar firma HMAC, SHA-256 de cada archivo y tablas críticas (pg_restore --list) sin modificar datos
pnpm backup:verify

# 3. Exportar paquete portátil cifrado AES-256-GCM + scrypt (.ruizbackup.enc + .sha256)
pnpm backup:export -- --salida /ruta/externa/respaldo.ruizbackup.enc

# 4. Importar, descifrar y validar criptográficamente un paquete .ruizbackup.enc hacia .backups/
pnpm backup:import -- --archivo /ruta/externa/respaldo.ruizbackup.enc

# 5. Restaurar base de datos y .storage (exige verificación criptográfica previa)
pnpm backup:restore -- --dir .backups/respaldo-<timestamp>

# 6. Respaldo soberano offline del repositorio Git completo (todas las ramas y etiquetas + .sha256)
pnpm git:bundle
```

## 3. Copia externa anti-ransomware (modo *pull*)

- En producción activar en `.env` del servicio `cron`: `BACKUP_AUTO_ENABLED=true`, `BACKUP_AUTO_EXPORT=true` y `BACKUP_EXPORT_PASSPHRASE` (o archivo de clave).
- En el NAS o servidor de oficina ejecutar periódicamente [deploy/sincronizar-respaldos-externos.sh](../../../deploy/sincronizar-respaldos-externos.sh).
- **Invariante crítico:** el servidor de oficina **jala** los archivos por SSH; producción nunca tiene credenciales de escritura sobre la oficina, y `rsync` **nunca** usa `--delete` (si un atacante borrara `.backups/` en producción, el histórico externo permanece intacto).

## 4. Simulacro DR en servidor limpio (trimestral obligatorio)

1. Clonar el código desde el remoto privado o desde un respaldo offline (`git clone ruizos-repo-*.bundle ruizos-dr`).
2. Instalar dependencias (`pnpm install --frozen-lockfile`) y colocar `.env` productivo (`chmod 600 .env`) con las llaves del Doble Sobre.
3. Levantar PostgreSQL (`docker compose -f docker-compose.prod.yml up -d --wait db`).
4. Importar y restaurar el paquete cifrado más reciente (`pnpm backup:import` → `pnpm backup:restore`).
5. Levantar stack completo y validar:
   - `pnpm prod:check -- --estricto` (`0` fallos).
   - Abrir `/integridad` y confirmar **`Sistema íntegro (6/6 auditorías)`** y **`19 / 19 activos`**.
   - Descargar un contrato firmado PDF y verificar acceso al Portal.

Referencia completa: [docs/guia-despliegue-autonomo-y-escalabilidad.md](../../../docs/guia-despliegue-autonomo-y-escalabilidad.md).

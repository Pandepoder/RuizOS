#!/usr/bin/env bash
# =============================================================================
# Extracción autónoma de respaldos cifrados (.ruizbackup.enc) en modo PULL
# =============================================================================
# Diseñado para 100 % autonomía y resistencia a ransomware (SIN terceros):
#   - Se ejecuta desde TU servidor secundario o NAS/PC en oficina (NO desde producción).
#   - Conecta por SSH o túnel WireGuard/Tailscale con usuario de SOLO LECTURA hacia
#     la carpeta `.backups/` de producción.
#   - Descarga únicamente paquetes cifrados `*.ruizbackup.enc` y sus `.sha256`
#     SIN bandera `--delete`: incluso si comprometieran producción y borraran sus
#     archivos, las copias históricas en oficina permanecen intactas.
#   - Valida criptográficamente el SHA-256 de cada paquete descargado (`sha256sum -c`).
#
# Variables de entorno requeridas (modo SSH/rsync por defecto):
#   RUIZ_ORIG_SSH="backup-ro@ip-o-wireguard-servidor"
#   RUIZ_ORIG_DIR="/opt/ruiz-v2/.backups"
#   RUIZ_DEST_DIR="/mnt/respaldos-ruiz/externos"
#   RUIZ_SSH_KEY="/home/operador/.ssh/id_ed25519_ruiz_backup"   (opcional)
#   RUIZ_SSH_PORT="22"                                          (opcional)
#
# Ejemplo cron en servidor/NAS de oficina (04:00 AM diario):
#   0 4 * * * RUIZ_ORIG_SSH="backup-ro@10.10.0.1" RUIZ_ORIG_DIR="/opt/ruiz-v2/.backups" RUIZ_DEST_DIR="/srv/ruiz-backups" /usr/local/bin/sincronizar-respaldos-externos.sh >> /var/log/ruiz-pull-backup.log 2>&1
# =============================================================================

set -euo pipefail

MODO="ssh"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --modo-ssh) MODO="ssh"; shift ;;
    --modo-rclone) MODO="rclone"; shift ;;
    -h|--help|--ayuda)
      sed -n '2,26p' "$0"
      exit 0
      ;;
    *)
      echo "Opción desconocida: $1" >&2
      exit 1
      ;;
  esac
done

DEST_DIR="${RUIZ_DEST_DIR:?Define RUIZ_DEST_DIR con la carpeta local de destino}"
mkdir -p "$DEST_DIR"
chmod 700 "$DEST_DIR"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Iniciando extracción externa autónoma (modo: $MODO)..."

if [[ "$MODO" == "ssh" ]]; then
  ORIG_SSH="${RUIZ_ORIG_SSH:?Define RUIZ_ORIG_SSH (ej. backup-ro@10.10.0.1)}"
  ORIG_DIR="${RUIZ_ORIG_DIR:-/opt/ruiz-v2/.backups}"
  SSH_PORT="${RUIZ_SSH_PORT:-22}"
  SSH_CMD="ssh -p ${SSH_PORT} -o BatchMode=yes -o StrictHostKeyChecking=accept-new"
  if [[ -n "${RUIZ_SSH_KEY:-}" ]]; then
    SSH_CMD="${SSH_CMD} -i ${RUIZ_SSH_KEY}"
  fi

  # Nota de seguridad: intencionalmente SIN `--delete` para proteger histórico contra ransomware.
  rsync -av --partial --protect-args \
    --include='*.ruizbackup.enc' \
    --include='*.ruizbackup.enc.sha256' \
    --exclude='*' \
    -e "$SSH_CMD" \
    "${ORIG_SSH}:${ORIG_DIR%/}/" \
    "${DEST_DIR%/}/"
elif [[ "$MODO" == "rclone" ]]; then
  # Alternativa para replicar hacia MinIO propio o bucket S3 compatible con Object Lock (WORM).
  RCLONE_ORIG="${RUIZ_RCLONE_ORIG:?Define RUIZ_RCLONE_ORIG (ej. /opt/ruiz-v2/.backups)}"
  RCLONE_DEST="${RUIZ_RCLONE_DEST:?Define RUIZ_RCLONE_DEST (ej. minio-propio:ruiz-backups-inmutables)}"
  rclone copy "$RCLONE_ORIG" "$RCLONE_DEST" \
    --include '*.ruizbackup.enc' \
    --include '*.ruizbackup.enc.sha256' \
    --transfers 2 \
    --checkers 4
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Copia rclone completada (solo subida sin borrado)."
  exit 0
fi

# Verificar integridad SHA-256 de todos los paquetes cifrados descargados
VERIFICADOS=0
FALLOS=0
shopt -s nullglob
for sha_file in "${DEST_DIR%/}"/*.ruizbackup.enc.sha256; do
  if (cd "$DEST_DIR" && sha256sum -c "$(basename "$sha_file")" >/dev/null); then
    VERIFICADOS=$((VERIFICADOS + 1))
  else
    echo "ERROR DE INTEGRIDAD SHA-256: $sha_file" >&2
    FALLOS=$((FALLOS + 1))
  fi
done

if [[ "$FALLOS" -gt 0 ]]; then
  echo "ALERTA: $FALLOS paquete(s) fallaron verificación SHA-256." >&2
  exit 1
fi

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Extracción completada: ${VERIFICADOS} paquete(s) .ruizbackup.enc verificados con SHA-256."

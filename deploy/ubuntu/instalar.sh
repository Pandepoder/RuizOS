#!/usr/bin/env bash
# =============================================================================
# Instalador de RuizOS para Ubuntu Server 24.04 LTS (PC de oficina con Cockpit o VPS en la nube).
#
# Uso, desde la carpeta del repositorio (recomendado: /opt/ruizos):
#   Oficina (PC dedicada + Cockpit + USB):  sudo bash deploy/ubuntu/instalar.sh
#   VPS en la nube (sin Cockpit ni USB):    sudo bash deploy/ubuntu/instalar.sh --vps
#
# Qué hace. Se puede volver a correr: lo que ya está hecho se respeta.
#   1. Instala Docker Engine (repositorio oficial de Docker), git y herramientas base
#      (en modo oficina instala además Cockpit, smartmontools y exfatprogs; en --vps crea swap si hace falta).
#   2. Seguridad (deploy/endurecer-servidor-linux.sh): firewall con 80/443 abiertos, fail2ban,
#      reloj UTC sincronizado y parches automáticos. En oficina limita SSH/Cockpit a la red local;
#      en --vps mantiene SSH accesible en el puerto detectado y solo desactiva root/claves si ya
#      existe un usuario no-root con llave SSH verificada (nunca te deja fuera).
#   3. La primera vez pide los dominios y genera .env.produccion con llaves únicas.
#   4. Compila las imágenes, crea el primer administrador y deja RuizOS como servicio "ruizos",
#      que arranca solo al prender el servidor.
#   5. Instala el comando "ruizos" (y copia automática a USB RUIZRESP solo en modo oficina).
#
# Opciones (sirven para instalar sin preguntas):
#   --vps                       modo VPS en la nube (sin Cockpit, sin USB, sin bloqueo por red local)
#   --dominio-portal <dominio>  dirección pública del portal de clientes (ej. clientes.tuempresa.com)
#   --dominio-admin <dominio>   dirección del panel interno (ej. admin.tuempresa.com)
#   --red-local <CIDR>          (oficina) red de la oficina; por omisión se detecta (ej. 192.168.1.0/24)
#   --panel-redes "<CIDR ...>"  restringe el panel interno a esas IPs/redes (ej. "203.0.113.10/32 100.64.0.0/10")
#   --panel-abierto             el panel interno se puede abrir desde cualquier red (por omisión en --vps)
#   --usuario-ssh <usuario>     usuario no-root con llave SSH autorizada para endurecer sshd en --vps
#   --ssh-port <puerto>         puerto SSH a mantener abierto en UFW (por omisión se autodetecta o 22)
#   --sin-swap                  en --vps no crea /swapfile automático aunque haya poca RAM
#   --sin-endurecer             no toca firewall ni SSH (si ya los administras tú)
#   --recompilar                vuelve a compilar las imágenes aunque ya existan
#   --solo-configuracion        solo genera .env.produccion y termina (no necesita root ni Ubuntu)
#   --salida-env <ruta>         ruta alternativa para --solo-configuracion (para pruebas)
# =============================================================================
set -euo pipefail

RAIZ=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
ARCHIVO_ENV=.env.produccion
RUTA_ENV="$RAIZ/$ARCHIVO_ENV"
MODO=oficina
DOMINIO_PORTAL=""
DOMINIO_ADMIN=""
RED_LOCAL=""
PANEL_REDES=""
PANEL_ABIERTO=no
USUARIO_SSH=""
SSH_PORT=""
CREAR_SWAP=si
ENDURECER=si
RECOMPILAR=no
SOLO_CONFIGURACION=no
PENDIENTE_SSH_LLAVE=no

paso() { printf '\n==> %s\n' "$*"; }
bien() { printf '    %s\n' "$*"; }
aviso() { printf '    AVISO: %s\n' "$*" >&2; }
fallar() {
  printf '\nNo se pudo continuar: %s\n' "$*" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --vps) MODO=vps; PANEL_ABIERTO=si; shift ;;
    --dominio-portal) DOMINIO_PORTAL="${2:?Falta el dominio tras --dominio-portal}"; shift 2 ;;
    --dominio-admin) DOMINIO_ADMIN="${2:?Falta el dominio tras --dominio-admin}"; shift 2 ;;
    --red-local) RED_LOCAL="${2:?Falta la red tras --red-local}"; shift 2 ;;
    --panel-redes) PANEL_REDES="${2:?Faltan las redes tras --panel-redes}"; PANEL_ABIERTO=no; shift 2 ;;
    --panel-abierto) PANEL_ABIERTO=si; PANEL_REDES=""; shift ;;
    --usuario-ssh) USUARIO_SSH="${2:?Falta el usuario tras --usuario-ssh}"; shift 2 ;;
    --ssh-port) SSH_PORT="${2:?Falta el puerto tras --ssh-port}"; shift 2 ;;
    --sin-swap) CREAR_SWAP=no; shift ;;
    --sin-endurecer) ENDURECER=no; shift ;;
    --recompilar) RECOMPILAR=si; shift ;;
    --solo-configuracion) SOLO_CONFIGURACION=si; shift ;;
    --salida-env) RUTA_ENV="${2:?Falta la ruta tras --salida-env}"; shift 2 ;;
    -h | --help | --ayuda)
      sed -n '2,35p' "$0"
      exit 0
      ;;
    *) fallar "opción desconocida: $1 (usa --ayuda)" ;;
  esac
done

# --- Utilidades -----------------------------------------------------------------

aleatorio_b64() { head -c "$1" /dev/urandom | base64 -w0; }
aleatorio_b64url() { aleatorio_b64 "$1" | tr '+/' '-_' | tr -d '='; }
aleatorio_hex() { head -c "$1" /dev/urandom | od -An -tx1 -v | tr -d ' \n'; }

es_dominio() {
  [[ $1 =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ && $1 != *localhost ]]
}

es_cidr() {
  [[ $1 =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})/([0-9]{1,2})$ ]] || return 1
  local i
  for i in 1 2 3 4; do ((BASH_REMATCH[i] <= 255)) || return 1; done
  ((BASH_REMATCH[5] <= 32))
}

# 192.168.1.50 24 -> 192.168.1.0
direccion_de_red() {
  local IFS=. a b c d
  read -r a b c d <<<"$1"
  local n=$(((a << 24) | (b << 16) | (c << 8) | d))
  local mascara=$((($2 == 0) ? 0 : ((0xFFFFFFFF << (32 - $2)) & 0xFFFFFFFF)))
  n=$((n & mascara))
  printf '%d.%d.%d.%d' $(((n >> 24) & 255)) $(((n >> 16) & 255)) $(((n >> 8) & 255)) $((n & 255))
}

interfaz_principal() {
  ip -4 route show default 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "dev") { print $(i + 1); exit }}'
}

ip_local() {
  local interfaz
  interfaz=$(interfaz_principal)
  [[ -n $interfaz ]] || return 0
  ip -4 -o addr show dev "$interfaz" scope global | awk '{split($4, p, "/"); print p[1]; exit}'
}

detectar_red_local() {
  local interfaz cidr
  interfaz=$(interfaz_principal)
  [[ -n $interfaz ]] || return 0
  cidr=$(ip -4 -o addr show dev "$interfaz" scope global | awk '{print $4; exit}')
  [[ -n $cidr ]] || return 0
  printf '%s/%s' "$(direccion_de_red "${cidr%/*}" "${cidr#*/}")" "${cidr#*/}"
}

ip_publica() {
  local pub=""
  if command -v curl >/dev/null 2>&1; then
    pub=$(curl -4 -fsS --max-time 4 https://api.ipify.org 2>/dev/null || true)
  fi
  if [[ $pub =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
    printf '%s' "$pub"
  else
    ip_local
  fi
}

detectar_puerto_ssh() {
  local puerto="${SSH_PORT:-}"
  if [[ -z $puerto && -n ${SSH_CONNECTION:-} ]]; then
    puerto=$(awk '{print $4}' <<<"$SSH_CONNECTION")
  fi
  if [[ -z $puerto ]] && command -v sshd >/dev/null 2>&1; then
    puerto=$(sshd -T 2>/dev/null | awk '/^port / {print $2; exit}' || true)
  fi
  puerto=${puerto:-22}
  [[ $puerto =~ ^[0-9]+$ ]] && ((puerto >= 1 && puerto <= 65535)) || fallar "puerto SSH no válido: $puerto"
  printf '%s' "$puerto"
}

validar_panel_redes() {
  [[ -n $PANEL_REDES ]] || return 0
  local red
  for red in $PANEL_REDES; do
    es_cidr "$red" || fallar "red no válida en --panel-redes: $red (usa formato CIDR, ej. 203.0.113.10/32 o 100.64.0.0/10)"
  done
}

asegurar_swap_vps() {
  [[ $MODO == vps && $CREAR_SWAP == si ]] || return 0
  local swap_mb
  swap_mb=$(free -m | awk '/^Swap:/ {print $2}')
  swap_mb=${swap_mb:-0}
  if ((memoria_gb >= 6 || swap_mb >= 2048)); then
    return 0
  fi
  if ((libre_gb < 12)); then
    aviso "poco espacio libre (${libre_gb} GB) para crear swap de 4 GB; si falla la compilación libera disco."
    return 0
  fi
  paso 'Creando archivo de intercambio (swap de 4 GB para compilar con estabilidad en VPS)'
  if [[ ! -f /swapfile ]]; then
    fallocate -l 4G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile 2>/dev/null || true
  if ! grep -q '^/swapfile ' /etc/fstab 2>/dev/null; then
    echo '/swapfile none swap sw 0 0' >>/etc/fstab
  fi
  bien 'Swap de 4 GB activo (/swapfile).'
}

preguntar_dominio() {
  local pregunta=$1 sugerido=$2 respuesta
  while :; do
    read -r -p "    $pregunta${sugerido:+ [$sugerido]}: " respuesta
    respuesta=${respuesta:-$sugerido}
    respuesta=${respuesta,,}
    es_dominio "$respuesta" && { printf '%s' "$respuesta"; return; }
    aviso 'Escribe solo el dominio, sin https:// ni diagonales (ej. clientes.tuempresa.com).' >&2
  done
}

# --- 3. Configuración (.env.produccion) -----------------------------------------------

generar_configuracion() {
  if [[ -z $DOMINIO_PORTAL || -z $DOMINIO_ADMIN ]]; then
    bien 'Los clientes entrarán al portal con una dirección propia y el personal al panel con otra.'
    bien 'Usa subdominios del dominio de la empresa; la página web actual no se toca.'
    [[ -n $DOMINIO_PORTAL ]] || DOMINIO_PORTAL=$(preguntar_dominio 'Dirección del portal de clientes (ej. clientes.tuempresa.com)' '')
    if [[ -z $DOMINIO_ADMIN ]]; then
      local base=${DOMINIO_PORTAL#*.}
      [[ $base == *.* ]] || base=$DOMINIO_PORTAL
      DOMINIO_ADMIN=$(preguntar_dominio 'Dirección del panel interno' "admin.$base")
    fi
  fi
  es_dominio "$DOMINIO_PORTAL" || fallar "dominio del portal no válido: $DOMINIO_PORTAL"
  es_dominio "$DOMINIO_ADMIN" || fallar "dominio del panel no válido: $DOMINIO_ADMIN"
  [[ $DOMINIO_PORTAL != "$DOMINIO_ADMIN" ]] || fallar 'el portal y el panel necesitan direcciones distintas.'

  local redes_admin=""
  if [[ -n $PANEL_REDES ]]; then
    redes_admin="$PANEL_REDES"
    [[ " $redes_admin " == *" 127.0.0.1/8 "* ]] || redes_admin="$redes_admin 127.0.0.1/8"
  elif [[ $MODO == oficina && $PANEL_ABIERTO == no ]]; then
    redes_admin="$RED_LOCAL 127.0.0.1/8"
  fi

  local pg app nota_llaves dominio_portal_www=""
  if [[ $DOMINIO_PORTAL != www.* ]]; then
    local sin_puntos=${DOMINIO_PORTAL//./}
    if ((${#DOMINIO_PORTAL} - ${#sin_puntos} == 1)); then
      dominio_portal_www="www.$DOMINIO_PORTAL"
    fi
  fi
  pg=$(aleatorio_b64url 24)
  app=$(aleatorio_b64url 24)
  nota_llaves='sudo ruizos copiar-llaves'
  [[ $MODO == vps ]] && nota_llaves='descarga una copia segura por scp fuera del VPS'
  local anterior
  anterior=$(umask)
  umask 077
  cat >"$RUTA_ENV" <<EOF
# RuizOS en producción (modo: $MODO). Lo generó deploy/ubuntu/instalar.sh el $(date '+%Y-%m-%d').
# Contiene secretos: guarda una copia fuera del servidor ($nota_llaves).
# Sin LLAVES_CIFRADO y LLAVE_HMAC no se pueden leer los datos cifrados (CURP, RFC, documentos)
# ni restaurar los respaldos. Para editarlo: sudo ruizos editar-config
NODE_ENV=production
RUIZ_ENV_FILE=$ARCHIVO_ENV

# Base de datos (solo accesible dentro de Docker). Las apps usan el rol de mínimo privilegio ruiz_app.
POSTGRES_USER=ruiz
POSTGRES_DB=ruiz
POSTGRES_PASSWORD=$pg
APP_DB_PASSWORD=$app
DATABASE_URL_MIGRACIONES=postgres://ruiz:$pg@db:5432/ruiz
DATABASE_URL=postgres://ruiz_app:$app@db:5432/ruiz

# Direcciones públicas. Caddy obtiene los certificados HTTPS de Let's Encrypt en cuanto estos
# dominios apunten a la IP pública de la oficina y el router reenvíe los puertos 80 y 443.
ADMIN_URL=https://$DOMINIO_ADMIN
PORTAL_URL=https://$DOMINIO_PORTAL
ADMIN_DOMAIN=$DOMINIO_ADMIN
PORTAL_DOMAIN=$DOMINIO_PORTAL
# Redirección permanente de www. al portal cuando usas dominio raíz (vacío si usas subdominio).
PORTAL_WWW_DOMAIN=$dominio_portal_www
# Vacío: Caddy escucha en todas las interfaces de este servidor.
CADDY_ESCUCHA=
TRUST_CLOUDFLARE=false
# Redes desde las que se abre el panel interno (separadas por espacio). Vacío: desde cualquier red.
# Para personal fuera de la oficina con VPN (Tailscale), agrega 100.64.0.0/10.
ADMIN_REDES_PERMITIDAS=$redes_admin

# Llaves de esta instalación.
BETTER_AUTH_SECRET=$(aleatorio_b64url 32)
LLAVES_CIFRADO=v1:$(aleatorio_b64 32)
LLAVE_HMAC=$(aleatorio_b64 32)
CRON_SECRET=$(aleatorio_hex 32)
STORAGE_URL_SECRET=$(aleatorio_b64url 32)
BACKUP_EXPORT_PASSPHRASE=$(aleatorio_b64url 24)

# Documentos y respaldos (cifrados en reposo). Respaldo diario verificado y paquete cifrado
# .ruizbackup.enc a las 03:00 de la Ciudad de México (09:00 UTC); se conservan 14 días.
STORAGE_PROVIDER=local
STORAGE_LOCAL_DIR=.storage
BACKUP_DIR=.backups
STORAGE_ENCRYPT_AT_REST=true
STORAGE_HOST_DIR=./.produccion/storage
BACKUP_HOST_DIR=./.produccion/backups
BACKUP_AUTO_ENABLED=true
BACKUP_AUTO_EXPORT=true

# Pagos en línea con Quentli: PENDIENTE de la cuenta productiva de la empresa.
# Mientras tanto los cobros en línea no funcionan (dominio .invalid: no sale ninguna petición).
# Reemplaza las tres líneas con los datos de Quentli. El webhook de Quentli va a:
#   https://$DOMINIO_PORTAL/api/pasarela/quentli/webhook
QUENTLI_API_URL=https://quentli.invalid
QUENTLI_API_KEY=PENDIENTE-cuenta-productiva-de-Quentli
QUENTLI_WEBHOOK_SECRET=$(aleatorio_hex 24)

# Correo: PENDIENTE del servidor SMTP de la empresa. Mientras tanto los correos (invitaciones,
# recuperación de contraseña, alertas) solo quedan en el registro: sudo ruizos registros admin
# Para enviarlos de verdad, borra ALLOW_CONSOLE_EMAIL y completa SMTP_* (o RESEND_API_KEY).
ALLOW_CONSOLE_EMAIL=true
EMAIL_FROM=Ruiz Inmobiliaria <no-responder@$DOMINIO_PORTAL>
# SMTP_HOST=
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASS=
# SMTP_SECURE=false
# ALERTA_EMAIL=

# Privacidad.
AVISO_PRIVACIDAD_VERSION=JU-FO-001 REV 1
# RETENCION_MESES_INACTIVIDAD queda vacío hasta que lo confirme el área legal.

# MinIO no se usa (perfil minio apagado), pero docker-compose.prod.yml exige estas variables.
MINIO_ROOT_USER=ruiz-$(aleatorio_hex 6)
MINIO_ROOT_PASSWORD=$(aleatorio_b64url 24)
EOF
  umask "$anterior"
  chmod 600 "$RUTA_ENV"
  bien "Se creó $ARCHIVO_ENV con llaves únicas para este servidor."
}

preparar_red_local() {
  if [[ -z $RED_LOCAL ]]; then
    RED_LOCAL=$(detectar_red_local)
    [[ -n $RED_LOCAL ]] || fallar 'no pude detectar la red de la oficina; indícala con --red-local 192.168.1.0/24'
  fi
  es_cidr "$RED_LOCAL" || fallar "red local no válida: $RED_LOCAL (formato 192.168.1.0/24)"
  local partes=${RED_LOCAL%/*} prefijo=${RED_LOCAL#*/}
  RED_LOCAL="$(direccion_de_red "$partes" "$prefijo")/$prefijo"
}

if [[ $SOLO_CONFIGURACION == si ]]; then
  [[ -n $DOMINIO_PORTAL && -n $DOMINIO_ADMIN ]] || fallar '--solo-configuracion necesita --dominio-portal y --dominio-admin.'
  validar_panel_redes
  if [[ $MODO == oficina && $PANEL_ABIERTO == no && -z $PANEL_REDES ]]; then
    [[ -n $RED_LOCAL ]] || fallar '--solo-configuracion en modo oficina necesita --red-local (o usa --vps / --panel-abierto).'
    preparar_red_local
  fi
  [[ ! -e $RUTA_ENV ]] || fallar "ya existe $RUTA_ENV; no se sobrescribe."
  generar_configuracion
  exit 0
fi

# --- 0. Revisiones -------------------------------------------------------------------

printf '\nRuizOS: instalación en servidor Linux (modo: %s)\nCarpeta: %s\n' "$MODO" "$RAIZ"
[[ $(id -u) -eq 0 ]] || fallar "ejecuta con sudo: sudo bash deploy/ubuntu/instalar.sh$([[ $MODO == vps ]] && echo ' --vps')"
[[ -f $RAIZ/docker-compose.prod.yml && -d $RAIZ/.git ]] ||
  fallar "$RAIZ no parece el repositorio de RuizOS (clónalo con git; ver docs/despliegue-vps.md o docs/servidor-ubuntu-cockpit.md)."
validar_panel_redes
# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
  ubuntu)
    if [[ ${VERSION_ID:-0} != 24.04 ]]; then
      aviso "probado para Ubuntu 24.04 LTS; detecté $VERSION_ID. Se continúa."
    fi
    ;;
  debian)
    if [[ $MODO == oficina ]]; then
      aviso "modo oficina probado en Ubuntu 24.04 LTS; detecté Debian ${VERSION_ID:-}. Se continúa."
    fi
    ;;
  *)
    fallar "este instalador requiere Ubuntu 24.04 LTS o Debian 12 (detecté ${PRETTY_NAME:-otro sistema})."
    ;;
esac
case "$(uname -m)" in
  x86_64 | aarch64) ;;
  *) fallar "arquitectura no soportada ($(uname -m)); se requiere x86_64 o aarch64 (ARM64)." ;;
esac
if snap list docker >/dev/null 2>&1; then
  fallar 'Docker está instalado como snap y no puede usar esta carpeta. Quítalo con "sudo snap remove docker" y vuelve a correr el instalador.'
fi
libre_gb=$(($(df -B1 --output=avail "$RAIZ" | tail -n 1) / 1073741824))
((libre_gb >= 20)) || fallar "hay ${libre_gb} GB libres; se necesitan al menos 20 GB."
memoria_gb=$((($(awk '/MemTotal/ {print $2}' /proc/meminfo) + 524288) / 1048576))
min_ram=4
[[ $MODO == vps ]] && min_ram=2
((memoria_gb >= min_ram)) || fallar "el servidor tiene ${memoria_gb} GB de memoria; en modo $MODO se necesitan al menos ${min_ram} GB."
bien "${PRETTY_NAME:-Linux} ($(uname -m)), ${memoria_gb} GB de memoria, ${libre_gb} GB libres."

if [[ $MODO == oficina ]]; then
  preparar_red_local
  IP_LOCAL=$(ip_local)
  bien "Red de la oficina: $RED_LOCAL (este servidor: ${IP_LOCAL:-sin IP})"
else
  IP_PUBLICA=$(ip_publica)
  bien "Modo VPS: IP pública detectada ${IP_PUBLICA:-no detectada}"
fi

asegurar_swap_vps

# --- 1. Paquetes -----------------------------------------------------------------------

paso 'Paquetes del sistema'
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
paquetes_base=(ca-certificates curl git gnupg nano)
if [[ $MODO == oficina ]]; then
  paquetes_base+=(smartmontools exfatprogs)
fi
apt-get install -y -q --no-install-recommends "${paquetes_base[@]}"

if docker compose version >/dev/null 2>&1; then
  bien "Docker ya está instalado ($(docker --version))."
else
  bien 'Instalando Docker Engine desde el repositorio oficial de Docker.'
  for p in docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc; do
    if dpkg -s "$p" >/dev/null 2>&1; then apt-get remove -y -q "$p"; fi
  done
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "$(dpkg --print-architecture)" "$ID" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker >/dev/null

if [[ $MODO == oficina ]]; then
  # Sin cockpit-networkmanager: Ubuntu Server configura la red con netplan y NetworkManager estorbaría.
  apt-get install -y -q --no-install-recommends cockpit cockpit-storaged cockpit-packagekit
  systemctl enable --now cockpit.socket >/dev/null
  bien 'Docker y Cockpit listos.'
else
  bien 'Docker listo (sin Cockpit en modo VPS).'
fi

# --- 2. Seguridad --------------------------------------------------------------------------

if [[ $ENDURECER == si ]]; then
  paso 'Seguridad del servidor'
  if [[ $MODO == oficina ]]; then
    argumentos=(--aplicar --app-dir "$RAIZ" --red-local "$RED_LOCAL" --cockpit)
    usuario=${USUARIO_SSH:-${SUDO_USER:-}}
    llaves=""
    [[ -n $usuario ]] && llaves="$(getent passwd "$usuario" | cut -d: -f6)/.ssh/authorized_keys"
    if [[ -n $llaves && -s $llaves ]]; then
      argumentos+=(--usuario-ssh "$usuario")
    else
      argumentos+=(--permitir-clave-ssh)
    fi
    bash "$RAIZ/deploy/endurecer-servidor-linux.sh" "${argumentos[@]}"
  else
    puerto_ssh=$(detectar_puerto_ssh)
    usuario=${USUARIO_SSH:-${SUDO_USER:-}}
    [[ $usuario == root ]] && usuario=""
    llaves=""
    if [[ -n $usuario ]] && getent passwd "$usuario" >/dev/null 2>&1; then
      llaves="$(getent passwd "$usuario" | cut -d: -f6)/.ssh/authorized_keys"
    fi
    if [[ -n $llaves && -s $llaves ]]; then
      bien "Usuario SSH no-root verificado con llave ($usuario, puerto $puerto_ssh). Aplicando endurecimiento completo."
      bash "$RAIZ/deploy/endurecer-servidor-linux.sh" --aplicar --app-dir "$RAIZ" --ssh-port "$puerto_ssh" --usuario-ssh "$usuario"
    else
      PENDIENTE_SSH_LLAVE=si
      aviso "No se detectó usuario no-root con ~/.ssh/authorized_keys; se configura firewall UFW + fail2ban + chrony SIN desactivar tu acceso SSH actual (puerto $puerto_ssh) para evitar bloquearte."
      apt-get install -y -q --no-install-recommends ufw fail2ban chrony unattended-upgrades
      ufw default deny incoming
      ufw default allow outgoing
      ufw allow "${puerto_ssh}/tcp" comment "SSH administrativo"
      ufw allow 80/tcp comment "HTTP ACME / redireccion Caddy"
      ufw allow 443/tcp comment "HTTPS Caddy"
      ufw allow 443/udp comment "HTTP/3 QUIC Caddy"
      ufw --force enable >/dev/null
      systemctl enable --now chrony fail2ban unattended-upgrades >/dev/null
      bien "Firewall UFW (puertos ${puerto_ssh}, 80, 443), fail2ban, chrony y parches automáticos activos."
    fi
  fi
else
  aviso 'Se omitió la seguridad del servidor (--sin-endurecer): revisa tú el firewall y SSH.'
fi

# --- 3. Configuración -------------------------------------------------------------------------

paso "Configuración ($ARCHIVO_ENV)"
if [[ -f $RUTA_ENV ]]; then
  chmod 600 "$RUTA_ENV"
  bien "Ya existe $ARCHIVO_ENV; se usa tal cual (para cambiarlo: sudo ruizos editar-config)."
else
  generar_configuracion
fi
install -d -m 755 "$RAIZ/.produccion"
install -d -m 700 -o 1000 -g 1000 "$RAIZ/.produccion/storage" "$RAIZ/.produccion/backups"

# --- 4. Comando ruizos, servicio y componentes -------------------------------------------------

paso 'Comando ruizos y servicio del sistema'
{
  printf 'RUIZOS_DIR=%q\n' "$RAIZ"
  printf 'RUIZOS_MODO=%q\n' "$MODO"
} >/etc/default/ruizos
bash "$RAIZ/deploy/ubuntu/ruizos" _instalar-componentes
bien 'Listo: "sudo ruizos ayuda" muestra los comandos.'

# --- 5. Imágenes, administrador y arranque ------------------------------------------------------

if [[ $RECOMPILAR == si ]] || ! docker image inspect ruizos-app:local ruizos-migrator:local >/dev/null 2>&1; then
  ruizos compilar
fi
ruizos crear-admin

paso 'Arrancando RuizOS'
if systemctl is-active -q ruizos; then
  ruizos _servicio-arrancar
else
  systemctl enable --now ruizos
fi
ruizos esperar

# --- Listo -------------------------------------------------------------------------------------

DOMINIO_PORTAL=$(sed -n 's/^PORTAL_DOMAIN=//p' "$RUTA_ENV" | tail -n 1)
DOMINIO_ADMIN=$(sed -n 's/^ADMIN_DOMAIN=//p' "$RUTA_ENV" | tail -n 1)
paso 'Listo'
if [[ $MODO == vps ]]; then
  cat <<EOF
    Portal de clientes:  https://$DOMINIO_PORTAL
    Panel interno:       https://$DOMINIO_ADMIN
    IP pública del VPS:  ${IP_PUBLICA:-consulta ip a}

    Para activar HTTPS y abrirlo desde internet (una sola vez):
      1. En el DNS de tu dominio crea 2 registros A apuntando a ${IP_PUBLICA:-la IP de tu VPS} (SIN registros AAAA):
           - $DOMINIO_PORTAL  ->  ${IP_PUBLICA:-<IP-VPS>}
           - $DOMINIO_ADMIN   ->  ${IP_PUBLICA:-<IP-VPS>}
      2. Verifica propagación con:
           sudo ruizos dns
      3. Emite los certificados HTTPS y revisa salud:
           sudo ruizos reiniciar
           sudo ruizos estado

    Respaldos y llaves fuera del VPS (hazlo hoy):
      - Guarda una copia segura de $RUTA_ENV fuera del VPS (sin esas llaves no se descifran respaldos ni PII).
      - Genera tu primer respaldo con "sudo ruizos respaldar" y descárgalo periódicamente con
        deploy/sincronizar-respaldos-externos.sh (o scp). Ver guía: docs/despliegue-vps.md

    Pendiente para operar con clientes reales (sudo ruizos editar-config):
      - Correo SMTP real (borrar ALLOW_CONSOLE_EMAIL y llenar SMTP_* + ALERTA_EMAIL).
      - Credenciales productivas de Quentli (cuando se cierre P4 con sandbox).
      - Opcional: restringir ADMIN_REDES_PERMITIDAS a tu IP fija o VPN Tailscale (100.64.0.0/10).
EOF
  if [[ $PENDIENTE_SSH_LLAVE == si ]]; then
    cat <<EOF

    IMPORTANTE — Endurecimiento SSH pendiente:
      Crea un usuario no-root con llave SSH Ed25519 (ej. "deploy") y corre:
        sudo bash $RAIZ/deploy/endurecer-servidor-linux.sh --aplicar --app-dir $RAIZ --usuario-ssh deploy
EOF
  fi
else
  cat <<EOF
    Portal de clientes:  https://$DOMINIO_PORTAL
    Panel interno:       https://$DOMINIO_ADMIN
    Cockpit (servidor):  https://${IP_LOCAL:-IP-del-servidor}:9090  (usuario y contraseña de Ubuntu; solo
                         desde la red de la oficina. El aviso de certificado del navegador es normal.)

    Para que los clientes entren desde internet (una sola vez):
      1. Router: reserva la IP ${IP_LOCAL:-del servidor} para este equipo y reenvía los puertos
         80 y 443 (TCP, y 443 UDP) hacia ella.
      2. DNS del dominio: registros A de $DOMINIO_PORTAL y $DOMINIO_ADMIN hacia la IP
         pública de la oficina (sin registros AAAA).
      Al terminar los dos pasos corre "sudo ruizos reiniciar": Caddy pide los certificados HTTPS
      en ese momento (si no, espera a su siguiente reintento, que puede tardar horas). Revisa con:
         sudo ruizos estado

    Hazlo hoy:
      - Guarda las llaves fuera del servidor: USB con etiqueta RUIZLLAVES y sudo ruizos copiar-llaves
      - Respaldos: conecta un USB con etiqueta RUIZRESP (exFAT) y se copian solos.

    Pendiente para operar con clientes reales (sudo ruizos editar-config):
      - Pagos en línea: credenciales productivas de Quentli.
      - Correo: servidor SMTP de la empresa.
EOF
fi

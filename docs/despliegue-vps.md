# Despliegue rápido y seguro de RuizOS en un VPS (Ubuntu 24.04 LTS / Debian 12)

Guía directa para alojar **RuizOS** en un **VPS en la nube** (Hetzner, DigitalOcean, Vultr, Hostinger KVM, Linode, AWS Lightsail, etc.) con HTTPS automático, respaldos diarios cifrados y actualización en un comando (`sudo ruizos actualizar`).

> **Portabilidad garantizada:** corre exactamente el mismo stack (`docker-compose.prod.yml`) que el [servidor dedicado de oficina](./servidor-ubuntu-cockpit.md). Cuando decidas pasar del VPS a tu propia PC en la oficina, solo restauras un paquete `.ruizbackup.enc` y cambias los dos registros DNS `A` (~15 minutos, sin tocar código).

---

## 1. Requisitos del VPS

| Recurso | Recomendado | Mínimo soportado |
|---|---|---|
| Sistema operativo | **Ubuntu 24.04 LTS** | Ubuntu 24.04 LTS o Debian 12 (`x86_64` o `ARM64`) |
| CPU | 2 vCPU o más | 2 vCPU |
| Memoria RAM | **4 GB** | 2 GB *(el instalador `--vps` crea automáticamente un swap de 4 GB para que `docker build` no se quede sin memoria)* |
| Disco | **40 GB SSD** o más | 20 GB libres |
| Red | IPv4 pública fija con puertos `80` y `443` abiertos | Igual (revisa el firewall del panel del proveedor si tiene uno adicional) |

---

## 2. Preparar usuario no-root y llave SSH (recomendado antes de instalar)

Si tu VPS solo te dio acceso como `root`, conéctate una primera vez y crea el usuario `deploy` con tu llave SSH pública (si ya entras con un usuario no-root como `ubuntu` y llave SSH, salta al paso 3):

```bash
# Dentro del VPS como root:
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

> **Sin riesgo de quedarte fuera:** si omites este paso y corres `instalar.sh --vps` como `root`, el instalador activa el firewall UFW (`22`, `80`, `443`), `fail2ban` y `chrony`, **sin desactivar tu acceso SSH actual** hasta que tengas un usuario no-root con llave.

Abre otra terminal y verifica que puedes entrar como `ssh deploy@<IP-DE-TU-VPS>` con `sudo -v`.

---

## 3. Descargar RuizOS en `/opt/ruizos`

Como el repositorio de GitHub es **privado**, crea primero un token de solo lectura en GitHub (*Settings → Developer settings → Personal access tokens → Fine-grained tokens*, seleccionando solo el repositorio `RuizOS` con permiso **Contents: Read-only**).

```bash
sudo mkdir -p /opt/ruizos
sudo chown "$USER": /opt/ruizos
git clone https://github.com/Pandepoder/RuizOS.git /opt/ruizos
# Opcional para que "sudo ruizos actualizar" no vuelva a pedir token:
git -C /opt/ruizos config credential.helper store
```

---

## 4. Instalar en un solo comando (`--vps`)

```bash
cd /opt/ruizos
sudo bash deploy/ubuntu/instalar.sh --vps
```

*(También puedes pasarlo sin preguntas interactivas, por ejemplo:)*

```bash
sudo bash deploy/ubuntu/instalar.sh --vps \
  --dominio-portal clientes.ruizinmobiliaria.com \
  --dominio-admin admin.ruizinmobiliaria.com
```

Si quieres restringir el panel interno `/admin` solo a tu IP fija de oficina o a tu VPN **Tailscale** desde el primer minuto, añade:

```bash
--panel-redes "100.64.0.0/10"
```

### Qué hace automáticamente `instalar.sh --vps`
1. Comprueba sistema operativo, arquitectura (`x86_64`/`aarch64`), disco y RAM; si el VPS tiene menos de 6 GB de RAM crea `/swapfile` de 4 GB automáticamente.
2. Instala Docker Engine (repositorio oficial, sin Cockpit ni paquetes USB de oficina).
3. Configura firewall UFW (puerto SSH detectado + `80/tcp`, `443/tcp`, `443/udp`), `fail2ban`, reloj UTC (`chrony`) y parches automáticos (`unattended-upgrades`), aplicando endurecimiento completo SSH (`01-ruiz-hardening.conf` + `sshd -T`) cuando existe un usuario no-root con llave autorizada.
4. Genera `/opt/ruizos/.env.produccion` (`chmod 600`) con llaves criptográficas únicas, rol mínimo `ruiz_app` (`APP_DB_PASSWORD`) y exportación cifrada nocturna activa (`BACKUP_AUTO_EXPORT=true`).
5. Compila las imágenes productivas, aplica migraciones Drizzle, pide los datos del primer administrador (la contraseña no se guarda en disco), instala el comando `ruizos` y deja el servicio `systemd` `ruizos` arrancado.

---

## 5. Apuntar DNS y encender HTTPS

1. En el panel DNS de tu dominio, crea **2 registros `A`** apuntando a la **IPv4 pública de tu VPS** (la muestra el instalador):
   - `clientes.tudominio.com` → `<IPv4-DEL-VPS>`
   - `admin.tudominio.com` → `<IPv4-DEL-VPS>`
   - **No** crees registros `AAAA` (IPv6) para estos subdominios.
2. Comprueba desde el VPS que ambos dominios ya resuelven a la IP correcta:
   ```bash
   sudo ruizos dns
   ```
3. Cuando los dos aparezcan en `[OK]`, pide los certificados HTTPS a Let's Encrypt y revisa el estado:
   ```bash
   sudo ruizos reiniciar
   sudo ruizos estado
   ```
4. Genera tu primer respaldo verificado y corre el pre-vuelo de producción:
   ```bash
   sudo ruizos respaldar
   sudo ruizos verificar
   ```

---

## 6. Respaldo de llaves y copias fuera del VPS (hazlo el primer día)

1. **Copia de llaves (`.env.produccion`) fuera del VPS — Obligatorio:**  
   Sin `LLAVES_CIFRADO`, `LLAVE_HMAC` y `BACKUP_EXPORT_PASSPHRASE` no se pueden descifrar respaldos ni datos sensibles. Desde tu PC de oficina guarda una copia en un medio cifrado / gestor de secretos:
   ```bash
   # En el VPS (copia temporal legible por tu usuario para descargar y borrar enseguida):
   sudo install -m 600 -o "$USER" /opt/ruizos/.env.produccion /tmp/ruizos-llaves.env
   ```
   ```powershell
   # Desde tu PC Windows (PowerShell):
   scp deploy@<IP-VPS>:/tmp/ruizos-llaves.env .\ruizos-llaves.env
   ```
   ```bash
   # En el VPS (borrar la copia temporal inmediatamente):
   rm -f /tmp/ruizos-llaves.env
   ```
2. **Copia diaria de respaldos cifrados `.ruizbackup.enc` (política D9):**
   - Cada madrugada (03:00 CDMX / 09:00 UTC) el VPS genera el paquete cifrado `.ruizbackup.enc` + `.sha256` en `/opt/ruizos/.produccion/backups`.
   - Para listarlos en el VPS: `sudo ruizos respaldos`.
   - Para jalarlos periódicamente a tu PC/NAS de oficina en modo *pull* anti-ransomware (sin dar acceso al VPS hacia tu oficina): usa [`deploy/sincronizar-respaldos-externos.sh`](../deploy/sincronizar-respaldos-externos.sh) o `scp`.

---

## 7. Operación diaria y actualizaciones durante pruebas

| Tarea | Comando en el VPS |
|---|---|
| Ver salud, HTTPS, respaldo y disco | `sudo ruizos estado` |
| Verificar DNS de portal y panel | `sudo ruizos dns` |
| Ver logs en vivo (correos en consola si aún no hay SMTP) | `sudo ruizos registros admin` |
| Actualizar el VPS tras cada avance subido a GitHub | `sudo ruizos actualizar` |
| Configurar correo SMTP, alertas, redes del panel o Quentli | `sudo ruizos editar-config` |
| Generar respaldo cifrado inmediato | `sudo ruizos respaldar` |
| Listar paquetes `.ruizbackup.enc` listos para descargar | `sudo ruizos respaldos` |
| Validar preparación de producción | `sudo ruizos verificar --estricto` |
| Restaurar desde un paquete cifrado | `sudo ruizos restaurar /ruta/respaldo-....ruizbackup.enc` |

> **Nota para etapa de pruebas reales internas:** mientras sigan abiertos los bloques de privacidad `P7` (`F-11`/`F-12`) y seguridad de cuentas `P3`, usa el VPS únicamente con **datos de prueba/ficticios** y sin cobros reales de Quentli (`P4`). Cuando vayamos cerrando cada bloque en GitHub, basta ejecutar `sudo ruizos actualizar` en el VPS para recibir mejoras y migraciones aditivas sin perder tu entorno de pruebas.

---

## 8. Migrar del VPS a tu PC dedicada en oficina (cuando decidas bajarlo)

1. En el VPS genera un respaldo final: `sudo ruizos respaldar`.
2. Descarga el último `respaldo-*.ruizbackup.enc` (+ `.sha256`) y ten a la mano tu copia de `.env.produccion`.
3. En la PC Ubuntu de la oficina instala RuizOS siguiendo [`docs/servidor-ubuntu-cockpit.md`](./servidor-ubuntu-cockpit.md), colocando tu `.env.produccion` en `/opt/ruizos/.env.produccion` antes de instalar (ajustando `ADMIN_REDES_PERMITIDAS` a tu red de oficina).
4. Restaura el respaldo: `sudo ruizos restaurar /ruta/respaldo-....ruizbackup.enc`.
5. Actualiza los 2 registros DNS `A` de la IP del VPS a la IP pública de tu oficina y corre `sudo ruizos reiniciar`.

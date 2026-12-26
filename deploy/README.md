# Publicar useCord

## Qué hace falta

- **Servidor** con Ubuntu 24.04 (o Debian), IP pública fija y [Docker](https://docs.docker.com/engine/install/ubuntu/). Para 50 a 100 personas: 8 núcleos, 32 GB y 1 Gbps.
- **Dos nombres de dominio** apuntando a esa IP (registros `A`): por ejemplo `chat.empresa.com` y `turn.empresa.com`. No uses un proxy tipo Cloudflare delante.
- Si el proveedor tiene su propio firewall, abre también ahí: TCP 80, 443 y 7881; UDP 443 y 50000-60000.

## Instalar

En el servidor, dentro de una copia del repositorio:

```bash
sudo deploy/firewall.sh
```

```bash
deploy/setup.sh chat.empresa.com turn.empresa.com
```

Edita `.env` y pon en `ALERT_WEBHOOK` la dirección de un webhook de Slack, Discord o Google Chat. Después:

```bash
docker compose -f compose.prod.yml up -d --build
```

```bash
docker compose -f compose.prod.yml logs app
```

El registro muestra la invitación de la cuenta administradora. Úsala **enseguida** en `https://chat.empresa.com` y activa la verificación en dos pasos.

## Comprobar después de instalar

1. `https://chat.empresa.com/api/health` responde `{"ok":true}`.
2. Dos personas en redes distintas (una con datos del teléfono) se ven y se oyen, y comparten pantalla.
3. Desde una red que solo permita el puerto 443 (o una VPN estricta), la llamada también funciona.
4. `docker compose -f compose.prod.yml logs livekit` no avisa de búferes UDP pequeños. Si avisa:

```bash
echo -e 'net.core.rmem_max=5000000\nnet.core.wmem_max=5000000' | sudo tee /etc/sysctl.d/90-usecord.conf && sudo sysctl --system
```

## Actualizar

Primero una copia: los cambios de base de datos no se pueden deshacer.

```bash
docker compose -f compose.prod.yml exec backup node ops/backup.ts
```

```bash
git pull && docker compose -f compose.prod.yml up -d --build
```

Se cortan las llamadas unos segundos: avisa antes.

## Copias de seguridad

El servicio `backup` hace una al arrancar y otra cada 24 horas, comprueba que se puede restaurar y guarda las últimas 14 (`BACKUP_KEEP`).

⚠️ **Están en el mismo disco que los datos.** Sácalas del servidor cada día. Primero a una carpeta, y de ahí a otra máquina (con `rsync`, `rclone`…):

```bash
docker compose -f compose.prod.yml cp backup:/app/backups/. ./copias
```

Llevan contraseñas cifradas, claves de dos pasos y todos los mensajes: guárdalas con acceso restringido. `.env` no va dentro; guárdalo aparte.

### Restaurar

```bash
docker compose -f compose.prod.yml stop app
```

```bash
docker compose -f compose.prod.yml run --rm --no-deps backup node ops/restore.ts
```

Sin nombre, lista las copias. Repite el comando añadiendo el nombre de una y vuelve a arrancar con `up -d app`. Lo que había no se borra: queda en una carpeta `.antes-…` dentro de los datos.

## Alertas

El servicio `monitor` avisa en `ALERT_WEBHOOK` si la aplicación o LiveKit no responden, si un certificado caduca en menos de 14 días, si el disco pasa del 80 % (`DISK_ALERT_PERCENT`), si salen más de 700 Mbps (`BANDWIDTH_ALERT_MBPS`) o si no hay copia en 26 horas. También avisa cuando se recupera.

- **Si se cae el servidor entero, este monitor cae con él.** Añade una revisión externa (UptimeRobot, Better Stack…) de `https://chat.empresa.com/api/health`.
- **Certificado de TURN:** Caddy lo renueva solo, pero LiveKit lo lee al arrancar. Si llega la alerta, ejecuta `docker compose -f compose.prod.yml restart livekit` fuera del horario de uso.

## Llevar datos que ya tienes

En el equipo donde están, con el repositorio actualizado, `node ops/backup.ts` crea una copia en `backups/`. Pásala al servidor y, con todo arrancado:

```bash
docker compose -f compose.prod.yml cp backups/NOMBRE.tar.gz backup:/app/backups/
```

```bash
docker compose -f compose.prod.yml run --rm --no-deps --user root backup chown -R node:node backups
```

Luego restaura como se explica arriba. **Reemplaza** lo que haya en el servidor.

## Cómo está montado

```
443 TCP ─► haproxy ─┬─ chat.empresa.com ─► Caddy ─┬─ /rtc ─► LiveKit (señalización)
                    │                             └─ resto ─► aplicación
                    └─ turn.empresa.com ─► LiveKit (TURN sobre TLS)
443 UDP ─────────────► LiveKit (TURN)
7881 TCP, 50000-60000 UDP ─► LiveKit (voz y video)
```

HAProxy está porque LiveKit siempre anuncia TURN sobre TLS en el 443.

## Probar esta configuración sin servidor

`npm run test:deploy` levanta estos mismos servicios en Docker con certificados locales, hace una llamada que pasa solo por TURN, restaura una copia y provoca una caída. Necesita Google Chrome y libres los puertos 443 y 8443.

No comprueba: certificados reales de Let's Encrypt, TURN sobre TLS desde un navegador, el firewall ni el uso por internet.

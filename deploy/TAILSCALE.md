# Probar con Tailscale

Para que unas pocas personas de confianza prueben useCord sin servidor ni dominio. Tu computadora (Mac, Windows o Linux) hace de servidor: tiene que quedar encendida y sin suspenderse.

**Todavía no se ha probado con Tailscale de verdad.** Para uso real, ver [README.md](README.md).

## Preparar (una vez, quien aloja)

1. Instala [Tailscale](https://tailscale.com/download), Docker y Node 24, e inicia sesión en Tailscale.
2. En [la consola de Tailscale, pestaña DNS](https://login.tailscale.com/admin/dns), activa **MagicDNS** y **HTTPS Certificates**. El nombre de tu máquina y de tu red quedará en un registro público de certificados.
3. En la carpeta del proyecto: `npm ci` y `npm run setup`.
4. **Limita lo que verán los invitados** (ver abajo).

## Arrancar

```bash
npm run tailscale
```

Muestra el enlace (`https://tu-maquina.tu-red.ts.net`) y, la primera vez, la invitación de la cuenta administradora. Úsala enseguida y activa la verificación en dos pasos. Con `Ctrl+C` se detiene y deja de publicarse.

Los datos de esta prueba se guardan en `data-tailscale/`, aparte de los de desarrollo (`data/`). Para usar otra carpeta, define `DATA_DIR`.

Después, para volver a desarrollar en local, ejecuta `npm run livekit`.

## Invitar a alguien

1. En [Machines](https://login.tailscale.com/admin/machines), abre el menú de tu máquina → **Share** y envía la invitación por correo o enlace.
2. La persona instala Tailscale, entra con su propia cuenta, acepta la invitación y deja Tailscale encendido.
3. Le pasas el enlace completo (el nombre corto no funciona) y una invitación de useCord creada desde la web.

## Limitar lo que ven los invitados

Sin esto, quien reciba la máquina puede llegar a **cualquier** servicio que tengas escuchando en ella (bases de datos, otros proyectos), no solo a useCord.

En [Access controls](https://login.tailscale.com/admin/acls), sustituye la regla que permite todo por estas dos:

```json
"grants": [
  { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
  { "src": ["autogroup:shared"], "dst": ["*"], "ip": ["tcp:443", "tcp:8443", "tcp:7881", "udp:7882"] }
]
```

Si ya tenías reglas propias, revisa que ninguna otra incluya a los invitados (`"src": ["*"]` puede hacerlo): las reglas se suman.

## Si algo falla

| Problema | Revisa |
|---|---|
| La web no carga | Que la persona tenga Tailscale encendido y use el nombre completo |
| Carga, pero no hay voz ni video | Los puertos 7881 y 7882 en las reglas y en el firewall de tu computadora |
| Docker no puede usar la dirección `100.x` | Que Tailscale esté encendido antes de arrancar; anota el error completo |
| «Tailscale Serve ya usa el puerto» | `tailscale serve status`: hay otra cosa publicada |

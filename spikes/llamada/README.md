# Llamada mínima en Rust (R3)

Prueba desechable de [PLAN-RUST.md](../../PLAN-RUST.md). No es la app.

## Probar en Windows

Los comandos son para PowerShell. Compilada y medida en Windows 11 el 27 dic 2026.

### Una vez

1. Instala [Git](https://git-scm.com/download/win), [Node 24 o superior](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/) y Google Chrome.
2. Instala las [Build Tools de Visual Studio](https://visualstudio.microsoft.com/visual-cpp-build-tools/) con «Desarrollo para el escritorio con C++» (incluye el SDK de Windows).
3. Instala Rust con [rustup](https://rustup.rs), con la opción por defecto (MSVC).
4. Prepara el proyecto:

```powershell
git clone https://github.com/Nabil014/useCord.git
cd useCord
git switch feat/rust-etapa-a
npm ci
npm run setup
```

Conecta el equipo a la corriente, desactiva la suspensión y abre Docker Desktop.

### LiveKit sin Docker

En el PC probado, Docker Desktop falseaba la pantalla compartida: el reloj de WSL no iba igual que el de Windows. Para medir, para el contenedor (`docker compose stop livekit`) y usa los programas oficiales para Windows de [LiveKit](https://github.com/livekit/livekit/releases) (v1.14.1) y [`lk`](https://github.com/livekit/livekit-cli/releases) (3.0.2). Con permiso de micrófono, Chrome no usa UDP hacia `127.0.0.1`: anuncia la IP de una tarjeta de red interna, como la de WSL, y limita LiveKit a ella con `rtc.ips.includes`. Después indica dónde está `lk`:

```powershell
$env:LK_CLI = 'C:\ruta\lk.exe'
```

Otras opciones: `SIN_RED=1`, `CALENTAR=35`, `SOLO` y `PANTALLA=1` en `test/measure.ts`; `CAMARA=falsa` y `PANTALLA=1` en `medir.ts`. Están explicadas al principio de cada archivo.

### Medir la web (R1)

```powershell
npm run livekit
npm run build
node --env-file=.env test/measure.ts 3 30 | Tee-Object r1-windows.txt
```

Tarda unos 20 minutos y abre ventanas de Chrome: no las tapes ni uses el equipo.
La primera línea dice el procesador y la tarjeta gráfica. En las filas «compartiendo», lo que va entre corchetes es el codificador: `OpenH264` es el procesador; un nombre con `MediaFoundation` o `External` es la tarjeta gráfica.

### Probar la llamada en Rust (R3)

```powershell
cd spikes/llamada
cargo build --release
node --env-file=../../.env medir.ts 3 30 | Tee-Object r3-windows.txt
```

La primera compilación descarga WebRTC y tarda varios minutos. Si falla con «Failed to move extracted WebRTC into place», busca en `target/release/build/scratch` la carpeta `.win-x64-release.tmp`, mueve la `win-x64-release` que tiene dentro un nivel más arriba y vuelve a compilar. `medir.ts` enciende la cámara.

### A mano: pantalla, sonido y eco

Desde `spikes/llamada`, en dos ventanas de PowerShell, entra con dos personas a la misma sala (lo ideal: dos equipos, o auriculares en uno):

```powershell
$env:LIVEKIT_URL = 'ws://127.0.0.1:7880'
$env:LIVEKIT_TOKEN = node --env-file=../../.env token.ts ana   # en la otra ventana: beto
./target/release/llamada.exe
```

Comprueba: que se oye; que el control de volumen de la otra persona funciona; «Silenciar»; con altavoces, que no hay eco al subir el volumen; «Cámara»; y «Compartir pantalla» (comparte la primera pantalla), mirando en el Administrador de tareas cuánto procesador usa.

Dos copias en un equipo comparten micrófono y altavoz, así que ahí el eco no se puede juzgar, y la cámara solo se puede encender en una.

## Qué no se puede probar todavía

Codificar con la tarjeta gráfica (R4) no está programado: al compartir pantalla, esta prueba usa el procesador.

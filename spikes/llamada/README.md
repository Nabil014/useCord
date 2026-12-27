# Llamada mínima en Rust (R3)

Prueba desechable de [PLAN-RUST.md](../../PLAN-RUST.md). No es la app.

## Probar en Windows

Los comandos son para PowerShell. **Nunca se ha compilado ni ejecutado en Windows.**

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

La primera compilación descarga WebRTC y tarda varios minutos. `medir.ts` enciende la cámara.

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

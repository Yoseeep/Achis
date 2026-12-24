# ¡Achís!

Juego de cartas online para 2 a 6 personas, pensado para el móvil: hay que reunir cuatro órganos sanos mientras el resto te los infecta. Una persona crea la sala, pasa el código de cinco letras o el enlace, y se juega.

Sigue la mecánica de los juegos de virus y órganos que ya conoce mucha gente. El título, las ilustraciones, el diseño y la redacción son propios. No tiene relación con ninguna editorial.

Quien no haya jugado nunca puede hacer antes una partida de práctica desde el inicio: es opcional, dura un par de minutos y no necesita a nadie más.

## Arrancarlo

Hacen falta [Node.js](https://nodejs.org) 22.19 o superior y [pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm start
```

Se abre en `http://localhost:3000`. La consola muestra también la dirección para entrar desde los móviles de la misma wifi. `pnpm test` pasa las pruebas.

Para probarlo en solitario, abre dos pestañas: cada una es una persona distinta.

## Publicarlo en internet

Se publica en [Cloudflare Workers](https://developers.cloudflare.com/workers/), igual que Domino-Online:

1. Sube esta carpeta a un repositorio de GitHub.
2. En <https://dash.cloudflare.com>, abre **Workers & Pages** y crea una aplicación desde ese repositorio.
3. Deja el nombre `achis`, que tiene que coincidir con el de `wrangler.jsonc`.

También se puede publicar desde el ordenador con `pnpm run deploy`.

## Reglas

Gana quien reúna primero cuatro órganos distintos sin infectar. En cada turno se juega una carta o se descartan las que se quiera, y se roba hasta tener tres.

| Carta | Cuántas | Qué hace |
| --- | --- | --- |
| Órgano | 5 de cada color y 1 multicolor | Entra en tu cuerpo. No puedes tener dos iguales |
| Virus | 4 de cada color y 1 multicolor | Infecta un órgano libre, anula una medicina o extirpa un órgano ya infectado |
| Medicina | 4 de cada color y 4 multicolor | Cura, vacuna o, con la segunda, inmuniza |
| Contagio | 2 | Pasa tus virus a órganos libres de los demás del mismo color |
| Ladrón de órganos | 3 | Te quedas con un órgano ajeno que no tengas |
| Trasplante | 3 | Cambia un órgano por otro entre dos personas cualesquiera |
| Guante de látex | 1 | Los demás tiran su mano y pierden un turno |
| Error médico | 1 | Cambias tu cuerpo entero por el de otra persona |

Un órgano inmunizado solo cambia de manos con el error médico. Las cartas multicolor valen con cualquier color y les afecta cualquiera. Para curar un virus o anular una medicina cuenta el color de esa carta, no el del órgano. Cuando se acaba el mazo, se da la vuelta al descarte sin barajar.

El reparto del mazo está al principio de `public/engine.js`.

Si alguien pierde la conexión tiene 25 segundos para volver con sus mismas cartas; después el servidor juega por esa persona hasta que regrese. A quien sigue conectado no se le mete prisa: no hay límite de tiempo por turno.

## Dónde está cada cosa

| Archivo | Qué hace |
| --- | --- |
| `public/engine.js` | Reglas y mazo, sin red |
| `public/practice.js` | Partida de práctica guiada, sin servidor |
| `server/room.js` | Una sala: turnos, ausencias y lo que ve cada jugador |
| `server/worker.js` | Conexión con Cloudflare: entrada por código, guardado y avisos |
| `public/cards.js` | Dibujos y textos de las cartas |
| `public/sound.js` | Sonidos |
| `public/net.js` | Conexión y reconexión |
| `public/app.js` | Pantallas |

Las tipografías, Bagel Fat One y Hanken Grotesk, tienen licencia SIL Open Font License (`public/fonts/`).

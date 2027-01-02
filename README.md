# L2Chess

Aplicación de escritorio para Windows con la que estudiar ajedrez a partir de tus propias partidas: las analiza, explica por qué una jugada es buena o mala y convierte tus errores en ejercicios. Está en castellano y en inglés.

Es una versión modificada de [En Croissant](https://github.com/franciscoBSalgueiro/en-croissant) y conserva sus herramientas: tablero de análisis, motores, bases de partidas, repertorios y puzzles.

## Instalar

1. Descarga el archivo `.exe` de la [última versión](https://github.com/danielitorc4/L2Chess/releases/latest) y ábrelo. Si Windows avisa de que no reconoce la aplicación, pulsa «Más información» y «Ejecutar de todas formas»: el instalador no lleva un certificado de Microsoft.
2. En **Motores**, instala Stockfish. Sin él no se pueden analizar ni explicar jugadas.
3. En **Usuario**, conecta tu cuenta de Lichess o Chess.com. También puedes importar archivos PGN desde **Partidas**.

## Actualizar

La app busca versiones nuevas al abrirse y cada hora. Cuando hay una, aparece el botón **Actualizar** en la barra lateral: la descarga, la instala y reinicia la app. Guarda antes lo que tengas abierto en los tableros. Para mirarlo en el momento, usa **Ayuda > Buscar actualizaciones**.

## Qué puedes hacer

- **Entender una jugada.** En **Analizar**, elige una jugada y pulsa **Explicar**. Verás si es buena, por qué y qué era mejor, con las líneas en el tablero. La valoración es de Stockfish y los motivos salen de reglas comprobadas, sin IA. Si no encuentra un motivo claro, lo dice. El modo **Sencillo** deja lo esencial y el **Experto** añade el análisis en directo, las bases de datos y las anotaciones.
- **Revisar tus partidas.** **Partidas** trae las nuevas al abrir la app y las analiza en segundo plano. Puedes elegir cuáles, por fecha o por duración, y ver cuánto tardará. Cada una queda con sus momentos críticos, la clase de cada jugada y unas notas.
- **Practicar tus errores.** **Errores** te propone cada día ejercicios sacados de tus fallos graves o repetidos, y vuelve a preguntártelos unos días después. También muestra en qué fallas más, según la fase, la apertura, el ritmo y el reloj. Para ver tendencias hacen falta al menos 20 partidas analizadas.
- **Estudiar aperturas.** Los nombres de las aperturas salen en castellano, y puedes buscarlas por ese nombre en el campo FEN del tablero. Junto a Explicar, la vista **Apertura** enseña qué se juega en la posición, con qué resultado y qué opina el motor. Las estadísticas de Lichess piden iniciar sesión; sin ella se usa tu base de partidas. En las aperturas más jugadas verás también una ficha con la idea, los planes, las maniobras y las trampas, y en Explicar, la idea de cada jugada. Esos textos los ha redactado una IA; las jugadas están comprobadas con Stockfish y partidas de maestros.
- **Completar tu repertorio.** **Repertorio** deduce de tus partidas qué respondes en cada apertura y te enseña los huecos: posiciones frecuentes en las que no tienes una respuesta fija o sueles equivocarte. Para cada una propone hasta tres jugadas, y la que elijas entra en los ejercicios diarios de Errores. Con una sesión de Lichess ves también las respuestas que aún no te han jugado.
- **Elegir lecturas.** **Biblioteca** es un catálogo de libros de ajedrez con filtros y enlaces a tiendas y editoriales, donde puedes anotar por dónde vas. No incluye los libros.

Si en **Usuario** tienes cuentas de varios jugadores, cada jugador es un **perfil**. Se cambia ahí o arriba en la barra lateral, y con él cambian las partidas, los ejercicios, las tendencias y el nivel de las explicaciones. Los motores, las bases de datos, la Biblioteca y los ajustes son comunes.

En **Ajustes > Recursos** decides cuántos hilos del procesador y cuánta memoria usa el análisis.

Si una explicación o el texto de una apertura no te convence, pulsa **Marcar como dudosa** y, si quieres, escribe qué falla. Se envían la posición, la jugada, el texto y tu comentario, sin tu nombre ni tus cuentas. Los casos confirmados se corrigen en una versión posterior.

Las partidas, los análisis y las notas se guardan en tu equipo.

## Desarrollo

Requiere [Rust](https://rustup.rs), Node 24, [pnpm](https://pnpm.io/installation) y los [requisitos de Tauri](https://tauri.app/start/prerequisites/). En Windows, las herramientas de C++ de Visual Studio.

```bash
pnpm install
pnpm dev      # desarrollo
pnpm test     # pruebas de la interfaz
pnpm build    # ejecutable en src-tauri/target/release
```

La estructura, las reglas del código y la forma de incorporar mejoras de En Croissant están en [AGENTS.md](./AGENTS.md) y en las guías de [`.claude/rules`](./.claude/rules).

## Créditos y licencia

En Croissant es obra de Francisco Salgueiro y sus colaboradores, y su historial se conserva en este repositorio. Las modificaciones de L2Chess empiezan el 31 de diciembre de 2026.

[GPL-3.0](./LICENSE), igual que En Croissant. Hay dos excepciones, y algunas no permiten el uso comercial:

- Varios juegos de piezas tienen licencias propias. Las de los que también usa Lichess están en [su lista](https://github.com/lichess-org/lila/blob/master/COPYING.md).
- El modelo de reconocimiento de imágenes lleva las suyas en [`src-tauri/resources/vision`](./src-tauri/resources/vision).

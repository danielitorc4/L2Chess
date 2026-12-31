# Las 60 posiciones de la fase 0

`positions.json` tiene 30 jugadas tácticas, 20 tranquilas y 10 finales, con los hechos que una buena explicación debería encontrar. Sirve para medir el criterio del plan: **el 95 % de las afirmaciones son correctas**.

Los hechos esperados no salen del código de Explicar. `check.py` los comprueba con definiciones propias, sobre python-chess.

## Qué contiene cada posición

| Campo                       | Contenido                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| `fen`, `move`               | La consulta, como en `ExplainRequest`                                                       |
| `verdict.grade`             | Valoración con los umbrales del plan                                                        |
| `verdict.accepted`          | Valoraciones que se dan por buenas. Incluye la vecina si la caída está a menos de 3 puntos de un umbral, y `best` y `good` son intercambiables |
| `verdict.equivalentMoves`   | Jugadas a 3 puntos o menos de la mejor, entre las seis primeras del motor                   |
| `lines`                     | Línea 0, la jugada consultada; línea 1, la mejor, si es otra                                |
| `facts`                     | Hechos del contrato (`FactKind`). `essential` marca los que explican la jugada; el resto es contexto cierto |
| `reason`                    | La explicación de referencia, en una o dos frases                                           |
| `source`                    | Partida, fecha y jugada de la que procede                                                   |

Para comparar un hecho propio con uno esperado se usan `kind` y la línea. `ply` es orientativo: el motor puede llegar a la misma idea una jugada antes o después.

Que un hecho no esté en la lista no lo hace falso. La lista sirve para medir si falta lo importante; la corrección se decide con las reglas de abajo.

## Cuándo es correcta una afirmación

Una afirmación es la parte más pequeña de una frase que puede ser cierta o falsa por separado. «Pierdes una pieza porque el peón ataca al alfil y al caballo» son tres: se pierde una pieza, el peón ataca a ambos, y lo primero es consecuencia de lo segundo.

| Afirmación sobre            | Es correcta si                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| La calidad de la jugada     | Su valoración está en `verdict.accepted`                                                         |
| La mejor jugada             | Está en `equivalentMoves`. Decir que es la única exige que sea la única de esa lista              |
| Una jugada o variante       | Es legal y las respuestas citadas están a 3 puntos o menos de la mejor                            |
| Quién está mejor            | Igualdad, de 40 a 60 % de probabilidad de ganar; ventaja, hasta 75 %; ganado, más de 75 %         |
| Táctica, peones, rey, piezas | Cumple la definición de `check.py` en la posición de la que habla                                |
| Material                    | Coincide con las capturas y coronaciones de la línea, contadas cuando ya no quedan cambios pendientes |
| Un final de 7 piezas o menos | Coincide con las tablas. Mandan sobre el motor                                                   |
| Una causa                   | Sus dos partes son ciertas, y la consecuencia no ocurre igual en la línea de la mejor jugada      |
| La causa de una buena jugada | Sus dos partes son ciertas, y el hecho no se daba ya antes de jugarla                            |

- **Lo que no se puede comprobar cuenta como error.** «Mejora la coordinación», sin decir de qué piezas ni para qué, no está respaldado por ningún hecho, y el plan prefiere menos texto a texto inventado.
- No cuentan los consejos generales, como «antes de mover, mira los jaques», ni las frases de enlace.
- Una afirmación repetida en el mismo texto cuenta una vez.
- Una pieza en una casilla equivocada invalida la afirmación entera.

## Cómo se calcula el 95 %

    correctas / (correctas + incorrectas)

Se suman las afirmaciones de las 60 posiciones, por separado para cada redactor y cada idioma. Un redactor cumple si alcanza el 95 % en castellano y también en inglés.

El porcentaje se publica con el número de afirmaciones. Con unas 240 por combinación, el margen es de unos 3 puntos arriba o abajo: un 95 % justo no distingue a dos redactores parecidos.

Quien redacta no se evalúa a sí mismo. Las afirmaciones ligadas a un hecho se comprueban por código; el resto las revisa otra persona o modelo, sin saber qué redactor las escribió.

El 95 % se puede alcanzar diciendo muy poco. Por eso el informe añade tres datos, que no cambian el criterio del plan:

1. Posiciones en las que el texto recoge algún hecho `essential`.
2. Errores graves, uno por uno: veredicto invertido, mejor jugada que pierde o resultado de un final equivocado.
3. Resultados separados para tácticas, tranquilas y finales.

## De dónde salen

- **Partidas.** Campeonatos británicos y torneos de Hastings, de 1923 a 2016, con jugadores desde aficionados hasta grandes maestros. Proceden de la carpeta `Britbase` de [rozim/ChessData](https://github.com/rozim/ChessData), commit `aaadf90e`. `source.game` es el índice de la partida en el archivo, desde 0, y `source.ply` las medias jugadas previas. Dos finales son teóricos: Lucena y Philidor.
- **Aperturas.** Nombres y códigos ECO de [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings).
- **Evaluaciones.** Stockfish 19, con la curva de probabilidad de `contract.rs`.
- **Finales.** Tablas Syzygy: en local hasta 4 piezas; con 5 y 6, consultadas en Lichess. `source.tablebase` indica cuál.
- **Textos de `reason` y selección de hechos.** Los escribió Claude a partir de esos datos. No los ha revisado un jugador titulado.

## Comprobar los datos

    pip install chess
    python check.py --syzygy <carpeta> --engine <stockfish>

Sin opciones comprueba la legalidad, los hechos y las jugadas citadas en `reason`. `--syzygy` contrasta los finales de hasta 4 piezas. `--engine` repite las valoraciones y los mates, en cerca de un minuto. Los resultados de 5 y 6 piezas no se vuelven a consultar.

`cargo test -p coach` comprueba que el archivo sigue el contrato. `python -m unittest test_check` prueba las definiciones posicionales de `check.py`.

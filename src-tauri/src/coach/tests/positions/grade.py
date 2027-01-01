"""Contrasta los hechos de una ejecución de `phase0` con las definiciones de check.py.

    python grade.py <carpeta>/results.json [--facts]

Mide lo que se puede comprobar por código: hechos falsos, valoración y hechos
esenciales que faltan. Las frases de la IA las revisa además otra persona o
modelo, como pide el README. `--facts` cuenta todos los hechos calculados, no
solo los que cita el texto.
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import chess

from check import holds


def fact_holds(fact, start, lines):
    evidence = fact["evidence"]
    moves = [chess.Move.from_uci(m) for m in lines[evidence["line"]]["moves"][: evidence["ply"]]]
    try:
        return holds(fact["kind"], start, moves)
    except AssertionError as error:
        print(f"    {error}")
        return False
    except ValueError:
        return None  # check.py no define ese tipo de hecho


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("results", type=Path)
    parser.add_argument("--facts", action="store_true")
    args = parser.parse_args()
    suite = json.loads(Path(__file__).with_name("positions.json").read_text(encoding="utf-8"))
    expected = {p["id"]: p for p in suite["positions"]}
    totals = defaultdict(lambda: defaultdict(int))

    for run in json.loads(args.results.read_text(encoding="utf-8")):
        case, explanation = expected[run["position"]], run["explanation"]
        total = totals[run["writer"], explanation["request"]["language"], run["category"]]
        start = chess.Board(case["fen"])
        cited = {i for s in explanation["sentences"] for i in s["factIds"]}
        facts = [f for f in explanation["facts"] if args.facts or f["id"] in cited]
        name = f"{run['writer']} {explanation['request']['language']} {case['id']}"

        total["positions"] += 1
        total["empty"] += not explanation["sentences"]
        grade = explanation["verdict"]["grade"]
        if grade in case["verdict"]["accepted"]:
            total["verdicts"] += 1
        else:
            print(f"{name}: valoración {grade}, se acepta {case['verdict']['accepted']}")
        for fact in facts:
            result = fact_holds(fact, start, explanation["lines"])
            total["checked"] += result is not None
            total["unchecked"] += result is None
            if result is False:
                total["false"] += 1
                print(f"{name}: hecho falso {json.dumps(fact, ensure_ascii=False)}")
        found = {(f["kind"]["type"], f["evidence"]["line"]) for f in facts}
        essential = [(f["kind"]["type"], f["evidence"]["line"]) for f in case["facts"] if f["essential"]]
        total["essential"] += len(essential)
        total["covered"] += sum(e in found for e in essential)
        if any(e in found for e in essential):
            total["explained"] += 1
        else:
            print(f"{name}: sin hecho esencial; falta {essential}, hay {sorted(found)}")

    print("\n| Redactor | Idioma | Tipo | Valoración | Hechos falsos | Sin comprobar | Con algún esencial | Esenciales | Sin texto |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for (writer, language, category), t in sorted(totals.items()):
        n = t["positions"]
        print(
            f"| {writer} | {language} | {category} | {t['verdicts']}/{n} | {t['false']}/{t['checked']} | {t['unchecked']} "
            f"| {t['explained']}/{n} | {t['covered']}/{t['essential']} | {t['empty']}/{n} |"
        )


if __name__ == "__main__":
    main()

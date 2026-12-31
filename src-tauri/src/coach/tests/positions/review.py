"""Revisión a ciegas de los textos de `phase0` y porcentaje de aciertos.

    python review.py prepare <results.json> <carpeta>
    python review.py score <carpeta>

`prepare` escribe `texts.json`, sin decir qué redactor escribió cada texto, y
`key.json`, que quien revisa no debe abrir. Quien revisa deja en `review.json`,
por cada id, `{"correct": 3, "incorrect": ["qué afirmación falla y por qué"]}`,
con las reglas del README.
"""
import argparse
import json
import random
from collections import defaultdict
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def prepare(results, folder):
    # Los textos iguales sobre las mismas variantes se revisan una sola vez.
    authors = defaultdict(list)
    for run in read(results):
        explanation = run["explanation"]
        request = explanation["request"]
        text = " ".join(s["text"] for s in explanation["sentences"])
        if text:
            lines = [{"moves": l["moves"], "score": l["score"]} for l in explanation["lines"][:2]]
            shown = {"position": run["position"], "fen": request["fen"], "language": request["language"], "text": text, "lines": lines}
            authors[json.dumps(shown, ensure_ascii=False)].append([run["writer"], run["category"]])
    order = list(authors)
    random.shuffle(order)
    folder.mkdir(parents=True, exist_ok=True)
    write(folder / "texts.json", [{"id": f"t{i}", **json.loads(shown)} for i, shown in enumerate(order)])
    write(folder / "key.json", {f"t{i}": authors[shown] for i, shown in enumerate(order)})
    print(f"{len(order)} textos distintos")


def score(folder):
    texts, key, review = (read(folder / f"{name}.json") for name in ("texts", "key", "review"))
    missing = [t["id"] for t in texts if t["id"] not in review]
    if missing:
        raise SystemExit(f"Faltan {len(missing)} textos por revisar: {', '.join(missing[:10])}")
    totals = defaultdict(lambda: [0, 0])
    for text in texts:
        verdict = review[text["id"]]
        for writer, category in key[text["id"]]:
            for group in (category, "total"):
                total = totals[writer, text["language"], group]
                total[0] += verdict["correct"]
                total[1] += len(verdict["incorrect"])
        for error in verdict["incorrect"]:
            writers = ", ".join(sorted({w for w, _ in key[text["id"]]}))
            print(f"{text['position']} {text['language']} ({writers}): {error}")
    print("\n| Redactor | Idioma | Tipo | Correctas | Afirmaciones | Aciertos |\n| --- | --- | --- | --- | --- | --- |")
    for (writer, language, group), (right, wrong) in sorted(totals.items()):
        count = right + wrong
        percent = f"{100 * right / count:.1f} %" if count else "-"
        print(f"| {writer} | {language} | {group} | {right} | {count} | {percent} |")


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    first = commands.add_parser("prepare")
    first.add_argument("results", type=Path)
    first.add_argument("folder", type=Path)
    commands.add_parser("score").add_argument("folder", type=Path)
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.results, args.folder)
    else:
        score(args.folder)


if __name__ == "__main__":
    main()

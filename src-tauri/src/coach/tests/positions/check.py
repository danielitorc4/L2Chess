"""Comprueba positions.json sin usar el código de Explicar.

    pip install chess
    python check.py [--engine stockfish] [--syzygy carpeta]

Las definiciones de este archivo son las que usa el criterio del README.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

import chess
import chess.engine
import chess.syzygy

VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
SIDE = {True: "white", False: "black"}


def value_at(board, square):
    kind = board.piece_type_at(square)
    return VALUE[kind] if kind else 0


def with_turn(board, color):
    if board.turn == color:
        return board
    other = board.copy(stack=False)
    other.turn, other.ep_square = color, None
    return other


def exchange_gain(board, square, color):
    """Material que gana `color` si empieza a capturar en `square`, siempre con su pieza menos valiosa."""
    board = with_turn(board, color)
    captures = [m for m in board.legal_moves if m.to_square == square and board.piece_at(square)]
    if not captures:
        return 0
    move = min(captures, key=lambda m: (value_at(board, m.from_square), -(m.promotion or 0)))
    gain = value_at(board, square) + (VALUE[move.promotion] - 1 if move.promotion else 0)
    after = board.copy(stack=False)
    after.push(move)
    return gain if after.is_checkmate() else max(0, gain - exchange_gain(after, square, not color))


def is_target(board, attacker, square):
    """El rey, o una pieza que `attacker` captura ganando material."""
    if board.color_at(square) in (None, board.color_at(attacker)):
        return False
    if board.piece_type_at(square) == chess.KING:
        return square in board.attacks(attacker)
    board = with_turn(board, board.color_at(attacker))
    for move in board.legal_moves:
        if move.from_square == attacker and move.to_square == square:
            after = board.copy(stack=False)
            after.push(move)
            return value_at(board, square) - exchange_gain(after, square, not board.turn) > 0
    return False


def pawns_ahead(board, square, files):
    """Peones rivales por delante de `square` en las columnas a distancia `files`."""
    color, rank = board.color_at(square), chess.square_rank(square)
    return [
        p
        for p in board.pieces(chess.PAWN, not color)
        if abs(chess.square_file(p) - chess.square_file(square)) in files
        and (chess.square_rank(p) > rank if color else chess.square_rank(p) < rank)
    ]


def neighbours(board, square):
    return [
        p
        for p in board.pieces(chess.PAWN, board.color_at(square))
        if abs(chess.square_file(p) - chess.square_file(square)) == 1
    ]


def has_own_pawn(board, color, file):
    return any(chess.square_file(p) == file for p in board.pieces(chess.PAWN, color))


def mobility(board, square):
    """Casillas a las que la pieza puede ir sin perder material."""
    board = with_turn(board, board.color_at(square))
    count = 0
    for move in board.legal_moves:
        if move.from_square == square:
            after = board.copy(stack=False)
            after.push(move)
            count += value_at(board, move.to_square) >= exchange_gain(after, move.to_square, not board.turn)
    return count


def can_go(board, origin, square):
    """La pieza de `origin` puede ir a `square` sin perder material."""
    board = with_turn(board, board.color_at(origin))
    for move in board.legal_moves:
        if move.from_square == origin and move.to_square == square:
            after = board.copy(stack=False)
            after.push(move)
            return exchange_gain(after, square, after.turn) <= value_at(board, square)
    return False


def material_change(board, moves):
    taken = {True: [], False: []}
    board = board.copy(stack=False)
    for move in moves:
        if board.is_capture(move):
            kind = chess.PAWN if board.is_en_passant(move) else board.piece_type_at(move.to_square)
            taken[board.turn].append(chess.piece_name(kind))
        board.push(move)
    return taken


def is_endgame(board):
    """Cada bando tiene, sin contar rey y peones, como mucho 13 puntos."""
    return all(
        sum(VALUE[t] * len(board.pieces(t, c)) for t in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)) <= 13
        for c in chess.COLORS
    )


def centre_distance(square):
    return min(chess.square_distance(square, c) for c in (chess.D4, chess.E4, chess.D5, chess.E5))


def is_bad_bishop(board, square):
    """La mayoría de sus peones están en casillas de su color, y uno central de esos no puede avanzar."""
    color = board.color_at(square)
    shade = chess.BB_LIGHT_SQUARES if chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[square] else chess.BB_DARK_SQUARES
    pawns = board.pieces(chess.PAWN, color)
    same = [p for p in pawns if shade & chess.BB_SQUARES[p]]
    fixed = [p for p in same if chess.square_file(p) in (2, 3, 4, 5) and board.piece_at(p + (8 if color else -8))]
    return 2 * len(same) > len(pawns) and bool(fixed)


def captured_at(start, moves, square):
    """Media jugada en la que cae la pieza que estaba en `square`, o None si sigue en el tablero."""
    for ply, move in enumerate(moves):
        if move.from_square == square:
            square = move.to_square
        elif move.to_square == square:
            return ply
    return None


def holds(kind, start, moves):
    """¿Es cierto el hecho tras jugar `moves` desde `start`? None: lo comprueban el motor o las tablas."""
    before = start.copy()
    for move in moves[:-1]:
        before.push(move)
    board = before.copy()
    if moves:
        board.push(moves[-1])

    def piece(p):
        square = chess.parse_square(p["square"])
        found = board.piece_at(square)
        assert found, f"no hay pieza en {p['square']}"
        assert (SIDE[found.color], chess.piece_name(found.piece_type)) == (p["side"], p["role"]), p
        return square

    match kind["type"]:
        case "hangingPiece":
            square = piece(kind["piece"])
            enemy = not board.color_at(square)
            attackers = {piece(a) for a in kind["attackers"]}
            # Solo las que pueden capturar: ni clavadas ni un rey ante una pieza defendida.
            able = {m.from_square for m in with_turn(board, enemy).legal_moves if m.to_square == square}
            return attackers == able and exchange_gain(board, square, enemy) > 0
        case "fork":
            attacker = piece(kind["attacker"])
            targets = [piece(t) for t in kind["targets"]]
            return len(targets) > 1 and all(is_target(board, attacker, t) for t in targets)
        case "pin":
            attacker, pinned, behind = (piece(kind[k]) for k in ("attacker", "pinned", "behind"))
            without = board.copy(stack=False)
            without.remove_piece_at(pinned)
            return (
                board.color_at(attacker) != board.color_at(pinned) == board.color_at(behind)
                and pinned in chess.SquareSet(chess.between(attacker, behind))
                and pinned in board.attacks(attacker)
                and behind in without.attacks(attacker)
                and value_at(board, behind) > value_at(board, pinned)
            )
        case "skewer":
            attacker, target, behind = (piece(kind[k]) for k in ("attacker", "target", "behind"))
            without = board.copy(stack=False)
            without.remove_piece_at(target)
            return (
                board.color_at(attacker) != board.color_at(target) == board.color_at(behind)
                and target in chess.SquareSet(chess.between(attacker, behind))
                and target in board.attacks(attacker)
                and behind in without.attacks(attacker)
                and value_at(board, target) >= value_at(board, behind)
                and exchange_gain(without, behind, board.color_at(attacker)) > 0
            )
        case "promotion":
            last = moves[-1]
            return last.to_square == piece(kind["piece"]) and last.promotion == board.piece_type_at(last.to_square)
        case "castling":
            return before.is_castling(moves[-1]) and moves[-1].to_square == piece(kind["king"])
        case "discoveredAttack":
            moved, attacker, target = (piece(kind[k]) for k in ("moved", "attacker", "target"))
            return (
                moves[-1].to_square == moved
                and moves[-1].from_square in chess.SquareSet(chess.between(attacker, target))
                and target in board.attacks(attacker)
                and board.color_at(target) != board.color_at(attacker)
            )
        case "forcedMate":
            return board.is_checkmate() if kind["moves"] == 0 else None
        case "materialChange":
            taken = material_change(start, moves)
            return taken[True] == kind["capturedByWhite"] and taken[False] == kind["capturedByBlack"]
        case "tablebaseResult":
            return None
        case "isolatedPawn":
            return not neighbours(board, piece(kind["pawn"]))
        case "doubledPawns":
            return len({chess.square_file(piece(p)) for p in kind["pawns"]}) == 1 < len(kind["pawns"])
        case "backwardPawn":
            square = piece(kind["pawn"])
            color = board.color_at(square)
            step = 1 if color else -1
            beside = neighbours(board, square)
            stop = board.attackers(not color, square + 8 * step)
            return (
                bool(beside)
                and all((chess.square_rank(p) - chess.square_rank(square)) * step > 0 for p in beside)
                and any(board.piece_type_at(s) == chess.PAWN for s in stop)
            )
        case "passedPawn":
            return not pawns_ahead(board, piece(kind["pawn"]), (0, 1))
        case "pawnBreak":
            square, to = piece(kind["pawn"]), chess.parse_square(kind["to"])
            turned = with_turn(board, board.color_at(square))
            legal = chess.Move(square, to) in turned.legal_moves
            hit = chess.BB_PAWN_ATTACKS[board.color_at(square)][to]
            return legal and all(hit & chess.BB_SQUARES[piece(t)] for t in kind["targets"]) and bool(kind["targets"])
        case "openFileNearKing":
            king, file = piece(kind["king"]), "abcdefgh".index(kind["file"])
            return abs(chess.square_file(king) - file) <= 1 and not has_own_pawn(board, board.color_at(king), file)
        case "missingKingShield":
            king = piece(kind["king"])
            color, file = board.color_at(king), chess.square_file(king)
            home, step = (0, 1) if color else (7, -1)
            own = board.pieces(chess.PAWN, color)
            missing = {
                chess.square_name(chess.square(f, home + step))
                for f in range(max(0, file - 1), min(7, file + 1) + 1)
                if chess.square(f, home + step) not in own and chess.square(f, home + 2 * step) not in own
            }
            # En d y e el rey no se ha enrocado: la falta de escudo no describe nada.
            castled_side = chess.square_rank(king) == home and file not in (3, 4)
            return castled_side and bool(kind["squares"]) and set(kind["squares"]) <= missing
        case "kingUnderAttack":
            king = piece(kind["king"])
            ring = chess.SquareSet(chess.BB_KING_ATTACKS[king]) | chess.SquareSet([king])
            return all(board.attacks(piece(a)) & ring for a in kind["attackers"]) and bool(kind["attackers"])
        case "undeveloped":
            home = {chess.KNIGHT: "bg", chess.BISHOP: "cf"}
            return all(
                p["square"][0] in home[board.piece_type_at(piece(p))]
                and p["square"][1] == ("1" if p["side"] == "white" else "8")
                for p in kind["pieces"]
            )
        case "mobility":
            return mobility(board, piece(kind["piece"])) == kind["squares"]
        case "outpost":
            square = piece(kind["piece"])
            color, rank = board.color_at(square), chess.square_rank(square)
            supported = any(board.piece_type_at(s) == chess.PAWN for s in board.attackers(color, square))
            return supported and (rank >= 4 if color else rank <= 3) and not pawns_ahead(board, square, (1,))
        case "badBishop":
            bishop = piece(kind["bishop"])
            shade = chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[bishop]
            same = chess.BB_LIGHT_SQUARES if shade else chess.BB_DARK_SQUARES
            return all(same & chess.BB_SQUARES[piece(p)] for p in kind["pawns"])
        case "pieceOnOpenFile":
            file = chess.square_file(piece(kind["piece"]))
            return not any(has_own_pawn(board, c, file) for c in chess.COLORS)
        case "defense":
            # Alguna captura legal en `target` se puede contestar recapturando con `defender`.
            defender, target = piece(kind["defender"]), piece(kind["target"])
            if board.color_at(defender) != board.color_at(target):
                return False
            turned = with_turn(board, not board.color_at(target))
            # Un jaque solo aplaza el ataque: no deja la pieza sin amenaza.
            attacks = turned.pseudo_legal_moves if turned.is_check() else turned.legal_moves
            for move in [m for m in attacks if m.to_square == target]:
                after = turned.copy(stack=False)
                after.push(move)
                if any(m.from_square == defender and m.to_square == target for m in after.legal_moves):
                    return True
            return False
        case "pressure":
            attacker = piece(kind["attacker"])
            targets = {piece(t) for t in kind["targets"]}
            legal = {m.to_square for m in with_turn(board, board.color_at(attacker)).legal_moves if m.from_square == attacker}
            return bool(targets) and all(board.color_at(t) != board.color_at(attacker) for t in targets) and targets <= legal
        case "attackedDefender":
            attacker, target, defends = (piece(kind[k]) for k in ("attacker", "target", "defends"))
            color = board.color_at(attacker)
            without = board.copy(stack=False)
            without.remove_piece_at(target)
            return (
                board.color_at(target) != color
                and board.color_at(defends) != color
                and target in board.attacks(attacker)
                and defends in board.attacks(target)
                and exchange_gain(board, defends, color) == 0
                and exchange_gain(without, defends, color) > 0
            )
        case "castlingReady":
            king, rook = piece(kind["king"]), piece(kind["rook"])
            mine = with_turn(board, board.color_at(king))
            side = chess.Board.is_kingside_castling if rook > king else chess.Board.is_queenside_castling
            return any(m.from_square == king and side(mine, m) for m in mine.legal_moves)
        case "activeKing":
            king = piece(kind["king"])
            old = start.king(board.color_at(king))
            return is_endgame(board) and centre_distance(king) < centre_distance(old)
        case "weakSquare":
            square = chess.parse_square(kind["square"])
            controllers = [piece(c) for c in kind["controllers"]]
            if not controllers or len({board.color_at(c) for c in controllers}) > 1:
                return False
            color = board.color_at(controllers[0])
            file, rank = chess.square_file(square), chess.square_rank(square)
            behind = [
                p
                for p in board.pieces(chess.PAWN, not color)
                if abs(chess.square_file(p) - file) <= 1
                and (chess.square_rank(p) > rank if color else chess.square_rank(p) < rank)
            ]
            return (
                (rank >= 4 if color else rank <= 3)
                and any(chess.square_file(p) == file for p in behind)
                and all(chess.square_file(p) == file for p in behind)
                and all(square in board.attacks(c) for c in controllers)
            )
        case "spaceGain":
            pawn = piece(kind["pawn"])
            color, rank = board.color_at(pawn), chess.square_rank(pawn)
            squares = {chess.parse_square(s) for s in kind["squares"]}
            return (
                (rank >= 4 if color else rank <= 3)
                and exchange_gain(board, pawn, not color) == 0
                and bool(squares)
                and squares <= set(board.attacks(pawn))
            )
        case "badBishopTraded":
            given, taken = (chess.parse_square(kind[k]["square"]) for k in ("given", "taken"))
            for square, k in ((given, "given"), (taken, "taken")):
                found = start.piece_at(square)
                assert found and found.piece_type == chess.BISHOP and SIDE[found.color] == kind[k]["side"], kind[k]
            gone = [captured_at(start, moves, s) for s in (given, taken)]
            return (
                start.color_at(given) != start.color_at(taken)
                and None not in gone
                and abs(gone[0] - gone[1]) == 1
                and is_bad_bishop(start, given)
            )
        case "bishopPair":
            # Dos alfiles del mismo color no son una pareja.
            has = {SIDE[c]: len({bool(chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[s]) for s in board.pieces(chess.BISHOP, c)}) == 2 for c in chess.COLORS}
            return has.pop(kind["side"]) and not any(has.values())
        case "blockade":
            blocker, pawn = piece(kind["blocker"]), piece(kind["pawn"])
            color = board.color_at(pawn)
            beside = neighbours(board, pawn)
            step = 1 if color else -1
            behind = all((chess.square_rank(p) - chess.square_rank(pawn)) * step > 0 for p in beside)
            return (
                board.color_at(blocker) != color
                and blocker == pawn + 8 * step
                # Sin peones al lado o con todos por delante, ninguno puede apoyarlo.
                and (behind or not pawns_ahead(board, pawn, (0, 1)))
                and not pawns_ahead(board, blocker, (1,))
                and exchange_gain(board, blocker, color) == 0
            )
        case "maneuver":
            origin, to = (chess.parse_square(s) for s in (kind["piece"]["square"], kind["to"]))
            found = start.piece_at(origin)
            assert found and (SIDE[found.color], chess.piece_name(found.piece_type)) == (
                kind["piece"]["side"],
                kind["piece"]["role"],
            ), kind["piece"]
            path = [origin]
            for ply, move in enumerate(moves):
                if move.to_square == path[-1]:
                    return False
                if move.from_square == path[-1] and ply % 2 == 0:
                    path.append(move.to_square)
            targets = [piece(t) for t in kind["targets"]]
            return (
                moves[0].from_square == origin
                and len(path) > 2
                and path[-1] == to
                and exchange_gain(board, to, not found.color) == 0
                and bool(targets)
                and all(
                    board.color_at(t) != found.color and t in board.attacks(to) and t not in start.attacks(origin)
                    for t in targets
                )
            )
        case "restriction":
            restricted, square = piece(kind["piece"]), chess.parse_square(kind["square"])
            assert start.piece_at(restricted) == board.piece_at(restricted), kind["piece"]
            return can_go(start, restricted, square) and not can_go(board, restricted, square)
        case "minorityAttack":
            own, rivals = ([piece(p) for p in kind[k]] for k in ("own", "rivals"))
            color = board.color_at(own[0])
            flank = next(f for f in ((0, 1, 2), (5, 6, 7), range(8)) if all(chess.square_file(p) in f for p in own + rivals))
            count = [sum(chess.square_file(p) in flank for p in board.pieces(chess.PAWN, c)) for c in (color, not color)]
            advanced = {m.to_square for m in moves} & set(own)
            return (
                len(flank) == 3
                and all(board.color_at(p) == color for p in own)
                and all(board.color_at(p) != color for p in rivals)
                and count[0] < count[1]
                and any(p in board.attacks(a) for a in advanced for p in rivals)
            )
    raise ValueError(f"sin regla para {kind['type']}")


def grade_drop(drop):
    return "blunder" if drop >= 15 else "mistake" if drop >= 10 else "inaccuracy" if drop >= 5 else "good"


def win_chance(score):
    cp = 1000 * (1 if score["value"] > 0 else -1) if score["type"] == "mate" else max(-1000, min(1000, score["value"]))
    return 100 / (1 + 2.718281828459045 ** (-0.00368208 * cp))


CITED = re.compile(
    r"(?:(\d+)(\.{1,3}))?"
    r"((?:[KQRBN][a-h1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8]=[QRBN]|(?<=\.)[a-h][1-8])(?:=[QRBN])?[+#]?)"
)


def check_cited_moves(position, board, lines):
    """Cada jugada citada en `reason` es legal en alguna línea, o a continuación de otra ya citada."""
    known = [board.copy()]
    for line in lines:
        replay = board.copy()
        for move in line:
            replay.push(move)
            known.append(replay.copy())
    for number, dots, san in CITED.findall(position["reason"]):
        for candidate in known:
            if number and (candidate.fullmove_number, candidate.turn) != (int(number), dots == "."):
                continue
            try:
                move = candidate.parse_san(san)
            except ValueError:
                continue
            after = candidate.copy()
            after.push(move)
            known.append(after)
            break
        else:
            raise AssertionError(f"el motivo cita {number}{dots}{san}, que no es legal")


def check(position, tables):
    board = chess.Board(position["fen"])
    assert board.is_valid(), "posición no válida"
    move = chess.Move.from_uci(position["move"])
    assert board.san(move) == position["san"]
    lines = []
    for line in position["lines"]:
        replay, moves = board.copy(), [chess.Move.from_uci(m) for m in line["moves"]]
        for m in moves:
            assert m in replay.legal_moves, f"jugada ilegal {m}"
            replay.push(m)
        lines.append(moves)
    assert lines[0][0] == move and len({l[0] for l in lines}) == len(lines)

    verdict = position["verdict"]
    chances = [win_chance(l["score"]) for l in position["lines"]]
    grade = "best" if len(lines) == 1 else grade_drop(max(0, chances[1] - chances[0]))
    assert verdict["grade"] == grade and grade in verdict["accepted"]
    assert abs(verdict["winChancePlayed"] - chances[0]) < 0.1 and abs(verdict["winChanceBest"] - chances[-1]) < 0.1
    for san in verdict["equivalentMoves"]:
        board.parse_san(san)

    check_cited_moves(position, board, lines)
    assert any(f["essential"] for f in position["facts"]), "sin hecho esencial"
    for fact in position["facts"]:
        line, ply = fact["evidence"]["line"], fact["evidence"]["ply"]
        assert ply <= len(lines[line])
        result = holds(fact["kind"], board, lines[line][:ply])
        assert result is not False, f"hecho falso: {fact['kind']}"
        if tables and fact["kind"]["type"] == "tablebaseResult" and len(board.piece_map()) <= 4:
            replay = board.copy()
            for m in lines[line][:ply]:
                replay.push(m)
            wdl = tables.probe_wdl(replay)
            winner = None if abs(wdl) < 2 else SIDE[replay.turn if wdl > 0 else not replay.turn]
            assert winner == fact["kind"]["winner"], "no coincide con la tabla"


def recheck_with_engine(position, engine, nodes):
    """Repite el veredicto con el motor. Devuelve la valoración nueva y si es de las aceptadas."""
    board, move = chess.Board(position["fen"]), chess.Move.from_uci(position["move"])

    def chance(b, sign):
        score = engine.analyse(b, chess.engine.Limit(nodes=nodes), game=object())["score"].pov(sign)
        mate = score.mate()
        return win_chance({"type": "mate", "value": mate} if mate else {"type": "cp", "value": score.score()})

    best = chance(board, board.turn)
    after = board.copy()
    after.push(move)
    grade = grade_drop(max(0, best - chance(after, board.turn)))
    for fact in position["facts"]:
        if fact["kind"]["type"] == "forcedMate" and fact["kind"]["moves"]:
            replay = board.copy()
            for uci in position["lines"][fact["evidence"]["line"]]["moves"][: fact["evidence"]["ply"]]:
                replay.push_uci(uci)
            limit = chess.engine.Limit(nodes=20 * nodes, mate=fact["kind"]["moves"])
            score = engine.analyse(replay, limit)["score"].pov(fact["kind"]["winner"] == "white")
            assert score.is_mate() and 0 < score.mate() <= fact["kind"]["moves"], f"mate no confirmado: {score}"
    return grade, grade in position["verdict"]["accepted"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine")
    parser.add_argument("--nodes", type=int, default=1_000_000)
    parser.add_argument("--syzygy")
    args = parser.parse_args()
    positions = json.loads(Path(__file__).with_name("positions.json").read_text(encoding="utf-8"))["positions"]
    tables = chess.syzygy.open_tablebase(args.syzygy) if args.syzygy else None
    engine = chess.engine.SimpleEngine.popen_uci(args.engine) if args.engine else None
    failures = 0
    for position in positions:
        try:
            check(position, tables)
            if engine:
                grade, accepted = recheck_with_engine(position, engine, args.nodes)
                assert accepted, f"el motor dice {grade}; se acepta {position['verdict']['accepted']}"
        except (AssertionError, ValueError) as error:
            failures += 1
            print(f"{position['id']} {position['san']}: {error}")
    if engine:
        engine.quit()
    assert len({p["fen"] for p in positions}) == len(positions)
    assert Counter(p["category"] for p in positions) == {"tactic": 30, "quiet": 20, "endgame": 10}
    print(f"{len(positions) - failures} de {len(positions)} posiciones correctas")
    return failures > 0


if __name__ == "__main__":
    sys.exit(main())

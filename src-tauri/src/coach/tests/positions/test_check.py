"""Pruebas de las definiciones posicionales de check.py: python -m unittest test_check"""
import unittest

import chess

from check import holds

SIDE = {True: "white", False: "black"}


def at(board, square):
    piece = board.piece_at(chess.parse_square(square))
    return {"side": SIDE[piece.color], "role": chess.piece_name(piece.piece_type), "square": square}


class Definitions(unittest.TestCase):
    def check(self, expected, fen, kind, moves="", **fields):
        start = chess.Board(fen)
        end, line = start.copy(), []
        for san in moves.split():
            line.append(end.push_san(san))
        # En un cambio, y en el origen de una maniobra, las casillas son de la posición consultada.
        fact = {"type": kind}
        for name, value in fields.items():
            source = start if kind == "badBishopTraded" or (kind, name) == ("maneuver", "piece") else end
            raw = name in ("square", "squares", "side", "to")
            fact[name] = value if raw else [at(source, s) for s in value] if isinstance(value, list) else at(source, value)
        self.assertEqual(holds(fact, start, line), expected)

    def test_defense(self):
        fen = "4k3/8/2n5/4p3/8/5N2/8/4K3 w - - 0 1"
        self.check(True, fen, "defense", defender="c6", target="e5")
        self.check(False, "4k3/8/2n5/4p3/8/8/8/4K3 w - - 0 1", "defense", defender="c6", target="e5")  # sin ataque
        self.check(False, "4k3/8/2n5/1B2p3/8/5N2/8/4K3 w - - 0 1", "defense", defender="c6", target="e5")  # clavado
        # Las blancas están en jaque, pero el peón sigue atacado.
        self.check(True, "4k3/8/2n5/4p3/8/5N2/3p4/4K3 w - - 0 1", "defense", defender="c6", target="e5")

    def test_attacked_defender(self):
        fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
        ruy = dict(attacker="b5", target="c6", defends="e5")
        self.check(True, fen, "attackedDefender", "Bb5", **ruy)
        self.check(False, fen, "attackedDefender", "Bb5 Qe7", **ruy)  # el peón ya tiene otra defensa
        self.check(False, fen.replace("5N2", "8").replace("RNBQKB1R", "RNBQKBNR"), "attackedDefender", "Bb5", **ruy)

    def test_castling_ready(self):
        fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
        self.check(True, fen, "castlingReady", "Bb5", king="e1", rook="h1")
        self.check(False, fen, "castlingReady", "Nc3", king="e1", rook="h1")
        self.check(False, fen.replace("KQkq", "kq"), "castlingReady", "Bb5", king="e1", rook="h1")

    def test_pressure(self):
        fen = "4k3/3p4/4p3/8/8/8/4R3/4K3 w - - 0 1"
        self.check(True, fen, "pressure", attacker="e2", targets=["e6"])
        self.check(False, fen, "pressure", attacker="e2", targets=["e6", "d7"])

    def test_active_king(self):
        self.check(True, "8/5k2/8/8/8/8/5K2/8 w - - 0 1", "activeKing", "Ke3", king="e3")
        self.check(False, "8/5k2/8/8/8/8/5K2/8 w - - 0 1", "activeKing", "Kg3", king="g3")
        middlegame = "r2q1k2/8/8/8/8/8/5K2/R2Q3R w - - 0 1"
        self.check(False, middlegame, "activeKing", "Ke3", king="e3")

    def test_weak_square(self):
        self.check(True, "4k3/3p4/8/8/5N2/8/8/4K3 w - - 0 1", "weakSquare", square="d5", controllers=["f4"])
        # El peón de c7 todavía puede defender d5 con ...c6.
        self.check(False, "4k3/2pp4/8/8/5N2/8/8/4K3 w - - 0 1", "weakSquare", square="d5", controllers=["f4"])
        # El de c4 ya la ha pasado.
        self.check(True, "4k3/3p4/8/8/2p2N2/8/8/4K3 w - - 0 1", "weakSquare", square="d5", controllers=["f4"])
        self.check(False, "4k3/3p4/8/8/8/2N5/8/4K3 w - - 0 1", "weakSquare", square="e4", controllers=["c3"])

    def test_space_gain(self):
        self.check(True, "4k3/8/8/8/3PP3/8/8/4K3 w - - 0 1", "spaceGain", "d5", pawn="d5", squares=["c6", "e6"])
        self.check(False, "4k3/8/4p3/8/3P4/8/8/4K3 w - - 0 1", "spaceGain", "d5", pawn="d5", squares=["c6", "e6"])
        self.check(False, "4k3/8/8/8/8/3P4/8/4K3 w - - 0 1", "spaceGain", "d4", pawn="d4", squares=["c5", "e5"])

    def test_bad_bishop_traded(self):
        fen = "4k3/1p3p2/b3p3/3pP3/3P4/3B4/5P2/4K3 b - - 0 1"
        self.check(False, fen, "badBishopTraded", "Bb5", given="a6", taken="d3")
        self.check(True, "4k3/1p3p2/b3p3/3pP3/3P4/3B4/2P2P2/4K3 b - - 0 1", "badBishopTraded", "Bxd3 cxd3", given="a6", taken="d3")
        # El alfil blanco no es malo: sus peones están en casillas oscuras.
        self.check(False, "4k3/1p3p2/b3p3/3pP3/3P4/3B4/5P2/4K3 w - - 0 1", "badBishopTraded", "Bxa6 bxa6", given="d3", taken="a6")

    def test_bishop_pair(self):
        self.check(True, "4k3/8/8/8/8/8/8/2B1KB1n w - - 0 1", "bishopPair", side="white")
        self.check(False, "2b1kb2/8/8/8/8/8/8/2B1KB2 w - - 0 1", "bishopPair", side="white")
        self.check(False, "4k3/8/8/8/8/4B3/8/2B1K3 w - - 0 1", "bishopPair", side="white")

    def test_blockade(self):
        self.check(True, "4k3/8/8/3p4/3N4/8/8/4K3 w - - 0 1", "blockade", blocker="d4", pawn="d5")
        # El peón de c6 lo apoya y no es pasado ni aislado.
        self.check(False, "4k3/8/2p5/3p4/3N4/8/3P4/4K3 w - - 0 1", "blockade", blocker="d4", pawn="d5")
        # ...e5 echaría al caballo.
        self.check(False, "4k3/4p3/8/3p4/3N4/8/8/4K3 w - - 0 1", "blockade", blocker="d4", pawn="d5")

    def test_maneuver(self):
        fen = "4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1"
        self.check(True, fen, "maneuver", "Nd2 Ke7 Nc4", piece="f3", to="c4", targets=["d6"])
        self.check(False, fen, "maneuver", "Nd2 Kd7 Nc4 d5", piece="f3", to="c4", targets=["d5"])  # no lo ataca
        # Una sola jugada no es una maniobra.
        self.check(False, "4k3/8/3p4/8/8/8/3N4/4K3 w - - 0 1", "maneuver", "Nc4", piece="d2", to="c4", targets=["d6"])

    def test_restriction(self):
        fen = "4k3/8/8/5n2/8/8/2P5/4K3 w - - 0 1"
        self.check(True, fen, "restriction", "c3", piece="f5", square="d4")
        self.check(False, fen, "restriction", "c3", piece="f5", square="e3")
        self.check(False, "4k3/8/8/5n2/8/2P5/8/4K3 w - - 0 1", "restriction", "Kf1", piece="f5", square="d4")

    def test_minority_attack(self):
        fen = "4k3/pp6/2p5/3p4/1P1P4/P7/8/4K3 w - - 0 1"
        self.check(True, fen, "minorityAttack", "b5", own=["a3", "b5"], rivals=["a7", "b7", "c6"])
        self.check(False, "4k3/pp6/2p5/3p4/1P1P4/P1P5/8/4K3 w - - 0 1", "minorityAttack", "b5", own=["b5"], rivals=["c6"])
        self.check(False, fen, "minorityAttack", "a4", own=["a4", "b4"], rivals=["a7", "b7", "c6"])


if __name__ == "__main__":
    unittest.main()

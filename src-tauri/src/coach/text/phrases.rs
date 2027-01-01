//! Cada hecho dicho en una frase exacta. La usa la plantilla tal cual y la IA
//! como materia prima, así que ambos redactores parten de lo mismo.

use super::notation::{count, join, of, piece, sequence, to};
use shakmaty::Position;

use crate::{line::Line, Fact, FactKind, Language, Level, PieceAt, Role, Side};

/// Medias jugadas de una variante que se escriben en cada nivel.
pub fn shown_plies(level: Level) -> usize {
    match level {
        Level::Beginner => 4,
        Level::Intermediate => 8,
        Level::Advanced => 12,
    }
}

pub struct Phrases<'a> {
    pub lines: &'a [Line],
    pub mover: Side,
    pub language: Language,
    pub level: Level,
}

impl Phrases<'_> {
    /// Frase sin mayúscula inicial ni punto final. `known` son las jugadas de
    /// la línea que quien lee ya tiene delante y no hace falta repetir. `more`
    /// indica que la frase anterior ya hablaba de esa misma posición.
    pub fn fact(&self, fact: &Fact, known: usize, more: bool) -> String {
        let when = self.when(fact, known, more);
        let what = self.what(fact);
        if when.is_empty() {
            what
        } else {
            format!("{when}, {what}")
        }
    }

    /// Las jugadas que llevan a la posición del hecho.
    fn when(&self, fact: &Fact, known: usize, more: bool) -> String {
        let line = &self.lines[usize::from(fact.evidence.line)];
        let ply = usize::from(fact.evidence.ply);
        if ply == 0 {
            return match (self.language, more) {
                (_, false) => String::new(),
                (Language::Es, true) => "además".into(),
                (Language::En, true) => "also".into(),
            };
        }
        if known >= ply {
            return match (self.language, more) {
                (Language::Es, false) => "así".into(),
                (Language::En, false) => "with that".into(),
                (Language::Es, true) => "además".into(),
                (Language::En, true) => "also".into(),
            };
        }
        let shown = ply.min(known + shown_plies(self.level));
        let moves = sequence(line, known, shown, self.language);
        match (self.language, shown < ply) {
            (Language::Es, false) => format!("tras {moves}"),
            (Language::En, false) => format!("after {moves}"),
            (Language::Es, true) => format!("tras {moves} y las mejores jugadas de ambos"),
            (Language::En, true) => format!("after {moves} and best play from both sides"),
        }
    }

    fn what(&self, fact: &Fact) -> String {
        let es = self.language == Language::Es;
        let one = |p: &PieceAt| piece(p, self.mover, self.language);
        let many = |ps: &[PieceAt]| {
            let parts: Vec<String> = ps.iter().map(one).collect();
            join(&parts, self.language)
        };
        let to_many = |ps: &[PieceAt]| {
            let parts: Vec<String> = ps.iter().map(|p| to(&one(p))).collect();
            join(&parts, self.language)
        };
        let mine = fact.favors == self.mover;
        match &fact.kind {
            FactKind::HangingPiece { piece, attackers } => {
                let by = many(attackers);
                let several = attackers.len() > 1;
                if self.can_still_move_away(fact, piece) {
                    return match (es, several) {
                        (true, false) => format!("{by} amenaza capturar {}", to(&one(piece))),
                        (true, true) => format!("{by} amenazan capturar {}", to(&one(piece))),
                        (false, false) => format!("{by} threatens to win {}", one(piece)),
                        (false, true) => format!("{by} threaten to win {}", one(piece)),
                    };
                }
                match (es, several) {
                    (true, false) => {
                        format!("{by} puede capturar {} con ganancia", to(&one(piece)))
                    }
                    (true, true) => {
                        format!("{by} pueden capturar {} con ganancia", to(&one(piece)))
                    }
                    (false, _) => format!("{by} can win {}", one(piece)),
                }
            }
            FactKind::Fork { attacker, targets } => {
                if es {
                    format!("{} ataca a la vez {}", one(attacker), to_many(targets))
                } else {
                    format!("{} attacks {} at once", one(attacker), many(targets))
                }
            }
            FactKind::Pin {
                attacker,
                pinned,
                behind,
            } => {
                if es {
                    format!(
                        "{} clava {} contra {}",
                        one(attacker),
                        to(&one(pinned)),
                        one(behind)
                    )
                } else {
                    format!(
                        "{} pins {} against {}",
                        one(attacker),
                        one(pinned),
                        one(behind)
                    )
                }
            }
            FactKind::Skewer {
                attacker,
                target,
                behind,
            } => {
                if es {
                    format!(
                        "{} ataca {} y, si se aparta, cae {}",
                        one(attacker),
                        to(&one(target)),
                        one(behind)
                    )
                } else {
                    format!(
                        "{} attacks {}, and if it moves away {} falls",
                        one(attacker),
                        one(target),
                        one(behind)
                    )
                }
            }
            FactKind::DiscoveredAttack {
                moved,
                attacker,
                target,
            } => {
                // La pieza ya está en la casilla de llegada.
                if es {
                    format!(
                        "al moverse {}, {} ataca {} a la descubierta",
                        one(moved).replacen(" de ", " a ", 1),
                        one(attacker),
                        to(&one(target))
                    )
                } else {
                    format!(
                        "moving {} uncovers a discovered attack from {} on {}",
                        one(moved).replacen(" on ", " to ", 1),
                        one(attacker),
                        one(target)
                    )
                }
            }
            FactKind::ForcedMate { winner, moves } => self.mate(*winner, *moves),
            FactKind::MaterialChange {
                captured_by_white,
                captured_by_black,
            } => {
                let (own, theirs) = match self.mover {
                    Side::White => (captured_by_white, captured_by_black),
                    Side::Black => (captured_by_black, captured_by_white),
                };
                self.material(own, theirs, mine)
            }
            FactKind::Promotion { piece } => {
                let new = count(&[piece.role], self.language);
                let square = piece.square.as_str();
                match (es, mine) {
                    (true, true) => format!("coronas {new} en {square}"),
                    (true, false) => format!("el rival corona {new} en {square}"),
                    (false, true) => format!("you promote to {new} on {square}"),
                    (false, false) => format!("your opponent promotes to {new} on {square}"),
                }
            }
            FactKind::Castling { king } => match (es, king.side == self.mover) {
                (true, true) => "tu rey queda enrocado".into(),
                (true, false) => "el rey rival queda enrocado".into(),
                (false, true) => "your king is castled".into(),
                (false, false) => "your opponent's king is castled".into(),
            },
            FactKind::TablebaseResult { winner } => match (es, winner) {
                (true, None) => "el final es tablas con juego perfecto".into(),
                (false, None) => "the endgame is a draw with perfect play".into(),
                (true, Some(w)) if *w == self.mover => {
                    "tienes el final ganado con juego perfecto".into()
                }
                (false, Some(w)) if *w == self.mover => {
                    "you have a won endgame with perfect play".into()
                }
                (true, Some(_)) => "tienes el final perdido con juego perfecto".into(),
                (false, Some(_)) => "you have a lost endgame with perfect play".into(),
            },
            FactKind::IsolatedPawn { pawn } => {
                if es {
                    format!("{} queda aislado: ningún peón puede defenderlo", one(pawn))
                } else {
                    format!("{} is isolated: no pawn can defend it", one(pawn))
                }
            }
            FactKind::DoubledPawns { pawns } => {
                let squares: Vec<String> =
                    pawns.iter().map(|p| p.square.as_str().to_owned()).collect();
                let squares = join(&squares, self.language);
                match (es, pawns.first().is_some_and(|p| p.side == self.mover)) {
                    (true, true) => format!("tus peones de {squares} quedan doblados"),
                    (true, false) => format!("los peones rivales de {squares} quedan doblados"),
                    (false, true) => format!("your pawns on {squares} are doubled"),
                    (false, false) => format!("your opponent's pawns on {squares} are doubled"),
                }
            }
            FactKind::BackwardPawn { pawn } => {
                if es {
                    format!(
                        "{} queda retrasado y no puede avanzar sin peligro",
                        one(pawn)
                    )
                } else {
                    format!("{} is backward and cannot advance safely", one(pawn))
                }
            }
            FactKind::PassedPawn { pawn } => {
                if es {
                    format!("{} es un peón pasado", one(pawn))
                } else {
                    format!("{} is a passed pawn", one(pawn))
                }
            }
            FactKind::PawnBreak {
                pawn,
                to: square,
                targets,
            } => {
                let square = square.as_str();
                // La propia jugada es la ruptura.
                if fact.evidence.ply == 0 {
                    return match self.language {
                        Language::Es => format!("el avance a {square} ataca {}", to_many(targets)),
                        Language::En => {
                            format!("the advance to {square} attacks {}", many(targets))
                        }
                    };
                }
                if es {
                    format!(
                        "{} puede avanzar a {square} y atacar {}",
                        one(pawn),
                        to_many(targets)
                    )
                } else {
                    format!(
                        "{} can advance to {square} and attack {}",
                        one(pawn),
                        many(targets)
                    )
                }
            }
            FactKind::OpenFileNearKing { king, file } => {
                if es {
                    format!("la columna {file} está abierta junto {}", to(&one(king)))
                } else {
                    format!("the {file}-file is open next to {}", one(king))
                }
            }
            FactKind::MissingKingShield { king, .. } => {
                if es {
                    format!("faltan peones delante {}", of(&one(king)))
                } else {
                    format!("pawns are missing in front of {}", one(king))
                }
            }
            FactKind::KingUnderAttack { king, attackers } => {
                if es {
                    format!("{} apuntan a la zona {}", many(attackers), of(&one(king)))
                } else {
                    format!("{} aim at the area around {}", many(attackers), one(king))
                }
            }
            FactKind::Undeveloped { pieces } => {
                // En la posición de partida, la jugada saca una de ellas.
                if fact.evidence.ply == 0 {
                    let line = &self.lines[usize::from(fact.evidence.line)];
                    let from = line.moves[0].from();
                    let out = pieces
                        .iter()
                        .find(|p| Some(shakmaty::Square::from(&p.square)) == from)
                        .map(one)
                        .unwrap_or_default();
                    return if es {
                        format!("desarrollas {out}")
                    } else {
                        format!("you develop {out}")
                    };
                }
                let list = many(pieces);
                match (es, pieces.len() == 1) {
                    (true, true) => format!("sigue sin desarrollar {list}"),
                    (true, false) => format!("siguen sin desarrollar {list}"),
                    (false, true) => format!("{list} is still undeveloped"),
                    (false, false) => format!("{list} are still undeveloped"),
                }
            }
            FactKind::Mobility { piece, squares } => {
                if es {
                    format!("{} dispone de {squares} casillas seguras", one(piece))
                } else {
                    format!("{} has {squares} safe squares", one(piece))
                }
            }
            FactKind::Outpost { piece } => {
                if es {
                    format!("{} ocupa una casilla fuerte", one(piece))
                } else {
                    format!("{} sits on an outpost", one(piece))
                }
            }
            FactKind::BadBishop { bishop, .. } => {
                if es {
                    format!("{} está encerrado por sus propios peones", one(bishop))
                } else {
                    format!("{} is shut in by its own pawns", one(bishop))
                }
            }
            FactKind::Defense { defender, target } => {
                if es {
                    format!("{} defiende {}", one(defender), to(&one(target)))
                } else {
                    format!("{} defends {}", one(defender), one(target))
                }
            }
            FactKind::Pressure { attacker, targets } => {
                if es {
                    format!("{} presiona {}", one(attacker), to_many(targets))
                } else {
                    format!("{} puts pressure on {}", one(attacker), many(targets))
                }
            }
            FactKind::AttackedDefender {
                attacker,
                target,
                defends,
            } => {
                if es {
                    format!(
                        "{} ataca {}, que defiende {}",
                        one(attacker),
                        to(&one(target)),
                        to(&one(defends))
                    )
                } else {
                    format!(
                        "{} attacks {}, which defends {}",
                        one(attacker),
                        one(target),
                        one(defends)
                    )
                }
            }
            FactKind::CastlingReady { rook, .. } => {
                let short = rook.square.as_str().starts_with('h');
                match (es, short) {
                    (true, true) => "ya puedes hacer el enroque corto".into(),
                    (true, false) => "ya puedes hacer el enroque largo".into(),
                    (false, true) => "you can now castle kingside".into(),
                    (false, false) => "you can now castle queenside".into(),
                }
            }
            FactKind::ActiveKing { king } => {
                if es {
                    format!("{} se activa y se acerca al centro", one(king))
                } else {
                    format!("{} becomes active and heads for the center", one(king))
                }
            }
            FactKind::BadBishopTraded { given, taken } => {
                if es {
                    format!(
                        "{}, encerrado por sus peones, se cambia por {}",
                        one(given),
                        one(taken)
                    )
                } else {
                    format!(
                        "{}, shut in by its own pawns, is traded for {}",
                        one(given),
                        one(taken)
                    )
                }
            }
            FactKind::WeakSquare {
                square,
                controllers,
            } => {
                let square = square.as_str();
                let by = many(controllers);
                match (es, controllers.len() > 1) {
                    (true, false) => format!("{by} controla {square}, una casilla débil"),
                    (true, true) => format!("{by} controlan {square}, una casilla débil"),
                    (false, false) => format!("{by} controls {square}, a weak square"),
                    (false, true) => format!("{by} control {square}, a weak square"),
                }
            }
            FactKind::SpaceGain { pawn, squares } => {
                let squares: Vec<String> = squares.iter().map(|s| s.as_str().to_owned()).collect();
                let squares = join(&squares, self.language);
                if es {
                    format!("{} gana espacio y controla {squares}", one(pawn))
                } else {
                    format!("{} gains space and controls {squares}", one(pawn))
                }
            }
            FactKind::Blockade { blocker, pawn } => {
                if es {
                    format!(
                        "{} bloquea {} y ningún peón puede echarlo",
                        one(blocker),
                        to(&one(pawn))
                    )
                } else {
                    format!(
                        "{} blocks {} and no pawn can chase it away",
                        one(blocker),
                        one(pawn)
                    )
                }
            }
            FactKind::Maneuver {
                piece,
                to: square,
                targets,
            } => {
                let square = square.as_str();
                if es {
                    format!(
                        "{} llega a {square} y presiona {}",
                        one(piece),
                        to_many(targets)
                    )
                } else {
                    format!(
                        "{} reaches {square} and puts pressure on {}",
                        one(piece),
                        many(targets)
                    )
                }
            }
            FactKind::Restriction { piece, square } => {
                let square = square.as_str();
                let safely = match (es, piece.role) {
                    (_, Role::King) => "",
                    (true, _) => " sin perder material",
                    (false, _) => " without losing material",
                };
                if es {
                    format!("{} ya no puede ir a {square}{safely}", one(piece))
                } else {
                    format!("{} can no longer go to {square}{safely}", one(piece))
                }
            }
            FactKind::MinorityAttack { own, rivals } => {
                let (own, rivals) = (own.len(), rivals.len());
                match (es, mine) {
                    (true, true) => format!("lanzas un ataque de minoría: {own} peones contra {rivals} en ese flanco"),
                    (true, false) => format!("el rival lanza un ataque de minoría: {own} peones contra {rivals} en ese flanco"),
                    (false, true) => format!("you launch a minority attack: {own} pawns against {rivals} on that wing"),
                    (false, false) => format!("your opponent launches a minority attack: {own} pawns against {rivals} on that wing"),
                }
            }
            FactKind::BishopPair { side } => match (es, *side == self.mover) {
                (true, true) => "conservas la pareja de alfiles y el rival no".into(),
                (true, false) => "el rival conserva la pareja de alfiles y tú no".into(),
                (false, true) => "you keep the bishop pair and your opponent does not".into(),
                (false, false) => "your opponent keeps the bishop pair and you do not".into(),
            },
            FactKind::PieceOnOpenFile { piece } => {
                if es {
                    format!("{} ocupa una columna abierta", one(piece))
                } else {
                    format!("{} is on an open file", one(piece))
                }
            }
        }
    }

    /// Le toca mover al dueño de la pieza: es una amenaza, no una pérdida.
    fn can_still_move_away(&self, fact: &Fact, piece: &PieceAt) -> bool {
        let line = &self.lines[usize::from(fact.evidence.line)];
        let turn: Side = line.positions[usize::from(fact.evidence.ply)].turn().into();
        turn == piece.side
    }

    fn mate(&self, winner: Side, moves: u8) -> String {
        match (self.language, winner == self.mover, moves) {
            (Language::Es, true, 0) => "das jaque mate".into(),
            (Language::En, true, 0) => "it is checkmate".into(),
            // Lejos del mate, el motor da un número que aún puede bajar.
            (Language::Es, true, 6..) => "tienes mate forzado".into(),
            (Language::En, true, 6..) => "you have a forced mate".into(),
            (Language::Es, false, 6..) => "el rival tiene mate forzado".into(),
            (Language::En, false, 6..) => "your opponent has a forced mate".into(),
            (Language::Es, true, n) => format!("tienes mate forzado en {n}"),
            (Language::En, true, n) => format!("you have a forced mate in {n}"),
            (Language::Es, false, n) => format!("el rival tiene mate forzado en {n}"),
            (Language::En, false, n) => format!("your opponent has a forced mate in {n}"),
        }
    }

    /// Solo se cuenta el saldo: lo que se ha cambiado por igual se omite.
    fn material(&self, own: &[Role], theirs: &[Role], mine: bool) -> String {
        if let ([won], [lost]) = (own, theirs) {
            let value = |r: Role| crate::board::value(r.into());
            if value(*won) == value(*lost) {
                let won = count(&[*won], self.language);
                let lost = count(&[*lost], self.language);
                return match self.language {
                    Language::Es => format!("cambias {lost} por {won}"),
                    Language::En => format!("you trade {lost} for {won}"),
                };
            }
        }
        let (won, lost) = cancel(own, theirs);
        let (gain, price) = if mine { (won, lost) } else { (lost, won) };
        let gain = count(&gain, self.language);
        let price = count(&price, self.language);
        match (self.language, mine, price.is_empty()) {
            (Language::Es, true, true) => format!("ganas {gain}"),
            (Language::Es, true, false) => format!("ganas {gain} a cambio de {price}"),
            (Language::Es, false, true) => format!("pierdes {gain}"),
            (Language::Es, false, false) => format!("pierdes {gain} a cambio de {price}"),
            (Language::En, true, true) => format!("you win {gain}"),
            (Language::En, true, false) => format!("you win {gain} for {price}"),
            (Language::En, false, true) => format!("you lose {gain}"),
            (Language::En, false, false) => format!("you lose {gain} for {price}"),
        }
    }
}

/// Quita las piezas que cada bando ha capturado por igual. Alfil y caballo
/// cuentan como equivalentes.
pub fn cancel(own: &[Role], theirs: &[Role]) -> (Vec<Role>, Vec<Role>) {
    let (mut own, mut theirs) = (own.to_vec(), theirs.to_vec());
    let minor = |r: Role| matches!(r, Role::Bishop | Role::Knight);
    let rules: [&dyn Fn(Role, Role) -> bool; 2] = [&|a, b| a == b, &|a, b| minor(a) && minor(b)];
    for equivalent in rules {
        let mut i = 0;
        while i < own.len() {
            match theirs.iter().position(|t| equivalent(own[i], *t)) {
                Some(j) => {
                    own.remove(i);
                    theirs.remove(j);
                }
                None => i += 1,
            }
        }
    }
    (own, theirs)
}

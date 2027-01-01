import type { Language, Level } from "../contract";

/**
 * Catálogo de la Biblioteca: solo referencias, nunca contenido.
 *
 * Caben libros agotados y autores sin título, pero no de memoria: cada edición
 * lleva en `source` la página de la editorial o librería europea donde se ha
 * comprobado. El `id` no se cambia nunca: es lo que enlaza con las notas del
 * usuario.
 */
export type Topic =
    | "fundamentals"
    | "tactics"
    | "calculation"
    | "attack"
    | "strategy"
    | "pawnStructures"
    | "middlegame"
    | "annotatedGames"
    | "endgame"
    | "rookEndgame"
    | "opening";

export type Opening =
    | "principles"
    | "encyclopedia"
    | "sicilian"
    | "spanish"
    | "italian"
    | "french"
    | "caroKann"
    | "pircModern"
    | "queensGambitDeclined"
    | "slav"
    | "london"
    | "colle"
    | "catalan"
    | "nimzoIndian"
    | "kingsIndian"
    | "grunfeld"
    | "dutch"
    | "english";

/**
 * `champion`, para campeones del mundo sin ficha en la FIDE; `elite`, para quien
 * jugó antes de que hubiera títulos.
 */
export type AuthorTitle = "GM" | "IM" | "FM" | "CM" | "WIM" | "champion" | "elite";

export type Author = {
    name: string;
    title: AuthorTitle | null;
    /** Dónde se ha comprobado el título. La FIDE retira la ficha de los fallecidos. */
    source?: string;
};

export type Edition = {
    language: Language;
    title: string;
    publisher: string;
    /** Nulo si la página donde se comprobó no lo dice. */
    year: number | null;
    isbn: string | null;
    source: string;
    /** Se puede leer entero y gratis en `source`. */
    free?: boolean;
};

export type Book = {
    id: string;
    authors: Author[];
    topics: Topic[];
    /** Valoración propia, no de las editoriales. */
    levels: Level[];
    opening?: Opening;
    editions: Edition[];
};

const fide = (
    name: string,
    title: Exclude<AuthorTitle, "champion" | "elite">,
    id: number,
): Author => ({
    name,
    title,
    source: `https://ratings.fide.com/profile/${id}`,
});

const aagaard = fide("Jacob Aagaard", "GM", 1401815);
const emms = fide("John Emms", "GM", 400254);
const gallagher = fide("Joe Gallagher", "GM", 1303422);
const mcDonald = fide("Neil McDonald", "GM", 400629);
const muller = fide("Karsten Müller", "GM", 4600347);
const nunn = fide("John Nunn", "GM", 400017);
const watson = fide("John Watson", "IM", 2000768);
const rozman = fide("Levy Rozman", "IM", 2039877);
const chandler = fide("Murray Chandler", "GM", 400050);
const illescas = fide("Miguel Illescas", "GM", 2200015);
const smith = fide("Axel Smith", "GM", 1707930);
const flores = fide("Mauricio Flores Ríos", "GM", 3408027);
const villa = fide("Jesús de la Villa", "GM", 2200040);
const yusupov = fide("Artur Yusupov", "GM", 4618777);
const polgar = fide("Judit Polgár", "GM", 700070);
const naroditsky = fide("Daniel Naroditsky", "GM", 2026961);
const toth = fide("András Tóth", "IM", 716405);
const marin = fide("Mihail Marin", "GM", 1200020);
const seirawan = fide("Yasser Seirawan", "GM", 2000032);
const kravtsiv = fide("Martyn Kravtsiv", "GM", 14113147);
const rowson = fide("Jonathan Rowson", "GM", 2400561);
const sterren = fide("Paul van der Sterren", "GM", 1000071);
const vigorito = fide("David Vigorito", "IM", 2007002);
const golubev = fide("Mikhail Golubev", "GM", 14100983);
const dvoretsky: Author = {
    name: "Mark Dvoretsky",
    title: "IM",
    source: "https://www.europechess.org/in-memoriam-mark-dvoretsky/",
};
const fischer: Author = { name: "Bobby Fischer", title: "champion" };
const gude: Author = { name: "Antonio Gude", title: null };
const silman: Author = {
    name: "Jeremy Silman",
    title: "IM",
    source: "https://new.uschess.org/sites/default/files/media/documents/23.10.03.pdf",
};

export const BOOKS: Book[] = [
    {
        id: "curso-completo-de-ajedrez",
        authors: [illescas],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Curso completo de ajedrez",
                publisher: "RBA",
                year: 2019,
                isbn: "9788491871330",
                source: "https://www.casadellibro.com/libro-curso-completo-de-ajedrez/9788491871330/9622250",
            },
        ],
    },
    {
        id: "chess-fundamentals",
        authors: [{ name: "José Raúl Capablanca", title: "champion" }],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Fundamentos del ajedrez",
                publisher: "Fundamentos",
                year: 2022,
                isbn: "9788424503390",
                source: "https://www.polifemo.com/libros/fundamentos-del-ajedrez/237681/",
            },
            {
                language: "en",
                title: "Chess Fundamentals",
                publisher: "Project Gutenberg",
                year: null,
                isbn: null,
                source: "https://gutenberg.org/ebooks/33870",
                free: true,
            },
        ],
    },
    {
        id: "understanding-chess-move-by-move",
        authors: [nunn],
        topics: ["annotatedGames", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Comprender el ajedrez jugada a jugada",
                publisher: "La Casa del Ajedrez",
                year: 2010,
                isbn: "9788492517268",
                source: "https://tiendaajedrezescacimat.es/125-comprender-ajedrez-jugada-a-jugada.html",
            },
            {
                language: "en",
                title: "Understanding Chess Move by Move",
                publisher: "Gambit",
                year: 2001,
                isbn: "9781901983418",
                source: "https://www.foyles.co.uk/book/understanding-chess-move-by-move/john-nunn/9781901983418",
            },
        ],
    },
    {
        id: "learn-chess-tactics",
        authors: [nunn],
        topics: ["tactics"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Aprenda tácticas de ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2010,
                isbn: "9788492517251",
                source: "https://www.casadellibro.com/libro-aprenda-tacticas-de-ajedrez-nueva-edicion/9788492517251/1808905",
            },
            {
                language: "en",
                title: "Learn Chess Tactics",
                publisher: "Gambit",
                year: 2004,
                isbn: "9781901983982",
                source: "https://blackwells.co.uk/bookshop/product/Learn-Chess-Tactics-by-John-Nunn/9781901983982",
            },
        ],
    },
    {
        id: "woodpecker-method",
        authors: [smith, fide("Hans Tikkanen", "GM", 1706446)],
        topics: ["tactics"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "El método del pájaro carpintero (táctica)",
                publisher: "La Casa del Ajedrez",
                year: null,
                isbn: "9788412835991",
                source: "https://chesscul.com/tienda/el-metodo-del-pajaro-carpintero-tactica/",
            },
            {
                language: "en",
                title: "The Woodpecker Method, 2nd Edition",
                publisher: "Quality Chess",
                year: null,
                isbn: "9781784832766",
                source: "https://blackwells.co.uk/bookshop/product/The-Woodpecker-Method-2nd-Edition-by-Axel-Smith/9781784832766",
            },
        ],
    },
    {
        id: "gm-preparation-calculation",
        authors: [aagaard],
        topics: ["calculation", "tactics"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Grandmaster Preparation: Calculation",
                publisher: "Quality Chess",
                year: 2020,
                isbn: "9781784831196",
                source: "https://www.newinchess.com/gm-preparation-calculation",
            },
        ],
    },
    {
        id: "attacking-manual-1",
        authors: [aagaard],
        topics: ["attack"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Attacking Manual 1, 2nd Edition",
                publisher: "Quality Chess",
                year: 2010,
                isbn: "9789197600408",
                source: "https://newinchess.com/attacking-manual-1-2nd-edition",
            },
        ],
    },
    {
        id: "my-system",
        authors: [{ name: "Aron Nimzowitsch", title: "elite" }],
        topics: ["strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Mi sistema",
                publisher: "La Casa del Ajedrez",
                year: 2009,
                isbn: "9788492517121",
                source: "https://chesscul.com/tienda/mi-sistema-aaron-nimzovich/",
            },
            {
                language: "en",
                title: "My System",
                publisher: "Quality Chess",
                year: 2007,
                isbn: "9781907982149",
                source: "https://www.iberlibro.com/9781907982149/System-Chess-Classics-Nimzowitsch-Aron-1907982140/plp",
            },
        ],
    },
    {
        id: "how-to-reassess-your-chess",
        authors: [silman],
        topics: ["strategy", "middlegame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "How to Reassess Your Chess, 4th Edition",
                publisher: "Siles Press",
                year: 2010,
                isbn: "9781890085131",
                source: "https://www.newinchess.com/how-to-reassess-your-chess-4th-edition",
            },
        ],
    },
    {
        id: "chess-structures",
        authors: [flores],
        topics: ["pawnStructures", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Estructuras en ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2026,
                isbn: "9791399021622",
                source: "https://tiendaajedrezescacimat.es/1720-estructuras-en-ajedrez-mauricio-flores-rios.html",
            },
            {
                language: "en",
                title: "Chess Structures: A Grandmaster Guide",
                publisher: "Quality Chess",
                year: 2015,
                isbn: "9781784830007",
                source: "https://www.newinchess.com/chess-structures-a-grandmaster-guide",
            },
        ],
    },
    {
        id: "zlotnik-middlegame-manual",
        authors: [fide("Boris Zlotnik", "IM", 4101413)],
        topics: ["middlegame", "pawnStructures"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "Manual de medio juego de Zlotnik",
                publisher: "Chessy",
                year: 2021,
                isbn: "9788412215779",
                source: "https://www.casadellibro.com/libro-manual-de-medio-juego-de-zlotnik/9788412215779/12382064",
            },
            {
                language: "en",
                title: "Zlotnik's Middlegame Manual",
                publisher: "New In Chess",
                year: 2020,
                isbn: "9789056919269",
                source: "https://www.newinchess.com/zlotnik-s-middlegame-manual-paperback",
            },
        ],
    },
    {
        id: "zurich-1953",
        authors: [
            { name: "David Bronstein", title: "GM", source: "https://www.fide.com/?p=25365" },
        ],
        topics: ["annotatedGames", "middlegame"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "El ajedrez de torneo (Zúrich 1953 – Candidatos)",
                publisher: "Fundamentos",
                year: 2019,
                isbn: "9788424503970",
                source: "https://www.casadellibro.com/libro-el-ajedrez-de-torneo-zurich-1953--candidatos/9788424503970/265078",
            },
            {
                language: "en",
                title: "Zurich International Chess Tournament, 1953",
                publisher: "Dover",
                year: null,
                isbn: "9780486238005",
                source: "https://blackwells.co.uk/bookshop/product/Zurich-International-Chess-Tournament-1953-by-David-Bronstein/9780486238005",
            },
        ],
    },
    {
        id: "silman-endgame-course",
        authors: [silman],
        topics: ["endgame"],
        levels: ["beginner", "intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "Silman's Complete Endgame Course",
                publisher: "Siles Press",
                year: 2007,
                isbn: "9781890085100",
                source: "https://www.newinchess.com/silman-s-complete-endgame-course",
            },
        ],
    },
    {
        id: "100-endgames",
        authors: [villa],
        topics: ["endgame", "rookEndgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Los 100 finales que hay que saber",
                publisher: "Chessy",
                year: 2018,
                isbn: "9788494817953",
                source: "https://chesscul.com/tienda/los-100-finales-que-hay-que-saber/",
            },
            {
                language: "en",
                title: "100 Endgames You Must Know",
                publisher: "New In Chess",
                year: 2023,
                isbn: "9789493257726",
                source: "https://www.newinchess.com/100-endgames-you-must-know-hardcover",
            },
        ],
    },
    {
        id: "understanding-rook-endgames",
        authors: [muller, { name: "Yakov Konoval", title: null }],
        topics: ["rookEndgame", "endgame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Understanding Rook Endgames",
                publisher: "Gambit",
                year: 2016,
                isbn: "9781910093818",
                source: "https://www.newinchess.com/understanding-rook-endgames",
            },
        ],
    },
    {
        id: "fundamental-chess-endings",
        authors: [muller, fide("Frank Lamprecht", "IM", 4612884)],
        topics: ["endgame", "rookEndgame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Fundamental Chess Endings",
                publisher: "Gambit",
                year: 2001,
                isbn: "9781901983531",
                source: "https://newinchess.com/fundamental-chess-endings",
            },
        ],
    },
    {
        id: "dvoretsky-endgame-manual",
        authors: [dvoretsky],
        topics: ["endgame", "rookEndgame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Dvoretsky's Endgame Manual, 6th Edition",
                publisher: "Russell Enterprises",
                year: 2025,
                isbn: "9781963885101",
                source: "https://www.newinchess.com/dvoretsky-s-endgame-manual-6th-edition",
            },
        ],
    },
    {
        id: "discovering-chess-openings",
        authors: [emms],
        topics: ["opening", "fundamentals"],
        levels: ["beginner"],
        opening: "principles",
        editions: [
            {
                language: "es",
                title: "Descubrir las aperturas",
                publisher: "Hispano Europea",
                year: 2012,
                isbn: "9788425520358",
                source: "https://www.casadellibro.com/libro-descubrir-las-aperturas/9788425520358/2035754",
            },
            {
                language: "en",
                title: "Discovering Chess Openings",
                publisher: "Everyman Chess",
                year: 2006,
                isbn: "9781857444193",
                source: "https://blackwells.co.uk/bookshop/product/Discovering-Chess-Openings-by-John-Emms/9781857444193",
            },
        ],
    },
    {
        id: "fundamental-chess-openings",
        authors: [sterren],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "encyclopedia",
        editions: [
            {
                language: "en",
                title: "FCO: Fundamental Chess Openings",
                publisher: "Gambit",
                year: 2009,
                isbn: "9781906454135",
                source: "https://www.newinchess.com/fco-fundamental-chess-openings",
            },
        ],
    },
    {
        id: "mastering-the-chess-openings-1",
        authors: [watson],
        topics: ["opening"],
        levels: ["intermediate", "advanced"],
        opening: "encyclopedia",
        editions: [
            {
                language: "en",
                title: "Mastering the Chess Openings, Volume 1",
                publisher: "Gambit",
                year: 2006,
                isbn: "9781904600602",
                source: "https://books-express.ro/mastering-the-chess-openings-volume-1/p/wdmg1,9781904600602",
            },
        ],
    },
    {
        id: "starting-out-sicilian",
        authors: [emms],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "sicilian",
        editions: [
            {
                language: "es",
                title: "Aprenda aperturas: La defensa siciliana",
                publisher: "La Casa del Ajedrez",
                year: 2010,
                isbn: "9788492517206",
                source: "https://www.casadellibro.com/libro-aprenda-aperturas-la-defensa-siciliana/9788492517206/1808906",
            },
            {
                language: "en",
                title: "Starting Out: The Sicilian, 2nd Edition",
                publisher: "Everyman Chess",
                year: 2009,
                isbn: "9781857445886",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-The-Sicilian-by-John-Emms/9781857445886",
            },
        ],
    },
    {
        id: "ruy-lopez-move-by-move",
        authors: [mcDonald],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "spanish",
        editions: [
            {
                language: "es",
                title: "Ajedrez jugada a jugada: La apertura española",
                publisher: "La Casa del Ajedrez",
                year: 2012,
                isbn: "9788492517381",
                source: "https://chesscul.com/tienda/ajedrez-jugada-a-jugada-la-apertura-espanola/",
            },
            {
                language: "en",
                title: "The Ruy Lopez: Move by Move",
                publisher: "Everyman Chess",
                year: 2011,
                isbn: "9781857446692",
                source: "https://blackwells.co.uk/bookshop/product/The-Ruy-Lopez-by-Neil-McDonald/9781857446692",
            },
        ],
    },
    {
        id: "slow-italian",
        authors: [muller, fide("Georgios Souleidis", "IM", 4206827)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "italian",
        editions: [
            {
                language: "en",
                title: "Winning with the Slow (but Venomous!) Italian",
                publisher: "New In Chess",
                year: 2016,
                isbn: "9789056916749",
                source: "https://blackwells.co.uk/bookshop/product/Winning-With-the-Slow-but-Venomous-Italian-by-Karsten-Muller/9789056916749",
            },
        ],
    },
    {
        id: "play-the-french",
        authors: [watson],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "french",
        editions: [
            {
                language: "en",
                title: "Play the French, 4th Edition",
                publisher: "Everyman Chess",
                year: 2012,
                isbn: "9781857446807",
                source: "https://www.casadellibro.com/libro-play-the-french-4th-edition/9781857446807/9834965",
            },
        ],
    },
    {
        id: "starting-out-caro-kann",
        authors: [gallagher],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "caroKann",
        editions: [
            {
                language: "en",
                title: "Starting Out: The Caro-Kann",
                publisher: "Everyman Chess",
                year: 2002,
                isbn: "9781857443035",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-The-Caro-Kann-by-Joe-Gallagher/9781857443035",
            },
        ],
    },
    {
        id: "caro-kann-move-by-move",
        authors: [fide("Cyrus Lakdawala", "IM", 2001756)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "caroKann",
        editions: [
            {
                language: "es",
                title: "Ajedrez jugada a jugada: La defensa Caro-Kann",
                publisher: "La Casa del Ajedrez",
                year: null,
                isbn: "9788492517442",
                source: "https://chesscul.com/tienda/ajedrez-jugada-a-jugada-la-defensa-caro-kann/",
            },
            {
                language: "en",
                title: "The Caro-Kann: Move by Move",
                publisher: "Everyman Chess",
                year: 2012,
                isbn: "9781857446876",
                source: "https://blackwells.co.uk/bookshop/product/Caro-Kann-by-Cyrus-Lakdawala/9781857446876",
            },
        ],
    },
    {
        id: "starting-out-pirc-modern",
        authors: [gallagher],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "pircModern",
        editions: [
            {
                language: "en",
                title: "Starting Out: The Pirc/Modern",
                publisher: "Everyman Chess",
                year: 2003,
                isbn: "9781857443363",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-The-Pirc-Modern-by-Joe-Gallagher/9781857443363",
            },
        ],
    },
    {
        id: "starting-out-queens-gambit-declined",
        authors: [mcDonald],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "queensGambitDeclined",
        editions: [
            {
                language: "en",
                title: "Starting Out: Queen's Gambit Declined",
                publisher: "Everyman Chess",
                year: 2006,
                isbn: "9781857444261",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-Queens-Gambit-Declined-by-Neil-McDonald/9781857444261",
            },
        ],
    },
    {
        id: "main-line-slav",
        authors: [vigorito],
        topics: ["opening"],
        levels: ["intermediate", "advanced"],
        opening: "slav",
        editions: [
            {
                language: "en",
                title: "Chess Explained: The Main-Line Slav",
                publisher: "Gambit",
                year: 2009,
                isbn: "9781906454050",
                source: "https://www.schachversand.de/the-main-line-slav.html",
            },
        ],
    },
    {
        id: "killer-colle-zukertort",
        authors: [fide("Richard Palliser", "IM", 407372)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "colle",
        editions: [
            {
                language: "en",
                title: "The Killer Colle-Zukertort System",
                publisher: "Chess & Bridge",
                year: 2025,
                isbn: "9781036934804",
                source: "https://www.newinchess.com/the-killer-colle-zukertort-system",
            },
        ],
    },
    {
        id: "nimzo-indian-move-by-move",
        authors: [emms],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "nimzoIndian",
        editions: [
            {
                language: "es",
                title: "Ajedrez jugada a jugada: La defensa Nimzoindia",
                publisher: "La Casa del Ajedrez",
                year: 2012,
                isbn: "9788492517367",
                source: "https://chesscul.com/tienda/ajedrez-jugada-a-jugada-la-defensa-nimzoindia/",
            },
            {
                language: "en",
                title: "The Nimzo-Indian: Move by Move",
                publisher: "Everyman Chess",
                year: 2011,
                isbn: "9781857446661",
                source: "https://www.casadellibro.com/libro-the-nimzo-indian-move-by-move/9781857446661/9834962",
            },
        ],
    },
    {
        id: "understanding-kings-indian",
        authors: [golubev],
        topics: ["opening"],
        levels: ["intermediate", "advanced"],
        opening: "kingsIndian",
        editions: [
            {
                language: "en",
                title: "Understanding the King's Indian",
                publisher: "Gambit",
                year: 2006,
                isbn: "9781904600312",
                source: "https://www.schachversand.de/understanding-the-king-s-indian.html",
            },
        ],
    },
    {
        id: "understanding-grunfeld",
        authors: [rowson],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "grunfeld",
        editions: [
            {
                language: "en",
                title: "Understanding the Grünfeld",
                publisher: "Gambit",
                year: 1999,
                isbn: "9781901983098",
                source: "https://www.schachversand.de/understanding-the-grunfeld.html",
            },
        ],
    },
    {
        id: "starting-out-dutch",
        authors: [mcDonald],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "dutch",
        editions: [
            {
                language: "en",
                title: "Starting Out: The Dutch Defence",
                publisher: "Everyman Chess",
                year: 2005,
                isbn: "9781857443776",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-The-Dutch-Defence-by-Neil-McDonald/9781857443776",
            },
        ],
    },
    {
        id: "gm-repertoire-english-1",
        authors: [marin],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "english",
        editions: [
            {
                language: "en",
                title: "Grandmaster Repertoire 3: The English Opening, Volume One",
                publisher: "Quality Chess",
                year: 2009,
                isbn: "9781906552046",
                source: "https://www.newinchess.com/grandmaster-repertoire-3-the-english-opening-vol-1",
            },
        ],
    },
    {
        id: "how-to-win-at-chess",
        authors: [rozman],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Cómo ganar al ajedrez",
                publisher: "Arpa",
                year: 2023,
                isbn: "9788419558329",
                source: "https://www.casadellibro.com/libro-como-ganar-al-ajedrez/9788419558329/13948740",
            },
            {
                language: "en",
                title: "How to Win at Chess",
                publisher: "Particular Books",
                year: 2023,
                isbn: "9780241676738",
                source: "https://blackwells.co.uk/bookshop/product/How-to-Win-at-Chess-by-Levy-Rozman/9780241676738",
            },
        ],
    },
    {
        id: "how-to-win-at-chess-next-level",
        authors: [rozman],
        topics: ["fundamentals", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Cómo ganar al ajedrez. Siguiente nivel",
                publisher: "Arpa",
                year: 2026,
                isbn: "9791388182334",
                source: "https://www.casadellibro.com/libro-como-ganar-al-ajedrez-siguiente-nivel/9791388182334/18504649",
            },
            {
                language: "en",
                title: "How to Win at Chess, Next Level",
                publisher: "Particular Books",
                year: 2026,
                isbn: "9780241835845",
                source: "https://blackwells.co.uk/bookshop/product/How-to-Win-at-Chess-Next-Level-by-Levy-Rozman/9780241835845",
            },
        ],
    },
    {
        id: "jaque-mate-ibarra",
        authors: [fide("José Carlos Ibarra", "GM", 2226332)],
        topics: ["fundamentals", "strategy"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Jaque mate: Las ocho estrategias definitivas para dominar el ajedrez",
                publisher: "Temas de Hoy",
                year: 2026,
                isbn: "9791387869182",
                source: "https://www.planetadelibros.com/libro-jaque-mate-las-ocho-estrategias-definitivas-para-dominar-el-ajedrez/429435",
            },
        ],
    },
    {
        id: "how-to-beat-your-dad",
        authors: [chandler],
        topics: ["tactics", "attack"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Cómo ganar a tu papá al ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2026,
                isbn: "9791399289206",
                source: "https://www.casadellibro.com/libro-como-ganar-a-tu-papa-al-ajedrez-reedicion-color/9791399289206/18775923",
            },
            {
                language: "en",
                title: "How to Beat Your Dad at Chess",
                publisher: "Gambit",
                year: 1999,
                isbn: "9781901983050",
                source: "https://blackwells.co.uk/bookshop/product/How-to-Beat-Your-Dad-at-Chess-by-Murray-Chandler/9781901983050",
            },
        ],
    },
    {
        id: "chess-tactics-for-kids",
        authors: [chandler],
        topics: ["tactics"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Tácticas de ajedrez para niños",
                publisher: "La Casa del Ajedrez",
                year: 2026,
                isbn: "9791399289213",
                source: "https://www.casadellibro.com/libro-tacticas-de-ajedrez-para-ninos-reedicion-color/9791399289213/18775924",
            },
            {
                language: "en",
                title: "Chess Tactics for Kids",
                publisher: "Gambit",
                year: 2003,
                isbn: "9781901983999",
                source: "https://blackwells.co.uk/bookshop/product/Chess-Tactics-for-Kids-by-Murray-Chandler/9781901983999",
            },
        ],
    },
    {
        id: "logical-chess",
        authors: [{ name: "Irving Chernev", title: null }],
        topics: ["annotatedGames", "fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Ajedrez lógico. Jugada a jugada",
                publisher: "Paidotribo",
                year: 2021,
                isbn: "9788499109527",
                source: "https://www.casadellibro.com/libro-ajedrez-logico-jugada-a-jugada-contenido-online/9788499109527/12397122",
            },
            {
                language: "en",
                title: "Logical Chess",
                publisher: "Batsford",
                year: null,
                isbn: "9780713484649",
                source: "https://blackwells.co.uk/bookshop/product/Logical-Chess-by-Irving-Chernev/9780713484649",
            },
        ],
    },
    {
        id: "escuela-de-ajedrez",
        authors: [gude],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Escuela de ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2018,
                isbn: "9788492517886",
                source: "https://www.casadellibro.com/libro-escuela-de-ajedrez/9788492517886/5995955",
            },
        ],
    },
    {
        id: "tratado-general-1",
        authors: [{ name: "Roberto Grau", title: null }],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Tratado general de ajedrez, vol. 1: Rudimentos",
                publisher: "La Casa del Ajedrez",
                year: 2006,
                isbn: "9788493478629",
                source: "https://www.casadellibro.com/libro-tratado-general-de-ajedrez-vol-i--rudimentos-2-edicion/9788493478629/1225941",
            },
        ],
    },
    {
        id: "bobby-fischer-teaches-chess",
        authors: [fischer],
        topics: ["tactics", "attack"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Bobby Fischer enseña ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2023,
                isbn: "9788412510096",
                source: "https://www.casadellibro.com/libro-bobby-fischer-ensena-ajedrez/9788412510096/13500788",
            },
        ],
    },
    {
        id: "500-problemas-de-ajedrez",
        authors: [illescas],
        topics: ["tactics"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "es",
                title: "500 problemas de ajedrez",
                publisher: "RBA",
                year: 2025,
                isbn: "9788411326438",
                source: "https://www.casadellibro.com/libro-500-problemas-de-ajedrez/9788411326438/4663505",
            },
        ],
    },
    {
        id: "entrena-la-tactica",
        authors: [illescas],
        topics: ["tactics"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "es",
                title: "Entrena la táctica",
                publisher: "RBA",
                year: 2026,
                isbn: "9788411326421",
                source: "https://www.casadellibro.com/libro-entrena-la-tactica/9788411326421/18595291",
            },
        ],
    },
    {
        id: "yusupov-fundamentals-1",
        authors: [yusupov],
        topics: ["fundamentals", "tactics", "strategy", "endgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "El método Yusupov. Fundamentos 1",
                publisher: "La Casa del Ajedrez",
                year: 2018,
                isbn: "9788492517923",
                source: "https://www.casadellibro.com/libro-el-metodo-yusupov-fundamentos-1-curso-completo/9788492517923/6554820",
            },
        ],
    },
    {
        id: "perfect-your-chess",
        authors: [
            fide("Andrei Volokitin", "GM", 14107090),
            fide("Vladimir Grabinsky", "IM", 14107074),
        ],
        topics: ["tactics", "calculation"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "Perfeccione su ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2009,
                isbn: "9788492517091",
                source: "https://chesscul.com/tienda/perfeccione-su-ajedrez/",
            },
        ],
    },
    {
        id: "invisible-chess-moves",
        authors: [fide("Yochanan Afek", "IM", 2800462), fide("Emmanuel Neiman", "FM", 601616)],
        topics: ["tactics", "calculation"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Las jugadas invisibles en ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2011,
                isbn: "9788492517329",
                source: "https://chesscul.com/tienda/las-jugadas-invisibles-en-ajedrez/",
            },
        ],
    },
    {
        id: "foundations-of-chess-strategy",
        authors: [fide("Lars Bo Hansen", "GM", 1400037)],
        topics: ["strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Fundamentos de la estrategia ajedrecística",
                publisher: "La Casa del Ajedrez",
                year: 2007,
                isbn: "9788493545444",
                source: "https://chesscul.com/tienda/fundamentos-de-la-estrategia-ajedrecistica/",
            },
        ],
    },
    {
        id: "woodpecker-positional",
        authors: [smith],
        topics: ["strategy"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "es",
                title: "El método del pájaro carpintero. Ajedrez posicional",
                publisher: "La Casa del Ajedrez",
                year: 2025,
                isbn: "9791399021608",
                source: "https://www.casadellibro.com/libro-el-metodo-del-pajaro-carpintero-ajedrez-posicional/9791399021608/17462591",
            },
        ],
    },
    {
        id: "chess-imbalances",
        authors: [flores],
        topics: ["strategy", "middlegame"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "Desequilibrios en ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2026,
                isbn: "9791399021660",
                source: "https://www.casadellibro.com/libro-desequilibrios-en-ajedrez/9791399021660/18171030",
            },
            {
                language: "en",
                title: "Chess Imbalances",
                publisher: "Quality Chess",
                year: 2025,
                isbn: "9781784831370",
                source: "https://blackwells.co.uk/bookshop/product/Chess-Imbalances-by-Mauricio-Rios/9781784831370",
            },
        ],
    },
    {
        id: "50-errores",
        authors: [villa],
        topics: ["fundamentals"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "es",
                title: "50 errores que debes saber",
                publisher: "Chessy",
                year: 2025,
                isbn: "9788412869651",
                source: "https://www.casadellibro.com/libro-50-errores-que-debes-saber/9788412869651/17065843",
            },
        ],
    },
    {
        id: "positional-decision-making",
        authors: [fide("Boris Gelfand", "GM", 2805677), aagaard],
        topics: ["strategy", "annotatedGames"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "La toma de decisiones en el ajedrez posicional",
                publisher: "Chessy",
                year: 2017,
                isbn: "9788494561160",
                source: "https://www.casadellibro.com/libro-la-toma-de-decisiones-en-el-ajedrez-posicional/9788494561160/6005100",
            },
            {
                language: "en",
                title: "Positional Decision Making in Chess",
                publisher: "Quality Chess",
                year: 2015,
                isbn: "9781784832698",
                source: "https://blackwells.co.uk/bookshop/product/Positional-Decision-Making-In-Chess-by-Boris-Gelfand-Jacob-Aagaard/9781784832698",
            },
        ],
    },
    {
        id: "shereshevsky-method",
        authors: [{ name: "Mikhail Shereshevsky", title: null }],
        topics: ["strategy", "endgame"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "es",
                title: "El método Shereshevsky para progresar en ajedrez",
                publisher: "Chessy",
                year: 2018,
                isbn: "9788494817922",
                source: "https://www.casadellibro.com/libro-el-metodo-shereshevsky-para-progresar-en-ajedrez/9788494817922/6805979",
            },
        ],
    },
    {
        id: "art-of-attack",
        authors: [{ name: "Vladimir Vuković", title: null }],
        topics: ["attack"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Art of Attack in Chess",
                publisher: "Everyman Chess",
                year: null,
                isbn: "9781857444001",
                source: "https://blackwells.co.uk/bookshop/product/Art-of-Attack-in-Chess-by-Ladimir-Vukovic-author/9781857444001",
            },
        ],
    },
    {
        id: "how-i-beat-fischers-record",
        authors: [polgar],
        topics: ["annotatedGames"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Cómo batí el récord de Bobby Fischer",
                publisher: "La Casa del Ajedrez",
                year: 2024,
                isbn: "9788412835939",
                source: "https://www.casadellibro.com/libro-como-bati-el-record-de-bobby-fischer/9788412835939/16413151",
            },
        ],
    },
    {
        id: "my-60-memorable-games",
        authors: [fischer],
        topics: ["annotatedGames"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "es",
                title: "Mis 60 memorables partidas",
                publisher: "La Casa del Ajedrez",
                year: 2023,
                isbn: "9788412510034",
                source: "https://www.casadellibro.com/libro-mis-60-memorables-partidas/9788412510034/13015253",
            },
        ],
    },
    {
        id: "life-and-games-of-tal",
        authors: [{ name: "Mikhail Tal", title: "champion" }],
        topics: ["annotatedGames", "attack"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "The Life and Games of Mikhail Tal",
                publisher: "New In Chess",
                year: 2026,
                isbn: "9789465470108",
                source: "https://blackwells.co.uk/bookshop/product/The-Life-and-Games-of-Mikhail-Tal-by-Mikhail-Tal/9789465470108",
            },
        ],
    },
    {
        id: "my-great-predecessors-4",
        authors: [fide("Garry Kasparov", "GM", 4100018)],
        topics: ["annotatedGames"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "Mis geniales predecesores, vol. 4",
                publisher: "Merán",
                year: 2006,
                isbn: "9788496279056",
                source: "https://www.casadellibro.com/libro-mis-geniales-predecesores/9788496279056/1090797",
            },
        ],
    },
    {
        id: "magnus-carlsen-most-instructive",
        authors: [kravtsiv],
        topics: ["annotatedGames"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Magnus Carlsen's Most Instructive Games",
                publisher: "Gambit",
                year: 2021,
                isbn: "9781911465669",
                source: "https://blackwells.co.uk/bookshop/product/Magnus-Carlsens-Most-Instructive-Games-by-Martyn-Kravtsiv-author-Graham-Burgess-translator/9781911465669",
            },
        ],
    },
    {
        id: "100-endgame-patterns",
        authors: [villa],
        topics: ["endgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Los 100 modelos de finales que hay que saber",
                publisher: "Chessy",
                year: 2022,
                isbn: "9788412439151",
                source: "https://www.casadellibro.com/libro-los-100-modelos-de-finales-que-hay-que-saber/9788412439151/13259376",
            },
            {
                language: "en",
                title: "100 Endgame Patterns You Must Know",
                publisher: "New In Chess",
                year: 2022,
                isbn: "9789056919726",
                source: "https://blackwells.co.uk/bookshop/product/100-Endgames-Patterns-You-Must-Know-by-Jess-de-la-Villa-Garca/9789056919726",
            },
        ],
    },
    {
        id: "100-endgames-workbook",
        authors: [villa],
        topics: ["endgame", "rookEndgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Libro de ejercicios de los 100 finales",
                publisher: "Chessy",
                year: 2019,
                isbn: "9788412068627",
                source: "https://chesscul.com/tienda/libro-de-ejercicios-de-los-100-finales/",
            },
        ],
    },
    {
        id: "technique-for-the-tournament-player",
        authors: [dvoretsky, yusupov],
        topics: ["endgame", "strategy"],
        levels: ["advanced"],
        editions: [
            {
                language: "es",
                title: "Técnica para el jugador de torneo",
                publisher: "La Casa del Ajedrez",
                year: 2003,
                isbn: "9788493290719",
                source: "https://chesscul.com/tienda/tecnica-para-el-jugador-de-torneo/",
            },
        ],
    },
    {
        id: "mastering-practical-endgames",
        authors: [naroditsky],
        topics: ["endgame"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "Mastering Practical Endgames",
                publisher: "New In Chess",
                year: 2026,
                isbn: "9789465470061",
                source: "https://blackwells.co.uk/bookshop/product/Mastering-Practical-Endgames-by-Daniel-Naroditsky/9789465470061",
            },
        ],
    },
    {
        id: "mastering-positional-chess",
        authors: [naroditsky],
        topics: ["strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Mastering Positional Chess",
                publisher: "New In Chess",
                year: 2026,
                isbn: "9789465470009",
                source: "https://blackwells.co.uk/bookshop/product/Mastering-Positional-Chess-by-Daniel-Naroditsky/9789465470009",
            },
        ],
    },
    {
        id: "move-first-think-later",
        authors: [fide("Willy Hendriks", "IM", 1000713)],
        topics: ["strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Move First, Think Later",
                publisher: "New In Chess",
                year: null,
                isbn: "9789056913984",
                source: "https://blackwells.co.uk/bookshop/product/Move-First-Think-Later-by-Willy-Hendriks/9789056913984",
            },
        ],
    },
    {
        id: "complete-chess-swindler",
        authors: [fide("David Smerdon", "GM", 3202305)],
        topics: ["middlegame", "tactics"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "The Complete Chess Swindler",
                publisher: "New In Chess",
                year: 2020,
                isbn: "9789056919115",
                source: "https://blackwells.co.uk/bookshop/product/The-Complete-Chess-Swindler-by-David-Smerdon/9789056919115",
            },
        ],
    },
    {
        id: "everyones-first-chess-workbook",
        authors: [fide("Peter Giannatos", "FM", 2041650)],
        topics: ["tactics", "fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Everyone's First Chess Workbook",
                publisher: "New In Chess",
                year: 2021,
                isbn: "9789056919887",
                source: "https://blackwells.co.uk/bookshop/product/Everyones-First-Chess-Workbook-by-Peter-Giannatos/9789056919887",
            },
        ],
    },
    {
        id: "master-your-chess-polgar",
        authors: [polgar, toth],
        topics: ["fundamentals", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Master Your Chess with Judit Polgar",
                publisher: "New In Chess",
                year: 2022,
                isbn: "9789493257337",
                source: "https://blackwells.co.uk/bookshop/product/Master-Your-Chess-With-Judit-Polgar-by-Judit-Polgr-Andrs-Tth/9789493257337",
            },
        ],
    },
    {
        id: "chess-principles-reloaded",
        authors: [toth],
        topics: ["strategy", "middlegame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Chess Principles Reloaded",
                publisher: "New In Chess",
                year: 2025,
                isbn: "9789083538549",
                source: "https://blackwells.co.uk/bookshop/product/Chess-Principles-Reloaded-by-Andras-Toth/9789083538549",
            },
        ],
    },
    {
        id: "chess-pattern-recognition",
        authors: [fide("Arthur van de Oudeweetering", "IM", 1000551)],
        topics: ["middlegame", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Improve Your Chess Pattern Recognition",
                publisher: "New In Chess",
                year: 2014,
                isbn: "9789056915384",
                source: "https://blackwells.co.uk/bookshop/product/Improve-Your-Chess-Pattern-Recognition-by-Arthur-van-de-Oudeweetering/9789056915384",
            },
        ],
    },
    {
        id: "hidden-laws-of-chess",
        authors: [fide("Nick Maatman", "IM", 1040391)],
        topics: ["strategy"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "The Hidden Laws of Chess",
                publisher: "New In Chess",
                year: 2025,
                isbn: "9789083483320",
                source: "https://blackwells.co.uk/bookshop/product/The-Hidden-Laws-of-Chess-by-Nick-Maatman/9789083483320",
            },
        ],
    },
    {
        id: "100-tactical-patterns-workbook",
        authors: [fide("Frank Erwich", "FM", 1007076)],
        topics: ["tactics"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "The 100 Tactical Patterns You Must Know Workbook",
                publisher: "New In Chess",
                year: 2024,
                isbn: "9789083387741",
                source: "https://blackwells.co.uk/bookshop/product/The-100-Tactical-Patterns-You-Must-Know-Workbook-by-Frank-Erwich/9789083387741",
            },
        ],
    },
    {
        id: "1001-endgame-exercises",
        authors: [fide("Thomas Willemze", "IM", 1007238)],
        topics: ["endgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "1001 Chess Endgame Exercises for Club Players",
                publisher: "New In Chess",
                year: 2026,
                isbn: "9789083602295",
                source: "https://blackwells.co.uk/bookshop/product/1001-Chess-Endgame-Exercises-for-Club-Players-by-Thomas-Willemze/9789083602295",
            },
        ],
    },
    {
        id: "how-to-study-chess-workbook",
        authors: [fide("Davorin Kuljasevic", "GM", 14506661)],
        topics: ["tactics", "strategy", "calculation"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "The How to Study Chess on Your Own Workbook",
                publisher: "New In Chess",
                year: 2023,
                isbn: "9789493257559",
                source: "https://blackwells.co.uk/bookshop/product/The-How-to-Study-Chess-on-Your-Own-Workbook-by-Davorin-Kuljasevic/9789493257559",
            },
        ],
    },
    {
        id: "100-endgame-studies",
        authors: [fide("Jan Timman", "GM", 1000012)],
        topics: ["endgame", "calculation"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "100 Endgame Studies You Must Know",
                publisher: "New In Chess",
                year: 2024,
                isbn: "9789083406411",
                source: "https://blackwells.co.uk/bookshop/product/100-Endgame-Studies-You-Must-Know-by-Jan-Timman/9789083406411",
            },
        ],
    },
    {
        id: "under-the-surface",
        authors: [fide("Ján Markoš", "GM", 14903474)],
        topics: ["strategy", "middlegame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Under the Surface",
                publisher: "Quality Chess",
                year: 2025,
                isbn: "9781784832643",
                source: "https://blackwells.co.uk/bookshop/product/Under-the-Surface-by-Jan-Markos/9781784832643",
            },
        ],
    },
    {
        id: "practical-chess-strategy",
        authors: [fide("Julen Arizmendi", "GM", 2205092)],
        topics: ["strategy"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "Practical Chess Strategy",
                publisher: "Quality Chess",
                year: 2025,
                isbn: "9781784832667",
                source: "https://blackwells.co.uk/bookshop/product/Practical-Chess-Strategy-by-Julen-Arizmendi/9781784832667",
            },
        ],
    },
    {
        id: "gm-training-camp-calculation",
        authors: [fide("Sam Shankland", "GM", 2004887)],
        topics: ["calculation"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Grandmaster Training Camp 1 - Calculation!",
                publisher: "Quality Chess",
                year: 2023,
                isbn: "9781784831899",
                source: "https://blackwells.co.uk/bookshop/product/Grandmaster-Training-Camp-1-Calculation-by-Sam-Shankland/9781784831899",
            },
        ],
    },
    {
        id: "think-like-a-super-gm",
        authors: [fide("Michael Adams", "GM", 400041), { name: "Philip Hurtado", title: null }],
        topics: ["calculation"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "Think Like a Super-GM",
                publisher: "Quality Chess",
                year: 2022,
                isbn: "9781784832582",
                source: "https://blackwells.co.uk/bookshop/product/Think-Like-a-Super-GM-by-Michael-Adams-Philip-Hurtado/9781784832582",
            },
        ],
    },
    {
        id: "pump-up-your-rating",
        authors: [smith],
        topics: ["strategy", "tactics"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "Pump Up Your Rating",
                publisher: "Quality Chess",
                year: 2023,
                isbn: "9781784832735",
                source: "https://blackwells.co.uk/bookshop/product/Pump-Up-Your-Rating-by-GM-Axel-Smith/9781784832735",
            },
        ],
    },
    {
        id: "gm-preparation-positional-play",
        authors: [aagaard],
        topics: ["strategy"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Grandmaster Preparation: Positional Play",
                publisher: "Quality Chess",
                year: 2012,
                isbn: "9781907982262",
                source: "https://blackwells.co.uk/bookshop/product/Positional-Play-by-Jacob-Aagaard/9781907982262",
            },
        ],
    },
    {
        id: "gm-preparation-strategic-play",
        authors: [aagaard],
        topics: ["strategy"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Grandmaster Preparation: Strategic Play",
                publisher: "Quality Chess",
                year: 2013,
                isbn: "9781907982293",
                source: "https://blackwells.co.uk/bookshop/product/Strategic-Play-by-Jacob-Aagaard/9781907982293",
            },
        ],
    },
    {
        id: "killer-guide-to-attacking-chess",
        authors: [aagaard],
        topics: ["attack"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "A Killer Guide to Attacking Chess",
                publisher: "Quality Chess",
                year: 2026,
                isbn: "9781784833152",
                source: "https://blackwells.co.uk/bookshop/product/A-Killer-Guide-to-Attacking-Chess-by-Jacob-Aagaard/9781784833152",
            },
        ],
    },
    {
        id: "matter-of-endgame-technique",
        authors: [aagaard],
        topics: ["endgame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "A Matter of Endgame Technique",
                publisher: "Quality Chess",
                year: 2022,
                isbn: "9781784831622",
                source: "https://blackwells.co.uk/bookshop/product/A-Matter-of-Endgame-Technique-by-Jacob-Aagaard/9781784831622",
            },
        ],
    },
    {
        id: "conceptual-rook-endgames",
        authors: [aagaard],
        topics: ["rookEndgame", "endgame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Conceptual Rook Endgames",
                publisher: "Quality Chess",
                year: 2024,
                isbn: "9781784831943",
                source: "https://blackwells.co.uk/bookshop/product/Conceptual-Rook-Endgames-by-Jacob-Aagaard/9781784831943",
            },
        ],
    },
    {
        id: "guide-to-chess-improvement",
        authors: [fide("Dan Heisman", "CM", 2002299)],
        topics: ["fundamentals"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "en",
                title: "A Guide to Chess Improvement",
                publisher: "Everyman Chess",
                year: 2010,
                isbn: "9781857446494",
                source: "https://blackwells.co.uk/bookshop/product/A-Guide-to-Chess-Improvement-by-Dan-Heisman/9781857446494",
            },
        ],
    },
    {
        id: "play-winning-chess",
        authors: [seirawan],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Play Winning Chess",
                publisher: "Everyman Chess",
                year: 2003,
                isbn: "9781857443318",
                source: "https://blackwells.co.uk/bookshop/product/Play-Winning-Chess-by-Yasser-Seirawan/9781857443318",
            },
        ],
    },
    {
        id: "winning-chess-tactics",
        authors: [seirawan, silman],
        topics: ["tactics"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Winning Chess Tactics",
                publisher: "Everyman Chess",
                year: 2005,
                isbn: "9781857443868",
                source: "https://blackwells.co.uk/bookshop/product/Winning-Chess-Tactics-by-Yasser-Seirawan-Jeremy-Silman/9781857443868",
            },
        ],
    },
    {
        id: "winning-chess-strategies",
        authors: [seirawan],
        topics: ["strategy"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "en",
                title: "Winning Chess Strategies",
                publisher: "Everyman Chess",
                year: 2005,
                isbn: "9781857443851",
                source: "https://blackwells.co.uk/bookshop/product/Winning-Chess-Strategies-by-Yasser-Seirawan/9781857443851",
            },
        ],
    },
    {
        id: "winning-chess-endings",
        authors: [seirawan],
        topics: ["endgame"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Winning Chess Endings",
                publisher: "Everyman Chess",
                year: 2003,
                isbn: "9781857443486",
                source: "https://blackwells.co.uk/bookshop/product/Winning-Chess-Endings-by-Yasser-Seirawan/9781857443486",
            },
        ],
    },
    {
        id: "attack-mcdonald",
        authors: [mcDonald],
        topics: ["attack"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Attack!",
                publisher: "Everyman Chess",
                year: 2021,
                isbn: "9781781945674",
                source: "https://blackwells.co.uk/bookshop/product/Attack-by-McDonald-Neil/9781781945674",
            },
        ],
    },
    {
        id: "amateurs-mind",
        authors: [silman],
        topics: ["strategy"],
        levels: ["beginner", "intermediate"],
        editions: [
            {
                language: "en",
                title: "The Amateur's Mind",
                publisher: "Siles Press",
                year: 1999,
                isbn: "9781890085025",
                source: "https://blackwells.co.uk/bookshop/product/The-Amateurs-Mind-by-Jeremy-Silman/9781890085025",
            },
        ],
    },
    {
        id: "reassess-your-chess-workbook",
        authors: [silman],
        topics: ["strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "The Reassess Your Chess Workbook",
                publisher: "Siles Press",
                year: 2000,
                isbn: "9781890085056",
                source: "https://blackwells.co.uk/bookshop/product/The-Reassess-Your-Chess-Workbook-by-Jeremy-Silman/9781890085056",
            },
        ],
    },
    {
        id: "understanding-chess-middlegames",
        authors: [nunn],
        topics: ["middlegame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Understanding Chess Middlegames",
                publisher: "Gambit",
                year: 2011,
                isbn: "9781906454272",
                source: "https://blackwells.co.uk/bookshop/product/Understanding-Chess-Middlegames-by-John-Nunn-Graham-Burgess/9781906454272",
            },
        ],
    },
    {
        id: "chess-for-life",
        authors: [fide("Matthew Sadler", "GM", 400173), fide("Natasha Regan", "WIM", 403067)],
        topics: ["strategy", "annotatedGames"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Chess for Life",
                publisher: "Gambit",
                year: 2016,
                isbn: "9781910093832",
                source: "https://blackwells.co.uk/bookshop/product/Chess-for-Life-by-Matthew-Sadler-Natasha-Regan/9781910093832",
            },
        ],
    },
    {
        id: "600-modern-chess-puzzles",
        authors: [kravtsiv],
        topics: ["tactics"],
        levels: ["intermediate", "advanced"],
        editions: [
            {
                language: "en",
                title: "600 Modern Chess Puzzles",
                publisher: "Gambit",
                year: 2020,
                isbn: "9781911465478",
                source: "https://blackwells.co.uk/bookshop/product/600-Modern-Chess-Puzzles-by-Martyn-Kravtsiv/9781911465478",
            },
        ],
    },
    {
        id: "fundamental-chess-tactics",
        authors: [gude],
        topics: ["tactics"],
        levels: ["intermediate"],
        editions: [
            {
                language: "en",
                title: "Fundamental Chess Tactics",
                publisher: "Gambit",
                year: 2017,
                isbn: "9781911465171",
                source: "https://blackwells.co.uk/bookshop/product/Fundamental-Chess-Tactics-by-Antonio-Gude-author-Graham-Burgess-editor-Phil-Adams-translator/9781911465171",
            },
        ],
    },
    {
        id: "secrets-of-modern-chess-strategy",
        authors: [watson],
        topics: ["strategy"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "Secrets of Modern Chess Strategy",
                publisher: "Gambit",
                year: 1999,
                isbn: "9781901983074",
                source: "https://blackwells.co.uk/bookshop/product/Secrets-of-Modern-Chess-Strategy-by-John-Watson/9781901983074",
            },
        ],
    },
    {
        id: "seven-deadly-chess-sins",
        authors: [rowson],
        topics: ["middlegame"],
        levels: ["advanced"],
        editions: [
            {
                language: "en",
                title: "The Seven Deadly Chess Sins",
                publisher: "Gambit",
                year: 2001,
                isbn: "9781901983364",
                source: "https://blackwells.co.uk/bookshop/product/The-Seven-Deadly-Chess-Sins-by-Jonathan-Rowson/9781901983364",
            },
        ],
    },
    {
        id: "chess-strategy-for-kids",
        authors: [fide("Thomas Engqvist", "IM", 1700332)],
        topics: ["strategy"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Chess Strategy for Kids",
                publisher: "Gambit",
                year: 2016,
                isbn: "9781910093870",
                source: "https://blackwells.co.uk/bookshop/product/Chess-Strategy-for-Kids-by-Thomas-Engqvist/9781910093870",
            },
        ],
    },
    {
        id: "chess-endgames-for-kids",
        authors: [muller],
        topics: ["endgame"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Chess Endgames for Kids",
                publisher: "Gambit",
                year: 2015,
                isbn: "9781910093610",
                source: "https://blackwells.co.uk/bookshop/product/Chess-Endgames-for-Kids-by-Karsten-Muller/9781910093610",
            },
        ],
    },
    {
        id: "your-first-chess-lessons",
        authors: [sterren],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "en",
                title: "Your First Chess Lessons",
                publisher: "Gambit",
                year: 2016,
                isbn: "9781910093955",
                source: "https://blackwells.co.uk/bookshop/product/Your-First-Chess-Lessons-by-Paul-van-der-Sterren/9781910093955",
            },
        ],
    },
    {
        id: "my-first-opening-repertoire",
        authors: [fide("Christof Sielecki", "IM", 4620437)],
        topics: ["opening"],
        levels: ["beginner"],
        opening: "principles",
        editions: [
            {
                language: "en",
                title: "My First Chess Opening Repertoire",
                publisher: "New In Chess",
                year: 2024,
                isbn: "9789083413990",
                source: "https://blackwells.co.uk/bookshop/product/My-First-Chess-Opening-Repertoire-by-Christof-Sielecki/9789083413990",
            },
        ],
    },
    {
        id: "idiot-proof-opening-repertoire",
        authors: [fide("Graham Burgess", "FM", 400696)],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "encyclopedia",
        editions: [
            {
                language: "en",
                title: "An Idiot-Proof Chess Opening Repertoire",
                publisher: "Gambit",
                year: 2020,
                isbn: "9781911465423",
                source: "https://blackwells.co.uk/bookshop/product/An-Idiot-Proof-Chess-Opening-Repertoire-by-Graham-Burgess/9781911465423",
            },
        ],
    },
    {
        id: "practical-chess-openings",
        authors: [kravtsiv],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "encyclopedia",
        editions: [
            {
                language: "en",
                title: "PCO: Practical Chess Openings",
                publisher: "Gambit",
                year: 2025,
                isbn: "9781805041047",
                source: "https://blackwells.co.uk/bookshop/product/PCO-Practical-Chess-Openings-by-Kravtsiv-Martyn/9781805041047",
            },
        ],
    },
    {
        id: "seizing-the-initiative",
        authors: [fide("Gawain Jones", "GM", 409561)],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "encyclopedia",
        editions: [
            {
                language: "en",
                title: "Seizing the Initiative: The 1.e4 Repertoire",
                publisher: "Quality Chess",
                year: 2026,
                isbn: "9781784833244",
                source: "https://blackwells.co.uk/bookshop/product/Seizing-the-Initiative-The-1-E4-Repertoire-by-Gawain-Jones/9781784833244",
            },
        ],
    },
    {
        id: "london-system",
        authors: [fide("Nikola Sedlak", "GM", 922900)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "london",
        editions: [
            {
                language: "es",
                title: "El sistema Londres",
                publisher: "La Casa del Ajedrez",
                year: 2023,
                isbn: "9788412835915",
                source: "https://www.casadellibro.com/libro-el-sistema-londres/9788412835915/16034620",
            },
        ],
    },
    {
        id: "catalan-move-by-move",
        authors: [mcDonald],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "catalan",
        editions: [
            {
                language: "en",
                title: "The Catalan: Move by Move",
                publisher: "Everyman Chess",
                year: 2017,
                isbn: "9781781942635",
                source: "https://blackwells.co.uk/bookshop/product/The-Catalan-Move-by-Move-by-Neil-McDonald/9781781942635",
            },
        ],
    },
    {
        id: "understanding-the-sicilian",
        authors: [golubev],
        topics: ["opening"],
        levels: ["intermediate", "advanced"],
        opening: "sicilian",
        editions: [
            {
                language: "en",
                title: "Understanding the Sicilian",
                publisher: "Gambit",
                year: 2017,
                isbn: "9781911465102",
                source: "https://blackwells.co.uk/bookshop/product/Understanding-the-Sicilian-by-Mikhail-Golubev/9781911465102",
            },
        ],
    },
    {
        id: "dragon-sicilian-giri",
        authors: [fide("Anish Giri", "GM", 24116068)],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "sicilian",
        editions: [
            {
                language: "en",
                title: "The Dragon Sicilian",
                publisher: "New In Chess",
                year: 2022,
                isbn: "9789493257351",
                source: "https://blackwells.co.uk/bookshop/product/The-Dragon-Sicilian-by-Anish-Giri/9789493257351",
            },
        ],
    },
    {
        id: "rossolimo-for-club-players",
        authors: [fide("Victor Bologan", "GM", 13900048)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "sicilian",
        editions: [
            {
                language: "en",
                title: "The Rossolimo for Club Players",
                publisher: "New In Chess",
                year: 2022,
                isbn: "9789493257276",
                source: "https://blackwells.co.uk/bookshop/product/The-Rossolimo-for-Club-Players-by-Victor-Bologan/9789493257276",
            },
        ],
    },
    {
        id: "berlin-defence",
        authors: [fide("Michael Roiz", "GM", 2804158)],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "spanish",
        editions: [
            {
                language: "en",
                title: "The Berlin Defence",
                publisher: "Quality Chess",
                year: 2021,
                isbn: "9781784831547",
                source: "https://blackwells.co.uk/bookshop/product/The-Berlin-Defence-by-Michael-Roiz/9781784831547",
            },
        ],
    },
    {
        id: "marshall-attack",
        authors: [vigorito],
        topics: ["opening"],
        levels: ["intermediate", "advanced"],
        opening: "spanish",
        editions: [
            {
                language: "en",
                title: "Understanding the Marshall Attack",
                publisher: "Gambit",
                year: 2010,
                isbn: "9781906454173",
                source: "https://blackwells.co.uk/bookshop/product/Understanding-the-Marshall-Attack-by-David-Vigorito-Graham-Burgess/9781906454173",
            },
        ],
    },
    {
        id: "win-with-the-french",
        authors: [fide("Vassilios Kotronias", "GM", 5900212)],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "french",
        editions: [
            {
                language: "en",
                title: "Win with the French!",
                publisher: "Quality Chess",
                year: 2026,
                isbn: "9781784832902",
                source: "https://blackwells.co.uk/bookshop/product/Win-With-the-French-by-Vassilios-Kotronias/9781784832902",
            },
        ],
    },
    {
        id: "starting-out-slav",
        authors: [fide("Glenn Flear", "GM", 400165)],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "slav",
        editions: [
            {
                language: "en",
                title: "Starting Out: Slav & Semi-Slav",
                publisher: "Everyman Chess",
                year: 2005,
                isbn: "9781857443936",
                source: "https://blackwells.co.uk/bookshop/product/Starting-Out-Slav--Semi-Slav-by-Glenn-Flear/9781857443936",
            },
        ],
    },
    {
        id: "grunfeld-davies",
        authors: [fide("Nigel Davies", "GM", 404420)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "grunfeld",
        editions: [
            {
                language: "en",
                title: "The Grünfeld Defence",
                publisher: "Everyman Chess",
                year: 2020,
                isbn: "9781781945742",
                source: "https://blackwells.co.uk/bookshop/product/The-Grnfeld-Defence-by-Nigel-Davies/9781781945742",
            },
        ],
    },
    {
        id: "killer-dutch",
        authors: [fide("Simon Williams", "GM", 404454)],
        topics: ["opening"],
        levels: ["intermediate"],
        opening: "dutch",
        editions: [
            {
                language: "en",
                title: "The Killer Dutch",
                publisher: "Everyman Chess",
                year: 2015,
                isbn: "9781781942420",
                source: "https://blackwells.co.uk/bookshop/product/The-Killer-Dutch-by-Simon-Williams/9781781942420",
            },
        ],
    },
    {
        id: "leningrad-dutch",
        authors: [marin],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "dutch",
        editions: [
            {
                language: "en",
                title: "Leningrad Dutch",
                publisher: "Quality Chess",
                year: 2021,
                isbn: "9781784831011",
                source: "https://blackwells.co.uk/bookshop/product/Leningrad-Dutch-by-Mihail-Marin/9781784831011",
            },
        ],
    },
    {
        id: "starting-out-english",
        authors: [mcDonald],
        topics: ["opening"],
        levels: ["beginner", "intermediate"],
        opening: "english",
        editions: [
            {
                language: "es",
                title: "La apertura inglesa",
                publisher: "La Casa del Ajedrez",
                year: 2009,
                isbn: "9788492517053",
                source: "https://www.casadellibro.com/libro-la-apertura-inglesa/9788492517053/1246148",
            },
        ],
    },
    {
        id: "win-with-the-english",
        authors: [{ name: "Nikolaos Ntirlis", title: null }],
        topics: ["opening"],
        levels: ["advanced"],
        opening: "english",
        editions: [
            {
                language: "en",
                title: "Win with the English!",
                publisher: "Quality Chess",
                year: 2026,
                isbn: "9781784832933",
                source: "https://blackwells.co.uk/bookshop/product/Win-With-the-English-by-Nikolas-Ntirlis/9781784832933",
            },
        ],
    },
];

/** A partir de aquí, las variantes concretas de un libro de aperturas pueden haber cambiado. */
const MAX_OPENING_AGE = 10;

/**
 * Año de la edición más antigua si el libro es de aperturas y tiene más de diez
 * años. Una traducción reciente no pone al día la teoría.
 */
export function outdatedSince(book: Book, today = new Date()): number | null {
    if (!book.topics.includes("opening")) return null;
    const years = book.editions.flatMap(({ year }) => year ?? []);
    const oldest = Math.min(...years);
    return Number.isFinite(oldest) && today.getFullYear() - oldest > MAX_OPENING_AGE
        ? oldest
        : null;
}

/** La edición en el idioma pedido; si no la hay, la primera. */
export function editionFor(book: Book, language: Language): Edition {
    return book.editions.find((edition) => edition.language === language) ?? book.editions[0];
}

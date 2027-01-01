import type { Language, Level } from "../contract";

/**
 * Catálogo de la Biblioteca: solo referencias, nunca contenido.
 *
 * Para añadir un libro, su autor principal tiene que ser GM, MI o de la élite
 * anterior a esos títulos, y cada edición lleva en `source` la página de la
 * editorial o librería donde se ha comprobado. El `id` no se cambia nunca: es
 * lo que enlaza con las notas del usuario.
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
    | "colle"
    | "nimzoIndian"
    | "kingsIndian"
    | "grunfeld"
    | "dutch"
    | "english";

/** `champion` y `elite` son de antes de que la FIDE diera títulos. */
export type AuthorTitle = "GM" | "IM" | "champion" | "elite";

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

const fide = (name: string, title: "GM" | "IM", id: number): Author => ({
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
const silman: Author = {
    name: "Jeremy Silman",
    title: "IM",
    source: "https://new.uschess.org/sites/default/files/media/documents/23.10.03.pdf",
};

export const BOOKS: Book[] = [
    {
        id: "curso-completo-de-ajedrez",
        authors: [fide("Miguel Illescas", "GM", 2200015)],
        topics: ["fundamentals"],
        levels: ["beginner"],
        editions: [
            {
                language: "es",
                title: "Curso completo de ajedrez",
                publisher: "RBA",
                year: 2019,
                isbn: "9788491871330",
                source: "https://latam.casadellibro.com/libro-curso-completo-de-ajedrez/9788491871330/9622250",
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
                source: "https://tiendaajedrezescacimat.es/en/125-understanding-chess-move-to-move.html",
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
                source: "https://www.casadellibro.com.co/libro-aprenda-tacticas-de-ajedrez-nueva-edicion/9788492517251/1808905",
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
        authors: [fide("Axel Smith", "GM", 1707930), fide("Hans Tikkanen", "GM", 1706446)],
        topics: ["tactics"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "El método del pájaro carpintero (táctica)",
                publisher: "La Casa del Ajedrez",
                year: null,
                isbn: "9788412835991",
                source: "https://chesscul.com/en/shop/the-woodpecker-method-tactics/",
            },
            {
                language: "en",
                title: "The Woodpecker Method",
                publisher: "Quality Chess",
                year: 2019,
                isbn: "9781784830540",
                source: "https://www.simonandschuster.ca/books/Woodpecker-Method/Axel-Smith/9781784830540",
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
                source: "https://www.simonandschuster.ca/books/Calculation/Jacob-Aagaard/9781784831196",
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
                source: "https://www.abebooks.co.uk/book-search/title/sistema/author/aron-nimzowitsch/",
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
        authors: [fide("Mauricio Flores Ríos", "GM", 3408027)],
        topics: ["pawnStructures", "strategy"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Estructuras en ajedrez",
                publisher: "La Casa del Ajedrez",
                year: 2025,
                isbn: "9791399021622",
                source: "https://www.abebooks.co.uk/9791399021622/Estructuras-ajedrez-Flores-R%C3%ADos-Mauricio/plp",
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
                source: "https://www.casadellibro.com.co/libro-el-ajedrez-de-torneo-zurich-1953--candidatos/9788424503970/265078",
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
        authors: [fide("Jesús de la Villa", "GM", 2200040)],
        topics: ["endgame", "rookEndgame"],
        levels: ["intermediate"],
        editions: [
            {
                language: "es",
                title: "Los 100 finales que hay que saber",
                publisher: "Chessy",
                year: 2018,
                isbn: "9788494817953",
                source: "https://chesscul.com/en/shop/100-endgames-you-must-know/",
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
        authors: [
            {
                name: "Mark Dvoretsky",
                title: "IM",
                source: "https://www.europechess.org/in-memoriam-mark-dvoretsky/",
            },
        ],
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
                source: "https://www.casadellibro.com.co/libro-descubrir-las-aperturas/9788425520358/2035754",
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
        authors: [fide("Paul van der Sterren", "GM", 1000071)],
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
                source: "https://www.casadellibro.com.co/libro-aprenda-aperturas-la-defensa-siciliana/9788492517206/1808906",
            },
            {
                language: "en",
                title: "Starting Out: The Sicilian, 2nd Edition",
                publisher: "Everyman Chess",
                year: 2009,
                isbn: "9781857445886",
                source: "https://www.simonandschuster.ca/books/Starting-Out-The-Sicilian/John-Emms/Starting-Out-Everyman-Chess/9781857445886",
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
                source: "https://chesscul.com/en/shop/chess-move-by-move-the-spanish-opening/",
            },
            {
                language: "en",
                title: "The Ruy Lopez: Move by Move",
                publisher: "Everyman Chess",
                year: 2011,
                isbn: "9781857446692",
                source: "https://www.simonandschuster.ca/books/Ruy-Lopez-Move-by-Move/Neil-McDonald/9781857446692",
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
                source: "https://mitpressbookstore.mit.edu/book/9789056916749",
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
                source: "https://www.simonandschuster.com/books/Play-the-French/John-Watson/9781857446807",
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
                source: "https://www.simonandschuster.ca/books/Starting-Out-The-Caro-Kann/Joe-Gallagher/Starting-Out-Everyman-Chess/9781857443035",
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
                source: "https://chesscul.com/en/shop/chess-move-by-move-the-caro-kann-defense/",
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
                source: "https://www.simonandschuster.com/books/Starting-Out-The-Pirc-Modern/Joe-Gallagher/Starting-Out-Everyman-Chess/9781857443363",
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
                source: "https://www.simonandschuster.com/books/Starting-Out-Queens-Gambit-Declined/Neil-McDonald/9781857444261",
            },
        ],
    },
    {
        id: "main-line-slav",
        authors: [fide("David Vigorito", "IM", 2007002)],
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
                source: "https://readings.com.au/product/9781906454050/chess-explained-the-main-line-slav--david-vigorito--2009--9781906454050",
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
                source: "https://chesscul.com/en/shop/chess-move-by-move-the-nimzo-indian-defense/",
            },
            {
                language: "en",
                title: "The Nimzo-Indian: Move by Move",
                publisher: "Everyman Chess",
                year: 2011,
                isbn: "9781857446661",
                source: "https://www.simonandschuster.ca/books/Nimzo-Indian-Move-by-Move/John-Emms/9781857446661",
            },
        ],
    },
    {
        id: "understanding-kings-indian",
        authors: [fide("Mikhail Golubev", "GM", 14100983)],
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
        authors: [fide("Jonathan Rowson", "GM", 2400561)],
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
                source: "https://www.simonandschuster.com/books/Starting-Out-Dutch-Defence/Neil-McDonald/Starting-Out-Everyman-Chess/9781857443776",
            },
        ],
    },
    {
        id: "gm-repertoire-english-1",
        authors: [fide("Mihail Marin", "GM", 1200020)],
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

export type PieceSetDefinition = {
  id: string;
  name: string;
  author: string;
  authorUrl?: string;
  license: string;
  licenseUrl: string;
  source: string;
  premium: boolean;
};

export const PIECE_SETS = [
  {
    id: "cburnett",
    name: "Cburnett",
    author: "Colin M. L. Burnett",
    authorUrl: "https://en.wikipedia.org/wiki/User:Cburnett",
    license: "GPLv2+",
    licenseUrl: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/cburnett",
    premium: false,
  },
  {
    id: "mono",
    name: "Mono",
    author: "Thibault Duplessis и Colin M. L. Burnett",
    license: "GPLv2+",
    licenseUrl: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/mono",
    premium: false,
  },
  {
    id: "merida",
    name: "Merida",
    author: "Armando Hernandez Marroquin",
    license: "GPLv2+",
    licenseUrl: "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/merida",
    premium: false,
  },
  {
    id: "chessnut",
    name: "Chessnut",
    author: "Alexis Luengas",
    authorUrl: "https://github.com/LexLuengas",
    license: "Apache-2.0",
    licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/chessnut",
    premium: true,
  },
  {
    id: "rhosgfx",
    name: "RhosGFX",
    author: "RhosGFX",
    authorUrl: "https://rhosgfx.itch.io/",
    license: "CC0-1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/rhosgfx",
    premium: false,
  },
  {
    id: "kiwen-suwi",
    name: "Kiwen suwi",
    author: "neverRare",
    authorUrl: "https://github.com/neverRare",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/kiwen-suwi",
    premium: false,
  },
  {
    id: "firi",
    name: "Firi",
    author: "James Faure",
    authorUrl: "https://github.com/jfaure/Firi-pieceset",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    source: "https://github.com/lichess-org/lila/tree/master/public/piece/firi",
    premium: true,
  },
] as const satisfies readonly PieceSetDefinition[];

export type PieceSetId = typeof PIECE_SETS[number]["id"];

export const DEFAULT_PIECE_SET_ID: PieceSetId = "cburnett";

export function getPieceSet(id: string): PieceSetDefinition | undefined {
  return PIECE_SETS.find((pieceSet) => pieceSet.id === id);
}

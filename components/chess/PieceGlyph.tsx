"use client";

import Image from "next/image";
import { useState } from "react";
import type { Piece } from "@/lib/chess/types";
import type { PieceSetId } from "@/lib/pieces/sets";

const PIECE_SYMBOLS: Record<Piece["color"], Record<Piece["type"], string>> = {
  white: { king: "♔", queen: "♕", rook: "♖", bishop: "♗", knight: "♘", pawn: "♙" },
  black: { king: "♚", queen: "♛", rook: "♜", bishop: "♝", knight: "♞", pawn: "♟" },
};

const PIECE_LETTERS: Record<Piece["type"], string> = {
  king: "K",
  queen: "Q",
  rook: "R",
  bishop: "B",
  knight: "N",
  pawn: "P",
};

export default function PieceGlyph({ piece, setId }: { piece: Piece; setId: PieceSetId }) {
  const [imageFailed, setImageFailed] = useState(false);
  const colorClass = piece.color === "white" ? "white-piece" : "black-piece";
  const src = `/pieces/${setId}/${piece.color === "white" ? "w" : "b"}${PIECE_LETTERS[piece.type]}.svg`;

  return (
    <span className={`${colorClass} piece-glyph`} aria-hidden="true">
      {imageFailed ? PIECE_SYMBOLS[piece.color][piece.type] : (
        <Image
          src={src}
          width={45}
          height={45}
          alt=""
          aria-hidden="true"
          draggable={false}
          unoptimized
          className={`piece-glyph-image${setId === "mono" ? ` mono-${piece.color}` : ""}`}
          onError={() => setImageFailed(true)}
        />
      )}
    </span>
  );
}

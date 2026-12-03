"use client";

import { useGame } from "@/components/chess/GameProvider";
import Board from "@/components/chess/Board";
import PromotionModal from "@/components/chess/PromotionModal";
import GameActions from "@/components/game/GameActions";
import GameSettings from "@/components/game/GameSettings";
import OpponentCard from "@/components/game/OpponentCard";
import { levelByDifficulty } from "@/lib/chess/levels";
import { LiaChessBoardSolid, LiaChessKingSolid, LiaChessQueenSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function PlayPanel() {
  const game = useGame();
  const { t } = useLanguage();

  const movePairs = Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, index) => ({
    number: index + 1,
    white: game.moves[index * 2],
    black: game.moves[index * 2 + 1],
  }));
  const statusText = game.botThinking
    ? `${t("Думает")} · ${t(levelByDifficulty(game.activeDifficulty).label)}`
    : game.outcome
    ? game.outcome === "checkmate"
      ? t(game.game.turn === game.playerColor ? "Мат — вы проиграли!" : "Мат — вы победили!")
      : t("Ничья.")
    : `${game.check ? `${t("Шах!")} ` : ""}${t(game.game.turn === "white" ? "Ход белых" : "Ход чёрных")}${game.botTurn ? ` ${t("— компьютер думает…")}` : ""}`;
  const material = game.game.board.flat().reduce((total, piece) => {
    if (!piece) return total;
    const values = { king: 0, queen: 9, rook: 5, bishop: 3, knight: 3, pawn: 1 };
    total[piece.color] += values[piece.type];
    return total;
  }, { white: 0, black: 0 });

  return (
    <>
      <section id="game" className="tab-content active">
        <div className="play-layout">
          <div className="play-board-column">
            <div className="game-top-panel">
              <div className="status" aria-live="polite">{statusText}</div>
              <div className="timer-display">
                <div className="timer-white"><span className="timer-label"><LiaChessKingSolid aria-hidden="true" /> {t("Белые")}</span><span className="timer-value">{game.selectedTime === 0 ? "∞" : formatTime(game.whiteTime)}</span></div>
                <div className="timer-black"><span className="timer-label"><LiaChessQueenSolid aria-hidden="true" /> {t("Чёрные")}</span><span className="timer-value">{game.selectedTime === 0 ? "∞" : formatTime(game.blackTime)}</span></div>
              </div>
              <div className="board-size-quick">
                <label><LiaChessBoardSolid aria-hidden="true" /> {t("Размер")}:</label>
                {(["small", "medium", "large", "xlarge"] as const).map((size) => (
                  <button key={size} className={`size-btn${game.boardSize === size ? " active" : ""}`} onClick={() => game.setBoardSize(size)}>
                    {size === "small" ? "S" : size === "medium" ? "M" : size === "large" ? "L" : "XL"}
                  </button>
                ))}
              </div>
            </div>
            <div className={`board-wrapper board-size-${game.boardSize}`}>
              {game.isRestoring ? (
                <div className="board-skeleton" role="status" aria-label={t("Восстановление партии")} aria-busy="true" />
              ) : (
                <>
                  <Board
                    game={game.game}
                    legalMoves={game.legalMoves}
                    selection={game.selection}
                    size={game.boardSize}
                    boardStyle={game.boardStyle}
                    coordinatesShown={game.coordinatesShown}
                    orientation={game.playerColor}
                    disabled={Boolean(game.gameResult) || game.botTurn || game.restoredGame || Boolean(game.pendingPromotion)}
                    onSquareClick={game.handleSquareClick}
                  />
                  {game.pendingPromotion && (
                    <PromotionModal
                      color={game.pendingPromotion.color}
                      onSelect={(piece) => void game.selectPromotionPiece(piece)}
                      onCancel={game.cancelPromotion}
                    />
                  )}
                </>
              )}
            </div>
            {game.restoredGame && (
              <div className="restored-game-notice" role="status">
                <span>{t("Партия восстановлена")}</span>
                <button type="button" className="primary" onClick={game.continueRestoredGame}>{t("Продолжить")}</button>
              </div>
            )}
            {game.materialShown && (material.white < 39 || material.black < 39) && (
              <div className="material-balance">
                <strong>{t("Материал")}</strong>
                <span>{t("Белые")}: {material.white}</span>
                <span>{t("Чёрные")}: {material.black}</span>
              </div>
            )}
            <div className="moves-panel">
              <div className="current-moves">
                {movePairs.length ? movePairs.map((pair) => <span className="move" key={pair.number}>{pair.number}. {pair.white} {pair.black ?? "…"}</span>) : <span className="no-games">{t("Сделайте первый ход.")}</span>}
              </div>
              {game.gameResult && <p className="game-record-result">{t(game.gameResult === "win" ? "Победа" : game.gameResult === "loss" ? "Поражение" : "Ничья")}</p>}
              {game.autoSaveState && <p className="chat-note" aria-live="polite">{t(game.autoSaveState)}</p>}
            </div>
          </div>
          <aside className="play-sidebar">
            <GameSettings />
            <OpponentCard />
            <GameActions />
          </aside>
        </div>
      </section>
    </>
  );
}
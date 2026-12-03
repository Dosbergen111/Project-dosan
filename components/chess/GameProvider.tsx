"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from "react";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import type { PromotionPiece } from "@/components/chess/PromotionModal";
import { createInitialState, stateFromFen, stateToFen } from "@/lib/chess/board";
import { moveToUci } from "@/lib/chess/moves";
import { normalizeBotMove, chooseBotMove } from "@/lib/chess/engine";
import { gameOutcome, getLegalMoves, isInCheck, makeMove } from "@/lib/chess/rules";
import { loadState, removeState, saveNow, scopedStorageKey } from "@/lib/storage";
import { playMoveSound, unlockMoveSound } from "@/lib/sound";
import type { ChessMove, GameMode, GameResult, GameState, PartySnapshot, Piece, PieceColor, Square } from "@/lib/chess/types";

type BoardSize = "small" | "medium" | "large" | "xlarge";
type PendingPromotion = {
  from: Square;
  to: Square;
  color: PieceColor;
};
type PersistedSettings = {
  gameMode: GameMode;
  playerColor: PieceColor;
  difficulty: number;
  selectedTime: number;
  materialShown: boolean;
};
type PersistedGame = PersistedSettings & {
  game: GameState;
  moves: string[];
  activeDifficulty: number;
  whiteTime: number;
  blackTime: number;
  hasCustomPosition: boolean;
};

const DIFFICULTIES = [1, 5, 10, 20];
const TIMES = [0, 60, 180, 300, 600, 900, 1800];
const DEFAULT_SETTINGS: PersistedSettings = {
  gameMode: "pvc",
  playerColor: "white",
  difficulty: 1,
  selectedTime: 600,
  materialShown: true,
};

function isColor(value: unknown): value is PieceColor {
  return value === "white" || value === "black";
}

function isPiece(value: unknown): value is Piece {
  if (typeof value !== "object" || value === null) return false;
  const piece = value as Record<string, unknown>;
  return ["king", "queen", "rook", "bishop", "knight", "pawn"].includes(String(piece.type))
    && isColor(piece.color);
}

function isSquare(value: unknown): value is { row: number; col: number } {
  if (typeof value !== "object" || value === null) return false;
  const square = value as Record<string, unknown>;
  return typeof square.row === "number" && Number.isInteger(square.row)
    && typeof square.col === "number" && Number.isInteger(square.col)
    && Number(square.row) >= 0 && Number(square.row) < 8
    && Number(square.col) >= 0 && Number(square.col) < 8;
}

function isGameState(value: unknown): value is GameState {
  if (typeof value !== "object" || value === null) return false;
  const game = value as Record<string, unknown>;
  if (!isColor(game.turn) || !Array.isArray(game.board) || game.board.length !== 8) return false;
  if (!game.board.every((rank) => Array.isArray(rank) && rank.length === 8 && rank.every((piece) => piece === null || isPiece(piece)))) return false;
  if (!isSquare(game.enPassant) && game.enPassant !== null) return false;
  if (typeof game.halfmoveClock !== "number" || !Number.isInteger(game.halfmoveClock) || game.halfmoveClock < 0
    || typeof game.fullmoveNumber !== "number" || !Number.isInteger(game.fullmoveNumber) || game.fullmoveNumber < 1) return false;
  if (typeof game.castlingRights !== "object" || game.castlingRights === null) return false;
  const rights = game.castlingRights as Record<string, unknown>;
  return ["white", "black"].every((color) => {
    const sideRights = rights[color];
    if (typeof sideRights !== "object" || sideRights === null) return false;
    const side = sideRights as Record<string, unknown>;
    return typeof side.kingSide === "boolean" && typeof side.queenSide === "boolean";
  });
}

function isPersistedSettings(value: unknown): value is PersistedSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return (settings.gameMode === "pvc" || settings.gameMode === "pvp")
    && isColor(settings.playerColor)
    && typeof settings.difficulty === "number" && DIFFICULTIES.includes(settings.difficulty)
    && typeof settings.selectedTime === "number" && TIMES.includes(settings.selectedTime)
    && typeof settings.materialShown === "boolean";
}

function isPersistedGame(value: unknown): value is PersistedGame {
  if (!isPersistedSettings(value) || typeof value !== "object" || value === null) return false;
  const saved = value as Record<string, unknown>;
  if (!isGameState(saved.game)) return false;
  const kings = saved.game.board.flat().filter((piece) => piece?.type === "king");
  return kings.filter((piece) => piece?.color === "white").length === 1
    && kings.filter((piece) => piece?.color === "black").length === 1
    && gameOutcome(saved.game) === null
    && Array.isArray(saved.moves)
    && saved.moves.every((move) => typeof move === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))
    && typeof saved.activeDifficulty === "number" && DIFFICULTIES.includes(saved.activeDifficulty)
    && typeof saved.whiteTime === "number" && Number.isFinite(saved.whiteTime) && saved.whiteTime >= 0 && saved.whiteTime <= Number(saved.selectedTime)
    && typeof saved.blackTime === "number" && Number.isFinite(saved.blackTime) && saved.blackTime >= 0 && saved.blackTime <= Number(saved.selectedTime)
    && typeof saved.hasCustomPosition === "boolean";
}

type GameContextValue = {
  game: GameState;
  past: PartySnapshot[];
  moves: string[];
  selection: { row: number; col: number } | null;
  pendingPromotion: PendingPromotion | null;
  gameMode: GameMode;
  playerColor: PieceColor;
  difficulty: number;
  activeDifficulty: number;
  partyStarted: boolean;
  boardSize: "small" | "medium" | "large" | "xlarge";
  isRestoring: boolean;
  restoredGame: boolean;
  gameResult: GameResult | null;
  whiteTime: number;
  blackTime: number;
  selectedTime: number;
  autoSaveState: string;
  hintsUsed: number;
  hintMessage: string;
  boardStyle: string;
  coordinatesShown: boolean;
  materialShown: boolean;
  lightTheme: boolean;
  legalMoves: ChessMove[];
  outcome: ReturnType<typeof gameOutcome>;
  check: boolean;
  botTurn: boolean;
  botThinking: boolean;
  partyInProgress: boolean;
  setBoardSize: (size: "small" | "medium" | "large" | "xlarge") => void;
  setHintsUsed: Dispatch<SetStateAction<number>>;
  setHintMessage: (message: string) => void;
  setSelection: (selection: { row: number; col: number } | null) => void;
  setGameResult: (result: GameResult | null) => void;
  setBoardStyle: (style: string) => void;
  setCoordinatesShown: (shown: boolean) => void;
  setMaterialShown: (shown: boolean) => void;
  setLightTheme: (light: boolean) => void;
  handleSquareClick: (row: number, col: number) => void;
  selectPromotionPiece: (piece: PromotionPiece) => Promise<void>;
  cancelPromotion: () => void;
  startNewGame: () => Promise<void>;
  resetLocalGame: (ownerId?: number | null) => void;
  undoMove: () => void;
  changeDifficulty: (level: number) => void;
  changeGameMode: (mode: GameMode) => void;
  changePlayerColor: (color: PieceColor) => void;
  setTime: (seconds: number) => void;
  loadFenPosition: (fen: string) => boolean;
  continueRestoredGame: () => void;
};

const GameContext = createContext<GameContextValue | null>(null);

function resultFromOutcome(outcome: ReturnType<typeof gameOutcome>, state: GameState, playerColor: PieceColor): GameResult | null {
  if (!outcome) return null;
  if (outcome !== "checkmate") return "draw";
  return state.turn === playerColor ? "loss" : "win";
}

export function GameProvider({ children }: { children: ReactNode }) {
  const { account, authStatus, setAccount } = useAuth();
  const ownerKey = useOwnerKey();
  const { appearance, isHydrated: appearanceHydrated, updateAppearance } = useAppearance();
  const [game, setGame] = useState<GameState>(() => createInitialState());
  const [past, setPast] = useState<PartySnapshot[]>([]);
  const [moves, setMoves] = useState<string[]>([]);
  const [selection, setSelection] = useState<{ row: number; col: number } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [gameMode, setGameMode] = useState<GameMode>("pvc");
  const [playerColor, setPlayerColor] = useState<PieceColor>("white");
  const [difficulty, setDifficulty] = useState(1);
  const [activeDifficulty, setActiveDifficulty] = useState(1);
  const [partyStarted, setPartyStarted] = useState(false);
  const [gameOwnerId, setGameOwnerId] = useState<number | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [gameNumber, setGameNumber] = useState(0);
  const [selectedTime, setSelectedTime] = useState(600);
  const [whiteTime, setWhiteTime] = useState(600);
  const [blackTime, setBlackTime] = useState(600);
  const selectedTimeRef = useRef(600);
  const whiteTimeRef = useRef(600);
  const blackTimeRef = useRef(600);
  const [autoSaveState, setAutoSaveState] = useState("");
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintMessage, setHintMessage] = useState("");
  const [botThinking, setBotThinking] = useState(false);
  const [materialShown, setMaterialShown] = useState(true);
  const [hasCustomPosition, setHasCustomPosition] = useState(false);
  const [restoredGame, setRestoredGame] = useState(false);
  const [restoredOwnerKey, setRestoredOwnerKey] = useState<string | null>(null);
  const gameStorageKey = scopedStorageKey("chess.game.v1", ownerKey);
  const settingsStorageKey = scopedStorageKey("chess.settings.v1", ownerKey);
  const isRestoring = authStatus === "loading" || !appearanceHydrated || restoredOwnerKey !== gameStorageKey;
  const boardSize = appearance.boardSize;
  const boardStyle = appearance.boardPalette === "classic" ? "default" : appearance.boardPalette;
  const coordinatesShown = appearance.coordinates;
  const lightTheme = appearance.theme === "light";
  const savedGames = useRef(new Set<string>());
  const saveKeys = useRef(new Map<string, string>());
  const botRequestId = useRef(0);
  const startRequestPending = useRef(false);

  const setAppearanceBoardSize = useCallback((size: BoardSize) => {
    if (!isRestoring) updateAppearance({ boardSize: size });
  }, [isRestoring, updateAppearance]);
  const setAppearanceBoardStyle = useCallback((style: string) => {
    if (isRestoring) return;
    const palette = style === "blue" || style === "green" || style === "gray" ? style : "classic";
    updateAppearance({ boardPalette: palette });
  }, [isRestoring, updateAppearance]);
  const setAppearanceCoordinates = useCallback((shown: boolean) => {
    if (!isRestoring) updateAppearance({ coordinates: shown });
  }, [isRestoring, updateAppearance]);
  const setAppearanceTheme = useCallback((light: boolean) => {
    if (!isRestoring) updateAppearance({ theme: light ? "light" : "dark" });
  }, [isRestoring, updateAppearance]);

  useEffect(() => {
    if (authStatus === "loading" || !appearanceHydrated || restoredOwnerKey === gameStorageKey) return;

    const timer = window.setTimeout(() => {
      const savedSettings = loadState(settingsStorageKey, DEFAULT_SETTINGS, isPersistedSettings);
      setGameMode(savedSettings.gameMode);
      setPlayerColor(savedSettings.playerColor);
      setDifficulty(savedSettings.difficulty);
      setActiveDifficulty(savedSettings.difficulty);
      setSelectedTime(savedSettings.selectedTime);
      selectedTimeRef.current = savedSettings.selectedTime;
      setMaterialShown(savedSettings.materialShown);

      const saved = loadState<PersistedGame | null>(
        gameStorageKey,
        null,
        (value): value is PersistedGame | null => value === null || isPersistedGame(value),
      );
      setGame(saved?.game ?? createInitialState());
      setPast([]);
      setMoves(saved?.moves ?? []);
      setSelection(null);
      setPendingPromotion(null);
      setGameResult(null);
      setPartyStarted(false);
      setGameOwnerId(account?.id ?? null);
      setRestoredGame(Boolean(saved));
      setHasCustomPosition(saved?.hasCustomPosition ?? false);
      setActiveDifficulty(saved?.activeDifficulty ?? savedSettings.difficulty);
      if (saved) {
        setGameMode(saved.gameMode);
        setPlayerColor(saved.playerColor);
        setDifficulty(saved.difficulty);
        setSelectedTime(saved.selectedTime);
        selectedTimeRef.current = saved.selectedTime;
        setMaterialShown(saved.materialShown);
        whiteTimeRef.current = saved.whiteTime;
        blackTimeRef.current = saved.blackTime;
        setWhiteTime(saved.whiteTime);
        setBlackTime(saved.blackTime);
      } else {
        whiteTimeRef.current = savedSettings.selectedTime;
        blackTimeRef.current = savedSettings.selectedTime;
        setWhiteTime(savedSettings.selectedTime);
        setBlackTime(savedSettings.selectedTime);
      }
      setAutoSaveState("");
      setHintsUsed(0);
      setHintMessage("");
      setRestoredOwnerKey(gameStorageKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [account?.id, appearanceHydrated, authStatus, gameStorageKey, ownerKey, restoredOwnerKey, settingsStorageKey]);

  const visibleGame = isRestoring ? createInitialState() : game;
  const legalMoves = getLegalMoves(visibleGame);
  const outcome = gameOutcome(visibleGame);
  const check = isInCheck(visibleGame.board, visibleGame.turn);
  const isHumanTurn = gameMode === "pvp" || game.turn === playerColor;
  const botTurn = !isRestoring && partyStarted && !gameResult && gameMode === "pvc" && !isHumanTurn && !outcome;
  const partyInProgress = restoredGame || (partyStarted && !gameResult);

  const resetLocalGame = useCallback((ownerId: number | null = account?.id ?? null) => {
    if (isRestoring) return;
    botRequestId.current += 1;
    removeState(scopedStorageKey("chess.game.v1", ownerId));
    setGame(createInitialState());
    setPast([]);
    setMoves([]);
    setSelection(null);
    setPendingPromotion(null);
    setGameResult(null);
    setPartyStarted(false);
    setRestoredGame(false);
    setHasCustomPosition(false);
    setGameOwnerId(ownerId);
    setActiveDifficulty(difficulty);
    setAutoSaveState("");
    whiteTimeRef.current = selectedTimeRef.current;
    blackTimeRef.current = selectedTimeRef.current;
    setWhiteTime(selectedTimeRef.current);
    setBlackTime(selectedTimeRef.current);
    setGameNumber((number) => number + 1);
  }, [account?.id, difficulty, isRestoring]);

  async function authorizeGameStart(): Promise<boolean> {
    if (authStatus === "loading") return false;
    if (!account) return true;
    if (startRequestPending.current) return false;
    startRequestPending.current = true;
    setAutoSaveState("");
    try {
      const response = await fetch("/api/game/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "computer",
          requestKey: crypto.randomUUID(),
        }),
      });
      const data = await response.json() as {
        energy?: number | null;
        isPremium?: boolean;
        error?: string;
      };
      const energy = data.energy;
      if (typeof energy === "number") {
        setAccount((previous) => previous ? {
          ...previous,
          energy,
          is_premium: data.isPremium === true,
        } : previous);
      }
      if (!response.ok) throw new Error(data.error ?? "Не удалось начать игру.");
      return true;
    } catch (cause) {
      setAutoSaveState(cause instanceof Error ? cause.message : "Не удалось начать игру.");
      return false;
    } finally {
      startRequestPending.current = false;
    }
  }

  async function startNewGame() {
    if (isRestoring || startRequestPending.current) return;
    if (gameMode === "pvc" && !(await authorizeGameStart())) return;
    resetLocalGame(account?.id ?? null);
    setPartyStarted(true);
    setHintsUsed(0);
    setHintMessage("");
  }

  async function commitPlayerMove(move: ChessMove) {
    if (!partyStarted && gameMode === "pvc" && !(await authorizeGameStart())) return;
    const next = makeMove(game, move);
    if (next) {
      playMoveSound(ownerKey, game, move, next);
      if (!partyStarted) {
        setPartyStarted(true);
        setGameOwnerId(account?.id ?? null);
        setActiveDifficulty(difficulty);
      }
      setPast((previous) => [...previous, { game, moves }]);
      setMoves((previous) => [...previous, moveToUci(move)]);
      setGame(next);
      const result = resultFromOutcome(gameOutcome(next), next, playerColor);
      if (result) setGameResult(result);
    }
    setSelection(null);
    setPendingPromotion(null);
  }

  async function handleSquareClick(row: number, col: number) {
    if (isRestoring || restoredGame || gameResult || botTurn || !isHumanTurn || startRequestPending.current || pendingPromotion) return;
    unlockMoveSound(ownerKey);
    const piece = game.board[row][col];
    if (selection) {
      const matchingMoves = legalMoves.filter((candidate) =>
        candidate.from.row === selection.row && candidate.from.col === selection.col
        && candidate.to.row === row && candidate.to.col === col,
      );
      if (matchingMoves.length > 0) {
        if (matchingMoves.length > 1 && matchingMoves.some((candidate) => candidate.promotion)) {
          setPendingPromotion({
            from: selection,
            to: { row, col },
            color: game.turn,
          });
          return;
        }
        await commitPlayerMove(matchingMoves[0]);
      } else if (piece?.color === game.turn) {
        setSelection({ row, col });
      } else {
        setSelection(null);
      }
      return;
    }
    if (piece?.color === game.turn) setSelection({ row, col });
  }

  async function selectPromotionPiece(piece: PromotionPiece) {
    if (!pendingPromotion || isRestoring || gameResult || botTurn || !isHumanTurn || startRequestPending.current) {
      setPendingPromotion(null);
      return;
    }
    const move = legalMoves.find(
      (candidate) =>
        candidate.from.row === pendingPromotion.from.row &&
        candidate.from.col === pendingPromotion.from.col &&
        candidate.to.row === pendingPromotion.to.row &&
        candidate.to.col === pendingPromotion.to.col &&
        candidate.promotion === piece,
    );
    if (!move) {
      setPendingPromotion(null);
      setSelection(null);
      return;
    }
    await commitPlayerMove(move);
  }

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelection(null);
  }, []);

  function undoMove() {
    if (isRestoring || botTurn || !past.length || gameResult) return;
    const plies = gameMode === "pvc" ? Math.min(2, past.length) : 1;
    const snapshot = past[past.length - plies];
    setGame(snapshot.game);
    setMoves(snapshot.moves);
    setPast((previous) => previous.slice(0, -plies));
    setSelection(null);
    setPendingPromotion(null);
  }

  function changeDifficulty(level: number) {
    if (isRestoring || partyInProgress || (level === 20 && account?.is_premium !== true)) return;
    setDifficulty(level);
    setActiveDifficulty(level);
  }

  function changeGameMode(mode: GameMode) {
    if (isRestoring || partyInProgress) return;
    setGameMode(mode);
    if (mode === "pvp") setPlayerColor("white");
  }

  function changePlayerColor(color: PieceColor) {
    if (isRestoring || partyInProgress) return;
    setPlayerColor(color);
  }

  function setTime(seconds: number) {
    if (isRestoring || partyInProgress || !TIMES.includes(seconds)) return;
    setSelectedTime(seconds);
    selectedTimeRef.current = seconds;
    whiteTimeRef.current = seconds;
    blackTimeRef.current = seconds;
    setWhiteTime(seconds);
    setBlackTime(seconds);
  }

  function loadFenPosition(fen: string): boolean {
    if (isRestoring) return false;
    const loaded = stateFromFen(fen);
    if (!loaded || !loaded.board.some((rank) => rank.some((piece) => piece?.type === "king" && piece.color === "white"))
      || !loaded.board.some((rank) => rank.some((piece) => piece?.type === "king" && piece.color === "black"))) {
      return false;
    }
    setGame(loaded);
    setPast([]);
    setMoves([]);
    setSelection(null);
    setPendingPromotion(null);
    setGameResult(null);
    setPartyStarted(false);
    setRestoredGame(false);
    setHasCustomPosition(true);
    setGameOwnerId(account?.id ?? null);
    setActiveDifficulty(difficulty);
    setGameNumber((number) => number + 1);
    setTime(selectedTime);
    return true;
  }

  const continueRestoredGame = useCallback(() => {
    if (!restoredGame || isRestoring) return;
    setRestoredGame(false);
    setPartyStarted(true);
    setGameOwnerId(account?.id ?? null);
  }, [account?.id, isRestoring, restoredGame]);

  useEffect(() => {
    if (!botTurn) return;
    const requestId = ++botRequestId.current;
    const thinkingFrame = window.requestAnimationFrame(() => setBotThinking(true));
    const worker = new Worker(new URL("../../lib/chess/bot.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<ChessMove | null>) => {
      if (botRequestId.current !== requestId) return;
      setBotThinking(false);
      const normalized = normalizeBotMove(game, event.data, game.turn);
      const move = normalized ?? chooseBotMove(game, activeDifficulty, game.turn);
      if (!move) return;
      const next = makeMove(game, move);
      if (!next) return;
      playMoveSound(ownerKey, game, move, next);
      setPast((previous) => [...previous, { game, moves }]);
      setMoves((previous) => [...previous, moveToUci(move)]);
      setGame(next);
      const result = resultFromOutcome(gameOutcome(next), next, playerColor);
      if (result) setGameResult(result);
    };
    worker.onerror = () => setBotThinking(false);
    worker.postMessage({ state: game, difficulty: activeDifficulty, botColor: game.turn });
    return () => {
      window.cancelAnimationFrame(thinkingFrame);
      botRequestId.current += 1;
      worker.terminate();
    };
  }, [activeDifficulty, botTurn, game, moves, ownerKey, playerColor]);

  useEffect(() => {
    if (selectedTime === 0 || isRestoring || restoredGame || !partyStarted || gameResult || moves.length === 0) return;
    const timer = window.setInterval(() => {
      if (game.turn === "white") {
        const remaining = Math.max(0, whiteTimeRef.current - 1);
        whiteTimeRef.current = remaining;
        setWhiteTime(remaining);
        if (remaining === 0) {
          setPendingPromotion(null);
          setGameResult(game.turn === playerColor ? "loss" : "win");
        }
      } else {
        const remaining = Math.max(0, blackTimeRef.current - 1);
        blackTimeRef.current = remaining;
        setBlackTime(remaining);
        if (remaining === 0) {
          setPendingPromotion(null);
          setGameResult(game.turn === playerColor ? "loss" : "win");
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [game.turn, gameMode, gameResult, isRestoring, moves.length, partyStarted, playerColor, restoredGame, selectedTime]);

  useEffect(() => {
    if (!isRestoring && gameResult) removeState(gameStorageKey);
  }, [gameResult, gameStorageKey, isRestoring]);

  const latestStoredState = useRef<{ owner: string; settings: PersistedSettings; game: PersistedGame | null } | null>(null);

  useEffect(() => {
    if (isRestoring) return;
    const settings = {
      gameMode,
      playerColor,
      difficulty,
      selectedTime,
      materialShown,
    } satisfies PersistedSettings;
    const shouldSaveGame = !gameResult && !((!partyStarted || moves.length === 0) && !restoredGame && !hasCustomPosition);
    const savedGame = shouldSaveGame ? {
      game,
      moves,
      activeDifficulty,
      whiteTime,
      blackTime,
      hasCustomPosition,
      ...settings,
    } satisfies PersistedGame : null;
    latestStoredState.current = { owner: ownerKey, settings, game: savedGame };
    saveNow(settingsStorageKey, settings);
    if (savedGame) saveNow(gameStorageKey, savedGame);
    else removeState(gameStorageKey);
  }, [
    activeDifficulty,
    blackTime,
    difficulty,
    game,
    gameMode,
    gameResult,
    gameStorageKey,
    hasCustomPosition,
    isRestoring,
    materialShown,
    moves,
    ownerKey,
    partyStarted,
    playerColor,
    restoredGame,
    selectedTime,
    settingsStorageKey,
    whiteTime,
  ]);

  useEffect(() => {
    if (isRestoring) return;
    const saveLatest = () => {
      const latest = latestStoredState.current;
      if (!latest || latest.owner !== ownerKey) return;
      saveNow(settingsStorageKey, latest.settings);
      if (latest.game) saveNow(gameStorageKey, latest.game);
      else removeState(gameStorageKey);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") saveLatest();
    };
    window.addEventListener("pagehide", saveLatest);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", saveLatest);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [gameStorageKey, isRestoring, ownerKey, settingsStorageKey]);

  useEffect(() => {
    if (!gameResult || !partyStarted || !account || gameOwnerId !== account.id) return;
    const key = `${account.id}:${gameNumber}`;
    if (savedGames.current.has(key)) return;
    savedGames.current.add(key);
    const saveKey = saveKeys.current.get(key) ?? crypto.randomUUID();
    saveKeys.current.set(key, saveKey);
    setAutoSaveState("Сохраняем партию и обновляем Elo…");
    void fetch("/api/save-game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        result: gameResult,
        fen: stateToFen(game),
        moves: moves.join(" "),
        gameMode,
        playerColor,
        difficulty: activeDifficulty,
        saveKey,
      }),
    })
      .then(async (response) => {
        const data = await response.json() as {
          elo?: number;
          eloChange?: number;
          league?: string;
          verified?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error ?? `Ошибка запроса (${response.status}).`);
        if (typeof data.elo === "number") {
          setAccount((previous) => previous ? { ...previous, elo: data.elo!, league: data.league ?? previous.league } : previous);
        }
        setAutoSaveState(data.verified
          ? `Партия сохранена. Изменение Elo: ${data.eloChange && data.eloChange > 0 ? "+" : ""}${data.eloChange ?? 0}`
          : "Партия сохранена как локальный результат; Elo не изменён.");
      })
      .catch((error: unknown) => setAutoSaveState(error instanceof Error ? error.message : "Не удалось сохранить партию."));
  }, [account, activeDifficulty, game, gameMode, gameNumber, gameOwnerId, gameResult, moves, partyStarted, playerColor, setAccount]);

  const value: GameContextValue = {
    game: visibleGame,
    past: isRestoring ? [] : past,
    moves: isRestoring ? [] : moves,
    selection: isRestoring ? null : selection,
    pendingPromotion: isRestoring || gameResult ? null : pendingPromotion,
    gameMode: isRestoring ? DEFAULT_SETTINGS.gameMode : gameMode,
    playerColor: isRestoring ? DEFAULT_SETTINGS.playerColor : playerColor,
    difficulty: isRestoring ? DEFAULT_SETTINGS.difficulty : difficulty,
    activeDifficulty: isRestoring ? DEFAULT_SETTINGS.difficulty : activeDifficulty,
    partyStarted: isRestoring ? false : partyStarted,
    boardSize: isRestoring ? "medium" : boardSize,
    isRestoring,
    restoredGame: isRestoring ? false : restoredGame,
    gameResult: isRestoring ? null : gameResult,
    whiteTime: isRestoring ? DEFAULT_SETTINGS.selectedTime : whiteTime,
    blackTime: isRestoring ? DEFAULT_SETTINGS.selectedTime : blackTime,
    selectedTime: isRestoring ? DEFAULT_SETTINGS.selectedTime : selectedTime,
    autoSaveState: isRestoring ? "" : autoSaveState,
    hintsUsed: isRestoring ? 0 : hintsUsed,
    hintMessage: isRestoring ? "" : hintMessage,
    boardStyle: isRestoring ? "default" : boardStyle,
    coordinatesShown: isRestoring ? true : coordinatesShown,
    materialShown: isRestoring ? DEFAULT_SETTINGS.materialShown : materialShown,
    lightTheme,
    legalMoves, outcome, check, botTurn,
    botThinking: isRestoring ? false : botThinking,
    partyInProgress: isRestoring ? false : partyInProgress,
    setBoardSize: setAppearanceBoardSize, setHintsUsed, setHintMessage, setSelection, setGameResult, handleSquareClick,
    selectPromotionPiece, cancelPromotion, startNewGame, resetLocalGame,
    undoMove, changeDifficulty, changeGameMode, changePlayerColor, setTime, loadFenPosition,
    setBoardStyle: setAppearanceBoardStyle,
    setCoordinatesShown: setAppearanceCoordinates,
    setMaterialShown,
    setLightTheme: setAppearanceTheme,
    continueRestoredGame,
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const context = useContext(GameContext);
  if (!context) throw new Error("useGame must be used within GameProvider.");
  return context;
}
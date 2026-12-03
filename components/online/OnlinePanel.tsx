"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Board from "@/components/chess/Board";
import PromotionModal, { type PromotionPiece } from "@/components/chess/PromotionModal";
import { stateFromFen } from "@/lib/chess/board";
import { moveToUci } from "@/lib/chess/moves";
import { gameOutcome, getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { ChessMove, PieceColor, Square } from "@/lib/chess/types";
import { LiaGlobeSolid, LiaUserSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";
import { useOwnerKey } from "@/components/AuthProvider";
import { uciToMove } from "@/lib/chess/moves";
import { playMoveSound, unlockMoveSound } from "@/lib/sound";

type Account = {
  id: number;
  username: string;
  elo: number;
  league: string;
  energy: number;
  is_premium: boolean;
};
type PlayerStatus = { username: string; connected: boolean } | null;
type RoomState = {
  roomId: string;
  color: PieceColor | null;
  started: boolean;
  finished: boolean;
  winner: PieceColor | "draw" | null;
  drawOfferedBy: PieceColor | null;
  version: number;
  turn: PieceColor;
  fen: string;
  moves: string[];
  lastMoveUci: string | null;
  players: { white: PlayerStatus; black: PlayerStatus };
};

function roomTokenKey(roomId: string): string {
  return `chess-room.v1:${roomId}`;
}

function readRoomToken(roomId: string): string | null {
  try {
    return sessionStorage.getItem(roomTokenKey(roomId));
  } catch (error) {
    console.error("Could not read room reconnect token:", error);
    return null;
  }
}

function saveRoomToken(roomId: string, token: string): void {
  try {
    sessionStorage.setItem(roomTokenKey(roomId), token);
  } catch (error) {
    console.error("Could not save room reconnect token:", error);
  }
}

function removeRoomToken(roomId: string): void {
  try {
    sessionStorage.removeItem(roomTokenKey(roomId));
  } catch (error) {
    console.error("Could not remove room reconnect token:", error);
  }
}

function migrateLegacyRoomTokens(): void {
  try {
    const legacyKeys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith("chess-room:")) legacyKeys.push(key);
    }

    for (const key of legacyKeys) {
      const roomId = key.slice("chess-room:".length);
      const token = localStorage.getItem(key);
      if (token) saveRoomToken(roomId, token);
      localStorage.removeItem(key);
    }
  } catch (error) {
    console.error("Could not migrate legacy room reconnect tokens:", error);
  }
}

async function readRoomResponse<T>(
  response: Response,
  onEnergy?: (energy: number, isPremium: boolean) => void,
): Promise<T> {
  const data = (await response.json()) as T & {
    error?: string;
    energy?: number;
    isPremium?: boolean;
  };
  if (typeof data.energy === "number") {
    onEnergy?.(data.energy, data.isPremium === true);
  }
  if (!response.ok) throw new Error(data.error ?? `Ошибка запроса (${response.status}).`);
  return data;
}

export default function OnlinePanel({
  account,
  onProfile,
}: {
  account: Account | null;
  onProfile: (profile: Partial<Pick<Account, "elo" | "league" | "energy" | "is_premium">>) => void;
}) {
  const { t } = useLanguage();
  const ownerKey = useOwnerKey();
  const [roomId, setRoomId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [playerToken, setPlayerToken] = useState("");
  const [room, setRoom] = useState<RoomState | null>(null);
  const [selection, setSelection] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [status, setStatus] = useState("Создайте комнату или введите ссылку приглашения.");
  const [busy, setBusy] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const mountedLinkHandled = useRef(false);
  const roomRef = useRef<RoomState | null>(null);

  const game = useMemo(() => room ? stateFromFen(room.fen) : null, [room]);
  const legalMoves = useMemo(
    () => (game ? getLegalMoves(game) : []),
    [game],
  );
  const canPlay = Boolean(
    room && game && playerToken && room.started && !room.finished &&
      room.color === room.turn && !gameOutcome(game),
  );
  const activePromotion = canPlay && room?.color ? pendingPromotion : null;

  useEffect(() => {
    migrateLegacyRoomTokens();
  }, []);

  const acceptRoomState = useCallback((incoming: RoomState) => {
    const current = roomRef.current;
    if (
      current &&
      current.roomId === incoming.roomId &&
      incoming.moves.length > current.moves.length &&
      incoming.lastMoveUci
    ) {
      const previousGame = stateFromFen(current.fen);
      const move = uciToMove(incoming.lastMoveUci);
      const nextGame = previousGame && move ? makeMove(previousGame, move) : null;
      if (previousGame && move && nextGame) {
        playMoveSound(ownerKey, previousGame, move, nextGame);
      }
    }
    if (
      !current ||
      incoming.roomId !== current.roomId ||
      incoming.version > current.version
    ) {
      roomRef.current = incoming;
      setRoom(incoming);
      setSelection(null);
      setPendingPromotion(null);
    } else if (incoming.version === current.version) {
      roomRef.current = incoming;
      setRoom(incoming);
    }
    setRoomId(incoming.roomId);
  }, [ownerKey]);

  const loadRoom = useCallback(async (id: string, token: string) => {
    const response = await fetch(
      `/api/room/${encodeURIComponent(id)}/state?token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    );
    const data = await readRoomResponse<{ state: RoomState }>(response);
    acceptRoomState(data.state);
  }, [acceptRoomState]);

  const join = useCallback(async (rawCode: string) => {
    const id = rawCode.trim().match(/(?:\?|&)room=([a-f0-9]{12})/i)?.[1] ??
      rawCode.trim().match(/^[a-f0-9]{12}$/i)?.[0];
    if (!id) throw new Error("Введите 12-значный код комнаты или ссылку приглашения.");

    const stored = readRoomToken(id);
    if (stored) {
      try {
        await loadRoom(id, stored);
        setPlayerToken(stored);
        setStatus("Вы вернулись в комнату.");
        return;
      } catch {
        removeRoomToken(id);
      }
    }

    const response = await fetch(`/api/room/${encodeURIComponent(id)}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await readRoomResponse<{
      playerToken: string;
      color: PieceColor;
      state: RoomState;
      energy?: number;
      isPremium?: boolean;
    }>(response, (energy, isPremium) => onProfile({ energy, is_premium: isPremium }));
    setPlayerToken(data.playerToken);
    saveRoomToken(id, data.playerToken);
    acceptRoomState(data.state);
    setStatus("Вы присоединились к партии.");
  }, [acceptRoomState, loadRoom, onProfile]);

  useEffect(() => {
    if (mountedLinkHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("room");
    if (!id) return;
    const timer = window.setTimeout(() => {
      if (mountedLinkHandled.current) return;
      mountedLinkHandled.current = true;
      setJoinCode(id);
      void join(id).catch((cause: unknown) => {
        setStatus(cause instanceof Error ? cause.message : "Не удалось подключиться к комнате.");
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [join]);

  useEffect(() => {
    if (!roomId || !playerToken || roomRef.current?.finished) return;
    let active = true;
    let timer = 0;
    const poll = async () => {
      try {
        const response = await fetch(
          `/api/room/${encodeURIComponent(roomId)}/state?token=${encodeURIComponent(playerToken)}`,
          { cache: "no-store" },
        );
        const data = await readRoomResponse<{ state: RoomState }>(response);
        if (active) {
          acceptRoomState(data.state);
          if (data.state.finished && account) {
            const profileResponse = await fetch(
              "/api/profile",
              { cache: "no-store" },
            );
            const profile = await readRoomResponse<{
              elo: number;
              league: string;
            }>(profileResponse);
            if (active) onProfile(profile);
          }
          if (data.state.finished) window.clearInterval(timer);
        }
      } catch (cause) {
        if (active) setStatus(cause instanceof Error ? cause.message : "Связь с комнатой потеряна.");
      }
    };
    timer = window.setInterval(() => void poll(), 1800);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [roomId, playerToken, acceptRoomState, account, onProfile]);

  const finish = useCallback(async (result: "win" | "loss" | "draw") => {
    if (!roomId || !playerToken || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/room/${encodeURIComponent(roomId)}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerToken, result }),
      });
      const data = await readRoomResponse<{
        success: boolean;
        drawOffered?: boolean;
        state: RoomState;
        profile?: { elo: number; league: string };
      }>(response);
      acceptRoomState(data.state);
      if (data.profile) onProfile(data.profile);
      setStatus(
        data.drawOffered
          ? "Предложение ничьей отправлено. Ожидается ответ соперника."
          : data.success
            ? "Партия завершена."
            : status,
      );
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Не удалось завершить партию.");
    } finally {
      setBusy(false);
    }
  }, [acceptRoomState, busy, onProfile, playerToken, roomId, status]);

  useEffect(() => {
    if (!room || !game || !room.started || room.finished || !room.winner || busy) return;
    const result = room.winner === "draw"
      ? "draw"
      : room.winner === room.color
        ? "win"
        : "loss";
    const timer = window.setTimeout(() => void finish(result), 0);
    return () => window.clearTimeout(timer);
  }, [room, game, busy, finish]);

  async function create() {
    unlockMoveSound(ownerKey);
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/room/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await readRoomResponse<{
        roomId: string;
        playerToken: string;
        state: RoomState;
        energy?: number;
        isPremium?: boolean;
      }>(response, (energy, isPremium) => onProfile({ energy, is_premium: isPremium }));
      setPlayerToken(data.playerToken);
      saveRoomToken(data.roomId, data.playerToken);
      setJoinCode(data.roomId);
      acceptRoomState(data.state);
      window.history.replaceState(null, "", `${window.location.pathname}?room=${encodeURIComponent(data.roomId)}`);
      setStatus("Комната создана. Отправьте сопернику код или ссылку.");
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Не удалось создать комнату.");
    } finally {
      setBusy(false);
    }
  }

  async function joinFromInput() {
    unlockMoveSound(ownerKey);
    setBusy(true);
    setStatus("");
    try {
      await join(joinCode);
      const id = joinCode.trim().match(/(?:\?|&)room=([a-f0-9]{12})/i)?.[1] ??
        joinCode.trim().match(/^[a-f0-9]{12}$/i)?.[0];
      if (id) window.history.replaceState(null, "", `${window.location.pathname}?room=${encodeURIComponent(id)}`);
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Не удалось присоединиться.");
    } finally {
      setBusy(false);
    }
  }

  function clickSquare(row: number, col: number) {
    if (!canPlay || !game || !room || activePromotion) return;
    unlockMoveSound(ownerKey);
    const piece = game.board[row][col];
    if (!selection) {
      if (piece?.color === room.color) setSelection({ row, col });
      return;
    }
    const matchingMoves = legalMoves.filter(
      (candidate) =>
        candidate.from.row === selection.row && candidate.from.col === selection.col &&
        candidate.to.row === row && candidate.to.col === col,
    );
    if (!matchingMoves.length) {
      setSelection(piece?.color === room.color ? { row, col } : null);
      return;
    }
    if (matchingMoves.length > 1 && matchingMoves.some((candidate) => candidate.promotion)) {
      setPendingPromotion({ from: selection, to: { row, col } });
      return;
    }
    setSelection(null);
    void sendMove(matchingMoves[0]);
  }

  function handleSelectPromotion(piece: PromotionPiece) {
    if (!activePromotion) return;
    const move = legalMoves.find(
      (candidate) =>
        candidate.from.row === activePromotion.from.row &&
        candidate.from.col === activePromotion.from.col &&
        candidate.to.row === activePromotion.to.row &&
        candidate.to.col === activePromotion.to.col &&
        candidate.promotion === piece,
    );
    setPendingPromotion(null);
    setSelection(null);
    if (move) void sendMove(move);
  }

  async function sendMove(move: ChessMove) {
    if (!room || !playerToken) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/room/${encodeURIComponent(room.roomId)}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerToken,
          expectedVersion: room.version,
          move: moveToUci(move),
        }),
      });
      const data = await readRoomResponse<{ state: RoomState }>(response);
      acceptRoomState(data.state);
      setStatus("Ход отправлен.");
    } catch (cause) {
      setStatus(cause instanceof Error ? cause.message : "Не удалось отправить ход.");
      if (roomId && playerToken) void loadRoom(roomId, playerToken);
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!roomId) return;
    const link = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("Ссылка скопирована.");
    } catch (cause) {
      console.error("Could not copy room link:", cause);
      setCopyStatus(link);
    }
  }

  const drawButtonLabel = room?.drawOfferedBy && room.drawOfferedBy !== room.color
    ? t("Принять ничью")
    : t("Предложить ничью");

  return (
    <div className="online-panel">
      <h2><LiaGlobeSolid aria-hidden="true" /> {t("Игра с другом")}</h2>
      <div className="online-actions">
        <button type="button" onClick={create} disabled={busy}>{t("Создать комнату")}</button>
        <input
          value={joinCode}
          onChange={(event) => setJoinCode(event.target.value)}
          placeholder={t("Код комнаты или ссылка")}
          aria-label={t("Код комнаты или ссылка")}
        />
        <button type="button" onClick={joinFromInput} disabled={busy || !joinCode.trim()}>
          {t("Присоединиться")}
        </button>
      </div>
      {room && (
        <>
          <div className="online-room-link-row">
            <input readOnly aria-label={t("Ссылка для приглашения")} value={`${typeof window === "undefined" ? "" : `${window.location.origin}${window.location.pathname}`}?room=${room.roomId}`} />
            <button type="button" onClick={copyInvite}>{t("Копировать ссылку")}</button>
            <span>{t("Код")}: {room.roomId}</span>
          </div>
          <p className="online-room-status" aria-live="polite">
            {room.finished
              ? room.winner === "draw" ? t("Партия завершилась вничью.") : `${t("Победили")} ${t(room.winner === "white" ? "белые" : "чёрные")}.`
              : !room.started
                ? t("Ожидаем второго игрока…")
                : room.drawOfferedBy
                  ? room.drawOfferedBy === room.color ? t("Вы предложили ничью.") : t("Соперник предлагает ничью.")
                  : room.turn === room.color ? t("Ваш ход.") : t("Ход соперника.")}
          </p>
          <div className="online-player-status">
            <span><LiaUserSolid aria-hidden="true" /> {room.players.white?.username ?? "—"}</span>
            <span><LiaUserSolid aria-hidden="true" /> {room.players.black?.username ?? t("Ожидает игрока")}</span>
          </div>
          {game && (
            <div className="board-wrapper">
              <Board
                game={game}
                legalMoves={legalMoves}
                selection={selection}
                size="medium"
                boardStyle="default"
                boardId="online-board"
                coordinatesShown
                orientation={room.color ?? "white"}
                disabled={!canPlay || busy || Boolean(activePromotion)}
                onSquareClick={clickSquare}
              />
              {activePromotion && room.color && (
                <PromotionModal
                  color={room.color}
                  onSelect={handleSelectPromotion}
                  onCancel={() => {
                    setPendingPromotion(null);
                    setSelection(null);
                  }}
                />
              )}
            </div>
          )}
          {room.moves.length > 0 && <p className="online-moves">{room.moves.join(" · ")}</p>}
          {room.started && !room.finished && (
            <div className="button-row online-game-actions">
              <button onClick={() => void finish("draw")} disabled={busy || room.drawOfferedBy === room.color}>
                {drawButtonLabel}
              </button>
              <button className="danger" onClick={() => void finish("loss")} disabled={busy}>{t("Сдаться")}</button>
            </div>
          )}
        </>
      )}
      <p className="online-room-status" aria-live="polite">{t(status)}</p>
      {copyStatus && <p className="online-room-status">{t(copyStatus)}</p>}
      {!account && <p className="online-note">{t("Гости могут играть онлайн; для рейтинга войдите в аккаунт.")}</p>}
    </div>
  );
}
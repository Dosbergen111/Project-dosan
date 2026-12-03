import { scopedStorageKey, loadState } from "@/lib/storage";
import { gameOutcome, isInCheck } from "@/lib/chess/rules";
import type { ChessMove, GameState } from "@/lib/chess/types";

type PanelSettings = { soundsEnabled: boolean };

function isPanelSettings(value: unknown): value is PanelSettings {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return typeof (value as Record<string, unknown>).soundsEnabled === "boolean";
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  try {
    audioContext ??= new AudioContext();
    return audioContext;
  } catch (error) {
    console.warn("Web Audio is unavailable; chess move sounds are disabled.", error);
    return null;
  }
}

function soundEnabled(ownerKey: string): boolean {
  return loadState<PanelSettings>(
    scopedStorageKey("chess.settings-panel.v1", ownerKey),
    { soundsEnabled: true },
    isPanelSettings,
  ).soundsEnabled;
}

export function unlockMoveSound(ownerKey: string): void {
  if (!soundEnabled(ownerKey)) return;
  const context = getAudioContext();
  if (context?.state === "suspended") {
    void context.resume().catch((error: unknown) => {
      console.warn("Could not resume chess move audio.", error);
    });
  }
}

function tone(
  context: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  volume: number,
  wave: OscillatorType = "sine",
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export function playMoveSound(
  ownerKey: string,
  before: GameState,
  move: ChessMove,
  after: GameState,
): void {
  if (!soundEnabled(ownerKey)) return;
  const context = getAudioContext();
  if (!context) return;
  unlockMoveSound(ownerKey);

  const now = context.currentTime;
  if (gameOutcome(after)) {
    tone(context, 392, now, 0.24, 0.065);
    tone(context, 494, now + 0.06, 0.28, 0.06);
    tone(context, 587, now + 0.12, 0.34, 0.055);
    return;
  }
  if (isInCheck(after.board, after.turn)) {
    tone(context, 880, now, 0.09, 0.055, "triangle");
    tone(context, 660, now + 0.1, 0.13, 0.05, "triangle");
    return;
  }
  const piece = before.board[move.from.row][move.from.col];
  const isCapture = Boolean(before.board[move.to.row][move.to.col]) ||
    (piece?.type === "pawn" && move.from.col !== move.to.col && before.enPassant?.row === move.to.row && before.enPassant.col === move.to.col);
  tone(context, isCapture ? 190 : 620, now, isCapture ? 0.14 : 0.065, isCapture ? 0.07 : 0.045, isCapture ? "triangle" : "sine");
}

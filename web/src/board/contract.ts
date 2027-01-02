// Contract between the board (web/src/board) and the screens (web/src/ui).
import type { GameEvent, GameView, Move, Seat, TrapKind, Unsprung } from '../net/protocol';

export interface EventBatch { seq: number; events: GameEvent[]; view: GameView }

export interface BoardProps {
  // View to show when no batch is animating.
  view: GameView;
  // Batch to animate. The board calls onBatchDone(seq) when it has finished.
  batch: EventBatch | null;
  onBatchDone: (seq: number) => void;
  // Seat drawn at the bottom-left. Null draws seat 0 there.
  me: Seat | null;
  names: Record<Seat, string>;
  // Set while this screen may move. The board highlights the movable tokens.
  moving: { onMove: (m: Move) => void } | null;
  // Set while this screen hides its trap. Only the cell being chosen is marked.
  // `trap` is the chosen type, only with mixed traps.
  // `taken` is the cell of this player's first trap while they hide the second.
  placing: { cell: number | null; taken?: number | null; seat: Seat; trap?: TrapKind; onTapCell: (cell: number) => void } | null;
  // The results: traps that never went off, each with a ring in the owner's colour.
  reveal?: Unsprung[];
}

export interface DiceProps {
  die: number | null; // the face to show; null keeps the last one, resting
  id: number; // differs from roll to roll, so that a new roll tumbles
  seat: Seat; // colour of the roller
  canRoll: boolean; // a tap rolls at once
  onRoll: () => void;
}

// web/src/board/index.ts must export:
//   Board: React.FC<BoardProps>
//   Dice: React.FC<DiceProps>
//   Emblem: React.FC<{ seat: Seat; size?: number; mood?: 'calm' | 'laugh' | 'sad' }>
//   TrapIcon: React.FC<{ kind: TrapKind; size?: number }>
//   sound: { setEnabled(on: boolean): void; isEnabled(): boolean; unlock(): void; tap(): void; win(): void }

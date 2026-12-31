// Contract between the board (web/src/board) and the screens (web/src/ui).
import type { GameEvent, GameView, Move, Seat, TrapKind } from '../net/protocol';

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
  // Set while this screen may move. The board highlights movable tokens for the die.
  moving: { die: number | null; onMove: (m: Move) => void } | null;
  // Set while this screen is placing markers.
  // `trap` is the chosen type of the real one, only with mixed traps.
  placing: { cells: number[]; real: number | null; seat: Seat; trap?: TrapKind; onTapCell: (cell: number) => void } | null;
}

export interface DiceProps {
  dice: [number, number] | null;
  seat: Seat; // colour of the roller
  canRoll: boolean;
  onRoll: () => void;
  usable: [boolean, boolean]; // dice with a legal move
  selected: number | null;
  onSelect: (die: number) => void;
}

// web/src/board/index.ts must export:
//   Board: React.FC<BoardProps>
//   Dice: React.FC<DiceProps>
//   Emblem: React.FC<{ seat: Seat; size?: number; mood?: 'calm' | 'laugh' | 'sad' }>
//   TrapIcon: React.FC<{ kind: TrapKind; size?: number }>
//   sound: { setEnabled(on: boolean): void; isEnabled(): boolean; unlock(): void; tap(): void; win(): void }

// Choosing three marker cells and which one is the real trap.
export interface Choice {
  cells: number[]; // up to 3, in the order tapped
  real: number | null; // one of `cells`
}

export const NO_CHOICE: Choice = { cells: [], real: null };
export const MARKERS = 3;

export function tapCell(choice: Choice, cell: number, placeable: readonly number[]): Choice {
  const { cells } = choice;
  if (cells.includes(cell)) {
    return cells.length < MARKERS ? { cells: cells.filter((c) => c !== cell), real: null } : { cells, real: cell };
  }
  if (cells.length === MARKERS || !placeable.includes(cell)) return choice;
  return { cells: [...cells, cell], real: null };
}

export type Step = 'pick' | 'arm' | 'confirm';

export function stepOf({ cells, real }: Choice): Step {
  if (cells.length < MARKERS) return 'pick';
  return real === null ? 'arm' : 'confirm';
}

// Random cells on three different sides: a spread-out set is a decent bluff.
export function surprise(placeable: readonly number[], random: () => number = Math.random): Choice {
  const sides = [0, 1, 2, 3];
  sides.splice(Math.floor(random() * 4), 1);
  const cells = sides.map((side) => {
    const options = placeable.filter((c) => Math.floor(c / 13) === side);
    return options[Math.floor(random() * options.length)]!;
  });
  return { cells, real: cells[Math.floor(random() * cells.length)]! };
}

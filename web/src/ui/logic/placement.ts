// A random cell for those who cannot decide where to hide their trap.
export const surprise = (placeable: readonly number[], random: () => number = Math.random): number =>
  placeable[Math.floor(random() * placeable.length)]!;

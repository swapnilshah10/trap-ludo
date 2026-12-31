const KEY = 'trapludo.tutorial';

// Storage throws in some private modes. The flag then lasts for this visit only.
let seenThisVisit = false;

export function tutorialSeen(): boolean {
  if (seenThisVisit) return true;
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  seenThisVisit = true;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Nothing to do: seenThisVisit covers it.
  }
}

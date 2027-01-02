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

// The open lesson of this tab, so that a reload goes on where it was.
const LESSON = 'trapludo.lesson';
export interface Lesson<S = unknown> { end: 'play' | 'page'; at?: S }

export const keptLesson = {
  get<S>(): Lesson<S> | null {
    try {
      return JSON.parse(sessionStorage.getItem(LESSON) ?? 'null') as Lesson<S> | null;
    } catch {
      return null;
    }
  },
  set(lesson: Lesson | null): void {
    try {
      if (lesson) sessionStorage.setItem(LESSON, JSON.stringify(lesson));
      else sessionStorage.removeItem(LESSON);
    } catch {
      // Storage is blocked: a reload starts at the front again.
    }
  },
};

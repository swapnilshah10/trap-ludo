// The choice between Auto, Light and Dark. public/theme.js puts it on <html>.
import { create } from 'zustand';
import { savedTheme, type ThemeChoice } from '../net/storage';

export const useTheme = create<{ choice: ThemeChoice }>(() => ({ choice: savedTheme.get() }));

export function chooseTheme(choice: ThemeChoice): void {
  savedTheme.save(choice);
  useTheme.setState({ choice });
  window.dispatchEvent(new Event('theme-choice'));
}

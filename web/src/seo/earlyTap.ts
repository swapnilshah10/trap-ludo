// The start screen comes with the page, so somebody may press a button before
// the app runs. theme.js keeps the words on that button, and the same button of
// the app is pressed here.
export function replayEarlyTap(): void {
  const words = document.documentElement.dataset.tapped;
  delete document.documentElement.dataset.tapped;
  if (words) [...document.querySelectorAll<HTMLButtonElement>('#root button')].find((b) => b.textContent === words)?.click();
}

export const CODE_LENGTH = 5;

// Reads a room code from what somebody typed or pasted: the code itself in any
// case and with spaces, a room link, or a whole message with a link in it.
export function readCode(text: string): string {
  const link = /\/r\/([a-z]+)/i.exec(text)?.[1];
  if (!link && text.includes('/')) return ''; // some other link
  return (link ?? text).replace(/[^a-z]/gi, '').slice(0, CODE_LENGTH).toUpperCase();
}

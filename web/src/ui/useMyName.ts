import { create } from 'zustand';
import { useMe } from '../account';
import { savedName } from '../net/storage';

const NAME_LENGTH = 16;

// What was typed during this visit, and the account it was typed under.
const useTyped = create<{ name: string; account: string | null } | null>(() => null);

// The name to play under: what the player typed in this visit, else the name
// of the account, else the name this browser used last.
export function useMyName(): [name: string, change: (name: string) => void] {
  const account = useMe().me?.user?.name ?? null;
  const typed = useTyped();
  const name = typed && typed.account === account ? typed.name : account ?? savedName.get();
  const change = (next: string) => {
    useTyped.setState({ name: next, account }, true);
    savedName.save(next.trim());
  };
  return [[...name].slice(0, NAME_LENGTH).join(''), change];
}

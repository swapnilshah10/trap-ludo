// The room options in words. Classic is the default and needs no words.
import { t } from '../../i18n';
import type { Options, TrapKind } from '../../net/protocol';

export const CLASSIC: Options = { length: 'normal', teams: false, traps: 'classic', pieces: 2 };

export const PIECES = [1, 2, 3, 4] as const;
export const piecesText = (n: number) => (n === 1 ? t('1 piece and 2 traps each') : t('{n} pieces each', { n }));

export interface OptionInfo { key: keyof Options; on: boolean; name: string; about: string; needs?: string }

export const optionList = (o: Options): OptionInfo[] => [
  { key: 'length', on: o.length === 'blitz', name: t('Blitz'), about: o.teams ? t('2 minutes on the clock. Then the team that got furthest wins.') : t('2 minutes on the clock. Then whoever got furthest wins.') },
  { key: 'teams', on: o.teams, name: t('Teams'), about: t('2 against 2. Partners win together.'), needs: t('Needs 4 players.') },
  { key: 'traps', on: o.traps === 'mixed', name: t('Mixed traps'), about: t('Choose what your trap does: send home, freeze, swap places or steal a turn.') },
];

export const optionsOn = (o: Options): OptionInfo[] => optionList(o).filter((x) => x.on);

export const TRAP_KINDS: { kind: TrapKind; name: string; about: string }[] = [
  { kind: 'home', name: t('Send home'), about: t('Their token goes back to the yard.') },
  { kind: 'freeze', name: t('Freeze'), about: t('They miss their next turn.') },
  { kind: 'swap', name: t('Swap'), about: t('Swap places if it helps you. If not, they go home.') },
  { kind: 'steal', name: t('Steal'), about: t('Their turn ends and you play one at once.') },
];

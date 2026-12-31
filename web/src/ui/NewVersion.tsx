import { t } from '../i18n';
import { useGame } from '../net/game';
import { reloadFresh, useUpdate } from '../pwa/updates';
import { Button } from './controls';

/**
 * This page is older than the room. A reload keeps the seat. During a game it
 * only shows when the server has sent something that this page does not know.
 */
export function NewVersion({ urgentOnly = false }: { urgentOnly?: boolean }) {
  const outdated = useGame((s) => s.outdated);
  const waiting = useUpdate((s) => s.waiting !== null);
  if (!outdated && (urgentOnly || !waiting)) return null;
  return (
    <div className="new-version" role="status">
      <span>{t('There is a newer version of the game. Your seat stays yours.')}</span>
      <Button onClick={() => void reloadFresh()}>{t('Reload')}</Button>
    </div>
  );
}

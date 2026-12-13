import { useState } from 'react';
import { restartToUpdate, useAppUpdate } from './appUpdate.ts';
import { t } from './i18n.ts';
import { AppButton } from './ui/AppButton.tsx';
import { ArrowDownTrayIcon } from './ui/icons.tsx';

/**
 * The bar's word of a newer desktop app (appUpdate.ts), small and tinted as Öppna presentation: Uppdatera restarts
 * into the downloaded version; Ny version opens its release in the system browser. Nothing in a browser.
 */
export function AppUpdateButton() {
  const update = useAppUpdate();
  const [restarting, setRestarting] = useState(false);
  if (!update) return null;
  const small = 'h-8! touch:h-11! px-3!';
  if (update.kind === 'available') {
    return (
      <AppButton href={update.url} target="_blank" rel="noreferrer" variant="secondary" className={small} title={t('update.availableHint', { v: update.version })} data-testid="app-update">
        <ArrowDownTrayIcon className="size-4" />
        {t('update.available')}
      </AppButton>
    );
  }
  return (
    <AppButton
      variant="secondary"
      className={small}
      loading={restarting}
      title={t('update.readyHint', { v: update.version })}
      data-testid="app-update"
      onClick={() => {
        setRestarting(true);
        void restartToUpdate().then((ok) => !ok && setRestarting(false));
      }}
    >
      {!restarting && <ArrowDownTrayIcon className="size-4" />}
      {t('update.ready')}
    </AppButton>
  );
}

import { useState } from 'react';
import { restartToUpdate, useAppUpdate } from './appUpdate.ts';
import { t } from './i18n.ts';
import { AppButton } from './ui/AppButton.tsx';
import { ArrowDownTrayIcon } from './ui/icons.tsx';

/**
 * The bar's word of a newer desktop app (appUpdate.ts), small and tinted as Öppna presentation: Starta om för att
 * uppdatera restarts into the downloaded version; Ny version opens its release in the system browser. Nothing in a
 * browser.
 */
export function AppUpdateButton() {
  const update = useAppUpdate();
  const [restarting, setRestarting] = useState(false);
  if (!update) return null;
  const common = { variant: 'secondary', className: 'h-8! touch:h-11! px-3!', 'data-testid': 'app-update' } as const;
  const icon = !restarting && <ArrowDownTrayIcon className="size-4" />;
  if (update.kind === 'available') {
    return (
      <AppButton {...common} href={update.url} target="_blank" rel="noreferrer" title={t('update.availableHint', { v: update.version })}>
        {icon}
        {t('update.available')}
      </AppButton>
    );
  }
  const restart = () => {
    setRestarting(true);
    void restartToUpdate().then((ok) => !ok && setRestarting(false));
  };
  return (
    <AppButton {...common} loading={restarting} title={t('update.readyHint', { v: update.version })} onClick={restart}>
      {icon}
      {t('update.ready')}
    </AppButton>
  );
}

import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { useConfirm } from '../ui/Dialog.tsx';
import { TopLine } from '../ui/TopLine.tsx';
import { startDemoAgain, WEBSITE } from './demo.ts';

const PILL = 'shrink-0 rounded-full bg-white/20 hover:bg-white/30 px-3 py-0.5 cursor-pointer text-white no-underline';

/**
 * The demo's band at the window's top, on every page and above any dialog (docs/demo.md): that it is a demo and where
 * its data is; Börja om, which asks first; and the way back to the website, in this tab (the website opened the demo
 * in one of its own). What needs an account says so where it is (NotInDemo.tsx).
 */
export function DemoBand() {
  const { dialog, ask } = useConfirm();
  const again = async () => {
    if (await ask({ title: t('demo.startAgainTitle'), text: t('demo.startAgainText'), confirm: t('demo.startAgain') })) startDemoAgain();
  };
  return (
    <>
      <TopLine testId="demo-band" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1 bg-sky-600 text-white text-xs font-medium">
        {(shown) => (
          <>
            <span className="text-center">{t('demo.band')}</span>
            <span className="flex gap-2">
              <AppButton variant="plain" tabIndex={shown ? undefined : -1} className={PILL} onClick={() => void again()}>
                {t('demo.startAgain')}
              </AppButton>
              <AppButton variant="plain" tabIndex={shown ? undefined : -1} className={PILL} href={WEBSITE}>
                {t('demo.toWebsite')}
              </AppButton>
            </span>
          </>
        )}
      </TopLine>
      {dialog}
    </>
  );
}

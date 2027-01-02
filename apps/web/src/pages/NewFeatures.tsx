import { useEffect, useState } from 'react';
import type { NewFeatureChoices } from '@gp/core';
import { api } from '../auth/api.ts';
import { errorText } from '../auth/errors.ts';
import { t } from '../i18n.ts';
import { removeAsk, useConfirm } from '../ui/Dialog.tsx';
import { EmptySmall } from '../ui/Empty.tsx';
import { CAPTION, GROUP_ROW } from '../ui/Group.tsx';
import { AdjustmentsIcon, ClockIcon } from '../ui/icons.tsx';
import { ListCard, ListLinkRow, MENU_CARD } from '../ui/List.tsx';
import { MoreMenu } from '../ui/MoreMenu.tsx';
import { PageContainer, PageHeader } from '../ui/PageContainer.tsx';
import { loadingText } from '../ui/playful.ts';
import { href } from '../ui/router.ts';
import { useToast } from '../ui/Toast.tsx';
import { featureTitle, onForAny, onText, plannedText } from './newFeatureTexts.ts';
import { load } from './Orgs.tsx';

// Nya funktioner, the Superadmin's (docs/new-features.md, "Choices"): each feature not approved yet, whom it is on for
// and when it starts for the next. Online only: the choices are the server's, and no device keeps them.

const GREY = 'text-secondary text-stone-500 dark:text-stone-400';
const FOOTER = `px-4 ${GREY}`;

function FeatureRow({ feature }: { feature: NewFeatureChoices }) {
  const planned = plannedText(feature);
  return (
    <ListLinkRow
      href={href({ page: 'newFeature', id: feature.id })}
      start={<span aria-hidden="true" className={`self-start mt-2 size-2 shrink-0 rounded-full ${onForAny(feature) ? 'bg-green-500' : 'bg-stone-300 dark:bg-stone-600'}`} />}
      title={featureTitle(feature)}
      subtitle={
        <>
          <span className={`block truncate ${GREY}`}>{onText(feature)}</span>
          {planned && (
            <span className="flex items-start gap-1 whitespace-normal text-secondary text-sky-700 dark:text-sky-400">
              <ClockIcon className="size-3.5 shrink-0 mt-0.5" />
              <span>{planned}</span>
            </span>
          )}
        </>
      }
    />
  );
}

/** The names with choices that this server has no code for: approved since, or a version not deployed. */
function Gone({ features, onRemoved }: { features: NewFeatureChoices[]; onRemoved: (id: string) => void }) {
  const toast = useToast();
  const { dialog, ask } = useConfirm();
  const remove = async (id: string) => {
    try {
      const r = await api('DELETE', `/api/new-feature-choices/${encodeURIComponent(id)}`);
      if (r.error) toast(errorText(r), 'warning');
      else onRemoved(id);
    } catch {
      toast(t('auth.offline'), 'warning');
    }
  };
  return (
    <section aria-label={t('newFeatures.goneTitle')} className="space-y-1.5">
      <h2 className={CAPTION}>{t('newFeatures.goneTitle')}</h2>
      <ul className={`${MENU_CARD} divide-y-[0.5px] divide-separator`}>
        {features.map((f) => {
          const n = f.orgs.length + f.users.length + (f.everyone ? 1 : 0);
          return (
            <li key={f.id} className={`${GROUP_ROW} pr-2`}>
              <span className="min-w-0">
                <span className="block truncate font-mono text-sm">{f.id}</span>
                <span className={`block ${GREY}`}>{n === 1 ? t('newFeatures.goneChoice1') : t('newFeatures.goneChoices', { n })}</span>
              </span>
              <MoreMenu name={f.id} choices={[{ label: t('newFeatures.goneRemove'), danger: true, onChoose: () => void ask(removeAsk(t('newFeatures.goneRemoveText', { name: f.id }), f.id, () => remove(f.id))) }]} />
            </li>
          );
        })}
      </ul>
      <div className={FOOTER}>{t('newFeatures.goneFooter')}</div>
      {dialog}
    </section>
  );
}

/** The list of them. */
export function NewFeatures() {
  const [features, setFeatures] = useState<NewFeatureChoices[] | string | null>(null);
  useEffect(() => {
    void load<NewFeatureChoices[]>('/api/new-feature-choices').then(setFeatures);
  }, []);
  const all = Array.isArray(features) ? features : [];
  const known = all.filter((f) => f.feature);
  const gone = all.filter((f) => !f.feature);
  return (
    <PageContainer>
      <PageHeader title={t('newFeatures.title')} />
      {typeof features === 'string' && <p className="px-5 text-sm text-red-500 dark:text-red-400">{features}</p>}
      {features === null && <div className="loading-line px-7 py-4 text-stone-400">{loadingText()}</div>}
      {!!known.length && (
        <section className="space-y-1.5">
          <ListCard label={t('newFeatures.title')}>
            {known.map((f) => (
              <FeatureRow key={f.id} feature={f} />
            ))}
          </ListCard>
          <div className={FOOTER}>{t('newFeatures.listFooter')}</div>
        </section>
      )}
      {Array.isArray(features) && !known.length && <EmptySmall icon={<AdjustmentsIcon className="size-8 mb-2 text-stone-300 dark:text-stone-600" />} title={t('newFeatures.empty')} />}
      {!!gone.length && <Gone features={gone} onRemoved={(id) => setFeatures(all.filter((f) => f.id !== id))} />}
    </PageContainer>
  );
}

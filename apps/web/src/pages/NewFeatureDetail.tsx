import { useEffect, useState } from 'react';
import type { NewFeatureChoiceRequest, NewFeatureDetail as Feature, NewFeatureKind, NewFeatureStart, NewFeatureTarget } from '@gp/core';
import { api } from '../auth/api.ts';
import { errorText } from '../auth/errors.ts';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { removeAsk, useConfirm } from '../ui/Dialog.tsx';
import { ACTION_ROW, DANGER_ROW, GROUP_ROW, Group } from '../ui/Group.tsx';
import { ClockIcon } from '../ui/icons.tsx';
import { MoreMenu } from '../ui/MoreMenu.tsx';
import { DetailHeader, PageContainer } from '../ui/PageContainer.tsx';
import { loadingText } from '../ui/playful.ts';
import { href } from '../ui/router.ts';
import { useToast } from '../ui/Toast.tsx';
import { PickTarget, StartSheet } from './NewFeatureSheets.tsx';
import { changeText, dayText, featureTitle, timeText } from './newFeatureTexts.ts';
import { load } from './Orgs.tsx';

// One new feature (docs/new-features.md, "Choices"): whom it is on for, each with a ⋯ to change when it starts or take
// it away; who changed it last; and Ta bort alla val. Every change is the server's to make, and its answer is what the
// page shows next, so it never shows a choice that was not saved.

const GREY = 'text-secondary text-stone-500 dark:text-stone-400';

/** Whom a choice is for; everyone has no id. */
type Whom = { kind: 'everyone'; name: string } | { kind: 'org' | 'user'; id: string; name: string };

/** What is open over the page: picking whom to add, or when the feature starts for them (`back`: after picking). */
type Step = { pick: 'org' | 'user' } | { when: Whom; startsAt: number | null; isNew: boolean; back?: 'org' | 'user' };

/** The feature's address on the server, or one choice's. */
const pathOf = (feature: string, whom?: Whom) =>
  ['/api/new-feature-choices', feature, ...(whom ? [whom.kind, ...(whom.kind === 'everyone' ? [] : [whom.id])] : [])].map((p, i) => (i ? encodeURIComponent(p) : p)).join('/');

const requestOf = (whom: Whom, startsAt: number | 'now'): NewFeatureChoiceRequest => (whom.kind === 'everyone' ? { kind: 'everyone', startsAt } : { kind: whom.kind, id: whom.id, startsAt });

/** One choice: whom it is for, whether it is on or when it starts, and its ⋯. */
function ChoiceRow({ whom, sub, choice, onWhen, onNow, onRemove }: { whom: Whom; sub?: string; choice: NewFeatureStart; onWhen: () => void; onNow: () => void; onRemove: () => void }) {
  const { startsAt } = choice;
  return (
    <div className={`${GROUP_ROW} pr-2`} data-testid="new-feature-choice">
      <span className="flex-1 min-w-0">
        <span className="block truncate">{whom.name}</span>
        {sub && <span className={`block ${GREY}`}>{sub}</span>}
        {startsAt !== null && (
          <span className="flex items-center gap-1 text-secondary text-sky-700 dark:text-sky-400">
            <ClockIcon className="size-3.5 shrink-0" />
            {t('newFeatures.startsAt', { time: timeText(startsAt) })}
          </span>
        )}
      </span>
      {startsAt === null && <span className="text-stone-500 dark:text-stone-400">{t('newFeatures.on')}</span>}
      <MoreMenu
        name={whom.name}
        choices={[
          ...(startsAt === null ? [] : [{ label: t('newFeatures.turnOnNow'), onChoose: onNow }]),
          { label: t('newFeatures.changeStart'), onChoose: onWhen },
          { label: t('common.remove'), danger: true, onChoose: onRemove },
        ]}
      />
    </div>
  );
}

export function NewFeatureDetail({ id }: { id: string }) {
  const [feature, setFeature] = useState<Feature | string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const toast = useToast();
  const { dialog, ask } = useConfirm();
  useEffect(() => {
    void load<Feature>(pathOf(id)).then(setFeature);
  }, [id]);

  /** Makes a change; the text of what went wrong, else null, the page then showing the server's answer. */
  const change = async (method: 'PUT' | 'DELETE', path: string, body?: NewFeatureChoiceRequest): Promise<string | null> => {
    try {
      const r = await api<Feature>(method, path, body);
      if (r.error) return errorText(r);
      setFeature(r.body);
      return null;
    } catch {
      return t('auth.offline');
    }
  };
  /** One from a menu, which has nowhere of its own to say what went wrong. */
  const changeOrSay = async (...args: Parameters<typeof change>) => {
    const wrong = await change(...args);
    if (wrong) toast(wrong, 'warning');
  };

  // A name this server has no code for has no page: its choices are removed in the list.
  if (feature === null || typeof feature === 'string' || !feature.feature)
    return (
      <PageContainer>
        <DetailHeader backHref={href({ page: 'newFeatures' })} title="" className="px-5" />
        <div className={`px-7 ${feature ? 'text-red-500 dark:text-red-400' : 'loading-line text-stone-400'}`}>{feature === null ? loadingText() : typeof feature === 'string' ? feature : t('newFeatures.goneTitle')}</div>
      </PageContainer>
    );

  const title = featureTitle(feature);
  const row = (whom: Whom, choice: NewFeatureStart, sub?: string) => (
    <ChoiceRow
      key={whom.kind === 'everyone' ? '' : whom.id}
      whom={whom}
      sub={sub}
      choice={choice}
      onWhen={() => setStep({ when: whom, startsAt: choice.startsAt, isNew: false })}
      onNow={() => void changeOrSay('PUT', pathOf(id), requestOf(whom, 'now'))}
      onRemove={() => void changeOrSay('DELETE', pathOf(id, whom))}
    />
  );
  const rows = (kind: Exclude<NewFeatureKind, 'everyone'>, targets: NewFeatureTarget[]) => targets.map((o) => row({ kind, id: o.id, name: o.name }, o, o.orgs?.join(', ')));
  const everyone: Whom = { kind: 'everyone', name: t('newFeatures.everyone') };
  const removeAll = () => void ask(removeAsk(t('newFeatures.removeAllText', { name: title }), title, () => changeOrSay('DELETE', pathOf(id))));
  return (
    <PageContainer>
      <DetailHeader backHref={href({ page: 'newFeatures' })} title={title} className="px-5" />
      <Group footer={t('newFeatures.meta', { n: feature.feature.issue, date: dayText(feature.feature.added) })}>
        {feature.everyone ? (
          row(everyone, feature.everyone, feature.everyone.bySetting ? t('newFeatures.bySetting') : undefined)
        ) : (
          <AppButton variant="plain" className={ACTION_ROW} onClick={() => setStep({ when: everyone, startsAt: null, isNew: true })}>
            {t('newFeatures.turnOnAll')}
          </AppButton>
        )}
      </Group>
      <Group title={t('newFeatures.orgs')} footer={t('newFeatures.orgsFooter')}>
        {rows('org', feature.orgs)}
        <AppButton variant="plain" className={ACTION_ROW} onClick={() => setStep({ pick: 'org' })}>
          {t('newFeatures.addOrg')}
        </AppButton>
      </Group>
      <Group title={t('newFeatures.users')} footer={t('newFeatures.usersFooter')}>
        {rows('user', feature.users)}
        <AppButton variant="plain" className={ACTION_ROW} onClick={() => setStep({ pick: 'user' })}>
          {t('newFeatures.addUser')}
        </AppButton>
      </Group>
      {!!feature.changes.length && (
        <Group title={t('newFeatures.changes')}>
          {feature.changes.map((c, i) => (
            <div key={i} className={GROUP_ROW}>
              <span className="min-w-0">
                <span className="block">{changeText(c)}</span>
                <span className={`block ${GREY}`}>{[...(c.by ? [c.by] : []), timeText(c.at)].join(' · ')}</span>
              </span>
            </div>
          ))}
        </Group>
      )}
      {(feature.everyone || !!feature.orgs.length || !!feature.users.length) && (
        <Group>
          <AppButton variant="plain" className={DANGER_ROW} onClick={removeAll}>
            {t('newFeatures.removeAll')}
          </AppButton>
        </Group>
      )}
      {step && 'pick' in step && (
        <PickTarget
          key={step.pick}
          kind={step.pick}
          taken={(step.pick === 'org' ? feature.orgs : feature.users).map((o) => o.id)}
          onPick={(o) => setStep({ when: { kind: step.pick, id: o.id, name: o.name }, startsAt: null, isNew: true, back: step.pick })}
          onClose={() => setStep(null)}
        />
      )}
      {step && 'when' in step && (
        <StartSheet
          name={step.when.name}
          startsAt={step.startsAt}
          isNew={step.isNew}
          back={!!step.back}
          onSave={async (startsAt) => {
            const wrong = await change('PUT', pathOf(id), requestOf(step.when, startsAt));
            if (!wrong) setStep(null);
            return wrong;
          }}
          onClose={() => setStep(step.back ? { pick: step.back } : null)}
        />
      )}
      {dialog}
    </PageContainer>
  );
}

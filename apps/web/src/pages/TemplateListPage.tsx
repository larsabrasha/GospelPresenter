import type { ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AddButton } from '../ui/AddButton.tsx';
import { AppButton } from '../ui/AppButton.tsx';
import { EmptyPicture, PICTURE } from '../ui/Empty.tsx';
import { ChevronLeftIcon, TemplatesPicture } from '../ui/icons.tsx';
import { CARD, ListCard } from '../ui/List.tsx';
import { PageContainer, PageHeader } from '../ui/PageContainer.tsx';
import { loadingText } from '../ui/playful.ts';
import { href } from '../ui/router.ts';
import { ROUND_BACK } from '../ui/glass.ts';

/**
 * Presentationsmallar's and Händelsemallar's page, one layout (Lars, 2026-12-07: they differed): a round ‹ alone, back
 * to the start page; the large title with + in its row and what the templates are for under it; then the templates,
 * or, with none, the picture an empty page has with Skapa mall. + is Skapa on both.
 */
export function TemplateListPage({ title, intro, onAdd, emptyTitle, count, children }: { title: string; intro: string; onAdd: () => void; emptyTitle: string; count: number | undefined; children: ReactNode }) {
  return (
    <PageContainer>
      <a href={href({ page: 'presentations' })} aria-label={t('nav.backToPresentations')} title={t('nav.backToPresentations')} className={`self-start ml-2 ${ROUND_BACK}`}>
        <ChevronLeftIcon className="size-5" />
      </a>
      <div className="space-y-1">
        <PageHeader title={title} large>
          <AddButton label={t('common.create')} onClick={onAdd} />
        </PageHeader>
        <p className="px-5 text-sm text-stone-500 dark:text-stone-400">{intro}</p>
      </div>
      {count === undefined && (
        <div className={CARD}>
          <div className="loading-line px-5 py-4 text-stone-400 text-sm">{loadingText()}</div>
        </div>
      )}
      {count === 0 && (
        <EmptyPicture picture={<TemplatesPicture className={PICTURE} />} title={emptyTitle}>
          <AppButton onClick={onAdd}>{t('templates.createTitle')}</AppButton>
        </EmptyPicture>
      )}
      {!!count && <ListCard label={title}>{children}</ListCard>}
    </PageContainer>
  );
}

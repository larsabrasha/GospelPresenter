import type { ReactNode } from 'react';
import { t } from '../i18n.ts';
import { AddButton } from '../ui/AddButton.tsx';
import { AppButton } from '../ui/AppButton.tsx';
import { EmptyPicture, PICTURE } from '../ui/Empty.tsx';
import { ChevronLeftIcon, DocumentDuplicateIcon, TemplatesPicture } from '../ui/icons.tsx';
import { CARD, ListCard } from '../ui/List.tsx';
import { PageContainer, PageHeader, PageIntroProvider } from '../ui/PageContainer.tsx';
import { loadingText } from '../ui/playful.ts';
import { href } from '../ui/router.ts';
import { ROUND_BACK } from '../ui/glass.ts';

// The page's title is always the card's here: no bar names the page as it scrolls away, as Inställningar's does.
const noBar = () => {};

/**
 * Presentationsmallar's and Händelsemallar's page, one layout (Lars, 2026-12-07: they differed): a round ‹ back to the
 * start page and + (Skapa) in one row; under them the card a page in Inställningar has at its top, the icon in
 * `colour`, the title and what the templates are for (Lars, 2026-12-10); then the templates, or, with none, the
 * picture an empty page has with Skapa mall.
 */
export function TemplateListPage({ title, intro, colour, onAdd, emptyTitle, count, children }: { title: string; intro: string; colour: string; onAdd: () => void; emptyTitle: string; count: number | undefined; children: ReactNode }) {
  return (
    <PageContainer>
      <div className="flex items-center justify-between px-2">
        <a href={href({ page: 'presentations' })} data-back aria-label={t('nav.backToPresentations')} title={t('nav.backToPresentations')} className={ROUND_BACK}>
          <ChevronLeftIcon className="size-5" />
        </a>
        <AddButton label={t('common.create')} onClick={onAdd} />
      </div>
      <PageIntroProvider value={{ icon: DocumentDuplicateIcon, colour, text: intro, onTitleInView: noBar }}>
        <PageHeader title={title} />
      </PageIntroProvider>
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

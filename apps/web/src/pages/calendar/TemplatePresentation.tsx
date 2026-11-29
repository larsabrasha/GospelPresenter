import { useDataReading, useDb } from '../../db/react.tsx';
import { listTemplates } from '../../db/queries.ts';
import { t } from '../../i18n.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { Group, GROUP_ROW, PopUp } from '../../ui/Group.tsx';
import type { EventPage } from './data.ts';

/**
 * An event template's presentation (docs/planning.md, "Templates"; Lars, 2026-11-29): the presentation template its
 * events get a presentation from when made, so Ny händelse from Gudstjänst gives the event its tasks and its running
 * order in one tap; Ingen for none.
 */
export function TemplatePresentation({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const templates = useDataReading(listTemplates, [], ['presentations']);
  const set = (presentationId: string) => void trySave(db.mutate('setTemplatePresentation', { id: page.id, presentationId: presentationId || null, at: Date.now() }));
  return (
    <Group title={t('event.screen')} footer={t('eventTemplate.presentationHint')}>
      <label className={GROUP_ROW}>
        <span>{t('eventTemplate.presentation')}</span>
        <PopUp value={page.presentation?.id ?? ''} onChange={(e) => set(e.target.value)}>
          <option value="">{t('eventTemplate.noPresentation')}</option>
          {templates?.map((tp) => (
            <option key={tp.id} value={tp.id}>
              {tp.name}
            </option>
          ))}
        </PopUp>
      </label>
    </Group>
  );
}

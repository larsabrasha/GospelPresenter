import type { Presentation } from '@gp/core';
import { useState } from 'react';
import { useDataReading } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ROUND_CLOSE } from '../../ui/glass.ts';
import { CheckIcon, ClockIcon, DocumentDuplicateIcon, MusicalNoteIcon, PencilIcon, PlusIcon, PrinterIcon, TrashIcon } from '../../ui/icons.tsx';
import { navigate } from '../../ui/router.ts';
import { Sheet } from '../../ui/Sheet.tsx';
import { EventInfo } from '../calendar/EventInfo.tsx';
import { CALENDAR_READS, presentationEvent } from '../calendar/data.ts';
import { RemotePanel } from '../live/RemotePanel.tsx';
import { MenuGroup, MenuRow } from '../live/phone/MenuRows.tsx';
import { InfoEdit, ThemeRow } from './InfoEdit.tsx';
import { OfflineGroup } from './OfflineStatus.tsx';
import { DEMO } from '../../demo/demo.ts';
import { NotInDemoRow } from '../../demo/NotInDemo.tsx';

/**
 * A presentation's info, from its name and time in the bar, a sheet as its other sheets (Lars, 2026-11-29: one text
 * for more about the event and the presentation, the rest of the page quiet). In it, as text: the event it belongs to,
 * when and where and who does what (or Lägg i kalendern), and its description; then Noter och länkar; Redigera detaljer
 * for a template, the theme and Spara offline; while this window presents it Fjärrstyrning and Anslut tillfällig utgång;
 * Skriv ut and Spara som mall; Historik; to the trash last. Which of them it has is the page's: it
 * gives a handler only for those. The event is changed on its own page only, which its box opens (Lars, 2026-12-12: two
 * forms for one event read as two things); the presentation's theme is then a row of the sheet. One without an event has
 * the pen at the top right, ✕ then at the left as iOS's sheets (Lars, 2026-11-29), which turns its name, date, theme
 * and description into fields that save as they change (InfoEdit), ✓ back; a template has Redigera detaljer instead.
 */
export function PresentationInfo({
  presentation: p,
  manage,
  offline,
  remote,
  onClose,
  onDetails,
  onMaterials,
  onSaveAsTemplate,
  onPairScreen,
  onPrint,
  onTrash,
}: {
  presentation: Presentation;
  /** Whether Lägg i kalendern is offered: for whoever may change the presentation. */
  manage: boolean;
  /** Whether Spara offline is offered: not on a template, nor in the host's own window. */
  offline: boolean;
  /** Fjärrstyrning, while this window presents it and the organisation lets it be turned on. */
  remote?: { sessionId: string; always: boolean };
  onClose: () => void;
  /** Redigera detaljer, a template's dialog: a presentation has the pen instead. */
  onDetails?: () => void;
  onMaterials?: () => void;
  onSaveAsTemplate?: () => void;
  onPairScreen?: () => void;
  /** Skriv ut…: the running order with its texts, or Spara som PDF in the system's dialog. */
  onPrint: () => void;
  onTrash?: () => void;
}) {
  const [pressed, setEditing] = useState(false);
  const event = useDataReading((d) => presentationEvent(d, p.id), [p.id], CALENDAR_READS);
  // A date given in the edit mode makes the event: the sheet then shows it, as its page is where it is changed.
  const editing = pressed && event === null;
  // Drawn once it is known whether there is an event, so the pen and ✕ do not move after the sheet opens.
  if (event === undefined) return null;
  const pen = manage && !p.isTemplate && event === null && (
    <AppButton
      variant="plain"
      aria-label={editing ? t('presentation.editDone') : t('presentation.edit')}
      title={editing ? t('presentation.editDone') : t('presentation.edit')}
      aria-pressed={editing}
      onClick={() => setEditing(!editing)}
      className={`${ROUND_CLOSE} ${editing ? 'bg-sky-500! text-white!' : ''}`}
    >
      {editing ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
    </AppButton>
  );
  return (
    <Sheet title={p.name} onClose={onClose} trailing={pen || undefined}>
      <div className="flex flex-col gap-5" data-testid="info-sheet">
        {!p.isTemplate && !editing && <EventInfo presentation={p} manage={manage} />}
        {editing && (
          <div className="flex flex-col gap-5" data-testid="info-edit">
            <InfoEdit presentation={p} />
          </div>
        )}
        {!editing && p.description && (
          <p className="rounded-[1.375rem] bg-sheet-cell px-4 py-3.5 text-[15px] whitespace-pre-line select-text" data-testid="description-sheet">
            {p.description}
          </p>
        )}
        {/* Grouped as iOS's sheets are (Lars, 2026-12-16): Noter och länkar on its own under the event, as it is used on
            the day; then the presentation's settings with this device's; live's; what is made of it; Historik; and
            Radera last. */}
        <MenuGroup>
          {onMaterials && (
            <MenuRow icon={<MusicalNoteIcon className="size-5" />} onClick={onMaterials}>
              {t('material.title')}
            </MenuRow>
          )}
        </MenuGroup>
        <OfflineGroup presentation={p} offline={offline}>
          {/* A template has no pen: its details are its own dialog's. */}
          {onDetails && (
            <MenuRow icon={<PencilIcon className="size-5" />} onClick={onDetails}>
              {t('presentation.editDetails')}
            </MenuRow>
          )}
          {manage && !!event && <ThemeRow presentation={p} />}
        </OfflineGroup>
        {/* A phone's control and another screen go through the server: the demo names them, and says so (docs/demo.md). */}
        {DEMO && (remote || onPairScreen) && (
          <MenuGroup>
            {remote && <NotInDemoRow label={t('remote.allow')} />}
            {onPairScreen && <NotInDemoRow label={t('pairScreen.title')} />}
          </MenuGroup>
        )}
        {!DEMO && remote && <RemotePanel id={p.id} sessionId={remote.sessionId} always={remote.always} />}
        {!DEMO && onPairScreen && (
          <MenuGroup>
            <MenuRow icon={<PlusIcon className="size-5" />} onClick={onPairScreen}>
              {t('pairScreen.title')}
            </MenuRow>
          </MenuGroup>
        )}
        <MenuGroup>
          <MenuRow icon={<PrinterIcon className="size-5" />} onClick={onPrint}>
            {t('print.action')}
          </MenuRow>
          {onSaveAsTemplate && (
            <MenuRow icon={<DocumentDuplicateIcon className="size-5" />} onClick={onSaveAsTemplate}>
              {t('templates.saveAsMenu')}
            </MenuRow>
          )}
        </MenuGroup>
        {/* A template keeps no history (docs/planning.md, "History"). */}
        {!p.isTemplate && (
          <MenuGroup>
            <MenuRow icon={<ClockIcon className="size-5" />} onClick={() => navigate({ page: 'presentationHistory', id: p.id })}>
              {t('history.title')}
            </MenuRow>
          </MenuGroup>
        )}
        {onTrash && (
          <MenuGroup>
            <MenuRow danger icon={<TrashIcon className="size-5" strokeWidth={1.5} />} onClick={onTrash}>
              {t(p.isTemplate ? 'templates.trash' : 'presentation.trash')}
            </MenuRow>
          </MenuGroup>
        )}
      </div>
    </Sheet>
  );
}

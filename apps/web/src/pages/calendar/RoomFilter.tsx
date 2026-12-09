import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CHIP, CHIP_OFF, CHIP_ON, POPOVER, TICK_ROW, usePopover } from '../../ui/filterChip.ts';
import { ChevronDownIcon } from '../../ui/icons.tsx';
import type { Room } from './data.ts';
import { NO_ROOM } from './week.ts';
import { TickAll } from './TickAll.tsx';
import { roomName } from './WeekDay.tsx';

// Lokaler among the start page's filters (docs/planning.md, "Search and quick filters"; Lars, 2026-12-08: beside
// Kalendrar, not over Vecka alone): the rooms ticked in a dropdown, as iPhone's Calendar keeps its calendars behind a
// button (Lars, 2026-11-30), the events without a room a box of their own. The colours are the calendars', so the
// rooms have none.

/** The rooms and Utan lokal, in the order the list ticks them. */
export const roomIds = (rooms: Room[]) => [...rooms.map((r) => r.id), NO_ROOM];

/** The rooms as boxes to tick, with Utan lokal last. */
function RoomChecks({ rooms, hidden, onFlip }: { rooms: Room[]; hidden: ReadonlySet<string>; onFlip: (id: string) => void }) {
  return (
    <ul aria-label={t('rooms.title')} className="space-y-0.5">
      {roomIds(rooms).map((id) => (
        <li key={id}>
          <label className={TICK_ROW}>
            <input type="checkbox" className="size-4 cursor-pointer" checked={!hidden.has(id)} onChange={() => onFlip(id)} />
            <span className="truncate">{roomName(rooms, id)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** A chip that says which rooms are shown, Alla lokaler, one room's name or how many, opening the list to tick. */
export function RoomFilter({ rooms, hidden, onHidden }: { rooms: Room[]; hidden: ReadonlySet<string>; onHidden: (ids: string[]) => void }) {
  const { open, toggle, button, box, style } = usePopover(280);
  const shown = roomIds(rooms).filter((id) => !hidden.has(id));
  const text = !hidden.size ? t('week.allRooms') : shown.length === 1 ? roomName(rooms, shown[0]!) : t('week.someRooms', { n: shown.length });
  const flip = (id: string) => onHidden(hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id]);
  return (
    <>
      <AppButton variant="plain" ref={button} aria-haspopup="dialog" aria-expanded={open} className={`${CHIP} px-3.5 max-w-60 ${hidden.size ? CHIP_ON : CHIP_OFF}`} onClick={toggle}>
        <span className="sr-only">{`${t('rooms.title')}: `}</span>
        <span className="truncate">{text}</span>
        <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
      </AppButton>
      {open && (
        <div ref={box} role="dialog" aria-label={t('rooms.title')} className={POPOVER} style={style}>
          <TickAll all={!hidden.size} none={!shown.length} onAll={(on) => onHidden(on ? [] : roomIds(rooms))} />
          <RoomChecks rooms={rooms} hidden={hidden} onFlip={flip} />
        </div>
      )}
    </>
  );
}

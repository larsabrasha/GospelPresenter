import { entryText, type ItemSlides, type Presentation, type PresentationItem } from '@gp/core';
import { t } from '../../i18n.ts';
import { whenText, type EventPage } from '../calendar/data.ts';
import { fullDate } from '../dashboard.ts';

/** A heading of the printout. */
const H2 = 'text-[13pt] font-bold mt-5 mb-1.5 break-after-avoid';

/**
 * A presentation printed (Lars, 2026-11-29: the running order with its texts, for the musicians and whoever reads):
 * its name, when and where and the event's Medverkande, the description, then the items in order, a heading as a
 * heading and the others numbered, each with its note and, for a song or a Bible reading, its text as its slides have
 * it, each part's label over it. Pictures, audio and video are their titles only.
 */
export function PresentationPrint({ presentation: p, event, items, slides }: { presentation: Presentation; event: EventPage | null; items: PresentationItem[]; slides: Map<string, ItemSlides> }) {
  const when = event
    ? [event.date ? fullDate(event.date) : '', whenText(event), event.where]
    : [p.eventDate ? fullDate(p.eventDate) : '', p.time, p.location];
  const description = event?.description ?? p.description;
  // Each item's number in the order, the headings left out.
  const numbers = new Map(items.filter((i) => i.type !== 'header').map((i, k) => [i.id, k + 1]));
  return (
    <article>
      <h1 className="text-[20pt] font-bold">{p.name}</h1>
      {when.some(Boolean) && <p>{when.filter(Boolean).join(' · ')}</p>}
      {!!event?.fields.length && (
        <section>
          <h2 className={H2}>{t('event.who')}</h2>
          <table className="border-collapse">
            <tbody>
              {event.fields.map((f) => (
                <tr key={f.id}>
                  <td className="pr-6 py-0.5 align-top text-stone-600">{f.name}</td>
                  <td className="py-0.5">{f.entries.length ? f.entries.map(entryText).join(', ') : t('calendar.missingCell')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {description && <p className="mt-4 whitespace-pre-line">{description}</p>}
      {items.map((item) => {
        if (item.type === 'header')
          return (
            <h2 key={item.id} className={`${H2} border-b border-stone-400 pb-1`}>
              {item.title}
            </h2>
          );
        const texts = item.type === 'song' || item.type === 'bible' ? (slides.get(item.id)?.slides ?? []).filter((s) => s.text.trim()) : [];
        return (
          <section key={item.id} className="mt-3">
            <h3 className="font-semibold break-after-avoid">
              {numbers.get(item.id)}. {item.title}
            </h3>
            {item.note && <p className="italic text-stone-600">{item.note}</p>}
            {texts.map((s) => (
              <div key={s.key} className="mt-2 break-inside-avoid">
                {s.label && <p className="text-[9pt] font-semibold uppercase text-stone-600">{s.label.text}</p>}
                <p className="whitespace-pre-line">{s.text}</p>
              </div>
            ))}
          </section>
        );
      })}
    </article>
  );
}

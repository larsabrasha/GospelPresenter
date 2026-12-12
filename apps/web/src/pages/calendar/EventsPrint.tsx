import { entryText } from '@gp/core';
import { t } from '../../i18n.ts';
import { cellDate } from '../dashboard.ts';
import { whenText, type TableData } from './data.ts';

const TH = 'text-left text-[9pt] font-semibold uppercase border-b border-stone-500 px-1.5 py-1 align-bottom';
const TD = 'border-b border-stone-300 px-1.5 py-1 align-top';

/**
 * The start page's events printed (Lars, 2026-11-29: as the church's sheet), what the list shows, its filters and
 * month too: a row per event, the date and time, the title and place, and a column per kind of Medverkande among them,
 * a cell with no one in it a dash and one the event has no field for empty. `title` says what it is. The paper's
 * margin is the table's own (Lars, 2026-12-12: no address or date of the browser's on the paper): the page has none, so
 * a browser has no room for its header and footer, and a row of the head and of the foot, repeated on every page, keep
 * MARGIN at its top and foot; the title is in the head, so every page says what it is.
 */
const MARGIN = '16mm';
export function EventsPrint({ title, data, today }: { title: string; data: TableData; today: string }) {
  const columns = data.columns.filter((c) => data.rows.some((r) => r.cells[c]));
  const across = columns.length + 2;
  return (
    <article style={{ paddingInline: MARGIN }}>
      <style>{'@page { margin: 0; }'}</style>
      <table className="w-full border-collapse text-[9.5pt]">
        <thead>
          <tr aria-hidden>
            <td colSpan={across} style={{ height: MARGIN }} />
          </tr>
          <tr>
            <th colSpan={across} className="text-left text-[16pt] font-bold pb-3">
              {title}
            </th>
          </tr>
          <tr>
            <th className={TH}>{t('calendar.column.when')}</th>
            <th className={TH}>{t('calendar.column.title')}</th>
            {columns.map((c) => (
              <th key={c} className={TH}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.id} className="break-inside-avoid">
              <td className={`${TD} whitespace-nowrap`}>
                {r.date ? cellDate(r.date, today) : ''}
                <br />
                {whenText(r)}
              </td>
              <td className={TD}>
                {r.title || t('calendar.untitled')}
                {r.where && <div className="text-stone-600">{r.where}</div>}
              </td>
              {columns.map((c) => {
                const cell = r.cells[c];
                return (
                  <td key={c} className={TD}>
                    {cell ? (cell.entries.length ? cell.entries.map(entryText).join(', ') : <span className="text-stone-500">{t('calendar.missingCell')}</span>) : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot aria-hidden>
          <tr>
            <td colSpan={across} style={{ height: MARGIN }} />
          </tr>
        </tfoot>
      </table>
    </article>
  );
}

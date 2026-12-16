import type { ReactNode } from 'react';
import { AppButton } from '../ui/AppButton.tsx';
import { RowChevron } from '../ui/List.tsx';

/** An output's row: its kind's icon, its name and a line under it, its status at the end, if any; a tap opens it. */
export function OutputRow({ icon, name, line, status, live, label, onOpen }: { icon: ReactNode; name: string; line?: string | null; status?: string; live: boolean; label: string; onOpen: () => void }) {
  return (
    <li aria-label={name}>
      <AppButton variant="plain" aria-label={label} className="flex items-center gap-3 w-full px-4 min-h-12 py-2 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]" onClick={onOpen}>
        <span className={`shrink-0 ${live ? 'text-green-500' : 'text-stone-300 dark:text-stone-600'}`}>{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block truncate">{name}</span>
          {line && <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{line}</span>}
        </span>
        {status && <span className={`text-sm ${live ? 'text-green-600 dark:text-green-400' : 'text-stone-400 dark:text-stone-500'}`}>{status}</span>}
        <RowChevron />
      </AppButton>
    </li>
  );
}

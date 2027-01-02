import { useState } from 'react';
import { useDb } from '../db/react.tsx';
import { isHostWindow } from '../hostWindow.ts';
import { isTextKey, t } from '../i18n.ts';
import { saveBlob } from '../media/download.ts';
import { exportName, exportOrg, OrgExportError, type OrgExportProgress } from '../media/orgExport.ts';
import { whileHolding } from '../newBuild.ts';

type At = 'idle' | 'running' | 'done' | 'failed';

function errorText(e: unknown): string {
  const reason = e instanceof OrgExportError ? e.reason : e instanceof Error ? e.message : String(e);
  // A computer used without an account syncs with nothing one sees (issue 153).
  if (reason === 'not-synced' && isHostWindow()) return t('orgExport.notSaved');
  const key = `orgExport.error.${reason}`;
  const text = isTextKey(key) ? t(key) : reason;
  return e instanceof OrgExportError && e.detail ? `${text} (${e.detail})` : text;
}

const progressText = (p: OrgExportProgress | null) =>
  !p ? t('orgExport.files', { done: 0, total: 0 }) : p.step === 'files' ? t('orgExport.files', { done: p.done, total: p.total }) : t('orgExport.zip', { done: p.done, total: p.total });

/** The organisation saved as a zip file (orgExport.ts), and how it goes: `text` says it, null before the first time. */
export function useOrgExport(orgName: string): { at: At; text: string | null; run: () => Promise<void> } {
  const db = useDb();
  const [state, setState] = useState<{ at: At; text: string | null }>({ at: 'idle', text: null });
  const run = async () => {
    setState({ at: 'running', text: progressText(null) });
    try {
      const zip = await whileHolding(() => exportOrg(db, orgName, (progress) => setState({ at: 'running', text: progressText(progress) })));
      saveBlob(exportName(orgName), zip);
      setState({ at: 'done', text: t('orgExport.done') });
    } catch (e) {
      setState({ at: 'failed', text: t('orgExport.failed', { error: errorText(e) }) });
    }
  };
  return { ...state, run };
}

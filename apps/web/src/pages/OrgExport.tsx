import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { GROUP_ROW, Group } from '../ui/Group.tsx';
import { useOrgExport } from './useOrgExport.ts';

/** Exportera (orgExport.ts): the whole organisation as a zip file that Importera takes, on this server or another. */
export function OrgExport({ orgName }: { orgName: string }) {
  const { at, text, run } = useOrgExport(orgName);

  return (
    <Group title={t('orgExport.title')} footer={t('orgExport.text')}>
      {at === 'running' ? (
        <div role="status" className={`${GROUP_ROW} loading-line`}>
          {text}
        </div>
      ) : (
        <div className={`${GROUP_ROW} flex-wrap`}>
          <span role={at === 'idle' ? undefined : 'status'} className={at === 'failed' ? 'min-w-0 break-words text-red-600 dark:text-red-400' : 'min-w-0'}>
            {text ?? t('orgExport.label')}
          </span>
          <AppButton variant="secondary" className="shrink-0 ml-auto" onClick={() => void run()}>
            {t('orgExport.start')}
          </AppButton>
        </div>
      )}
    </Group>
  );
}

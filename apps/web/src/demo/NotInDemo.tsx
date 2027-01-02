import { t } from '../i18n.ts';
import { GROUP_ROW, Group } from '../ui/Group.tsx';
import { PageContainer } from '../ui/PageContainer.tsx';
import type { Route } from '../ui/router.ts';

// What the demo leaves out (docs/demo.md): what needs the server, an account's sign-ins, other users and devices, says
// so in one line in its place, rather than failing or waiting for an answer that never comes.

/** The pages that are the server's: an account's own, the organisation's users, devices and outputs, reports, kiosks. */
const SERVER_PAGES = new Set<Route['page']>([
  'account',
  'calendarLinks',
  'aiKeys',
  'logins',
  'myReports',
  'myReport',
  'users',
  'user',
  'devices',
  'orgs',
  'org',
  'newFeatures',
  'newFeature',
  'reports',
  'report',
  'displays',
  'videos',
  'kiosk',
  'kioskAdd',
]);

/** Whether the page needs the server, and so is not in the demo. */
export const needsServer = (route: Route) => SERVER_PAGES.has(route.page);

/** The line itself, where a part of a page or a dialog is left out. */
export function NotInDemoLine({ className = '' }: { className?: string }) {
  return (
    <p data-testid="not-in-demo" className={`text-stone-500 dark:text-stone-400 ${className}`}>
      {t('demo.notHere')}
    </p>
  );
}

/** A menu's row that is not in the demo: its name, and the line under it. */
export function NotInDemoRow({ label }: { label: string }) {
  return (
    <div className="px-4 py-2.5 min-h-12 text-[17px] sm:text-[15px]">
      <p>{label}</p>
      <NotInDemoLine className="text-sm" />
    </div>
  );
}

/** A page that is not in the demo. */
export function NotInDemo() {
  return (
    <PageContainer>
      <NotInDemoLine className="px-5" />
    </PageContainer>
  );
}

/** A settings group that is not in the demo: its title, and the line as its one row. */
export function NotInDemoGroup({ title }: { title: string }) {
  return (
    <Group title={title}>
      <div className={GROUP_ROW}>
        <NotInDemoLine />
      </div>
    </Group>
  );
}

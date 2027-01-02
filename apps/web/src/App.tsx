import { can, type Me, type PairStatus } from '@gp/core';
import { useEffect, useState } from 'react';
import { useDropGuard } from './ui/DropZone.tsx';
import { api } from './auth/api.ts';
import { updateMe } from './auth/session.ts';
import { useDb } from './db/react.tsx';
import { t } from './i18n.ts';
import type { LiveChannel } from './live/live.ts';
import type { OutputPlayback, Playback } from './live/playback.ts';
import type { Player } from './live/player.ts';
import { KEEP_COMING_CHANGED, keepComingSetting } from './ui/KeepOffline.tsx';
import { CACHE_LIMIT_CHANGED, cacheLimitSetting, Storage } from './pages/Storage.tsx';
import { useCcliCounter } from './live/ccli.ts';
import { useLiveOwner } from './live/owner.ts';
import { usePresentedFiles } from './live/presentedFiles.ts';
import type { LiveLink } from './live/remote.ts';
import { About } from './pages/About.tsx';
import { BibleDetail } from './pages/BibleDetail.tsx';
import { Bibles } from './pages/Bibles.tsx';
import { Audios } from './pages/Audios.tsx';
import { CustomSlides } from './pages/custom-slides/CustomSlides.tsx';
import { SlideEditor } from './pages/custom-slides/SlideEditor.tsx';
import { Videos } from './pages/Videos.tsx';
import { Overlays } from './pages/Overlays.tsx';
import { Devices } from './pages/Devices.tsx';
import { KioskClaim } from './pages/kiosk/KioskClaim.tsx';
import { KioskControl } from './pages/kiosk/KioskControl.tsx';
import { Displays } from './pages/Displays.tsx';
import { Images } from './pages/Images.tsx';
import { Live } from './pages/live/index.ts';
import { ResumeOffer } from './pages/live/ResumeOffer.tsx';
import { Logins } from './pages/Logins.tsx';
import { Output } from './pages/Output.tsx';
import { PresentationEditor } from './pages/presentation-editor/index.ts';
import { Presentations } from './pages/Presentations.tsx';
import { EventPage } from './pages/calendar/EventPage.tsx';
import { EventHistory } from './pages/calendar/EventHistory.tsx';
import { PresentationHistory } from './pages/presentation-editor/PresentationHistory.tsx';
import { RentalRight } from './pages/calendar/Rentals.tsx';
import { EventTemplates } from './pages/calendar/EventTemplates.tsx';
import { PersonPage } from './pages/calendar/PersonPage.tsx';
import { OrgSettings } from './pages/OrgSettings.tsx';
import { Settings } from './pages/Settings.tsx';
import { CcliReport } from './pages/CcliReport.tsx';
import { OrgDetail, Orgs } from './pages/Orgs.tsx';
import { NewFeatureDetail } from './pages/NewFeatureDetail.tsx';
import { NewFeatures } from './pages/NewFeatures.tsx';
import { SongEditor } from './pages/SongEditor.tsx';
import { SongArrangement } from './pages/SongArrangement.tsx';
import { SongArrangements } from './pages/SongArrangements.tsx';
import { SongHistory } from './pages/SongHistory.tsx';
import { SongMaterials } from './pages/song-materials/SongMaterials.tsx';
import { SongTranslation } from './pages/song-translations/SongTranslation.tsx';
import { ThemeEditor } from './pages/theme-editor/ThemeEditor.tsx';
import { Themes } from './pages/Themes.tsx';
import { Songs } from './pages/Songs.tsx';
import { Templates } from './pages/Templates.tsx';
import { Rooms } from './pages/calendar/Rooms.tsx';
import { Calendars } from './pages/calendar/Calendars.tsx';
import { Labels } from './pages/Labels.tsx';
import { Trash } from './pages/Trash.tsx';
import { UseAccountHost } from './pages/UseAccount.tsx';
import { UserDetail } from './pages/UserDetail.tsx';
import { Users } from './pages/Users.tsx';
import { RejectedChanges, SyncWarnings, UnexpectedError } from './Shell.tsx';
import { BugReportHost } from './report/BugReportDialog.tsx';
import { BugReports } from './pages/BugReports.tsx';
import { BugReportDetail } from './pages/BugReportDetail.tsx';
import { MyBugReportPage, MyBugReports } from './pages/MyBugReports.tsx';
import { PageDialog } from './ui/Dialog.tsx';
import { TopBar } from './TopBar.tsx';
import { SuperModeLine } from './SuperModeLine.tsx';
import { DEMO } from './demo/demo.ts';
import { DemoBand } from './demo/DemoBand.tsx';
import { needsServer, NotInDemo } from './demo/NotInDemo.tsx';
import { SettingsLayout } from './pages/settings/SettingsLayout.tsx';
import { Account, AiKeys, CalendarLinks } from './pages/settings/AccountPages.tsx';
import { settingsGroups } from './pages/settings/settingsLinks.ts';
import { ShortcutHelp } from './ui/ShortcutHelp.tsx';
import { PageContainer } from './ui/PageContainer.tsx';
import { useAppKeys } from './ui/appKeys.ts';
import { CommandPalette } from './ui/CommandPalette.tsx';
import { adminBack, aloneInSettings, closeAdmin, href, isAdminPage, SONG_PAGES, useRoute, type Route } from './ui/router.ts';
import { ScrollPage } from './ui/keepScroll.ts';
import { PageTitle } from './ui/pageTitle.ts';
import { ToastProvider } from './ui/Toast.tsx';

/**
 * The signed-in app. `me` is what the server said at sign-in, refreshed in
 * the background (spec 01 `GET /api/me`), so a name or role change shows
 * without signing in again. Offline, the stored one is used.
 */
export function App({ me: initial, live, link, sessionId, playback }: { me: Me; live: LiveChannel; link: LiveLink; sessionId: string; playback: Playback }) {
  const route = useRoute();
  const db = useDb();
  // This window owns whatever it presents, on every page (LIVE-R49); its audio and video play in the primary output, or here.
  useLiveOwner(live, link, db, sessionId, playback);
  // And counts the songs it shows for the CCLI report (SONG-R48).
  useCcliCounter(live, db);
  // Starta presentation fetches the presentation's files here, at once and quietly; looking around fetches none.
  usePresentedFiles(live, db);
  // The app's keys, and the desktop app's menu bar (Inställningar…, Gå).
  useAppKeys();
  // "Spara kommande presentationer offline" is this device's choice, kept by the page; the worker follows it.
  useEffect(() => {
    const send = () => void db.keepComing(keepComingSetting());
    send();
    addEventListener(KEEP_COMING_CHANGED, send);
    return () => removeEventListener(KEEP_COMING_CHANGED, send);
  }, [db]);
  // So is the cache limit (Lagring på den här enheten).
  useEffect(() => {
    const send = () => void db.setBudget(cacheLimitSetting());
    send();
    addEventListener(CACHE_LIMIT_CHANGED, send);
    return () => removeEventListener(CACHE_LIMIT_CHANGED, send);
  }, [db]);
  const [me, setMe] = useState(initial);
  const [host, setHost] = useState(false);
  /** A desktop host's server (`PairStatus.required`), whichever device asks; null until it has answered. */
  const [hostServer, setHostServer] = useState<boolean | null>(null);
  // Whether the intro card's title of a page in Inställningar is in view: the bar names the page only once it is not.
  const [introTitleInView, setIntroTitleInView] = useState(false);

  useEffect(() => {
    api<Me>('GET', '/api/auth/me')
      .then((r) => {
        // An answer without its body (cut short by a reload) keeps the stored identity, as offline does.
        if (r.error || !r.body?.userId) return;
        updateMe(r.body);
        setMe(r.body);
      })
      .catch(() => undefined); // offline: keep the stored identity
    api<PairStatus>('GET', '/api/pair/status')
      .then((r) => {
        setHost(!r.error && r.body.host);
        setHostServer(!r.error && r.body.required);
      })
      .catch(() => setHostServer(false));
  }, []);

  // A file dropped outside a drop zone must not make the browser open it and leave the app.
  useDropGuard();
  const viewUsers = can(me.role, 'ViewUsers');
  const onMe = (m: Me) => {
    updateMe(m);
    setMe(m);
  };
  // The demo has no server: its pages say so instead (docs/demo.md).
  const admin = DEMO && needsServer(route) ? (
    <NotInDemo />
  ) : (
    <>
      {(route.page === 'songs' || route.page === 'admin') && <Songs />}
      {route.page === 'settings' && <Settings me={me} />}
      {route.page === 'account' && <Account me={me} onMe={onMe} />}
      {route.page === 'calendarLinks' && <CalendarLinks me={me} />}
      {route.page === 'aiKeys' && (me.mcp ? <AiKeys /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'logins' && <Logins error={route.error} />}
      {route.page === 'storage' && <Storage />}
      {route.page === 'myReports' && <MyBugReports />}
      {route.page === 'myReport' && <MyBugReportPage key={route.id} id={route.id} />}
      {/* Keyed by the song, so its fields write their pending saves to it before another song's open. */}
      {route.page === 'song' && <SongEditor key={route.id} id={route.id} />}
      {route.page === 'users' && (viewUsers ? <Users me={me} hostServer={hostServer} /> : <Refused text={t('users.forbidden')} />)}
      {route.page === 'user' && (viewUsers ? <UserDetail key={route.id} id={route.id} me={me} onMe={onMe} host={host} hostServer={!!hostServer} /> : <Refused text={t('users.forbidden')} />)}
      {route.page === 'devices' && (!host ? <Refused text={t('devices.onlyHost')} /> : can(me.role, 'ManageUsers') ? <Devices me={me} /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'bibles' && (can(me.role, 'ManageBibles') ? <Bibles /> : <Refused text={t('bibles.forbidden')} />)}
      {route.page === 'bible' && (can(me.role, 'ManageBibles') ? <BibleDetail key={route.id} id={route.id} /> : <Refused text={t('bibles.forbidden')} />)}
      {route.page === 'images' && (can(me.role, 'ViewImages') ? <Images role={me.role} /> : <Refused text={t('images.forbidden')} />)}
      {route.page === 'audios' && (can(me.role, 'ViewAudios') ? <Audios role={me.role} /> : <Refused text={t('audios.forbidden')} />)}
      {route.page === 'videos' && (can(me.role, 'ViewVideos') ? <Videos role={me.role} /> : <Refused text={t('videos.forbidden')} />)}
      {/* The same checks as Inställningar's links (settingsLinks.ts): an address typed reaches no page its link hides. */}
      {route.page === 'customSlides' && (can(me.role, 'ManagePresentations') ? <CustomSlides /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'customSlide' && (can(me.role, 'ManagePresentations') ? <SlideEditor key={route.id} id={route.id} /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'overlays' && (can(me.role, 'ManageOverlays') ? <Overlays /> : <Refused text={t('overlays.forbidden')} />)}
      {route.page === 'overlay' && (can(me.role, 'ManageOverlays') ? <SlideEditor key={route.id} id={route.id} edits="overlay" /> : <Refused text={t('overlays.forbidden')} />)}
      {route.page === 'orgs' && (can(me.role, 'ManageOrganizations') ? <Orgs /> : <Refused text={t('orgs.forbidden')} />)}
      {route.page === 'org' && (can(me.role, 'ManageOrganizations') ? <OrgDetail key={route.id} id={route.id} me={me} /> : <Refused text={t('orgs.forbidden')} />)}
      {route.page === 'newFeatures' && (can(me.role, 'ManageOrganizations') ? <NewFeatures /> : <Refused text={t('newFeatures.forbidden')} />)}
      {route.page === 'newFeature' && (can(me.role, 'ManageOrganizations') ? <NewFeatureDetail key={route.id} id={route.id} /> : <Refused text={t('newFeatures.forbidden')} />)}
      {route.page === 'reports' && (can(me.role, 'ManageOrganizations') ? <BugReports /> : <Refused text={t('reports.forbidden')} />)}
      {route.page === 'report' && (can(me.role, 'ManageOrganizations') ? <BugReportDetail key={route.id} id={route.id} /> : <Refused text={t('reports.forbidden')} />)}
      {route.page === 'ccliReport' && (can(me.role, 'ViewCcliReport') ? <CcliReport role={me.role} /> : <Refused text={t('ccli.forbidden')} />)}
      {route.page === 'labels' && (can(me.role, 'ManageSongs') ? <Labels /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'rooms' && (can(me.role, 'ManageOrganizationSettings') ? <Rooms /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'calendars' && (can(me.role, 'ManageOrganizationSettings') ? <Calendars /> : <Refused text={t('error.forbidden')} />)}
      {route.page === 'songHistory' && <SongHistory key={route.id} id={route.id} />}
      {route.page === 'songArrangements' && <SongArrangements key={route.id} id={route.id} />}
      {route.page === 'songArrangement' && <SongArrangement key={route.arrangementId} id={route.id} arrangementId={route.arrangementId} />}
      {route.page === 'songMaterials' && <SongMaterials key={route.id} id={route.id} />}
      {route.page === 'songTranslation' && <SongTranslation key={`${route.id}:${route.lang}`} id={route.id} lang={route.lang} />}
      {route.page === 'themes' && <Themes role={me.role} />}
      {route.page === 'theme' && (can(me.role, 'ManageThemes') ? <ThemeEditor key={route.id} id={route.id} /> : <Refused text={t('themes.forbidden')} />)}
      {/* One page for both (Lars, 2026-11-04); /admin/public-outputs, the page of before, opens it too (router.ts). */}
      {route.page === 'displays' && (can(me.role, 'ManageRemoteDisplays') ? <Displays link={link} /> : <Refused text={t('displays.forbidden')} />)}
      {route.page === 'about' && <About />}
      {route.page === 'trash' && <Trash key={route.kind ?? 'all'} kind={route.kind} role={me.role} />}
      {route.page === 'orgSettings' && (can(me.role, 'ManageOrganizationSettings') ? <OrgSettings orgName={me.orgName} experiments={can(me.role, 'ManageOrganizations')} /> : <Refused text={t('orgSettings.forbidden')} />)}
    </>
  );
  // Inställningar opens in a dialog over the page the user was on, which stays as it was (presenting goes
  // on); opened from the address bar, over the start page.
  const adminOpen = isAdminPage(route);
  const [under, setUnder] = useState<Route>(adminOpen ? { page: 'presentations' } : route);
  if (!adminOpen && route !== under) setUnder(route);
  // A presentation or a template has a bar of its own, before and while presenting, at every width (docs/layout-2-0.md).
  const ownBar = under.page === 'presentation' || under.page === 'template';
  return (
    <ToastProvider>
      <PageTitle path={pagePath(route)} name={adminOpen ? settingsPageTitle(route, me, host) : pageTitle(route, me)} />
      <ShortcutHelp />
      <CommandPalette me={me} host={host} />
      <UnexpectedError />
      <RejectedChanges />
      {!DEMO && <BugReportHost me={me} live={live} />}
      <UseAccountHost me={me} live={live} />
      <ResumeOffer role={me.role} live={live} link={link} sessionId={sessionId} />
      <SuperModeLine me={me} />
      {DEMO && <DemoBand />}
      {/* Out of reach under the dialog, for the keyboard and screen readers too. */}
      <div className="contents" inert={adminOpen} aria-hidden={adminOpen || undefined}>
        {/* A presentation has its own bar (PresentationBar, PhoneLive); the warnings stay under it. */}
        {ownBar ? (
          !adminOpen && <SyncWarnings />
        ) : (
          <TopBar me={me} warnings={!adminOpen} />
        )}
        <RentalRight.Provider value={can(me.role, 'ManageRentals')}>
        {/* Each page's scroll kept under its own path (keepScroll.ts), the page under Inställningar apart from it. */}
        <ScrollPage value={pagePath(under)}>
        {DEMO && needsServer(under) ? (
          <NotInDemo />
        ) : under.page === 'presentations' ? (
          <Presentations link={link} ownSessionId={sessionId} manageTemplates={can(me.role, 'ManageTemplates')} orgName={me.orgName} userId={me.userId} />
        ) : under.page === 'presentation' ? (
          <Live key={`${under.id}:${under.remote ? (under.session ?? 'remote') : 'own'}`} id={under.id} role={me.role} live={live} link={link} audio={playback.audio} video={playback.video} outputWindows={playback.outputWindows} sessionId={sessionId} remote={under.remote} session={under.session} />
        ) : under.page === 'event' ? (
          <EventPage key={under.id} id={under.id} />
        ) : under.page === 'eventHistory' ? (
          <EventHistory key={under.id} id={under.id} />
        ) : under.page === 'presentationHistory' ? (
          <PresentationHistory key={under.id} id={under.id} link={link} />
        ) : under.page === 'eventTemplates' ? (
          can(me.role, 'ManageTemplates') ? <EventTemplates /> : <Refused text={t('templates.forbidden')} />
        ) : under.page === 'person' ? (
          <PersonPage key={under.id} id={under.id} admin={can(me.role, 'ViewUsers')} />
        ) : under.page === 'templates' ? (
          can(me.role, 'ManageTemplates') ? <Templates /> : <Refused text={t('templates.forbidden')} />
        ) : under.page === 'template' ? (
          // Editing a template is for admins (D24): a user who has the link is told so.
          can(me.role, 'ManageTemplates') ? (
            <PresentationEditor key={under.id} id={under.id} role={me.role} live={live} template />
          ) : (
            <Refused text={t('templates.forbidden')} />
          )
        ) : under.page === 'kiosk' ? (
          <KioskControl key={`${under.id}:${under.code ?? ''}`} id={under.id} code={under.code} link={link} />
        ) : under.page === 'kioskAdd' ? (
          // Only an Admin adds a kiosk (AUTH-A20): anyone else who scans its code is told so.
          can(me.role, 'ManageRemoteDisplays') ? <KioskClaim qr={under.qr} /> : <Refused text={t('kiosk.admin.onlyAdmin')} />
        ) : null}
        </ScrollPage>
        </RentalRight.Provider>
      </div>
      {adminOpen && (
        <PageDialog
          title={settingsTitle(route)}
          compactTitle={settingsPageTitle(route, me, host)}
          compactTitleShown={!introTitleInView}
          back={settingsBack(route)}
          split
          narrow={aloneInSettings(route, adminBack())}
          onClose={() => closeAdmin(under)}
        >
          <SyncWarnings />
          <SettingsLayout
            me={me}
            host={host}
            route={route}
            // From `lg` the list's own page shows Sånger beside it.
            bar={{ title: route.page === 'admin' ? t('nav.songs') : settingsPageTitle(route, me, host), titleShown: !introTitleInView, back: settingsBack(route), onClose: () => closeAdmin(under) }}
            onIntroTitle={setIntroTitleInView}
          >
            <ScrollPage value={pagePath(route)}>{admin}</ScrollPage>
          </SettingsLayout>
        </PageDialog>
      )}
    </ToastProvider>
  );
}

/** A page's path without its query, the key its scroll is kept under: the start page's filters do not move it. */
const pagePath = (r: Route) => href(r).split('?')[0]!;

/** What a page outside Inställningar is, for the document's title, until it says the name of what it shows (pageTitle.ts). */
function pageTitle(route: Route, me: Me): string {
  switch (route.page) {
    case 'presentation':
      return t('start.presentation');
    case 'event':
      return t('calendar.column.title');
    case 'eventHistory':
    case 'presentationHistory':
      return t('history.title');
    case 'eventTemplates':
      return t('eventTemplates.title');
    case 'person':
      return t('person.title');
    case 'templates':
    case 'template':
      return t('nav.templates');
    case 'kiosk':
      return t('kiosk.page.title');
    case 'kioskAdd':
      return t('kiosk.admin.addTitle');
    default:
      return me.orgName;
  }
}

/**
 * The dialog's title: Inställningar, or what a page opened straight from outside it is (a song from a presentation's
 * item), since it stands there alone, without the list.
 */
function settingsTitle(route: Route, detail = false): string {
  if (!detail && !aloneInSettings(route, adminBack())) return t('nav.admin');
  switch (route.page) {
    case 'song':
      return t('song.one');
    case 'songHistory':
      return t('history.versions');
    case 'songArrangements':
      return t('song.arrangements');
    case 'songArrangement':
      return t('song.arrangement');
    case 'songMaterials':
      return t('material.title');
    case 'songTranslation':
      return t('translation.title');
    case 'user':
      return t('users.title');
    case 'overlay':
      return t('overlays.itemOverlay');
    case 'customSlide':
      return t('nav.customSlides');
    case 'theme':
      return t('nav.themes');
    case 'bible':
      return t('nav.bibles');
    case 'org':
      return t('orgs.one');
    case 'newFeature':
      return t('newFeatures.title');
    case 'report':
    case 'myReport':
      return t('reports.one');
    default:
      return t('nav.admin');
  }
}

/**
 * The page's name for the dialog's bar on a phone, where the page shows no heading of its own (PageHeader): its row's
 * name in the list, or what a detail page is.
 */
function settingsPageTitle(route: Route, me: Me, host: boolean): string {
  if (route.page === 'admin') return t('nav.admin');
  if (route.page === 'settings') return t('nav.settings');
  if (route.page === 'trash') return t('trash.title');
  if (route.page === 'account') return me.name;
  if (route.page === 'calendarLinks') return t('calendarFeeds.title');
  if (route.page === 'aiKeys') return t('mcp.title');
  if (route.page === 'logins') return t('logins.title');
  if (route.page === 'storage') return t('storage.title');
  if (route.page === 'myReports') return t('myReports.title');
  if (DETAIL_TITLES.has(route.page)) return settingsTitle(route, true);
  const link = settingsGroups(me, host).flatMap((g) => g.links).find((l) => l.route.page === route.page);
  return link ? t(link.label) : t('nav.admin');
}

const DETAIL_TITLES = new Set<Route['page']>(['song', ...SONG_PAGES, 'user', 'overlay', 'org', 'newFeature', 'report', 'myReport', 'customSlide', 'theme', 'bible']);

/**
 * The dialog bar's round ‹ on a phone: one step up, a detail page to its list and a row's page to Inställningar's
 * list; none on the list, nor on a page opened alone.
 */
function settingsBack(route: Route): { href: string; label: string } | undefined {
  if (route.page === 'admin' || aloneInSettings(route, adminBack())) return undefined;
  const up: Route =
    route.page === 'song' ? { page: 'songs' }
    : route.page === 'songArrangement' ? { page: 'songArrangements', id: route.id }
    : route.page === 'songHistory' || route.page === 'songArrangements' || route.page === 'songMaterials' || route.page === 'songTranslation' ? { page: 'song', id: route.id }
    : route.page === 'user' ? { page: 'users' }
    : route.page === 'overlay' ? { page: 'overlays' }
    : route.page === 'customSlide' ? { page: 'customSlides' }
    : route.page === 'theme' ? { page: 'themes' }
    : route.page === 'bible' ? { page: 'bibles' }
    : route.page === 'org' ? { page: 'orgs' }
    : route.page === 'newFeature' ? { page: 'newFeatures' }
    : route.page === 'report' ? { page: 'reports' }
    : route.page === 'myReport' ? { page: 'myReports' }
    : route.page === 'logins' ? { page: 'account' }
    : route.page === 'account' || route.page === 'calendarLinks' || route.page === 'aiKeys' || route.page === 'storage' || route.page === 'myReports' ? { page: 'settings' }
    : { page: 'admin' };
  return { href: href(up), label: t('common.back') };
}

/** A page the user may not open: why, where the page would be. */
function Refused({ text }: { text: string }) {
  return (
    <PageContainer>
      <p className="px-5 text-stone-500 dark:text-stone-400">{text}</p>
    </PageContainer>
  );
}

/** The output window has no chrome; its live channel listens, and its player plays while it is the primary output. */
export function OutputApp({ live, playback, player }: { live: LiveChannel; playback: OutputPlayback; player: Player }) {
  return <Output live={live} playback={playback} player={player} />;
}

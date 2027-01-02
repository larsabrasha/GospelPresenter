// The pages the server renders itself, in the system browser or any browser:
// the sign-in error, the app's handover, and the passkey ceremony, with their scripts.
import type { Context } from 'hono';
import type { AuthError, CallbackScheme, PasskeyOptions, SignInResponse } from '@gp/core';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** The handover page's only script: it follows the link, so the system browser hands the app its token. */
export const APP_CALLBACK_JS = `const a = document.getElementById('app-callback');\nif (a) location.href = a.href;\n`;

/**
 * The passkey page's only script, in the system browser (or any browser
 * that opens `/api/auth/passkey/start`): runs the ceremony with the options in
 * `data-options`, sends the credential back, and follows the app's callback
 * link if there is one. The outcome is in `data-result`, for tests.
 */
export const PASSKEY_JS = `const body = document.body;
const options = JSON.parse(body.dataset.options);
const button = document.getElementById('passkey');
const status = document.getElementById('passkey-status');
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (b) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); };
function done(result, message) { body.dataset.result = result; status.textContent = message; }
async function run() {
  button.disabled = true;
  status.textContent = '';
  let cred;
  try {
    if (options.create) {
      const o = options.create;
      cred = await navigator.credentials.create({ publicKey: { ...o, challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) },
        excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: bytes(c.id) })) } });
    } else {
      cred = await navigator.credentials.get({ publicKey: { ...options.get, challenge: bytes(options.get.challenge), allowCredentials: [] } });
    }
  } catch (e) {
    button.disabled = false;
    return done('cancelled', body.dataset.cancelled);
  }
  const r = cred.response;
  const response = options.create
    ? { clientDataJSON: text(r.clientDataJSON), attestationObject: text(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] }
    : { clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature), userHandle: r.userHandle ? text(r.userHandle) : null };
  try {
    const res = await fetch('/api/auth/passkey/finish', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential: { id: cred.id, type: cred.type, response } }) });
    const answer = await res.json();
    if (!res.ok) { body.dataset.error = answer.error || ''; return done('failed', body.dataset.failed); }
    if (answer.callback) {
      const a = document.getElementById('app-callback');
      a.href = answer.callback;
      a.hidden = false;
      done('ok', body.dataset.signedIn);
      location.href = answer.callback;
    } else done('ok', body.dataset.added);
  } catch (e) {
    done('failed', body.dataset.failed);
  }
}
button.addEventListener('click', run);
if (!body.dataset.join) run();
`;

export function page(c: Context, status: 200 | 400 | 403 | 503, title: string, html: string, attrs = '', lang: Language = 'sv') {
  c.header(
    'content-security-policy',
    "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  c.header('referrer-policy', 'no-referrer');
  c.header('cache-control', 'no-store');
  return c.html(
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>` +
      `<body${attrs} style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem"><h1>${escapeHtml(title)}</h1>${html}</body></html>`,
    status,
  );
}

/**
 * A sign-in that cannot go on (spec 01 "/authentication-error"). The reason is in `data-error` and the log, not in the
 * text; only an app's `not-linked` says it (`notLinkedPage`).
 */
export const signInFailed = (c: Context, error: AuthError, app: boolean) =>
  page(
    c,
    error === 'google-disabled' || error === 'passkey-disabled' ? 503 : 400,
    'Inloggningsfel',
    app
      ? '<p>Inloggningen misslyckades. Gå tillbaka till Gospel Presenter och försök igen.</p>'
      : '<p>Något gick fel vid inloggningen. Försök igen.</p><p><a href="/">Tillbaka till start</a></p>',
    ` data-error="${escapeHtml(error)}"`,
  );

/** The device sign-in's callback link (spec 01): the token travels in the fragment, which the app reads and no server sees. */
export const callbackLink = (scheme: string, r: SignInResponse) =>
  `${scheme}://auth#${new URLSearchParams({ token: r.token, user_id: r.me.userId, organization_id: r.me.orgId })}`;

type Language = 'sv' | 'en';

/** The language of a page the server renders: English for a browser that prefers it, else Swedish. */
const pageLanguage = (c: Context): Language => ((c.req.header('accept-language') ?? '').trim().toLowerCase().startsWith('en') ? 'en' : 'sv');

/** An app's sign-in with a Google account that is linked to no one; the app's own page says the same (`error.not-linked`). */
const NOT_LINKED: Record<Language, { title: string; text: string }> = {
  sv: {
    title: 'Inloggningsfel',
    text: 'Det här Google-kontot är inte kopplat till något konto i Gospel Presenter. Logga in på ett annat sätt, välj ett annat Google-konto eller be om en inbjudan.',
  },
  en: {
    title: 'Sign-in failed',
    text: 'This Google account is not linked to an account in Gospel Presenter. Sign in another way, choose another Google account or ask for an invitation.',
  },
};

const OPEN_APP: Record<Language, { text: string; open: string }> = {
  sv: { text: 'Gospel Presenter öppnas. Du kan stänga den här fliken.', open: 'Öppna Gospel Presenter' },
  en: { text: 'Gospel Presenter opens. You can close this tab.', open: 'Open Gospel Presenter' },
};

/** The foot of a page that hands the browser back to the app: the script follows the link, and a click does if it may not. */
export const openApp = (link: string, lang: Language = 'sv') =>
  `<p>${OPEN_APP[lang].text}</p><p><a id="app-callback" href="${escapeHtml(link)}">${OPEN_APP[lang].open}</a></p><script src="/api/auth/app-callback.js"></script>`;

/**
 * Says that the Google account is not linked (spec 01 AUTH-A6), and sends the app back to its sign-in with that reason
 * in the callback link, where a token would be. The same for every account refused so: nothing in it tells whether its
 * address has an account.
 */
export function notLinkedPage(c: Context, scheme: CallbackScheme) {
  const lang = pageLanguage(c);
  const t = NOT_LINKED[lang];
  const error: AuthError = 'not-linked';
  return page(c, 400, t.title, `<p>${t.text}</p>${openApp(`${scheme}://auth#error=${error}`, lang)}`, ` data-error="${error}"`, lang);
}

/** The question an app's sign-in with an invitation asks before it accepts it, in the browser that opened it. */
const JOIN: Record<Language, { title: (org: string) => string; text: (org: string) => string; go: string }> = {
  sv: {
    title: (org) => `Gå med i ${org}?`,
    text: (org) => `Du loggar in i Gospel Presenter och går med i ${org}. Fortsätt bara om du vill gå med där.`,
    go: 'Fortsätt',
  },
  en: {
    title: (org) => `Join ${org}?`,
    text: (org) => `You sign in to Gospel Presenter and join ${org}. Continue only if you want to join it.`,
    go: 'Continue',
  },
};

/** "Gå med i {org}?" before an app's Google sign-in that carries an invitation; `href` goes on to Google. */
export function joinPage(c: Context, orgName: string, href: string) {
  const lang = pageLanguage(c);
  const t = JOIN[lang];
  return page(c, 200, t.title(orgName), `<p>${escapeHtml(t.text(orgName))}</p><p><a id="join" href="${escapeHtml(href)}">${t.go}</a></p>`, '', lang);
}

/**
 * The page in the system browser that runs a passkey ceremony (PASSKEY_JS). With `joining`, an app's ceremony that
 * accepts an invitation, it asks "Gå med i {org}?" first and waits for the button rather than starting by itself.
 */
export function passkeyPage(c: Context, options: PasskeyOptions, joining: string | null = null) {
  if (joining) {
    const lang = pageLanguage(c);
    const t = JOIN[lang];
    return passkeyBody(c, options, t.title(joining), t.text(joining), t.go, lang);
  }
  const create = 'create' in options;
  const title = create ? 'Skapa passkey' : 'Logga in med passkey';
  const text = create ? 'Skapa en passkey för Gospel Presenter. Din enhet ber om fingeravtryck, ansikte eller kod.' : 'Logga in med en passkey som du har sparat för Gospel Presenter.';
  return passkeyBody(c, options, title, text, title);
}

/** The passkey page itself; `join` (the question's language) keeps the ceremony waiting for the button. */
function passkeyBody(c: Context, options: PasskeyOptions, title: string, text: string, button: string, join?: Language) {
  const data = {
    options: JSON.stringify(options),
    'signed-in': 'Du är inloggad. Gospel Presenter öppnas, och du kan stänga den här fliken.',
    added: 'Passkeyn är sparad. Gå tillbaka till Gospel Presenter.',
    failed: 'Det gick inte. Gå tillbaka till Gospel Presenter och försök igen.',
    cancelled: 'Inget hände. Försök igen.',
    ...(join ? { join } : {}),
  };
  return page(
    c,
    200,
    title,
    `<p>${escapeHtml(text)}</p>` +
      `<p><button id="passkey" type="button">${escapeHtml(button)}</button></p><p id="passkey-status" role="status"></p>` +
      `<p><a id="app-callback" hidden>Öppna Gospel Presenter</a></p><script src="/api/auth/passkey.js"></script>`,
    Object.entries(data)
      .map(([k, v]) => ` data-${k}="${escapeHtml(v)}"`)
      .join(''),
    join,
  );
}

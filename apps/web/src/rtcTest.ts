// A test page, /rtc-test.html, not linked from the app (docs/kiosk.md, "Without the internet: the phone straight to the
// kiosk over WebRTC"): a data channel between a "kiosk" (#kiosk, or #kiosk&ip=… to choose its address, in Electron with WebRtcHideLocalIpsWithMdns off)
// and a phone, with no signalling server and no STUN. The phone's certificate and ICE credentials reach the kiosk once,
// pasted (in the app: through the cloud); afterwards the kiosk's side reaches the phone through its QR code alone. Built
// into the app, so the service worker keeps it and it opens with no network. Swedish only: it is a test, not the app.
import { renderSVG } from 'uqr';

/** What a phone gives the kiosk once: its ICE username and password and its certificate's fingerprint. */
interface Pairing {
  ufrag: string;
  pwd: string;
  fingerprint: string;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHABET[b % ALPHABET.length]).join('');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', style = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  if (style) e.style.cssText = style;
  document.body.append(e);
  return e;
}

// The role and the kiosk's address after `#`, never in a query: the service worker finds its kept copy by the path and
// the query, so with a query the page would not open without the network.
const hashParams = new URLSearchParams(location.hash.slice(1));
const kiosk = hashParams.has('kiosk');
el('h2', kiosk ? 'Kiosk' : 'Telefon');
const stateLine = el('h3', '', 'color:#0369a1');
const logBox = el('pre', '', 'white-space:pre-wrap;font-size:13px;color:#555');
const state = (text: string) => (stateLine.textContent = text);
const log = (...parts: unknown[]) => (logBox.textContent += parts.map(String).join(' ') + '\n');
addEventListener('error', (e) => state('Fel: ' + e.message));
addEventListener('unhandledrejection', (e) => state('Fel: ' + String((e.reason as Error | undefined)?.message ?? e.reason)));

/** One certificate per device and role, kept in IndexedDB so its fingerprint stays. */
async function keptCertificate(name: string): Promise<RTCCertificate> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('gp-rtc-test', 1);
    r.addEventListener('upgradeneeded', () => r.result.createObjectStore('certificates'));
    r.addEventListener('success', () => resolve(r.result));
    r.addEventListener('error', () => reject(r.error ?? new Error('IndexedDB')));
  });
  const kept = await new Promise<RTCCertificate | undefined>((resolve) => {
    const r = db.transaction('certificates').objectStore('certificates').get(name);
    r.addEventListener('success', () => resolve(r.result as RTCCertificate | undefined));
    r.addEventListener('error', () => resolve(undefined));
  });
  if (kept && kept.expires > Date.now()) return kept;
  const made = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' } as EcKeyGenParams);
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction('certificates', 'readwrite');
    t.objectStore('certificates').put(made, name);
    t.addEventListener('complete', () => resolve());
    t.addEventListener('error', () => reject(t.error ?? new Error('IndexedDB')));
  });
  return made;
}

const fingerprintOf = (sdp: string) => /a=fingerprint:sha-256 (\S+)/.exec(sdp)![1]!;
const withCredentials = (sdp: string, ufrag: string, pwd: string) => sdp.replaceAll(/a=ice-ufrag:.*/g, `a=ice-ufrag:${ufrag}`).replaceAll(/a=ice-pwd:.*/g, `a=ice-pwd:${pwd}`);

/** A data channel's session description, made up from what the other side is known to have. */
function description(p: Pairing & { setup: 'actpass' | 'active'; candidate?: { ip: string; port: string } }): string {
  return [
    'v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', `a=ice-ufrag:${p.ufrag}`, `a=ice-pwd:${p.pwd}`,
    'a=ice-options:trickle', `a=fingerprint:sha-256 ${p.fingerprint}`, `a=setup:${p.setup}`, 'a=mid:0', 'a=sctp-port:5000',
    'a=max-message-size:262144',
    ...(p.candidate ? [`a=candidate:1 1 udp 2122260223 ${p.candidate.ip} ${p.candidate.port} typ host`] : []),
    '',
  ].join('\r\n');
}

function wire(pc: RTCPeerConnection, channel: RTCDataChannel) {
  pc.addEventListener('iceconnectionstatechange', () => log('ice', pc.iceConnectionState));
  pc.addEventListener('connectionstatechange', () => log('conn', pc.connectionState));
  channel.addEventListener('open', () => state('Ansluten! Tryck på Skicka hej.'));
  channel.addEventListener('message', (e: MessageEvent<string>) => {
    log('fick:', e.data);
    state('Fick: ' + e.data);
    if (kiosk && !e.data.startsWith('kiosken svarar')) channel.send('kiosken svarar: ' + e.data);
  });
  const send = el('button', 'Skicka hej', 'font-size:20px;padding:8px 16px;margin-top:12px');
  send.addEventListener('click', () => {
    if (channel.readyState === 'open') channel.send(`hej från ${kiosk ? 'kiosken' : 'telefonen'} ${new Date().toLocaleTimeString()}`);
    else state('Inte ansluten än.');
  });
}

/** The phone: its identity kept, shown to paste into the kiosk, then the kiosk's side from the link it was opened by. */
async function phone() {
  const certificate = await keptCertificate('phone');
  const pc = new RTCPeerConnection({ iceServers: [], certificates: [certificate] });
  const channel = pc.createDataChannel('gp', { negotiated: true, id: 0 });
  const offer = await pc.createOffer();
  let me = JSON.parse(localStorage.getItem('gp.rtcTest.me') ?? 'null') as Pairing | null;
  if (me?.fingerprint !== fingerprintOf(offer.sdp!)) {
    me = { ufrag: rand(8), pwd: rand(24), fingerprint: fingerprintOf(offer.sdp!) };
    localStorage.setItem('gp.rtcTest.me', JSON.stringify(me));
    log('ny identitet', me.fingerprint.slice(0, 11));
  } else log('identitet kvar', me.fingerprint.slice(0, 11));
  const theirs = decodeURIComponent(location.hash.slice(1)).split('_');
  const pairing = [me.ufrag, me.pwd, me.fingerprint.replaceAll(':', '')].join('_');
  if (theirs.length !== 5 || hashParams.has('pair')) {
    state('Kopiera parningen och klistra in den i kiosken. Skanna sedan kioskens QR-kod.');
    const box = el('textarea', pairing, 'width:100%;height:5em;font-size:14px');
    box.readOnly = true;
    const copy = el('button', 'Kopiera parningen', 'font-size:20px;padding:8px 16px');
    copy.addEventListener('click', () => void navigator.clipboard.writeText(pairing).then(() => state('Kopierad. Klistra in den i kiosken.')));
    return;
  }
  wire(pc, channel);
  const [ufrag, pwd, fingerprint, ip, port] = theirs as [string, string, string, string, string];
  await pc.setLocalDescription({ type: 'offer', sdp: withCredentials(offer.sdp!, me.ufrag, me.pwd) });
  await pc.setRemoteDescription({ type: 'answer', sdp: description({ ufrag, pwd, fingerprint: fingerprint.match(/../g)!.join(':').toUpperCase(), setup: 'active', candidate: { ip, port } }) });
  state('Ansluter till kiosken…');
  log('till', ip, port);
  setTimeout(() => {
    if (channel.readyState !== 'open') state(`Kom inte fram (ICE ${pc.iceConnectionState}, ${pc.connectionState}). Har telefonen parats med kiosken? Öppna ${location.pathname}#pair och para igen.`);
  }, 15_000);
  el('p', `Para igen: öppna ${location.origin}${location.pathname}#pair`, 'font-size:13px;color:#888');
}

/** The kiosk: the phone pasted once, then its own side in a QR code, waiting for the phone's checks. */
async function kioskSide() {
  const field = el('textarea', localStorage.getItem('gp.rtcTest.phone') ?? '', 'width:100%;height:4em;font-size:14px');
  field.placeholder = 'Klistra in telefonens parning här';
  const pair = el('button', 'Para', 'font-size:20px;padding:8px 16px');
  pair.addEventListener('click', () => {
    localStorage.setItem('gp.rtcTest.phone', field.value.trim());
    location.reload();
  });
  const pasted = (localStorage.getItem('gp.rtcTest.phone') ?? '').split('_');
  if (pasted.length !== 3) return state('Klistra in telefonens parning och tryck Para.');
  const [ufrag, pwd, hex] = pasted as [string, string, string];
  const certificate = await keptCertificate('kiosk');
  const pc = new RTCPeerConnection({ iceServers: [], certificates: [certificate] });
  const channel = pc.createDataChannel('gp', { negotiated: true, id: 0 });
  wire(pc, channel);
  await pc.setRemoteDescription({ type: 'offer', sdp: description({ ufrag, pwd, fingerprint: hex.match(/../g)!.join(':').toUpperCase(), setup: 'actpass' }) });
  const answer = await pc.createAnswer();
  const ku = rand(4);
  const kp = rand(22);
  await pc.setLocalDescription({ type: 'answer', sdp: withCredentials(answer.sdp!, ku, kp) });
  const wanted = hashParams.get('ip');
  const qr = el('div', '', 'width:320px;margin-top:12px');
  let shown = false;
  state('Väntar på kioskens adress…');
  pc.addEventListener('icecandidate', (e) => {
    const m = / udp \d+ (\S+) (\d+) typ host/.exec(e.candidate?.candidate ?? '');
    if (!m || shown) return;
    const [, ip, port] = m as unknown as [string, string, string];
    log('kandidat', ip, port);
    if (ip.endsWith('.local') || ip.includes(':') || ip.startsWith('169.254.') || (wanted && ip !== wanted)) return;
    shown = true;
    const link = `${location.origin}${location.pathname}#${[ku, kp, fingerprintOf(answer.sdp!).replaceAll(':', '').toLowerCase(), ip, port].join('_')}`;
    qr.innerHTML = renderSVG(link);
    el('p', link, 'font-size:11px;color:#888;word-break:break-all').dataset.link = '';
    log('länk', link.length, 'tecken');
    state(`Parad med ${hex.slice(0, 8)}. Skanna QR-koden med telefonen (${ip}).`);
  });
}

void (kiosk ? kioskSide() : phone());

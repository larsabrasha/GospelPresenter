import { t } from '../../i18n.ts';
import { QrCode } from '../../ui/QrCode.tsx';

// Skriv ut QR-kod (spec 04 LIVE-R66): an A5 page kept at the desk, the kiosk's name, a QR code to `/kiosk/{id}` and one
// line. The link has no code and no secret, so it can hang there for years and a new print changes nothing; the page
// it opens asks for the digits the kiosk shows (spec 04 §13).

/** The printed QR code's link: the kiosk's page with no code (spec 04 §13), on `base`, where phones reach the server. */
export const kioskPrintLink = (base: string, kioskId: string) => `${base}/kiosk/${encodeURIComponent(kioskId)}`;

/** The A5 page, black on white as every printout (ui/print.tsx). */
export function KioskPrint({ name, link }: { name: string; link: string }) {
  return (
    <>
      <style>{'@page { size: A5; margin: 16mm; }'}</style>
      <div className="flex flex-col items-center text-center gap-[10mm] pt-[10mm]" data-testid="kiosk-print">
        <h1 className="text-[26pt] font-semibold leading-tight">{name}</h1>
        <QrCode value={link} label={t('kiosk.print.qr')} size={340} />
        <p className="text-[16pt] text-balance">{t('kiosk.print.line')}</p>
      </div>
    </>
  );
}

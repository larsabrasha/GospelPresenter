import { t } from '../../i18n.ts';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { flushSync } from 'react-dom';
import { navigate, replaceRoute } from '../../ui/router.ts';
import { useToast } from '../../ui/Toast.tsx';
import { KioskAddForm } from './KioskAdmin.tsx';

/**
 * Adding a kiosk from its QR code (`/kiosks/add?qr=`, spec 01 AUTH-R20): an Admin names it and confirms, then lands
 * on Fasta utgångar, where it shows Online once it has collected its token. Signed out, the sign-in comes first.
 */
export function KioskClaim({ qr }: { qr: string | null }) {
  const toast = useToast();
  // The start page takes this entry first, and is drawn, so that it is the page under Inställningar: closing Fasta
  // utgångar lands there, not on this form again, whose code is spent.
  const done = () => {
    flushSync(() => replaceRoute({ page: 'presentations' }));
    navigate({ page: 'displays' });
  };
  return (
    <PageContainer maxWidthClass="max-w-md">
      <PageHeader title={t('kiosk.admin.addTitle')} />
      <div data-testid="kiosk-claim">
        <KioskAddForm
          qr={qr ?? ''}
          onAdded={(k) => {
            toast(t('kiosk.admin.added', { name: k.name }));
            done();
          }}
          onCancel={done}
        />
      </div>
    </PageContainer>
  );
}

import { StoreHeader } from '@/components/store/StoreHeader';
import { StoreFooter } from '@/components/store/StoreFooter';
import { AuthNoticeBanner } from '@/components/auth/AuthNoticeBanner';
import { getPublicSettings, getShopSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export default async function StoreLayout({ children }) {
  const settings = getPublicSettings(await getShopSettings());
  return (
    <div className="flex min-h-screen flex-col bg-bone">
      <StoreHeader />
      <AuthNoticeBanner />
      <main className="flex-1">{children}</main>
      <StoreFooter settings={settings} />
    </div>
  );
}

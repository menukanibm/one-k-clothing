import Link from 'next/link';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';

export function StoreFooter({ settings = {} }) {
  const storeName = settings.StoreName || 'ONE-K (K One Clothing)';
  const address = settings.Address || 'Kurunegala, North Western Province, Sri Lanka';
  const phone = settings.Phone || 'Update phone in Admin Settings';
  const email = settings.Email || 'Update email in Admin Settings';
  const hours = settings.OpeningHours || 'Mon – Sun: 9:30 AM – 8:30 PM';

  return (
    <footer className="border-t border-linen bg-obsidian text-bone/85 no-print">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="font-serif text-3xl font-bold tracking-[0.2em] text-white">
              ONE-K
            </div>
            <p className="mt-1 text-[11px] uppercase tracking-[0.25em] text-amber-400">
              {storeName}
            </p>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-bone/70">
              Hand-picked apparel, footwear, bags, and accessories imported
              directly from Bangkok fashion districts and brought to Kurunegala,
              Sri Lanka.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-white">
              Explore
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-bone/75">
              <li>
                <Link href="/shop" className="hover:text-white transition-colors">
                  All Products
                </Link>
              </li>
              <li>
                <Link href="/shop?sort=newest" className="hover:text-white transition-colors">
                  New Arrivals
                </Link>
              </li>
              <li>
                <Link href="/shop?sort=popular" className="hover:text-white transition-colors">
                  Best Sellers
                </Link>
              </li>
              <li>
                <Link href="/orders" className="hover:text-white transition-colors">
                  Track Orders
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-white">
              Visit Our Boutique
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-bone/75">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{address}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{phone}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{email}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{hours}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-bone/55 sm:flex-row">
          <p>© {new Date().getFullYear()} {storeName}. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms of Service
            </Link>
            <span>Prices in LKR</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

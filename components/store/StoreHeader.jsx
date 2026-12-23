'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ShoppingBag,
  User,
  Menu,
  X,
  Search,
  LayoutDashboard,
  LogOut,
  Package,
} from 'lucide-react';
import { useCart } from '@/components/providers/CartProvider';
import { useAuth } from '@/components/providers/AuthProvider';
import { isStaffRole, shouldShowRoleBadge } from '@/lib/permissions';

export function StoreHeader({ storeName = 'ONE-K' }) {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount } = useCart();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);

  const navLinks = [
    { href: '/', label: 'Home' },
    { href: '/shop', label: 'Shop' },
    { href: '/shop?sort=newest', label: 'New Arrivals' },
    { href: '/shop?sort=popular', label: 'Best Sellers' },
    { href: '/#bangkok-story', label: 'Our Story' },
  ];

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function handleSearch(e) {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    setMenuOpen(false);
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
  }

  async function handleLogout() {
    setAccountOpen(false);
    setMenuOpen(false);
    await logout();
    router.push('/');
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E8E2D9] bg-[#FAF8F5]/90 backdrop-blur-md no-print">
        <div className="bg-[#111111] px-4 py-1.5 text-center text-[11px] font-medium tracking-wider text-[#FAF8F5]/90 uppercase">
          Curated in Bangkok · Styled for Kurunegala, Sri Lanka
        </div>

        <div className="mx-auto flex h-16 md:h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent lg:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          {/* Brand wordmark (mobile size unchanged, enlarged on desktop, no subtitle) */}
          <Link
            href="/"
            className="shrink-0 whitespace-nowrap font-serif text-2xl font-bold leading-none tracking-[0.2em] text-[#141414] transition-colors hover:text-accent md:text-3xl lg:text-4xl"
          >
            {storeName}
          </Link>

          {/* Desktop nav */}
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
            {navLinks.map((link) => {
              const active =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === link.href.split('?')[0] && !link.href.includes('?');
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`whitespace-nowrap text-sm font-medium transition-colors ${
                    active
                      ? 'text-accent'
                      : 'text-[#141414] hover:text-accent'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search store"
              aria-expanded={searchOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent"
            >
              <Search className="h-4 w-4" />
            </button>

            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-label="Account menu"
                  aria-expanded={accountOpen}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent"
                >
                  <User className="h-4 w-4" />
                  <span className="hidden max-w-[110px] truncate md:inline">
                    {user.FullName.split(' ')[0]}
                  </span>
                </button>
                {accountOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setAccountOpen(false)}
                    />
                    <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] shadow-xl">
                      <div className="border-b border-[#E8E2D9] px-4 py-3">
                        <p className="truncate text-sm font-semibold text-[#141414]">
                          {user.FullName}
                        </p>
                        <p className="truncate text-xs text-ink-muted">{user.Email}</p>
                        {shouldShowRoleBadge(user.RoleName) && (
                          <span className="mt-1 inline-block rounded-full bg-[#EFEAE2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                            {user.RoleName}
                          </span>
                        )}
                      </div>
                      <div className="p-1.5 text-sm">
                        {isStaffRole(user.RoleName) && (
                          <Link
                            href="/dashboard"
                            onClick={() => setAccountOpen(false)}
                            className="flex items-center gap-2 rounded-lg px-3 py-2 text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent"
                          >
                            <LayoutDashboard className="h-4 w-4 text-accent" />
                            Staff Dashboard
                          </Link>
                        )}
                        <Link
                          href="/orders"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-[#141414] transition-colors hover:bg-[#EFEAE2]"
                        >
                          <Package className="h-4 w-4" />
                          My Orders
                        </Link>
                        <Link
                          href="/profile"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-[#141414] transition-colors hover:bg-[#EFEAE2]"
                        >
                          <User className="h-4 w-4" />
                          Profile &amp; Password
                        </Link>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-red-700 transition-colors hover:bg-red-50"
                        >
                          <LogOut className="h-4 w-4" />
                          Sign Out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent"
              >
                <User className="h-4 w-4" />
                <span className="hidden whitespace-nowrap sm:inline">Sign In</span>
              </Link>
            )}

            <Link
              href="/cart"
              aria-label={`Shopping cart (${itemCount} items)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-[#141414] transition-colors hover:bg-[#EFEAE2] hover:text-accent"
            >
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white tabular-nums">
                  {itemCount > 99 ? '99+' : itemCount}
                </span>
              )}
            </Link>
          </div>
        </div>

        {/* Expandable search bar (solid #FAF8F5) */}
        {searchOpen && (
          <div className="border-t border-[#E8E2D9] bg-[#FAF8F5] px-4 py-3">
            <form onSubmit={handleSearch} className="mx-auto flex max-w-2xl gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shirts, skirts, Bangkok bags, SKU…"
                autoFocus
                className="w-full rounded-lg border border-[#E8E2D9] bg-white px-3.5 py-2 text-sm text-[#141414] placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#111111] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-accent"
              >
                Search
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile navigation drawer rendered OUTSIDE header so backdrop-blur never traps/clips it */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative z-10 flex h-full w-full max-w-xs flex-col border-r border-[#E8E2D9] bg-[#FAF8F5] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[#E8E2D9] px-5">
              <Link
                href="/"
                onClick={() => setMenuOpen(false)}
                className="whitespace-nowrap font-serif text-2xl font-bold tracking-[0.2em] text-[#141414]"
              >
                {storeName}
              </Link>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#141414] hover:bg-[#EFEAE2]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 py-4" aria-label="Mobile navigation">
              {navLinks.map((link) => {
                const active =
                  link.href === '/'
                    ? pathname === '/'
                    : pathname === link.href.split('?')[0] && !link.href.includes('?');
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#EFEAE2] text-accent'
                        : 'text-[#141414] hover:bg-[#EFEAE2] hover:text-accent'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}

              <div className="my-2 border-t border-[#E8E2D9]" />

              {user ? (
                <>
                  <div className="px-3 py-1.5">
                    <p className="truncate text-sm font-semibold text-[#141414]">{user.FullName}</p>
                    <p className="truncate text-xs text-ink-muted">{user.Email}</p>
                    {shouldShowRoleBadge(user.RoleName) && (
                      <span className="mt-1 inline-block rounded-full bg-[#EFEAE2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                        {user.RoleName}
                      </span>
                    )}
                  </div>
                  {isStaffRole(user.RoleName) && (
                    <Link
                      href="/dashboard"
                      onClick={() => setMenuOpen(false)}
                      className="rounded-lg px-3 py-2.5 text-sm font-medium text-accent hover:bg-amber-50"
                    >
                      Staff Dashboard
                    </Link>
                  )}
                  <Link
                    href="/orders"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#141414] hover:bg-[#EFEAE2]"
                  >
                    My Orders
                  </Link>
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#141414] hover:bg-[#EFEAE2]"
                  >
                    Profile &amp; Password
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <div className="flex flex-col gap-2 pt-1">
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg border border-[#141414] px-3 py-2.5 text-center text-sm font-medium text-[#141414] hover:bg-[#EFEAE2]"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg bg-[#111111] px-3 py-2.5 text-center text-sm font-medium text-[#FAF8F5] hover:bg-accent"
                  >
                    Create Account
                  </Link>
                </div>
              )}
            </nav>
          </div>
        </div>
      )}
    </>
  );
}

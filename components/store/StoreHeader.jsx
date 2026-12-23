'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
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
    <header className="sticky top-0 z-40 border-b border-linen bg-bone/95 backdrop-blur supports-[backdrop-filter]:bg-bone/85 no-print">
      <div className="bg-obsidian px-4 py-1.5 text-center text-[11px] font-medium tracking-wider text-bone/90 uppercase">
        Curated in Bangkok · Styled for Kurunegala, Sri Lanka
      </div>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-obsidian hover:bg-sand lg:hidden"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        {/* Brand */}
        <Link
          href="/"
          className="flex flex-col leading-none tracking-[0.22em] text-obsidian"
        >
          <span className="font-serif text-2xl font-bold tracking-[0.18em]">
            {storeName}
          </span>
          <span className="text-[9px] font-medium tracking-[0.28em] text-ink-muted uppercase">
            K One Clothing
          </span>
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
                className={`text-sm font-medium transition-colors ${
                  active
                    ? 'text-accent'
                    : 'text-obsidian/80 hover:text-obsidian'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search store"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-obsidian hover:bg-sand"
          >
            <Search className="h-4 w-4" />
          </button>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-label="Account menu"
                className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-obsidian hover:bg-sand"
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
                  <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-linen bg-white shadow-xl">
                    <div className="border-b border-linen px-4 py-3">
                      <p className="truncate text-sm font-semibold text-obsidian">
                        {user.FullName}
                      </p>
                      <p className="truncate text-xs text-ink-muted">{user.Email}</p>
                      {shouldShowRoleBadge(user.RoleName) && (
                        <span className="mt-1 inline-block rounded-full bg-sand px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                          {user.RoleName}
                        </span>
                      )}
                    </div>
                    <div className="p-1.5 text-sm">
                      {isStaffRole(user.RoleName) && (
                        <Link
                          href="/dashboard"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-obsidian hover:bg-sand"
                        >
                          <LayoutDashboard className="h-4 w-4 text-accent" />
                          Staff Dashboard
                        </Link>
                      )}
                      <Link
                        href="/orders"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-obsidian hover:bg-sand"
                      >
                        <Package className="h-4 w-4" />
                        My Orders
                      </Link>
                      <Link
                        href="/profile"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-obsidian hover:bg-sand"
                      >
                        <User className="h-4 w-4" />
                        Profile & Password
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-red-700 hover:bg-red-50"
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
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-obsidian hover:bg-sand"
            >
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">Sign In</span>
            </Link>
          )}

          <Link
            href="/cart"
            aria-label={`Shopping cart (${itemCount} items)`}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-obsidian hover:bg-sand"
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

      {/* Expandable search bar */}
      {searchOpen && (
        <div className="border-t border-linen bg-white px-4 py-3">
          <form onSubmit={handleSearch} className="mx-auto flex max-w-2xl gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shirts, skirts, Bangkok bags, SKU…"
              autoFocus
              className="w-full rounded-lg border border-linen bg-bone px-3.5 py-2 text-sm text-obsidian placeholder:text-ink-muted focus:border-obsidian focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-obsidian px-4 py-2 text-sm font-medium text-bone hover:bg-charcoal"
            >
              Search
            </button>
          </form>
        </div>
      )}

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <div className="border-t border-linen bg-white px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-obsidian hover:bg-sand"
              >
                {link.label}
              </Link>
            ))}
            <div className="my-2 border-t border-linen" />
            {user ? (
              <>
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
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-obsidian hover:bg-sand"
                >
                  My Orders
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-obsidian hover:bg-sand"
                >
                  Profile & Password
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
              <div className="flex gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex-1 rounded-lg border border-obsidian px-3 py-2 text-center text-sm font-medium text-obsidian"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMenuOpen(false)}
                  className="flex-1 rounded-lg bg-obsidian px-3 py-2 text-center text-sm font-medium text-bone"
                >
                  Create Account
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

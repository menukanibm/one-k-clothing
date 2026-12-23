'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  LayoutDashboard,
  ScanBarcode,
  Shirt,
  Boxes,
  ShoppingCart,
  RotateCcw,
  Truck,
  Users,
  UserCheck,
  BarChart3,
  Settings,
  Store,
  LogOut,
  Menu,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { hasPermission, isStaffRole } from '@/lib/permissions';
import { Badge } from '@/components/ui/Feedback';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, perm: null },
  { href: '/dashboard/pos', label: 'POS Billing', icon: ScanBarcode, perm: 'USE_POS' },
  { href: '/dashboard/orders', label: 'Online Orders', icon: ShoppingCart, perm: 'MANAGE_ONLINE_ORDERS' },
  { href: '/dashboard/products', label: 'Products', icon: Shirt, perm: 'VIEW_PRODUCTS_STAFF' },
  { href: '/dashboard/inventory', label: 'Inventory', icon: Boxes, perm: 'VIEW_INVENTORY' },
  { href: '/dashboard/returns', label: 'Returns & Exchanges', icon: RotateCcw, perm: 'REQUEST_RETURN' },
  { href: '/dashboard/suppliers', label: 'Suppliers', icon: Truck, perm: 'MANAGE_SUPPLIERS' },
  { href: '/dashboard/customers', label: 'Customers', icon: UserCheck, perm: 'VIEW_CUSTOMERS' },
  { href: '/dashboard/reports', label: 'Reports', icon: BarChart3, perm: 'VIEW_OWN_SALES_REPORT' },
  { href: '/dashboard/users', label: 'Users & Roles', icon: Users, perm: 'MANAGE_USERS' },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings, perm: 'MANAGE_SETTINGS' },
];

export function DashboardShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone text-sm text-ink-muted">
        Loading workspace…
      </div>
    );
  }

  if (!user || !isStaffRole(user.RoleName)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bone px-4 text-center">
        <div className="max-w-md rounded-2xl border border-linen bg-white p-8">
          <h1 className="font-serif text-3xl font-semibold text-obsidian">
            Staff Access Required
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            {user
              ? `Your account (${user.RoleName}) does not have access to the staff dashboard.`
              : 'Please sign in with a staff account to access ONE-K operations.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href={user ? '/shop' : '/login?next=/dashboard'}
              className="rounded-full bg-obsidian px-6 py-2.5 text-sm font-semibold text-bone"
            >
              {user ? 'Go to Storefront' : 'Sign In'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.perm || hasPermission(user.RoleName, item.perm)
  );

  async function handleLogout() {
    await logout();
    router.push('/login');
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-obsidian text-bone">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <Link href="/dashboard" className="leading-none shrink-0">
          <span className="block whitespace-nowrap font-serif text-2xl font-bold tracking-[0.2em] text-white md:text-3xl">
            ONE-K
          </span>
          <span className="mt-1 block whitespace-nowrap text-[9px] uppercase tracking-[0.25em] text-amber-400">
            Staff Console
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="rounded-md p-1 text-bone/70 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Dashboard">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === '/dashboard'
              ? pathname === '/dashboard'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-amber-600 text-white'
                  : 'text-bone/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-bone/75 hover:bg-white/10 hover:text-white"
        >
          <Store className="h-4 w-4" />
          View Storefront
        </Link>
        <div className="rounded-lg bg-white/5 px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-white">{user.FullName}</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
              {user.RoleName}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 text-[11px] text-bone/70 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bone">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 lg:fixed lg:inset-y-0 lg:block no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[85vw]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-linen bg-white/95 px-4 backdrop-blur sm:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-md p-1.5 text-obsidian hover:bg-sand lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-obsidian">
              ONE-K Clothing Management
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge tone="accent" className="hidden sm:inline-flex">
              {user.RoleName}
            </Badge>
            <Link
              href="/dashboard/pos"
              className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-3 py-1.5 text-xs font-semibold text-bone hover:bg-charcoal"
            >
              <ScanBarcode className="h-3.5 w-3.5" />
              POS
            </Link>
          </div>
        </header>

        {user.MustChangePassword && (
          <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 sm:px-6 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                You are using a temporary or default password. Please change it immediately.
              </span>
              <Link
                href="/profile"
                className="font-semibold text-amber-900 underline hover:text-amber-700"
              >
                Change password →
              </Link>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

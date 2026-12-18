'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Menu,
  X,
  Building2,
  Search,
  Globe,
  Sun,
  Moon,
  Plus,
  Send,
} from 'lucide-react';
import { t, type Lang } from '@/lib/i18n';
import { useAuth, type AuthUser, type ClientUserWithLang } from '@/context/AuthContext';
import { filterGroupsByPermissions, isRouteAuthorized } from '@/config/sidebarConfig';
import { ForbiddenScreen } from '@/components/ProtectedRoute';
import { NotificationBell } from '@/components/NotificationBell';
import { TaskAlertComposer } from '@/components/TaskAlertComposer';
import type { AnyPermission, Role } from '@/modules/auth/rbac';

export type ClientUser = ClientUserWithLang;

let cachedLines: Array<{ id: string; name: string; code: string }> = [];
let cachedLinesTenant = '';
let cachedActiveLineId = '';
let cachedSidebarScrollTop = 0;

function clearLayoutCaches() {
  cachedLines = [];
  cachedLinesTenant = '';
  cachedActiveLineId = '';
  cachedSidebarScrollTop = 0;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function AppShell({
  title,
  subtitle,
  roles,
  permission,
  anyOf,
  children,
}: {
  title: string;
  subtitle?: string;
  roles?: Role[];
  permission?: AnyPermission;
  anyOf?: AnyPermission[];
  children: (user: ClientUser) => React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef<HTMLElement | null>(null);
  const { user, loading, logout, can, defaultHome } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [lang, setLang] = useState<Lang>('uz');
  const [darkMode, setDarkMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [lines, setLines] = useState<Array<{ id: string; name: string; code: string }>>(() => cachedLines);
  const [activeLineId, setActiveLineId] = useState<string>(() => cachedActiveLineId);
  const [activeHash, setActiveHash] = useState<string>('');

  useEffect(() => {
    const syncHash = () => setActiveHash(window.location.hash || '');
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [pathname]);

  useLayoutEffect(() => {
    if (navRef.current && cachedSidebarScrollTop > 0) {
      navRef.current.scrollTop = cachedSidebarScrollTop;
    }
  }, [pathname]);

  useEffect(() => {
    const savedTheme = localStorage.getItem('haccp_theme');
    if (savedTheme === 'dark') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    const savedLang = localStorage.getItem('haccp_lang') as Lang | null;
    if (savedLang && ['uz', 'ru', 'en'].includes(savedLang)) {
      setLang(savedLang);
    }
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      clearLayoutCaches();
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user || user.role === 'SUPER_ADMIN') {
      cachedLines = [];
      setLines([]);
      return;
    }
    if (cachedLinesTenant === user.tenantId && cachedLines.length > 0) {
      setLines(cachedLines);
      return;
    }
    const ac = new AbortController();
    fetch('/api/tenant/profile', { signal: ac.signal })
      .then((pr) => (pr.ok ? pr.json() : null))
      .then((pd: { lines?: Array<{ id: string; name: string; code: string }> } | null) => {
        if (pd?.lines) {
          cachedLines = pd.lines;
          cachedLinesTenant = user.tenantId;
          setLines(pd.lines);
        }
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [user]);

  function toggleTheme() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('haccp_theme', next ? 'dark' : 'light');
      return next;
    });
  }

  function changeLang(next: Lang) {
    setLang(next);
    localStorage.setItem('haccp_lang', next);
  }

  function handleLineChange(nextLineId: string) {
    cachedActiveLineId = nextLineId;
    setActiveLineId(nextLineId);
  }

  async function confirmLogout() {
    setLoggingOut(true);
    clearLayoutCaches();
    await logout();
    setLogoutModalOpen(false);
    setLoggingOut(false);
    router.replace('/login');
  }

  // Never flash another role's skeleton/menus while checking session
  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-12 w-56 animate-pulse rounded-2xl border border-gray-200 bg-white shadow-xs" />
      </div>
    );
  }

  const sidebarGroups = filterGroupsByPermissions(user.role);
  const allVisibleItems = sidebarGroups.flatMap((g) => g.items);
  const isNavItemActive = (itemHref: string): boolean => {
    const [cleanHref, hashPart] = itemHref.split('#');
    const pathMatch =
      pathname === cleanHref || (cleanHref !== '/' && pathname.startsWith(cleanHref + '/'));
    if (!pathMatch) return false;
    if (hashPart) return activeHash === `#${hashPart}`;
    const hasActiveHashSibling = allVisibleItems.some((other) => {
      const [oPath, oHash] = other.href.split('#');
      return oPath === cleanHref && Boolean(oHash) && activeHash === `#${oHash}`;
    });
    return !hasActiveHashSibling;
  };
  const canManualWrite = can('monitoring.create');
  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const contextLabel = isSuperAdmin ? 'Platforma boshqaruvi' : user.tenantName;
  const routeAllowed =
    isRouteAuthorized(pathname, user.role) &&
    (!roles || roles.includes(user.role)) &&
    (!permission || can(permission)) &&
    (!anyOf || can(anyOf));

  const quickMatches = searchQuery.trim()
    ? allVisibleItems.filter((i) => i.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : [];

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* Top Navbar */}
      <header className="no-print fixed inset-x-0 top-0 z-50 flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 lg:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-xl border border-gray-200 p-2 text-gray-700 hover:bg-gray-100 lg:hidden"
            aria-label="Menyu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link href={defaultHome} className="flex items-center gap-2.5">
            <div className="gradient-bg flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs">
              SH
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-gray-900">SutHACCP</span>
              <span className="ml-2 hidden text-xs font-medium text-gray-500 sm:inline">
                {contextLabel}
              </span>
            </div>
          </Link>

          {!isSuperAdmin &&
            lines.length > 0 &&
            can(['monitoring.view', 'devices.manage', 'production.view']) &&
            ['/monitoring/manual', '/iot', '/production', '/company/dashboard', '/haccp/dashboard'].some((p) =>
              pathname.startsWith(p)
            ) && (
            <select
              aria-label="Liniya tanlash"
              value={activeLineId}
              onChange={(e) => handleLineChange(e.target.value)}
              className="ml-2 hidden max-w-[200px] truncate rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm font-medium text-gray-700 xl:block"
            >
              <option value="">{t(lang, 'allLines')}</option>
              {lines.map((ln) => (
                <option key={ln.id} value={ln.id}>
                  {ln.code} — {ln.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {/* Permission-scoped Quick Search */}
          <div className="relative">
            {searchOpen ? (
              <div className="flex items-center rounded-xl border border-gray-300 bg-gray-50 px-3 py-1.5">
                <Search className="h-4 w-4 text-gray-500" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(lang, 'searchPlaceholder')}
                  className="w-36 bg-transparent px-2 text-sm focus:outline-none sm:w-48"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="text-gray-500 hover:text-gray-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                title={t(lang, 'searchPlaceholder')}
                className="rounded-xl border border-gray-200 p-2 text-gray-700 hover:bg-gray-100"
              >
                <Search className="h-4 w-4" />
              </button>
            )}
            {searchOpen && quickMatches.length > 0 && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
                {quickMatches.map((m) => (
                  <Link
                    key={m.id}
                    href={m.href}
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="block rounded-lg px-3 py-2 text-sm font-medium text-gray-800 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {m.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            title={darkMode ? t(lang, 'themeLight') : t(lang, 'themeDark')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-800 hover:bg-gray-100 sm:px-3"
          >
            {darkMode ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            <span className="hidden sm:inline">{darkMode ? t(lang, 'themeLight') : t(lang, 'themeDark')}</span>
          </button>

          <div className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2 py-1.5 sm:px-2.5">
            <Globe className="h-4 w-4 shrink-0 text-gray-600" />
            <select
              aria-label="Tilni tanlash"
              value={lang}
              onChange={(e) => changeLang(e.target.value as Lang)}
              className="bg-transparent text-sm font-semibold text-gray-800 focus:outline-none"
            >
              <option value="uz">O‘zb</option>
              <option value="ru">Рус</option>
              <option value="en">Eng</option>
            </select>
          </div>

          {(can('tasks.assign') || user.role === 'SUPER_ADMIN') && (
            <button
              type="button"
              onClick={() => setTaskModalOpen(true)}
              title="Vazifa yoki ogohlantirish biriktirish"
              className="gradient-bg inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-95 sm:px-3"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Vazifa / Eslatma</span>
            </button>
          )}

          {can('notifications.view') && <NotificationBell role={user.role} />}

          {/* User Profile & Role Badge */}
          <div className="hidden items-center gap-2 rounded-full border border-gray-200 bg-gray-50 py-1 pl-1.5 pr-3 sm:flex">
            <span className="gradient-bg flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white">
              {getInitials(user.fullName)}
            </span>
            <span className="text-xs font-bold text-gray-900">{user.fullName}</span>
            <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
              {user.roleLabel}
            </span>
          </div>
        </div>
      </header>

      {/* Left Sidebar (100% Permission-Filtered) */}
      <aside className="no-print fixed bottom-0 left-0 top-16 z-40 hidden w-64 flex-col border-r border-gray-200 bg-white lg:flex">
        <div className="border-b border-gray-100 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="gradient-bg flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-gray-900">{user.fullName}</div>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-gray-600">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-[#185FA5]" />
                <span className="truncate">{contextLabel}</span>
              </div>
            </div>
          </div>
        </div>

        <nav
          ref={navRef}
          onScroll={(e) => {
            cachedSidebarScrollTop = e.currentTarget.scrollTop;
          }}
          style={{ scrollbarGutter: 'stable' }}
          className="flex-1 space-y-3 overflow-y-auto px-3 py-3"
          aria-label="Asosiy menyu"
        >
          {canManualWrite && (
            <Link
              href="/monitoring/manual"
              className="mb-1 flex items-center gap-2.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>{t(lang, 'quickEntry')}</span>
            </Link>
          )}

          {sidebarGroups.map((group) => (
            <div key={group.id} className="space-y-0.5">
              {group.title && (
                <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item.href);
                const hashPart = item.href.split('#')[1];
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setActiveHash(hashPart ? `#${hashPart}` : '')}
                    style={{ transition: 'all 0.3s linear' }}
                    className={`sidebar-nav-link flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium ${
                      active
                        ? 'gradient-bg text-white shadow-xs'
                        : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-gray-100 p-2.5">
          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700 hover:bg-red-100"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {t(lang, 'logout')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-76 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <div className="gradient-bg flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white">
                  SH
                </div>
                <div>
                  <div className="text-sm font-bold text-gray-900">SutHACCP</div>
                  <div className="text-[11px] text-gray-500">{user.roleLabel}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100"
                aria-label="Menyuni yopish"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
              {canManualWrite && (
                <Link
                  href="/monitoring/manual"
                  onClick={() => setMobileOpen(false)}
                  className="mb-2 flex items-center gap-2.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-sm font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                  {t(lang, 'quickEntry')}
                </Link>
              )}
              {allVisibleItems.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item.href);
                const hashPart = item.href.split('#')[1];
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      setActiveHash(hashPart ? `#${hashPart}` : '');
                      setMobileOpen(false);
                    }}
                    style={{ transition: 'all 0.3s linear' }}
                    className={`sidebar-nav-link flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active ? 'gradient-bg text-white' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-gray-100 p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setLogoutModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700 hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" />
                {t(lang, 'logout')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Quick Task / Alert Assignment Modal (Available from any page for Admins/Directors/Managers) */}
      {taskModalOpen && (can('tasks.assign') || user.role === 'SUPER_ADMIN') && (
        <div
          className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-task-modal-title"
        >
          <div className="w-full max-w-xl rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div>
                <h2 id="quick-task-modal-title" className="text-lg font-bold text-[#0F294A]">
                  {user.role === 'SUPER_ADMIN'
                    ? 'Korxonalarga tezkor xabarnoma'
                    : 'Vazifa va ogohlantirish biriktirish'}
                </h2>
                <p className="text-xs text-gray-500">
                  {user.role === 'SUPER_ADMIN'
                    ? 'Barcha yoki tanlangan korxonaga platforma ogohlantirishi yuborish'
                    : 'Barcha xodimlarga, ma’lum rolga yoki aniq xodimga topshiriq yuboring'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
                aria-label="Yopish"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <TaskAlertComposer userRole={user.role} />
          </div>
        </div>
      )}

      {/* Logout Confirmation Modal (§14) */}
      {logoutModalOpen && (
        <div
          className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl">
            <h2 id="logout-modal-title" className="text-lg font-bold text-gray-900">
              Tizimdan chiqish
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Haqiqatan ham tizimdan chiqmoqchimisiz?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutModalOpen(false)}
                className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void confirmLogout()}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {loggingOut ? 'Chiqilmoqda...' : 'Ha, chiqish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="min-h-screen pt-16 lg:pl-64">
        <div className="sb-fade-in mx-auto max-w-6xl px-3.5 py-5 sm:px-6 lg:py-7">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
          </div>
          {routeAllowed ? (
            children({ ...(user as AuthUser), activeLineId, lang })
          ) : (
            <ForbiddenScreen returnHref={defaultHome} />
          )}
        </div>
      </main>
    </div>
  );
}

export const DashboardLayout = AppShell;

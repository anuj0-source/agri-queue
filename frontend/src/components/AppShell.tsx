import {
  Bell,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { UserProfile } from '../types/api';
import { VidyaSetuLogo } from './BrandLogo';
import { StatusBadge } from './StatusBadge';

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: number | string;
  section?: string;
}

interface AppShellProps {
  user: UserProfile;
  title: string;
  subtitle?: string;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  onLogout: () => void;
  alertCount?: number;
  children: ReactNode;
}

export function AppShell({
  user,
  title,
  subtitle,
  navItems,
  activeNav,
  onSelectNav,
  onLogout,
  alertCount = 0,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showNotif, setShowNotif] = useState(false);

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  // Group navItems preserving order by section
  const groupedSections: Array<{ section: string | null; items: NavItem[] }> = [];
  for (const item of navItems) {
    const sec = item.section || null;
    const last = groupedSections[groupedSections.length - 1];
    if (last && last.section === sec) {
      last.items.push(item);
    } else {
      groupedSections.push({ section: sec, items: [item] });
    }
  }

  const renderSidebar = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-[#0C1930] text-slate-200 border-r border-[#1B2C4B] select-none">
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b border-white/[0.07] shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {isCollapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title="Expand sidebar"
            className="rounded-lg p-1 hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <VidyaSetuLogo light size="sm" iconOnly />
          </button>
        ) : (
          <>
            <VidyaSetuLogo light size="sm" />
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 py-4 space-y-5 overflow-y-auto">
        {groupedSections.map((group, gIdx) => (
          <div key={group.section ?? `grp-${gIdx}`} className="space-y-1">
            {group.section && !isCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400/75">
                {group.section}
              </div>
            )}
            {group.items.map((item) => {
              const active = item.id === activeNav;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  title={isCollapsed ? item.label : undefined}
                  onClick={() => {
                    onSelectNav(item.id);
                    setMobileOpen(false);
                  }}
                  className={`group relative w-full flex items-center ${
                    isCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                  } py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#172B4D] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-slate-300/85 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {active && !isCollapsed && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-r-full bg-sky-400" />
                  )}

                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`shrink-0 transition-colors ${
                        active
                          ? 'text-sky-300'
                          : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    >
                      {item.icon}
                    </span>
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!isCollapsed && item.badge !== undefined && Number(item.badge) > 0 && (
                    <span className="ml-2 px-1.5 py-0.5 rounded-md bg-amber-400/15 text-amber-300 border border-amber-400/25 text-[10px] font-semibold tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Expand Toggle when collapsed */}
      {isCollapsed && (
        <div className="hidden lg:flex justify-center py-2 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title="Expand sidebar"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Compact User & Environment Footer */}
      <div className="border-t border-white/[0.07] p-3 shrink-0 space-y-2.5">
        {!isCollapsed && (
          <div className="flex items-center justify-between px-2 py-1 rounded-md bg-white/[0.04] text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>APAAR Sandbox</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400/80">v1.0</span>
          </div>
        )}

        <div
          className={`flex items-center ${
            isCollapsed ? 'justify-center' : 'justify-between gap-2 px-1.5'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center shrink-0">
              {initials || 'VS'}
            </div>
            {!isCollapsed && (
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-semibold text-white truncate">{user.full_name}</div>
                <div className="text-[10px] text-slate-400 truncate">
                  {user.role.replace(/_/g, ' ')}
                </div>
              </div>
            )}
          </div>
          {!isCollapsed && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#EEF4FB] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#1D4ED8] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-2xl">{renderSidebar(false)}</div>
          <div
            className="flex-1 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="absolute top-4 right-4 text-white bg-slate-900/80 rounded-full p-2"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-[#DCE6F5] sticky top-0 z-20 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold text-[#0B2A6B] truncate">{title}</h1>
                <StatusBadge status={user.role} />
              </div>
              {subtitle && <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px] font-medium text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Mock APAAR Sandbox
            </span>

            <button
              type="button"
              onClick={() => setShowNotif(!showNotif)}
              aria-label="Toggle notifications"
              aria-expanded={showNotif}
              className="relative rounded-xl border border-[#DCE6F5] bg-[#F7FAFF] hover:bg-blue-50 p-2 text-slate-600 cursor-pointer"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {alertCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {alertCount}
                </span>
              )}
            </button>

            {showNotif && (
              <div className="absolute right-0 top-12 w-72 vs-card p-3.5 text-xs z-30 space-y-2">
                <div className="font-bold text-[#0B2A6B] flex items-center justify-between">
                  <span>System Status &amp; Alerts</span>
                  <button
                    type="button"
                    onClick={() => setShowNotif(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                  Development Mock APAAR Provider active. Unverified IDs remain PENDING_VERIFICATION.
                </div>
                {alertCount > 0 && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-[11px] text-rose-900">
                    {alertCount} active compliance or duplicate alert(s) awaiting review.
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6F5] bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-5 sm:p-7 max-w-[1400px] w-full mx-auto focus:outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}

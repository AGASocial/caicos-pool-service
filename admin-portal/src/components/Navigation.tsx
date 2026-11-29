'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { LayoutDashboard, Briefcase, Building2, Route, Users, FileText, Mail, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';
import { hasEntitlement, type Resource } from '@/lib/entitlements';

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; resource: Resource };
type NavSection = { id: string; label: string; items: NavItem[]; /** The Today item already says it; keep the label for screen readers only. */ visualHeader?: boolean };

export default function Navigation({ closeSidebar, collapsed }: { closeSidebar?: () => void; collapsed?: boolean }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { user } = useAuth();
  const role = user?.profile?.role;
  const idPrefix = useId();

  // KAN-212: section headers group the existing items only (no new menu entries).
  const sections: NavSection[] = [
    {
      id: 'today',
      label: t('navSection_today'),
      visualHeader: false,
      items: [{ href: '/dashboard', label: t('dashboard'), icon: LayoutDashboard, resource: 'dashboard' }],
    },
    {
      id: 'operations',
      label: t('navSection_operations'),
      items: [
        { href: '/jobs', label: t('jobs'), icon: Briefcase, resource: 'job' },
        { href: '/open-issues', label: t('openIssues_navLabel'), icon: AlertTriangle, resource: 'follow_up' },
        { href: '/routes', label: t('routes'), icon: Route, resource: 'route' },
      ],
    },
    {
      id: 'clients',
      label: t('navSection_clients'),
      items: [{ href: '/properties', label: t('properties'), icon: Building2, resource: 'property' }],
    },
    {
      id: 'team',
      label: t('navSection_teamPayroll'),
      items: [{ href: '/team', label: t('team'), icon: Users, resource: 'team' }],
    },
    {
      id: 'reports',
      label: t('navSection_reports'),
      items: [
        { href: '/reports', label: t('reports'), icon: FileText, resource: 'report' },
        { href: '/reports/deliveries', label: t('reportDeliveries_navLabel'), icon: Mail, resource: 'report' },
      ],
    },
  ];

  const visibleSections = sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => hasEntitlement(role, item.resource, 'view')),
    }))
    .filter((section) => section.items.length > 0);

  // /reports also matches /reports/deliveries; keep only the more specific item active there.
  const onDeliveries = pathname?.includes('/reports/deliveries') ?? false;

  return (
    <nav aria-label={t('mainNavigation')} className="space-y-4">
      {visibleSections.map((section, index) => {
        const headingId = `${idPrefix}-nav-section-${section.id}`;
        return (
          <div key={section.id} role="group" aria-labelledby={headingId}>
            {collapsed || section.visualHeader === false ? (
              <>
                <span id={headingId} className="sr-only">
                  {section.label}
                </span>
                {collapsed && index > 0 && <div aria-hidden="true" className="mx-3 mb-2 h-px bg-sidebar-border" />}
              </>
            ) : (
              <p
                id={headingId}
                className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50 select-none"
              >
                {section.label}
              </p>
            )}
            <ul className="space-y-1">
              {section.items.map((item) => {
                const isActive =
                  item.href === '/reports'
                    ? Boolean(pathname?.includes('/reports')) && !onDeliveries
                    : pathname?.includes(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={closeSidebar}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        "group flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors duration-200 relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-sidebar-border font-semibold"
                          : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/60",
                        collapsed && "justify-center px-2"
                      )}
                      title={collapsed ? item.label : undefined}
                    >
                      {isActive && (
                        <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-r-full" />
                      )}
                      <item.icon
                        aria-hidden="true"
                        className={cn(
                          "h-5 w-5 transition-transform duration-200 motion-reduce:transition-none motion-reduce:transform-none shrink-0",
                          isActive
                            ? "text-primary scale-110"
                            : "text-sidebar-foreground/60 group-hover:text-sidebar-foreground group-hover:scale-110"
                        )}
                      />
                      <span className={cn(
                        "text-sm transition-[width,opacity] duration-200 motion-reduce:transition-none overflow-hidden whitespace-nowrap",
                        collapsed ? "w-0 opacity-0" : "w-auto opacity-100"
                      )}>
                        {item.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

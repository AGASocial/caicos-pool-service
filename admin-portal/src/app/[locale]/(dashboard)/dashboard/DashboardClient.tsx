'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Briefcase, MapPin, Users, Building2, ChevronRight, Route as RouteIcon, AlertTriangle } from "lucide-react";
import { Link } from '@/i18n/navigation';
import type { DashboardIssueJob, DashboardJob } from '@/lib/server-data';
import { NoAssignedRoute } from '@/components/NoAssignedRoute';
import { LiveStatusBoard } from '@/components/dashboard/LiveStatusBoard';
import { TechnicianMap } from '@/components/dashboard/TechnicianMap';
import { SetupProgressCard } from '@/components/dashboard/SetupProgressCard';

type DashboardStats = {
  totalJobs: number;
  totalRoutes: number;
  totalTeamMembers: number;
  totalProperties: number;
};

function PendingJobRow({ job }: { job: DashboardJob }) {
  const propertyName = job.property?.customer_name ?? '—';
  const address = job.property?.address;
  const technicianName = job.technician?.full_name;
  const routeName = job.route?.name;

  return (
    <li>
      <Link href={`/jobs/${job.id}`} className="flex items-center gap-3 py-3 px-1 rounded-lg hover:bg-muted/50 transition-colors">
        <Briefcase className="h-5 w-5 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-medium text-foreground truncate">{propertyName}</div>
          <div className="text-sm text-muted-foreground truncate">
            {job.scheduled_time && <span>{job.scheduled_time.slice(0, 5)}</span>}
            {job.scheduled_time && (address || technicianName) && <span className="mx-1.5 opacity-60">·</span>}
            {address && <span>{address}</span>}
            {address && technicianName && <span className="mx-1.5 opacity-60">·</span>}
            {technicianName && <span>{technicianName}</span>}
            {!job.scheduled_time && !address && !technicianName && <span className="opacity-60">—</span>}
          </div>
        </div>
        {routeName && (
          <span className="inline-flex items-center gap-1 rounded-full bg-info-soft text-info-soft-foreground px-2.5 py-0.5 text-xs font-medium shrink-0">
            <RouteIcon className="h-3 w-3" aria-hidden />
            {routeName}
          </span>
        )}
        <span aria-hidden className="h-2 w-2 rounded-full shrink-0 bg-warning" />
        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
      </Link>
    </li>
  );
}

function IssueJobRow({ job }: { job: DashboardIssueJob }) {
  const t = useTranslations();
  const propertyName = job.property?.customer_name ?? '—';
  const address = job.property?.address;
  const technicianName = job.technician?.full_name;
  const routeName = job.route?.name;

  return (
    <li data-testid="issue-job-row" data-job-id={job.id}>
      <Link href={`/jobs/${job.id}`} className="flex items-start gap-3 py-3 px-1 rounded-lg hover:bg-muted/50 transition-colors">
        <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-foreground truncate">{propertyName}</span>
            <Badge
              variant="outline"
              data-testid="issue-days-open"
              className="shrink-0 border-warning/40 bg-warning/10 text-warning-foreground text-xs"
            >
              {t('openIssues_daysOpen', { count: job.days_open })}
            </Badge>
          </div>
          <div className="text-sm text-muted-foreground truncate">
            {address && <span>{address}</span>}
            {address && technicianName && <span className="mx-1.5 opacity-60">·</span>}
            {technicianName && <span>{technicianName}</span>}
            {!address && !technicianName && (
              <span>{job.scheduled_date}</span>
            )}
          </div>
          {job.has_voice_note_problem && (
            <Badge variant="outline" className="text-xs">
              {t('openIssues_sourceVoiceNote')}
            </Badge>
          )}
          {job.issue_categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {job.issue_categories.map((key) => (
                <Badge
                  key={key}
                  variant="outline"
                  className="border-warning/40 bg-warning/10 text-warning-foreground text-xs"
                >
                  {t(`issue_${key}`)}
                </Badge>
              ))}
            </div>
          )}
          {job.follow_up_notes && (
            <p className="text-xs text-muted-foreground line-clamp-2">{job.follow_up_notes}</p>
          )}
        </div>
        {routeName && (
          <span className="inline-flex items-center gap-1 rounded-full bg-info-soft text-info-soft-foreground px-2.5 py-0.5 text-xs font-medium shrink-0">
            <RouteIcon className="h-3 w-3" aria-hidden />
            {routeName}
          </span>
        )}
        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
      </Link>
    </li>
  );
}

export default function DashboardClient({
  stats,
  issueJobs,
  pendingJobsToday,
  isTechnicianView = false,
  noAssignedRoute = false,
  issuesSchemaPending = false,
}: {
  stats: DashboardStats;
  issueJobs: DashboardIssueJob[];
  pendingJobsToday: DashboardJob[];
  isTechnicianView?: boolean;
  noAssignedRoute?: boolean;
  issuesSchemaPending?: boolean;
}) {
  const t = useTranslations();

  const statCards = [
    { key: 'jobs', href: '/jobs', label: t('jobs'), icon: Briefcase, value: stats.totalJobs, sub: t('totalJobsLabel'), chip: 'icon-bg-primary' },
    { key: 'routes', href: '/routes', label: t('routes'), icon: MapPin, value: stats.totalRoutes, sub: t('totalRoutesLabel'), chip: 'icon-bg-success' },
    ...(isTechnicianView
      ? []
      : [{ key: 'team', href: '/team', label: t('team'), icon: Users, value: stats.totalTeamMembers, sub: t('totalTeamMembersLabel'), chip: 'icon-bg-accent' }]),
    { key: 'properties', href: '/properties', label: t('properties'), icon: Building2, value: stats.totalProperties, sub: t('totalPropertiesLabel'), chip: 'icon-bg-info' },
  ];

  if (noAssignedRoute) {
    return (
      <div className="flex-1 space-y-8">
        <PageHeader title={t('dashboard')} description={t('dashboardOverview')} />
        <NoAssignedRoute />
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-8">
      <PageHeader title={t('dashboard')} description={t('dashboardOverview')} />

      {!isTechnicianView && <SetupProgressCard />}

      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((item, i) => (
          <Link
            key={item.key}
            href={item.href}
            data-testid={`stat-card-link-${item.key}`}
            className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Card className={`hover-lift animate-fade-in-up delay-${(i + 1) * 100} h-full`}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-foreground">{item.label}</CardTitle>
                <div className={`icon-chip ${item.chip}`}>
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-foreground tracking-tight">{item.value}</div>
                <p className="text-xs text-muted-foreground mt-1 font-medium">{item.sub}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {!isTechnicianView && (
        <div className="space-y-6 animate-fade-in-up delay-400">
          <TechnicianMap />
          <LiveStatusBoard />
        </div>
      )}

      <div className="grid gap-6 grid-cols-1 md:grid-cols-2 animate-fade-in-up delay-500">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <div>
              <CardTitle className="text-xl flex items-center gap-2 text-foreground">
                <span className="status-dot status-dot--warning" aria-hidden />
                {t('jobsWithIssues')}
              </CardTitle>
              <CardDescription>{t('jobsWithIssuesDescription')}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/open-issues" data-testid="dashboard-issues-view-all" aria-label={`${t('viewAll')}: ${t('jobsWithIssues')}`}>{t('viewAll')}</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {issuesSchemaPending && (
              <p className="text-xs text-destructive pb-2">{t('openIssues_schemaPending')}</p>
            )}
            {issueJobs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">{t('noJobsWithIssues')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {issueJobs.map((job) => (
                  <IssueJobRow key={job.id} job={job} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <div>
              <CardTitle className="text-xl flex items-center gap-2 text-foreground">
                <span className="status-dot status-dot--warning" aria-hidden />
                {t('pendingJobsToday')}
              </CardTitle>
              <CardDescription>{t('status_pending')} · {t('today')}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/jobs?status=pending" aria-label={`${t('viewAll')}: ${t('pendingJobsToday')}`}>{t('viewAll')}</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {pendingJobsToday.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">{t('noPendingJobsToday')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {pendingJobsToday.map((job) => (
                  <PendingJobRow key={job.id} job={job} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

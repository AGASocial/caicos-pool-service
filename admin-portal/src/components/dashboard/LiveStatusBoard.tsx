'use client';

import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Radio, User, MapPin, Clock } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { businessToday } from '@/lib/technician-map';

export type JobStatus =
  | 'pending'
  | 'en_route'
  | 'in_progress'
  | 'completed'
  | 'skipped'
  | 'cancelled';

export type StatusBoardJob = {
  id: string;
  status: JobStatus;
  scheduled_date: string;
  scheduled_time: string | null;
  en_route_at: string | null;
  technician_id: string | null;
  route_id: string | null;
  technician?: { id: string; full_name: string } | null;
  route?: { id: string; name: string } | null;
  property?: { id: string; customer_name: string; address: string } | null;
  cadenza_service_reports?: Array<{
    arrival_time: string | null;
    departure_time: string | null;
  }> | null;
};

type TechnicianGroup = {
  technician_id: string;
  technician_name: string;
  jobs: StatusBoardJob[];
};

/** Minimal translator signature so the pure helpers can be unit-tested without next-intl. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type JobStateLabel = {
  label: string;
  variant: 'default' | 'secondary' | 'outline' | 'destructive';
  time: string;
  className?: string;
};

export function getRelativeTime(timestamp: string | null | undefined, t: Translate): string {
  if (!timestamp) return '';
  const diff = Date.now() - new Date(timestamp).getTime();
  const minutes = Math.max(0, Math.floor(diff / 60000));
  if (minutes < 1) return t('timeNow');
  if (minutes < 60) return t('timeMinutesAgo', { minutes });
  const hours = Math.floor(minutes / 60);
  return t('timeHoursAgo', { hours });
}

/**
 * The badge always follows `job.status` (ADR-006). Timestamps only drive the relative time,
 * which stays blank when the matching timestamp has not been written yet.
 */
export function getJobStateLabel(job: StatusBoardJob, t: Translate): JobStateLabel {
  const reports = Array.isArray(job.cadenza_service_reports) ? job.cadenza_service_reports : [];
  const report = reports[0];

  switch (job.status) {
    case 'completed':
      return {
        label: t('statusDone'),
        variant: 'default',
        className: 'bg-green-700 text-white hover:bg-green-800',
        time: getRelativeTime(report?.departure_time, t),
      };
    case 'in_progress':
      return {
        label: t('statusOnSite'),
        variant: 'default',
        time: getRelativeTime(report?.arrival_time, t),
      };
    case 'en_route':
      return {
        label: t('statusOnTheWay'),
        variant: 'secondary',
        time: getRelativeTime(job.en_route_at, t),
      };
    case 'skipped':
      return { label: t('statusSkipped'), variant: 'outline', time: '' };
    case 'cancelled':
      return {
        label: t('statusCancelled'),
        variant: 'outline',
        className: 'text-muted-foreground',
        time: '',
      };
    default:
      return { label: t('statusPending'), variant: 'outline', time: '' };
  }
}

type PlanState = 'loading' | 'allowed' | 'denied' | 'error';

export function LiveStatusBoard() {
  const t = useTranslations();
  const tr = t as unknown as Translate;
  const [jobs, setJobs] = useState<StatusBoardJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [jobsError, setJobsError] = useState(false);
  const [planState, setPlanState] = useState<PlanState>('loading');
  const [selectedRoute, setSelectedRoute] = useState<string>('all');
  const [selectedTechnician, setSelectedTechnician] = useState<string>('all');
  const loadSeq = useRef(0);
  const jobsLoadedRef = useRef(false);
  const loadJobsRef = useRef<(() => Promise<void>) | null>(null);
  const [planAttempt, setPlanAttempt] = useState(0);

  const supabase = useMemo(
    () =>
      createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      ),
    []
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchPlanState() {
      try {
        const response = await fetch('/api/billing/plan-features');
        if (cancelled) return;
        if (!response.ok) {
          setPlanState('error');
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        const liveStatusBoard = data.features?.live_status_board;
        setPlanState(liveStatusBoard !== false ? 'allowed' : 'denied');
      } catch (e) {
        if (cancelled) return;
        console.error('Failed to check plan features:', e);
        setPlanState('error');
      }
    }
    void fetchPlanState();
    return () => {
      cancelled = true;
    };
  }, [planAttempt]);

  const retryPlan = useCallback(() => {
    setPlanState('loading');
    setPlanAttempt((n) => n + 1);
  }, []);

  const retryJobs = useCallback(() => {
    if (!jobsLoadedRef.current) setLoading(true);
    void loadJobsRef.current?.();
  }, []);

  useEffect(() => {
    if (planState !== 'allowed') return;

    async function loadJobs() {
      const seq = ++loadSeq.current;
      const today = businessToday();
      try {
        const { data, error } = await supabase
          .from('cadenza_service_jobs')
          .select(
            `
          id,
          status,
          scheduled_date,
          scheduled_time,
          en_route_at,
          technician_id,
          route_id,
          technician:cadenza_profiles!cadenza_service_jobs_technician_id_fkey(id, full_name),
          route:cadenza_routes!cadenza_service_jobs_route_id_fkey(id, name),
          property:cadenza_properties!cadenza_service_jobs_property_id_fkey(id, customer_name, address),
          cadenza_service_reports!job_id(arrival_time, departure_time)
        `
          )
          .eq('scheduled_date', today)
          .eq('is_deleted', false)
          .order('scheduled_time', { ascending: true });

        if (seq !== loadSeq.current) return;

        if (error) {
          console.error('Failed to load jobs:', error);
          // Keep the last good list; the error is shown inline.
          setJobsError(true);
          setLoading(false);
          return;
        }

        jobsLoadedRef.current = true;
        setJobs((data as unknown as StatusBoardJob[]) ?? []);
        setJobsLoaded(true);
        setJobsError(false);
        setLoading(false);
      } catch (e) {
        if (seq !== loadSeq.current) return;
        console.error('Failed to load jobs:', e);
        setJobsError(true);
        setLoading(false);
      }
    }

    loadJobsRef.current = loadJobs;
    void loadJobs();

    const channel = supabase
      .channel('status-board')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'cadenza_service_jobs',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            void loadJobs();
          } else if (payload.eventType === 'UPDATE') {
            const newJob = payload.new as Partial<StatusBoardJob>;
            setJobs((prev) =>
              prev.map((j) =>
                j.id === newJob.id
                  ? {
                      ...j,
                      status: (newJob.status ?? j.status) as JobStatus,
                      en_route_at: newJob.en_route_at ?? j.en_route_at,
                    }
                  : j
              )
            );
          } else if (payload.eventType === 'DELETE') {
            setJobs((prev) => prev.filter((j) => j.id !== payload.old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'cadenza_service_reports',
        },
        () => {
          void loadJobs();
        }
      )
      .subscribe();

    return () => {
      loadJobsRef.current = null;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [supabase, planState]);

  const routes = useMemo(() => {
    const routeMap = new Map<string, { id: string; name: string }>();
    jobs.forEach((job) => {
      const route = Array.isArray(job.route) ? job.route[0] : job.route;
      if (route?.id) {
        routeMap.set(route.id, route);
      }
    });
    return Array.from(routeMap.values());
  }, [jobs]);

  const technicians = useMemo(() => {
    const techMap = new Map<string, { id: string; full_name: string }>();
    jobs.forEach((job) => {
      const tech = Array.isArray(job.technician) ? job.technician[0] : job.technician;
      if (tech?.id) {
        techMap.set(tech.id, tech);
      }
    });
    return Array.from(techMap.values());
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (selectedRoute !== 'all' && job.route_id !== selectedRoute) return false;
      if (selectedTechnician !== 'all' && job.technician_id !== selectedTechnician) return false;
      return true;
    });
  }, [jobs, selectedRoute, selectedTechnician]);

  const unassignedLabel = t('liveStatusUnassigned');

  const groupedByTechnician = useMemo<TechnicianGroup[]>(() => {
    const groups = new Map<string, TechnicianGroup>();

    filteredJobs.forEach((job) => {
      const techId = job.technician_id ?? 'unassigned';
      const tech = Array.isArray(job.technician) ? job.technician[0] : job.technician;
      const techName = tech?.full_name ?? unassignedLabel;

      if (!groups.has(techId)) {
        groups.set(techId, {
          technician_id: techId,
          technician_name: techName,
          jobs: [],
        });
      }
      groups.get(techId)!.jobs.push(job);
    });

    return Array.from(groups.values());
  }, [filteredJobs, unassignedLabel]);

  if (planState === 'loading') {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <div role="status" aria-label={t('loading')}>
            <Loader2
              className="h-6 w-6 text-muted-foreground motion-safe:animate-spin"
              aria-hidden="true"
            />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (planState === 'error') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            {t('liveStatusBoard')}
          </CardTitle>
          <CardDescription>{t('liveStatusBoardDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <LoadError message={t('liveStatusLoadError')} retryLabel={t('liveStatusRetry')} onRetry={retryPlan} />
        </CardContent>
      </Card>
    );
  }

  if (planState === 'denied') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            {t('liveStatusBoard')}
          </CardTitle>
          <CardDescription>{t('liveStatusBoardDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="text-center py-8">
          <p className="text-sm text-muted-foreground mb-4">{t('upgradeForLiveStatus')}</p>
          <Link
            href="/billing/plans"
            className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 min-h-11 px-4 py-2"
          >
            {t('upgradeNow')}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const selectClass =
    'min-h-11 w-full sm:w-auto rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

  return (
    <Card data-testid="live-status-board">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-success motion-safe:animate-pulse" aria-hidden="true" />
              {t('liveStatusBoard')}
            </CardTitle>
            <CardDescription>{t('liveStatusBoardDescription')}</CardDescription>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <select
              className={selectClass}
              aria-label={t('filterByRoute')}
              name="live-status-route"
              autoComplete="off"
              data-testid="live-status-filter-route"
              value={selectedRoute}
              onChange={(e) => setSelectedRoute(e.target.value)}
            >
              <option value="all">{t('allRoutes')}</option>
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              aria-label={t('filterByTechnician')}
              name="live-status-technician"
              autoComplete="off"
              data-testid="live-status-filter-technician"
              value={selectedTechnician}
              onChange={(e) => setSelectedTechnician(e.target.value)}
            >
              <option value="all">{t('allTechnicians')}</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {jobsError && jobsLoaded && (
          <LoadError
            inline
            message={t('liveStatusLoadError')}
            retryLabel={t('liveStatusRetry')}
            onRetry={retryJobs}
          />
        )}
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div role="status" aria-label={t('loading')}>
              <Loader2
                className="h-6 w-6 text-muted-foreground motion-safe:animate-spin"
                aria-hidden="true"
              />
            </div>
          </div>
        ) : jobsError && !jobsLoaded ? (
          <LoadError
            message={t('liveStatusLoadError')}
            retryLabel={t('liveStatusRetry')}
            onRetry={retryJobs}
          />
        ) : groupedByTechnician.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">{t('noJobsForToday')}</p>
        ) : (
          <div className="space-y-6" aria-live="polite">
            {groupedByTechnician.map((group) => (
              <div
                key={group.technician_id}
                data-testid={`live-status-group-${group.technician_id}`}
                className="border rounded-lg p-4 min-w-0"
              >
                <div className="flex items-center gap-2 mb-3 pb-2 border-b min-w-0">
                  <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <h3 className="font-semibold text-foreground truncate min-w-0">
                    {group.technician_name}
                  </h3>
                  <Badge variant="outline" className="ml-auto shrink-0">
                    {t('liveStatusJobCount', { count: group.jobs.length })}
                  </Badge>
                </div>
                <div className="space-y-2">
                  {group.jobs.map((job) => {
                    const { label, variant, time, className } = getJobStateLabel(job, tr);
                    const property = Array.isArray(job.property) ? job.property[0] : job.property;
                    return (
                      <div
                        key={job.id}
                        data-testid={`live-status-job-${job.status}`}
                        className="flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 transition-colors min-w-0"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate">
                            {property?.customer_name ?? '—'}
                          </div>
                          {property?.address && (
                            <div className="text-xs text-muted-foreground flex items-center gap-1 min-w-0">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{property.address}</span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {time && (
                            <div className="text-xs text-muted-foreground flex items-center gap-1 whitespace-nowrap tabular-nums">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {time}
                            </div>
                          )}
                          <Badge
                            variant={variant}
                            className={className}
                            data-testid={`live-status-badge-${job.status}`}
                          >
                            {label}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LoadError({
  message,
  retryLabel,
  onRetry,
  inline = false,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
  inline?: boolean;
}) {
  return (
    <div
      data-testid="live-status-error"
      className={
        inline
          ? 'mb-4 flex flex-col sm:flex-row sm:items-center gap-2 rounded-md border border-destructive/30 px-3 py-2'
          : 'flex flex-col items-center gap-3 py-8 text-center'
      }
    >
      <p role="alert" className="text-sm text-destructive sm:flex-1">
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        data-testid="live-status-retry"
        onClick={onRetry}
      >
        {retryLabel}
      </Button>
    </div>
  );
}

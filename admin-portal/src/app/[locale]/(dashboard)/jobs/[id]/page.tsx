'use client';

import { useTranslations } from 'next-intl';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { SOFT_DELETE_ROLES } from '@/lib/soft-delete';
import { useTeam } from '@/lib/team';
import { ServiceReportCard } from '@/components/jobs/ServiceReportCard';
import { FollowUpActionsCard } from '@/components/jobs/FollowUpActionsCard';
import { OpenIssuesCard } from '@/components/jobs/OpenIssuesCard';
import { VoiceNotes } from '@/components/jobs/VoiceNotes';
import { LatestDeliveryIndicator } from '@/components/reports/LatestDeliveryIndicator';
import { LoadingState } from '@/components/ui/loading-state';
import { Switch } from '@/components/ui/switch';
import type { ServiceReport } from '@/lib/service-report';
import { isOfficeRole } from '@/lib/entitlements';
import {
  EMPTY_JOB_EXTRA_TEXTS,
  JobExtraAmounts,
  jobExtrasToTexts,
  parseJobExtraTexts,
  type JobExtraTexts,
} from '@/components/jobs/JobExtraAmounts';

const STATUSES = ['pending', 'in_progress', 'completed', 'skipped', 'cancelled'] as const;

type PropertyRef = { id: string; customer_name: string; address?: string; customer_phone?: string; city?: string };
type TechnicianRef = { id: string; full_name: string };
type RouteRef = { id: string; name: string } | null;
type VisitKindRef = { id: string; slug: string; label: string } | null;
type ReportPhoto = {
  id: string;
  storage_path: string;
  caption: string | null;
  photo_type: string | null;
  created_at: string;
  url: string | null;
};
type JobDetail = {
  id: string;
  property_id: string;
  technician_id: string | null;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string;
  route_order: number | null;
  estimated_duration_min: number | null;
  notes: string | null;
  job_source?: string;
  visit_kind_id?: string | null;
  has_paid_extras?: boolean;
  send_paid_extra_report?: boolean;
  /** KAN-157: office only; absent for technicians. */
  extra_customer_price?: number | string | null;
  extra_technician_pay?: number | string | null;
  created_at: string;
  updated_at: string;
  property?: PropertyRef;
  technician?: TechnicianRef | null;
  route?: RouteRef;
  visit_kind?: VisitKindRef;
  service_report?: ServiceReport | null;
  report_photos?: ReportPhoto[];
};

export default function JobDetailPage() {
  const t = useTranslations();
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const canDeleteJob = SOFT_DELETE_ROLES.has(user?.profile?.role ?? '');
  // KAN-157: extra customer price / technician pay are office-only; the API enforces it too.
  const showExtras = isOfficeRole(user?.profile?.role);
  const id = params?.id as string;
  const [job, setJob] = useState<JobDetail | null>(null);
  const [issuesVersion, setIssuesVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const { data: teamMembers = [] } = useTeam();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<ReportPhoto | null>(null);
  const [edit, setEdit] = useState({
    technician_id: '',
    scheduled_date: '',
    scheduled_time: '',
    status: 'pending',
    notes: '',
    estimated_duration_min: 30,
    has_paid_extras: false,
    send_paid_extra_report: false,
  });
  const [extras, setExtras] = useState<JobExtraTexts>(EMPTY_JOB_EXTRA_TEXTS);
  // Last loaded/saved texts: only changed amounts are sent, so other saves never rewrite them.
  const [savedExtras, setSavedExtras] = useState<JobExtraTexts>(EMPTY_JOB_EXTRA_TEXTS);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/jobs/${id}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || res.statusText);
          setLoading(false);
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setJob(data);
          setEdit({
            technician_id: data.technician_id ?? '',
            scheduled_date: data.scheduled_date?.slice(0, 10) ?? '',
            scheduled_time: data.scheduled_time ?? '',
            status: data.status ?? 'pending',
            notes: data.notes ?? '',
            estimated_duration_min: data.estimated_duration_min ?? 30,
            has_paid_extras: Boolean(data.has_paid_extras),
            send_paid_extra_report: Boolean(data.send_paid_extra_report),
          });
          const loadedExtras = jobExtrasToTexts(data);
          setExtras(loadedExtras);
          setSavedExtras(loadedExtras);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  async function handleSave() {
    if (!id) return;
    let extraValues = {};
    if (showExtras) {
      const parsedExtras = parseJobExtraTexts(extras, savedExtras);
      if (!parsedExtras.ok) {
        setError(t('pricing_invalidAmount'));
        return;
      }
      extraValues = parsedExtras.values;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          technician_id: edit.technician_id || null,
          scheduled_date: edit.scheduled_date,
          scheduled_time: edit.scheduled_time || null,
          status: edit.status,
          notes: edit.notes || null,
          estimated_duration_min: edit.estimated_duration_min,
          has_paid_extras: edit.has_paid_extras,
          send_paid_extra_report: edit.has_paid_extras
            ? edit.send_paid_extra_report
            : false,
          ...extraValues,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || res.statusText);
        setSaving(false);
        return;
      }
      setJob((prev) => (prev ? { ...prev, ...data } : null));
      if (showExtras && 'extra_customer_price' in data) {
        const savedTexts = jobExtrasToTexts(data);
        setExtras(savedTexts);
        setSavedExtras(savedTexts);
      }
      setEdit((p) => ({
        ...p,
        has_paid_extras: Boolean(data.has_paid_extras ?? p.has_paid_extras),
        send_paid_extra_report: Boolean(
          data.send_paid_extra_report ?? p.send_paid_extra_report,
        ),
      }));
      setSaving(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!id) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || res.statusText);
        setDeleting(false);
        setDeleteDialogOpen(false);
        return;
      }
      router.push('/jobs');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  }

  if (loading) return <LoadingState />;
  if (error && !job) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" asChild>
          <Link href="/jobs"><ArrowLeft className="mr-2 h-4 w-4" />{t('back')}</Link>
        </Button>
        <p className="text-destructive">{error}</p>
      </div>
    );
  }
  if (!job) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/jobs" aria-label={t('back')}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
        <PageHeader
          className="min-w-0 flex-1"
          title={t('jobDetails')}
          description={
            <>
              {job.property?.customer_name ?? job.property_id} · {job.scheduled_date}
              {job.job_source === 'ad_hoc' && (
                <> · {t('jobSource_ad_hoc')}</>
              )}
              {job.job_source === 'route' && (
                <> · {t('jobSource_route')}</>
              )}
              {job.route?.name && <> · {job.route.name}</>}
              {job.visit_kind?.label && <> · {job.visit_kind.label}</>}
            </>
          }
          actions={
            canDeleteJob ? (
              <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm">
                    <Trash2 className="mr-2 h-4 w-4" />
                    {t('deleteJob')}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{t('deleteJob')}</DialogTitle>
                    <DialogDescription>{t('confirmDeleteJob')}</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={deleting}>
                      {t('cancel')}
                    </Button>
                    <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
                      {deleting ? t('loading', { defaultValue: 'Loading…' }) : t('delete')}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            ) : undefined
          }
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}



      <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{t('jobDetails')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {job.property?.address && (
              <p><span className="text-muted-foreground">{t('address')}:</span> {job.property.address}</p>
            )}
            {job.property?.customer_phone && (
              <p><span className="text-muted-foreground">{t('customerPhone')}:</span> {job.property.customer_phone}</p>
            )}
            <p><span className="text-muted-foreground">{t('status')}:</span> {t(`status_${job.status}`)}</p>
            {job.notes && <p><span className="text-muted-foreground">{t('notes')}:</span> {job.notes}</p>}
          </CardContent>
        </Card>

        <ServiceReportCard report={job.service_report ?? null} className="h-full" />
      </div>

      {(job.service_report?.follow_up_needed ||
        (job.service_report?.issue_categories?.length ?? 0) > 0 ||
        job.service_report?.follow_up_status === 'resolved') && (
        <FollowUpActionsCard
          jobId={job.id}
          isResolved={job.service_report?.follow_up_status === 'resolved'}
          onResolved={() => {
            setIssuesVersion((v) => v + 1);
            setJob((prev) =>
              prev?.service_report
                ? {
                    ...prev,
                    service_report: { ...prev.service_report, follow_up_status: 'resolved' },
                  }
                : prev,
            );
          }}
        />
      )}

      <OpenIssuesCard jobId={job.id} refreshKey={issuesVersion} />

      <VoiceNotes jobId={job.id} />

      <Card>
        <CardHeader>
          <CardTitle>
            {t('photos', { defaultValue: 'Photos' })}
            {job.report_photos?.length ? (
              <span className="ml-2 text-base font-normal text-muted-foreground">
                ({job.report_photos.length})
              </span>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {job.report_photos?.length ? (
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {job.report_photos
                .filter((photo) => photo.url)
                .map((photo) => (
                  <button
                    type="button"
                    key={photo.id}
                    onClick={() => setSelectedPhoto(photo)}
                    className="group block overflow-hidden rounded-md border border-border"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.url ?? ''}
                      alt={photo.caption || t('jobPhoto', { defaultValue: 'Job photo' })}
                      className="aspect-square w-full object-cover transition-transform group-hover:scale-[1.02]"
                      loading="lazy"
                    />
                  </button>
                ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('noPhotosAvailable', { defaultValue: 'No photos available for this job yet.' })}
            </p>
          )}
        </CardContent>
      </Card>

      <LatestDeliveryIndicator jobId={id} />

      <Card>
        <CardHeader>
          <CardTitle>{t('editJob')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t('properties')}</Label>
            <Input
              value={
                job.property?.customer_name
                  ? [job.property.customer_name, job.property.address].filter(Boolean).join(' · ')
                  : job.property_id
              }
              disabled
              readOnly
            />
          </div>
          <div className="space-y-2">
            <Label>{t('technician')}</Label>
            <select
              value={edit.technician_id}
              onChange={(e) => setEdit((p) => ({ ...p, technician_id: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
            >
              <option value="">—</option>
              {teamMembers.map((member) => (
                <option key={member.id} value={member.id}>{member.full_name}</option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t('scheduledDate')}</Label>
              <Input
                type="date"
                value={edit.scheduled_date}
                onChange={(e) => setEdit((p) => ({ ...p, scheduled_date: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('scheduledTime')}</Label>
              <Input
                type="time"
                value={edit.scheduled_time}
                onChange={(e) => setEdit((p) => ({ ...p, scheduled_time: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t('status')}</Label>
              <select
                value={edit.status}
                onChange={(e) => setEdit((p) => ({ ...p, status: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{t(`status_${s}`)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>{t('estimatedDuration')}</Label>
              <Input
                type="number"
                min={1}
                value={edit.estimated_duration_min}
                onChange={(e) => setEdit((p) => ({ ...p, estimated_duration_min: Number(e.target.value) || 30 }))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('notes')}</Label>
            <textarea
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              value={edit.notes}
              onChange={(e) => setEdit((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>
          <div className="space-y-3 rounded-md border border-border p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="has-paid-extras">{t('hasPaidExtras')}</Label>
                <p className="text-xs text-muted-foreground mt-1">{t('hasPaidExtrasHint')}</p>
              </div>
              <Switch
                id="has-paid-extras"
                checked={edit.has_paid_extras}
                onCheckedChange={(on) =>
                  setEdit((p) => ({
                    ...p,
                    has_paid_extras: on,
                    send_paid_extra_report: on ? p.send_paid_extra_report : false,
                  }))
                }
                data-testid="has-paid-extras"
              />
            </div>
            {edit.has_paid_extras && (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="send-paid-extra-report">{t('sendPaidExtraReport')}</Label>
                  <p className="text-xs text-muted-foreground mt-1">{t('sendPaidExtraReportHint')}</p>
                </div>
                <Switch
                  id="send-paid-extra-report"
                  checked={edit.send_paid_extra_report}
                  onCheckedChange={(on) =>
                    setEdit((p) => ({ ...p, send_paid_extra_report: on }))
                  }
                  data-testid="send-paid-extra-report"
                />
              </div>
            )}
          </div>
          {showExtras && (
            <JobExtraAmounts
              idPrefix="job"
              values={extras}
              onChange={(field, value) => setExtras((prev) => ({ ...prev, [field]: value }))}
            />
          )}
          <Button onClick={handleSave} disabled={saving} data-testid="job-save">
            {saving ? t('loading', { defaultValue: 'Loading…' }) : t('save')}
          </Button>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedPhoto)}
        onOpenChange={(open) => {
          if (!open) setSelectedPhoto(null);
        }}
      >
        <DialogContent className="max-w-5xl p-4 sm:p-6">
          <DialogHeader className="flex flex-row items-center justify-between space-y-0">
            <DialogTitle className="text-sm font-medium">
            {selectedPhoto?.url ? (
              <Button asChild size="sm">
                <a href={selectedPhoto.url} download target="_blank" rel="noreferrer">
                  {t('download', { defaultValue: 'Download' })}
                </a>
              </Button>
            ) : null}
            </DialogTitle>
          </DialogHeader>
          {selectedPhoto?.url ? (
            <div className="mt-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedPhoto.url}
                alt={selectedPhoto.caption || t('jobPhoto', { defaultValue: 'Job photo' })}
                className="h-auto max-h-[80vh] w-full rounded-md object-contain"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

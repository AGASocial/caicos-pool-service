'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { Archive, ImageOff, Loader2 } from 'lucide-react';
import type { HistoryPhoto, HistoryVisit } from '@/lib/photo-history';
import { VoiceNotes } from '@/components/jobs/VoiceNotes';

type Resp = { visits: HistoryVisit[]; hasMore: boolean; page: number; total: number };

const PAGE_SIZE = 10;

export function PhotoHistory({ propertyId }: { propertyId: string }) {
  const t = useTranslations();
  /** Visits per loaded page (index = page - 1) so one page can be re-fetched in place. */
  const [pages, setPages] = useState<HistoryVisit[][]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPage, setLoadingPage] = useState<number | null>(null);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const loadedPages = useRef(0);

  const load = useCallback(
    async (n: number) => {
      setLoadingPage(n);
      setFailedPage(null);
      try {
        const res = await fetch(`/api/properties/${propertyId}/photo-history?page=${n}&page_size=${PAGE_SIZE}`);
        const data = (await res.json().catch(() => ({}))) as Partial<Resp>;
        if (!res.ok) throw new Error(String(res.status));
        setPages((prev) => {
          const next = prev.slice();
          next[n - 1] = data.visits ?? [];
          return next;
        });
        if (n >= loadedPages.current) {
          loadedPages.current = n;
          setHasMore(!!data.hasMore);
        }
      } catch {
        setFailedPage(n);
      } finally {
        setLoadingPage(null);
      }
    },
    [propertyId],
  );

  useEffect(() => {
    loadedPages.current = 0;
    setPages([]);
    setHasMore(false);
    load(1);
  }, [load]);

  const visits = pages.flatMap((list, i) => (list ?? []).map((visit) => ({ visit, page: i + 1 })));
  const busy = loadingPage !== null;

  return (
    <Card data-testid="photo-history">
      <CardHeader>
        <CardTitle className="text-base">{t('photoHistory')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {busy && visits.length === 0 && (
          <div role="status" aria-label={t('photoHistoryLoading')} className="flex justify-center py-6" data-testid="photo-history-loading">
            <Loader2 className="h-6 w-6 text-muted-foreground motion-safe:animate-spin" aria-hidden="true" />
          </div>
        )}
        {failedPage !== null && (
          <div
            data-testid="photo-history-error"
            className="flex flex-col gap-2 rounded-md border border-destructive/30 px-3 py-2 sm:flex-row sm:items-center"
          >
            <p role="alert" className="text-sm text-destructive sm:flex-1">
              {t('photoHistoryLoadError')}
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={() => load(failedPage)}
              disabled={busy}
              data-testid="photo-history-retry"
            >
              {t('photoHistoryRetry')}
            </Button>
          </div>
        )}
        {!busy && failedPage === null && visits.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="photo-history-empty">
            {t('photoHistoryEmpty')}
          </p>
        )}
        {visits.length > 0 && (
          <ol className="space-y-6 border-l pl-4" aria-live="polite">
            {visits.map(({ visit: v, page }) => (
              <li key={v.jobId} data-testid="photo-history-visit" data-date={v.scheduledDate} className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <Link href={`/jobs/${v.jobId}`} className="font-medium hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                    {v.scheduledDate}
                  </Link>
                  <span className="min-w-0 break-words text-muted-foreground">{v.technicianName ?? '—'}</span>
                  <span className="text-xs text-muted-foreground">{t(`status_${v.status}`)}</span>
                </div>
                {v.notes && <p className="mt-1 break-words text-sm text-muted-foreground">{v.notes}</p>}
                <div className="mt-3">
                  <VoiceNotes jobId={v.jobId} propertyId={propertyId} />
                </div>
                {v.photos.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">{t('visitNoPhotos')}</p>
                ) : (
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {v.photos.map((p) =>
                      p.url ? (
                        <PhotoThumb key={p.id} photo={p} url={p.url} archivedLabel={t('photoArchived')} alt={p.caption ?? p.photo_type ?? t('jobPhoto')} />
                      ) : (
                        <div
                          key={p.id}
                          className="flex aspect-square flex-col items-center justify-center gap-1 overflow-hidden rounded bg-muted p-1 text-center text-xs text-muted-foreground"
                          data-testid="photo-history-unavailable"
                        >
                          <ImageOff className="hidden h-4 w-4 sm:block" aria-hidden="true" />
                          <span className="line-clamp-2 leading-tight">{t('photoUnavailable')}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-11 px-2 text-xs"
                            aria-label={t('photoHistoryRetryPhoto')}
                            onClick={() => load(page)}
                            disabled={busy}
                            data-testid="photo-history-photo-retry"
                          >
                            {t('photoHistoryRetry')}
                          </Button>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        {hasMore && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={() => load(pages.length + 1)}
            disabled={busy}
            data-testid="photo-history-more"
          >
            {loadingPage === pages.length + 1 ? t('loading') : t('loadMore')}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function PhotoThumb({ photo, url, alt, archivedLabel }: { photo: HistoryPhoto; url: string; alt: string; archivedLabel: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="relative block overflow-hidden rounded transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        width={160}
        height={160}
        loading="lazy"
        className="aspect-square h-auto w-full object-cover"
        data-testid={photo.archived ? 'photo-history-archived-img' : 'photo-history-img'}
      />
      {photo.archived && (
        <span
          className="pointer-events-none absolute bottom-1 left-1 inline-flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded bg-background/85 px-1.5 py-0.5 text-[10px] font-medium text-foreground"
          data-testid="photo-history-archived"
        >
          <Archive className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{archivedLabel}</span>
        </span>
      )}
    </a>
  );
}

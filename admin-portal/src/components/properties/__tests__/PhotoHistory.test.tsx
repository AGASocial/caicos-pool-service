import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import esMessages from '../../../../messages/es.json';
import { PhotoHistory } from '../PhotoHistory';
import type { HistoryVisit } from '@/lib/photo-history';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const value = (enMessages as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : key;
  },
}));

jest.mock('@/components/jobs/VoiceNotes', () => ({ VoiceNotes: () => null }));

type Reply = { status: number; body: unknown } | 'pending';
let replies: Reply[] = [];
const fetchMock = jest.fn();

function visit(photos: HistoryVisit['photos'], jobId = 'job-1'): HistoryVisit {
  return {
    jobId,
    reportId: 'r1',
    scheduledDate: '2026-11-02',
    status: 'completed',
    technicianName: 'QA Tech A',
    completedAt: null,
    notes: null,
    photos,
  };
}

const hotPhoto = { id: 'hot-1', caption: null, photo_type: 'after', created_at: '2026-11-02T10:00:00Z', archived: false, url: 'https://hot.test/1' };
const archivedPhoto = { id: 'arc-1', caption: 'QA pool', photo_type: 'before', created_at: '2026-06-15T10:00:00Z', archived: true, url: 'https://r2.test/arc-1' };
const missingPhoto = { id: 'miss-1', caption: null, photo_type: 'after', created_at: '2026-06-15T10:01:00Z', archived: true, url: null };

function ok(visits: HistoryVisit[], hasMore = false) {
  return { status: 200, body: { visits, hasMore, page: 1, total: visits.length } };
}

beforeEach(() => {
  replies = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => {
    const next = replies.shift() ?? ok([]);
    if (next === 'pending') return new Promise(() => undefined);
    return Promise.resolve({ ok: next.status < 400, status: next.status, json: async () => next.body });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('PhotoHistory (KAN-32)', () => {
  it('shows a labelled spinner while loading, not the empty message', () => {
    replies = ['pending'];
    render(<PhotoHistory propertyId="prop-1" />);
    const status = screen.getByRole('status', { name: 'Loading photo history…' });
    expect(status).toBeInTheDocument();
    expect(screen.queryByTestId('photo-history-empty')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('AC-4: an archived photo with a URL renders as an openable image with the Archived hint', async () => {
    replies = [ok([visit([hotPhoto, archivedPhoto])])];
    render(<PhotoHistory propertyId="prop-1" />);
    const archivedImg = await screen.findByTestId('photo-history-archived-img');
    expect(archivedImg).toHaveAttribute('src', 'https://r2.test/arc-1');
    expect(archivedImg).toHaveAttribute('alt', 'QA pool');
    const link = archivedImg.closest('a')!;
    expect(link).toHaveAttribute('href', 'https://r2.test/arc-1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(link).getByTestId('photo-history-archived')).toHaveTextContent('Archived');
    expect(screen.getByTestId('photo-history-img').closest('a')).toHaveAttribute('href', 'https://hot.test/1');
    expect(screen.queryByTestId('photo-history-unavailable')).not.toBeInTheDocument();
  });

  it('AC-7: a photo without a URL shows Photo unavailable + Retry that reloads that page', async () => {
    replies = [ok([visit([hotPhoto, missingPhoto])]), ok([visit([hotPhoto, { ...missingPhoto, url: 'https://r2.test/miss-1' }])])];
    render(<PhotoHistory propertyId="prop-1" />);
    const tile = await screen.findByTestId('photo-history-unavailable');
    expect(tile).toHaveTextContent('Photo unavailable');
    expect(screen.getByTestId('photo-history-img')).toBeInTheDocument();
    const retry = within(tile).getByRole('button', { name: 'Retry loading this photo' });
    expect(retry).toHaveClass('min-h-11');
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByTestId('photo-history-unavailable')).not.toBeInTheDocument());
    expect(screen.getByTestId('photo-history-archived-img')).toHaveAttribute('src', 'https://r2.test/miss-1');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/properties/prop-1/photo-history?page=1&page_size=10');
  });

  it('AC-7: a history load error shows an alert + Retry (not the empty state), then recovers', async () => {
    replies = [{ status: 500, body: { error: 'db exploded' } }, ok([visit([hotPhoto])])];
    render(<PhotoHistory propertyId="prop-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load photo history.");
    expect(screen.queryByText('db exploded')).not.toBeInTheDocument();
    expect(screen.queryByTestId('photo-history-empty')).not.toBeInTheDocument();
    const retry = screen.getByTestId('photo-history-retry');
    expect(retry).toHaveTextContent('Retry');
    expect(retry).toHaveClass('min-h-11');
    fireEvent.click(retry);
    expect(await screen.findByTestId('photo-history-img')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a failed Load more keeps loaded visits and retries the next page', async () => {
    replies = [ok([visit([hotPhoto])], true), { status: 500, body: {} }, ok([visit([archivedPhoto], 'job-2')])];
    render(<PhotoHistory propertyId="prop-1" />);
    const more = await screen.findByTestId('photo-history-more');
    expect(more).toHaveClass('min-h-11');
    fireEvent.click(more);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('photo-history-img')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('photo-history-retry'));
    expect(await screen.findByTestId('photo-history-archived-img')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/properties/prop-1/photo-history?page=2&page_size=10');
    expect(screen.getAllByTestId('photo-history-visit')).toHaveLength(2);
    expect(screen.queryByTestId('photo-history-more')).not.toBeInTheDocument();
  });

  it('shows the empty message only after a successful empty load', async () => {
    replies = [ok([])];
    render(<PhotoHistory propertyId="prop-1" />);
    expect(await screen.findByTestId('photo-history-empty')).toHaveTextContent('No visit photos yet.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('AC-UX-5: new photo-history strings exist in en and es', () => {
    const keys = ['photoHistoryLoadError', 'photoHistoryRetry', 'photoHistoryRetryPhoto', 'photoHistoryLoading', 'photoArchived', 'photoUnavailable'];
    for (const key of keys) {
      expect(typeof (enMessages as Record<string, unknown>)[key]).toBe('string');
      expect(typeof (esMessages as Record<string, unknown>)[key]).toBe('string');
    }
    expect(esMessages.photoHistoryLoadError).toBe('No se pudo cargar el historial de fotos.');
    expect(esMessages.photoHistoryRetry).toBe('Reintentar');
    expect(enMessages.photoHistoryLoadError).toBe("Couldn't load photo history.");
  });
});

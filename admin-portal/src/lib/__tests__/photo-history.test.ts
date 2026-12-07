import { isArchivedPhoto, mapHistory, parsePaging } from '../photo-history';

describe('photo-history', () => {
  it('maps visits, hides deleted, flags archived, and sends hot and archived rows to signing', () => {
    const { visits, toSign, photoRefs } = mapHistory([
      {
        id: 'j1', scheduled_date: '2026-10-10', status: 'completed', technician: { full_name: 'Tech A' },
        reports: [{
          id: 'r1', departure_time: '2026-10-10T15:00:00Z', is_deleted: false,
          photos: [
            { id: 'p1', company_id: 'c', storage_path: 'c/a.jpg', created_at: '2026-10-10T14:00:00Z', storage_tier: 'hot' },
            {
              id: 'p2', company_id: 'c', storage_path: 'c/b.jpg', created_at: '2026-10-10T14:05:00Z',
              storage_tier: 'archive', archive_key: 'c/2026/p2.jpg', archived_at: '2026-11-10T08:00:00Z',
            },
            { id: 'p3', storage_path: 'c/c.jpg', created_at: '2026-10-10T14:06:00Z', is_deleted: true },
          ],
        }],
      },
      { id: 'j2', scheduled_date: '2026-10-03', status: 'skipped', technician: null, reports: [] },
    ]);
    expect(visits).toHaveLength(2);
    expect(visits[0].photos.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(visits[0].photos[0].archived).toBe(true);
    expect(visits[0].photos[1].archived).toBe(false);
    expect(toSign).toEqual([
      { id: 'p2', company_id: 'c', storage_path: 'c/b.jpg', storage_tier: 'archive', archive_key: 'c/2026/p2.jpg' },
      { id: 'p1', company_id: 'c', storage_path: 'c/a.jpg', storage_tier: 'hot', archive_key: null },
    ]);
    expect(photoRefs.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(photoRefs[0]).toBe(visits[0].photos[0]);
    expect(visits[1].photos).toEqual([]);
  });

  it('a hot row without a storage path is not treated as archived (it renders as unavailable)', () => {
    expect(isArchivedPhoto({ id: 'x', storage_path: null, created_at: '2026-01-01', storage_tier: 'hot' })).toBe(false);
    expect(isArchivedPhoto({ id: 'y', storage_path: 'c/y.jpg', created_at: '2026-01-01', storage_tier: 'archive' })).toBe(true);
  });

  it('clamps paging', () => {
    expect(parsePaging(new URLSearchParams('page=0&page_size=500'))).toEqual({ page: 1, pageSize: 50 });
    expect(parsePaging(new URLSearchParams(''))).toEqual({ page: 1, pageSize: 10 });
  });
});

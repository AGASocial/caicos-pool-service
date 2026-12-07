/**
 * In-memory stand-ins for the service-role Supabase client and the R2 S3 client used by the
 * KAN-32 archive tests. Every storage / R2 / write call is appended to `calls` in order.
 */
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, unknown>;
type Pred = (row: Row) => boolean;

export type FakeDb = {
  tables: Record<string, Row[]>;
  objects: Map<string, Uint8Array>;
  calls: string[];
  fail: { download?: Set<string>; update?: boolean; remove?: boolean; query?: boolean };
};

export function createFakeDb(tables: Record<string, Row[]> = {}): FakeDb {
  return { tables, objects: new Map(), calls: [], fail: {} };
}

function parseOr(expr: string): Pred {
  const parts = expr.split(',').map((p) => {
    const [col, op, ...rest] = p.split('.');
    const val = rest.join('.');
    if (op === 'eq') return (r: Row) => String(r[col]) === val;
    if (op === 'is' && val === 'null') return (r: Row) => r[col] === null || r[col] === undefined;
    throw new Error(`unsupported or(): ${p}`);
  });
  return (r) => parts.some((fn) => fn(r));
}

class Query implements PromiseLike<{ data: unknown; error: unknown; count?: number }> {
  private preds: Pred[] = [];
  private orderBy: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private offset = 0;
  private mode: 'select' | 'update' | 'delete' = 'select';
  private patch: Row = {};
  private single: 'maybe' | 'one' | null = null;

  constructor(private db: FakeDb, private table: string) {}

  select() {
    return this;
  }
  update(patch: Row) {
    this.mode = 'update';
    this.patch = patch;
    return this;
  }
  delete() {
    this.mode = 'delete';
    return this;
  }
  eq(col: string, val: unknown) {
    this.preds.push((r) => r[col] === val);
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.preds.push((r) => vals.includes(r[col]));
    return this;
  }
  is(col: string, val: null) {
    this.preds.push((r) => (r[col] ?? null) === val);
    return this;
  }
  not(col: string, op: string, val: null) {
    if (op !== 'is' || val !== null) throw new Error('unsupported not()');
    this.preds.push((r) => r[col] !== null && r[col] !== undefined);
    return this;
  }
  lt(col: string, val: string) {
    this.preds.push((r) => String(r[col]) < val);
    return this;
  }
  or(expr: string) {
    this.preds.push(parseOr(expr));
    return this;
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orderBy.push({ col, asc: opts.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  range(from: number, to: number) {
    this.offset = from;
    this.max = to - from + 1;
    return this;
  }
  maybeSingle() {
    this.single = 'maybe';
    return this;
  }

  private run(): { data: unknown; error: unknown } {
    const rows = this.db.tables[this.table] ?? [];
    const matched = rows.filter((r) => this.preds.every((p) => p(r)));
    if (this.mode === 'delete') {
      this.db.calls.push(`delete:${this.table}`);
      return { data: null, error: { message: 'hard delete blocked' } };
    }
    if (this.mode === 'update') {
      this.db.calls.push(`update:${this.table}:${matched.map((r) => r.id).join(',')}`);
      if (this.db.fail.update) return { data: null, error: { message: 'update failed' } };
      matched.forEach((r) => Object.assign(r, this.patch));
      return { data: matched.map((r) => ({ id: r.id })), error: null };
    }
    if (this.db.fail.query && this.table === 'cadenza_report_photos') {
      return { data: null, error: { message: 'query failed' } };
    }
    let out = [...matched];
    for (const { col, asc } of [...this.orderBy].reverse()) {
      out.sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    out = out.slice(this.offset, this.max === null ? undefined : this.offset + this.max);
    if (this.single) return { data: out[0] ?? null, error: null };
    return { data: out, error: null };
  }

  then<A = { data: unknown; error: unknown }, B = never>(
    onfulfilled?: ((value: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

export function fakeAdmin(db: FakeDb): SupabaseClient {
  return {
    from: (table: string) => new Query(db, table),
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          db.calls.push(`download:${bucket}:${path}`);
          const bytes = db.objects.get(path);
          if (!bytes || db.fail.download?.has(path)) return { data: null, error: { message: 'not found' } };
          return { data: new Blob([bytes as BlobPart], { type: 'image/jpeg' }), error: null };
        },
        remove: async (paths: string[]) => {
          db.calls.push(`remove:${bucket}:${paths.join(',')}`);
          if (db.fail.remove) return { data: null, error: { message: 'remove failed' } };
          paths.forEach((p) => db.objects.delete(p));
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;
}

export type FakeR2 = {
  client: { send: jest.Mock };
  objects: Map<string, { body: Uint8Array; contentType?: string }>;
  fail: { put?: boolean; head?: boolean; headLength?: number };
};

export function fakeR2(db: FakeDb): FakeR2 {
  const objects = new Map<string, { body: Uint8Array; contentType?: string }>();
  const fail: FakeR2['fail'] = {};
  const send = jest.fn(async (cmd: unknown) => {
    if (cmd instanceof PutObjectCommand) {
      const { Key, Body, ContentType } = cmd.input;
      db.calls.push(`put:${Key}`);
      if (fail.put) throw new Error('put failed');
      objects.set(String(Key), { body: Body as Uint8Array, contentType: ContentType });
      return {};
    }
    if (cmd instanceof HeadObjectCommand) {
      const key = String(cmd.input.Key);
      db.calls.push(`head:${key}`);
      if (fail.head) throw new Error('head failed');
      const obj = objects.get(key);
      if (!obj) throw new Error('NotFound');
      return { ContentLength: fail.headLength ?? obj.body.byteLength };
    }
    throw new Error('unexpected command');
  });
  return { client: { send }, objects, fail };
}

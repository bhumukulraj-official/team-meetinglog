import fs from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { getEnv } from './env';

export interface QueryResult<TRow> {
  rows: TRow[];
  rowCount: number;
}

export interface DbQueryable {
  query<TRow extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<TRow>>;
}

export interface Database extends DbQueryable {
  execMulti(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T>;
  setQueryObserver(observer: ((sql: string) => void) | null): void;
  close(): Promise<void>;
}

export async function createDatabase(databaseUrl: string): Promise<Database> {
  let observer: ((sql: string) => void) | null = null;

  if (databaseUrl.startsWith('pglite://')) {
    const rawTarget = databaseUrl.slice('pglite://'.length);
    let pg: PGlite;
    if (rawTarget === 'memory' || rawTarget === '' || rawTarget === ':memory:') {
      pg = await PGlite.create('memory://');
    } else {
      const resolvedDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), rawTarget);
      await fs.mkdir(path.dirname(resolvedDir), { recursive: true });
      pg = await PGlite.create(resolvedDir);
    }

    return {
      async query<TRow extends object = Record<string, unknown>>(
        sql: string,
        params: readonly unknown[] = [],
      ): Promise<QueryResult<TRow>> {
        observer?.(sql);
        const res = await pg.query<TRow>(sql, [...params]);
        return {
          rows: res.rows,
          rowCount: res.affectedRows ?? res.rows.length,
        };
      },
      async execMulti(sql: string): Promise<void> {
        observer?.(sql);
        await pg.exec(sql);
      },
      async withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
        return pg.transaction(async (tx) => {
          const wrappedTx: DbQueryable = {
            async query<TRow extends object = Record<string, unknown>>(
              sql: string,
              params: readonly unknown[] = [],
            ): Promise<QueryResult<TRow>> {
              observer?.(sql);
              const res = await tx.query<TRow>(sql, [...params]);
              return {
                rows: res.rows,
                rowCount: res.affectedRows ?? res.rows.length,
              };
            },
          };
          return fn(wrappedTx);
        });
      },
      setQueryObserver(nextObserver) {
        observer = nextObserver;
      },
      async close(): Promise<void> {
        await pg.close();
      },
    };
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });

  return {
    async query<TRow extends object = Record<string, unknown>>(
      sql: string,
      params: readonly unknown[] = [],
    ): Promise<QueryResult<TRow>> {
      observer?.(sql);
      const res = await pool.query<TRow>(sql, [...params]);
      return {
        rows: res.rows,
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async execMulti(sql: string): Promise<void> {
      observer?.(sql);
      const client = await pool.connect();
      try {
        await client.query(sql);
      } finally {
        client.release();
      }
    },
    async withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wrappedTx: DbQueryable = {
          async query<TRow extends object = Record<string, unknown>>(
            sql: string,
            params: readonly unknown[] = [],
          ): Promise<QueryResult<TRow>> {
            observer?.(sql);
            const res = await client.query<TRow>(sql, [...params]);
            return {
              rows: res.rows,
              rowCount: res.rowCount ?? res.rows.length,
            };
          },
        };
        const out = await fn(wrappedTx);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    setQueryObserver(nextObserver) {
      observer = nextObserver;
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

let sharedDbPromise: Promise<Database> | null = null;
let overrideDb: Database | null = null;

export async function getDb(): Promise<Database> {
  if (overrideDb) {
    return overrideDb;
  }
  if (!sharedDbPromise) {
    const env = getEnv();
    sharedDbPromise = createDatabase(env.DATABASE_URL);
  }
  return sharedDbPromise;
}

export function setDbForTests(db: Database | null): void {
  overrideDb = db;
}

export async function closeSharedDb(): Promise<void> {
  if (sharedDbPromise) {
    const db = await sharedDbPromise;
    sharedDbPromise = null;
    await db.close();
  }
}

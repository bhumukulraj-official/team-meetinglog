import type { Database, DbQueryable } from '@/lib/db';

export interface DeterministicBarrier {
  arriveAndWait(): Promise<void>;
}

// Pure promise barrier with zero timers/sleeps: holds the first N-1 arrivals until party N arrives.
export function createCountdownBarrier(parties: number): DeterministicBarrier {
  let count = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  return {
    async arriveAndWait(): Promise<void> {
      count += 1;
      if (count >= parties) {
        release();
      }
      await gate;
    },
  };
}

export interface DeferredGate {
  promise: Promise<void>;
  open(): void;
}

export function createDeferredGate(): DeferredGate {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

// Wraps a real Database so concurrent callers can synchronize right before entering `withTransaction`
// (after both have completed their read/validation/assertVersion phase) or inject a mid-transaction SQL error.
export function createControlledDatabase(baseDb: Database) {
  let txBarrier: DeterministicBarrier | null = null;
  let failOnTxSqlMatch: RegExp | null = null;

  const proxy: Database = {
    query: (sql, params) => baseDb.query(sql, params),
    execMulti: (sql) => baseDb.execMulti(sql),
    setQueryObserver: (obs) => baseDb.setQueryObserver(obs),
    close: () => baseDb.close(),
    async withTransaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
      if (txBarrier) {
        const activeBarrier = txBarrier;
        await activeBarrier.arriveAndWait();
      }
      return baseDb.withTransaction(async (tx) => {
        const wrappedTx: DbQueryable = {
          async query(sql, params) {
            if (failOnTxSqlMatch && failOnTxSqlMatch.test(sql)) {
              throw new Error('SYNTHETIC_MID_TX_DB_FAILURE');
            }
            return tx.query(sql, params);
          },
        };
        return fn(wrappedTx);
      });
    },
  };

  return {
    db: proxy,
    armTransactionBarrier(parties: number) {
      txBarrier = createCountdownBarrier(parties);
    },
    clearTransactionBarrier() {
      txBarrier = null;
    },
    setMidTransactionFailurePattern(pattern: RegExp | null) {
      failOnTxSqlMatch = pattern;
    },
  };
}

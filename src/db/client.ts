import * as SQLite from 'expo-sqlite';
import { runMigrations } from './migrations';

export type Database = SQLite.SQLiteDatabase;

// Local SQLite database filename.
const DATABASE_NAME = 'metron.db';

let dbPromise: Promise<Database> | null = null;
let initPromise: Promise<void> | null = null;
let writerPromise: Promise<Database> | null = null;
let writeQueue = Promise.resolve();

const CONNECTION_PRAGMAS = `
  PRAGMA busy_timeout = 5000;
  PRAGMA synchronous = NORMAL;
  PRAGMA temp_store = MEMORY;
`;

export async function getDatabase(): Promise<Database> {
  dbPromise ??= SQLite.openDatabaseAsync(DATABASE_NAME)
    .then(async (db) => {
      await db.execAsync(CONNECTION_PRAGMAS);
      return db;
    })
    .catch((error) => {
      dbPromise = null;
      throw error;
    });
  return dbPromise;
}

export async function initDatabase(): Promise<void> {
  initPromise ??= (async () => {
    const db = await getDatabase();
    await runMigrations(db);
  })().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

// A dedicated writer keeps transactions isolated from dashboard reads on the WAL reader.
export function writeDatabase<T>(operation: (db: Database) => Promise<T>): Promise<T> {
  const result = writeQueue.then(async () => {
    await initDatabase();
    writerPromise ??= SQLite.openDatabaseAsync(DATABASE_NAME, { useNewConnection: true })
      .then(async (db) => {
        await db.execAsync(CONNECTION_PRAGMAS);
        return db;
      })
      .catch((error) => {
        writerPromise = null;
        throw error;
      });
    return operation(await writerPromise);
  });
  writeQueue = result.then(() => {}, () => {});
  return result;
}

export function writeTransaction<T>(operation: (db: Database) => Promise<T>): Promise<T> {
  return writeDatabase(async (db) => {
    await db.execAsync('BEGIN');
    try {
      const result = await operation(db);
      await db.execAsync('COMMIT');
      return result;
    } catch (error) {
      await db.execAsync('ROLLBACK').catch(() => {});
      throw error;
    }
  });
}

export async function insertRows(
  db: Database,
  insert: string,
  rows: SQLite.SQLiteBindValue[][],
  conflict = ''
): Promise<void> {
  if (rows.length === 0) return;
  const width = rows[0].length;
  // Stay below the 999-variable limit supported by older Android SQLite builds.
  const batchSize = Math.floor(900 / width);
  const tuple = `(${Array(width).fill('?').join(', ')})`;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const parameters = Array(batch.length).fill(tuple).join(', ');
    await db.runAsync(`${insert} VALUES ${parameters} ${conflict}`, batch.flat());
  }
}

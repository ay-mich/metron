import { Directory, File, Paths } from 'expo-file-system';

const EXPORT_TTL_MS = 30 * 60_000;
let exportWork = Promise.resolve();
const legacyExportName = /^metron-(?:backup|usage)-\d{4}-\d{2}-\d{2}(?:T[\dTZ-]+)?\.(?:json|csv)$/;

function queueExportWork<T>(operation: () => Promise<T>): Promise<T> {
  const result = exportWork.then(operation);
  exportWork = result.then(() => {}, () => {});
  return result;
}

function pruneExportFiles(maxAgeMs: number): void {
  const directory = new Directory(Paths.cache, 'metron-exports');
  if (!directory.exists) return;
  const cutoff = Date.now() - maxAgeMs;
  for (const entry of directory.list()) {
    if (entry instanceof File && entry.lastModified != null && entry.lastModified < cutoff) {
      try {
        entry.delete();
      } catch {
        // Ignore cache files locked by an active share sheet target.
      }
    }
  }
}

export function pruneStaleExports(maxAgeMs = EXPORT_TTL_MS): Promise<void> {
  return queueExportWork(async () => {
    pruneExportFiles(maxAgeMs);
  });
}

export function withUsageExport<T>(filename: string, writeAndShare: (file: File) => Promise<T>): Promise<T> {
  return queueExportWork(async () => {
    const directory = new Directory(Paths.cache, 'metron-exports');
    directory.create({ idempotent: true });
    pruneExportFiles(EXPORT_TTL_MS);
    const file = new File(directory, filename);
    try {
      return await writeAndShare(file);
    } catch (error) {
      try {
        if (file.exists) file.delete();
      } catch {
        // Reset can retry cleanup if the export file is temporarily unavailable.
      }
      throw error;
    }
  });
}

function deleteBestEffort(target: File | Directory): void {
  try {
    target.delete();
  } catch {
    // Ignore cache entries locked by an active share sheet or OS handle.
  }
}

function clearCacheDirectory(directory: Directory): void {
  try {
    if (!directory.exists) return;
    try {
      directory.delete();
      return;
    } catch {
      // Fall back to per-entry deletion so one locked file does not leave sibling cache files behind.
    }
    for (const entry of directory.list()) {
      if (entry instanceof Directory) {
        clearCacheDirectory(entry);
      } else {
        deleteBestEffort(entry);
      }
    }
    deleteBestEffort(directory);
  } catch {
    // Best-effort cleanup; never block local data reset if cache inspection fails.
  }
}

export function resetDataAndExports(reset: () => Promise<void>): Promise<void> {
  return queueExportWork(async () => {
    clearCacheDirectory(new Directory(Paths.cache, 'metron-exports'));
    clearCacheDirectory(new Directory(Paths.cache, 'app_icons'));
    try {
      for (const entry of Paths.cache.list()) {
        if (entry instanceof File && legacyExportName.test(entry.name)) {
          deleteBestEffort(entry);
        }
      }
    } catch {
      // Best-effort cleanup; never block SQLite reset if cache listing fails.
    }
    await reset();
  });
}

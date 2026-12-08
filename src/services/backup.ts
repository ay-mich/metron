import * as DocumentPicker from 'expo-document-picker';
import { FileMode } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import MetronUsageStatsModule from '../../modules/metron-usage-stats/src/MetronUsageStatsModule';
import { streamDatabaseBackup } from '../db';
import { MAX_BACKUP_BYTES, type BackupDateRange } from '../domain/backupFormat';
import { restoreUsageBackup } from './capture';
import { withUsageExport } from './exportCache';

export async function exportJsonBackup(range?: BackupDateRange): Promise<{ days: number; apps: number }> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  const filename = `metron-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  return withUsageExport(filename, async (file) => {
    file.create();
    const handle = file.open(FileMode.WriteOnly);
    const encoder = new TextEncoder();
    let bytesWritten = 0;
    let backup;
    try {
      backup = await streamDatabaseBackup(async (chunk) => {
        const bytes = encoder.encode(chunk);
        if (bytesWritten + bytes.byteLength > MAX_BACKUP_BYTES) {
          throw new Error('This backup exceeds 32 MiB. Export a smaller date range and restore each part separately.');
        }
        await handle.writeBytes(bytes);
        bytesWritten += bytes.byteLength;
      }, range);
    } finally {
      handle.close();
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export Metron JSON backup',
      UTI: 'public.json',
    });
    return backup;
  });
}

export async function pickAndRestoreJsonBackup(): Promise<{
  cancelled: boolean;
  daysRestored?: number;
  appsRestored?: number;
}> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { cancelled: true };
  }

  const asset = picked.assets[0];
  if (asset.size != null && asset.size > MAX_BACKUP_BYTES) {
    throw new Error('This Metron backup exceeds 32 MiB.');
  }
  const raw = await MetronUsageStatsModule.readBackupTextAsync(asset.uri, MAX_BACKUP_BYTES);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('This file is not a valid Metron JSON backup.');
  }
  const result = await restoreUsageBackup(parsed);
  return {
    cancelled: false,
    daysRestored: result.daysRestored,
    appsRestored: result.appsRestored,
  };
}

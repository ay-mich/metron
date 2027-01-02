import { FileMode } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { streamAllUsageRows } from '../db';
import { backupDateRange, type BackupDateRange } from '../domain/backupFormat';
import { CSV_HEADER_LINE, formatCsvRow } from '../domain/csvFormat';
import { withUsageExport } from './exportCache';

export async function shareUsageCsv(options?: {
  range?: BackupDateRange;
  includedOnly?: boolean;
}): Promise<number> {
  const range = options?.range
    ? backupDateRange(options.range.startDate, options.range.endDate)
    : undefined;
  const includedOnly = options?.includedOnly === true;

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }

  const filename = `metron-usage-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  return withUsageExport(filename, async (file) => {
    file.create();
    const handle = file.open(FileMode.WriteOnly);
    const encoder = new TextEncoder();
    let wroteHeader = false;
    let totalRows = 0;

    try {
      totalRows = await streamAllUsageRows(
        async (rows) => {
          const lines = rows.map(formatCsvRow).join('\n');
          const chunk = wroteHeader ? `\n${lines}` : `${CSV_HEADER_LINE}\n${lines}`;
          wroteHeader = true;
          await handle.writeBytes(encoder.encode(chunk));
        },
        256,
        { range, includedOnly }
      );
    } finally {
      handle.close();
    }

    if (totalRows === 0) {
      if (file.exists) file.delete();
      return 0;
    }

    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Metron usage data',
      UTI: 'public.comma-separated-values-text',
    });
    return totalRows;
  });
}

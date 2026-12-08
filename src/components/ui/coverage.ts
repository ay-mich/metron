import type { CoverageStatus } from '../../domain/types';

export function coverageColor(status: CoverageStatus): string {
  switch (status) {
    case 'captured':
      return '#0F766E';
    case 'stored':
      return '#2563EB';
    case 'partial':
      return '#D97706';
    case 'missing':
      return '#DC2626';
  }
}

export function coverageLabel(status: CoverageStatus): string {
  switch (status) {
    case 'captured':
      return 'Captured';
    case 'stored':
      return 'Stored';
    case 'partial':
      return 'In progress';
    case 'missing':
      return 'Missing';
  }
}

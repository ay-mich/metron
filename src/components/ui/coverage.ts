import type { CoverageStatus } from '../../domain/types';
import type { AppTheme } from '../../theme';

export function coverageColor(status: CoverageStatus, colors: AppTheme['colors']): string {
  switch (status) {
    case 'captured':
      return colors.primary;
    case 'stored':
      return colors.accent;
    case 'partial':
      return colors.warn;
    case 'missing':
      return colors.danger;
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

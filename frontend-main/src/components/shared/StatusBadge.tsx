import Badge from '../ui/Badge';
import { ApplicationStatus } from '../../types';

const config: Record<ApplicationStatus, { label: string; variant: 'gray' | 'yellow' | 'blue' | 'green' | 'red' | 'purple' }> = {
  applied:     { label: 'Applied',     variant: 'gray'   },
  shortlisted: { label: 'Shortlisted', variant: 'yellow' },
  interview:   { label: 'Interview',   variant: 'blue'   },
  offered:     { label: 'Offered',     variant: 'green'  },
  rejected:    { label: 'Rejected',    variant: 'red'    },
};

export default function StatusBadge({ status }: { status: string }) {
  const normalized = status
    .toLowerCase()
    .replace('applicationstatus.', '')
    .trim() as ApplicationStatus;

  const cfg = config[normalized] ?? { label: normalized, variant: 'gray' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

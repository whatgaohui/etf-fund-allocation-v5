import { Badge } from '@/components/ui/badge';
import {
  RISK_LEVEL_LABELS,
  TECH_CLASS_LABELS,
  QUALITY_STATUS_LABELS,
  EXECUTION_MODE_LABELS,
  CATEGORY_LABELS,
} from '@/lib/v5/constants';

export function RiskLevelBadge({ level }: { level: string }) {
  const cfg = RISK_LEVEL_LABELS[level] ?? { label: level, color: 'text-muted-foreground' };
  const variant = level === 'hard_veto' ? 'destructive' : level === 'soft_stop' ? 'destructive' : level === 'soft_control' ? 'default' : 'secondary';
  return (
    <Badge variant={variant} className={`${cfg.color} bg-opacity-10`}>
      {cfg.label}
    </Badge>
  );
}

export function TechClassBadge({ cls }: { cls: string }) {
  const cfg = TECH_CLASS_LABELS[cls as keyof typeof TECH_CLASS_LABELS] ?? { label: cls, color: 'text-muted-foreground' };
  return (
    <Badge variant="outline" className={cfg.color}>
      {cfg.label}
    </Badge>
  );
}

export function QualityStatusBadge({ status }: { status: string }) {
  const cfg = QUALITY_STATUS_LABELS[status] ?? { label: status, color: 'text-muted-foreground' };
  return (
    <Badge variant="outline" className={cfg.color}>
      {cfg.label}
    </Badge>
  );
}

export function ExecutionModeBadge({ mode }: { mode: string }) {
  const cfg = EXECUTION_MODE_LABELS[mode] ?? { label: mode, color: 'text-muted-foreground', desc: '' };
  return (
    <Badge variant="outline" className={cfg.color}>
      {cfg.label}
    </Badge>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  const label = CATEGORY_LABELS[category] ?? category;
  const color =
    category === 'a_share_broad' ? 'bg-sky-100 text-sky-700 dark:bg-sky-900 dark:text-sky-300' :
    category === 'dividend' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' :
    category === 'overseas_qdii' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300' :
    category === 'tech' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300' :
    'bg-muted text-muted-foreground';
  return (
    <Badge variant="outline" className={color}>
      {label}
    </Badge>
  );
}

export function OrderStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    pending: { label: '待确认', variant: 'secondary' },
    confirmed: { label: '已确认', variant: 'default' },
    rejected: { label: '已拒绝', variant: 'destructive' },
    partially_executed: { label: '部分成交', variant: 'default' },
    executed: { label: '已成交', variant: 'default' },
    cancelled: { label: '已取消', variant: 'destructive' },
    expired: { label: '已过期', variant: 'destructive' },
    reconciled: { label: '已对账', variant: 'default' },
  };
  const cfg = map[status] ?? { label: status, variant: 'outline' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ConservationBadge({ ok }: { ok: boolean | null }) {
  if (ok === null) return <Badge variant="outline">未校验</Badge>;
  return ok ? (
    <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">守恒通过</Badge>
  ) : (
    <Badge variant="destructive">守恒失败</Badge>
  );
}

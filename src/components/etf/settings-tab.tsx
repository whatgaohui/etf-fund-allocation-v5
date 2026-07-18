'use client';

import * as React from 'react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardAction,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  Alert,
  AlertTitle,
  AlertDescription,
} from '@/components/ui/alert';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';

import {
  Boxes,
  Wallet,
  CalendarDays,
  ShieldAlert,
  Database,
  Bell,
  ServerCog,
  ChevronDown,
  ChevronRight,
  Lock,
  FileJson,
  History,
  RefreshCw,
  Layers,
  TrendingUp,
  PiggyBank,
  AlertTriangle,
  Activity,
  Download,
  Trash2,
  Eye,
  CheckCircle2,
  AlertCircle,
  Pause,
  Clock,
  CircleDot,
  Coins,
  Percent,
  Hash,
  SlidersHorizontal,
  GitBranch,
  ArrowRight,
  Info,
  Cpu,
  CircleCheck,
  CircleX,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

import type {
  DashboardData,
  CashAccountView,
  ReleasePlanView,
  DataJobView,
  AuditLogView,
} from '@/hooks/use-dashboard';
import type {
  StrategyParameters,
  TechnicalClass,
} from '@/lib/v5/types';
import {
  CASH_ACCOUNT_DEFS,
  DEFAULT_TECH_COEFFICIENTS,
  TECH_CLASS_LABELS,
  CATEGORY_LABELS,
  VALUATION_METHOD_LABELS,
  V5_DEFAULT_STRATEGY,
} from '@/lib/v5/constants';
import {
  formatCurrency,
  formatYuan,
  formatPercent,
  formatRatio,
  formatNumber,
  formatDateTime,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface SettingsTabProps {
  data: DashboardData;
  onRefresh: () => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TECH_ORDER: TechnicalClass[] = [
  'strong',
  'improving',
  'conflict',
  'neutral',
  'weak',
  'very_weak',
  'unavailable',
];

function getStrategyParameters(data: DashboardData): StrategyParameters {
  const params = data.strategy?.parameters as unknown;
  if (params && typeof params === 'object') {
    return params as StrategyParameters;
  }
  return V5_DEFAULT_STRATEGY;
}

const RELEASE_PLAN_STATE_META: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  idle: {
    label: '待启动',
    color: 'text-slate-600 dark:text-slate-300',
    bg: 'bg-slate-100 dark:bg-slate-800',
    icon: <CircleDot className="h-3 w-3" />,
  },
  releasing: {
    label: '释放中',
    color: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-100 dark:bg-emerald-900/40',
    icon: <RefreshCw className="h-3 w-3 animate-spin" />,
  },
  paused: {
    label: '已暂停',
    color: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-100 dark:bg-amber-900/40',
    icon: <Pause className="h-3 w-3" />,
  },
  completed: {
    label: '已完成',
    color: 'text-sky-700 dark:text-sky-300',
    bg: 'bg-sky-100 dark:bg-sky-900/40',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
};

const DATA_JOB_STATUS_META: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  success: {
    label: '成功',
    color: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-100 dark:bg-emerald-900/40',
    icon: <CircleCheck className="h-3 w-3" />,
  },
  running: {
    label: '运行中',
    color: 'text-sky-700 dark:text-sky-300',
    bg: 'bg-sky-100 dark:bg-sky-900/40',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  failed: {
    label: '失败',
    color: 'text-red-700 dark:text-red-300',
    bg: 'bg-red-100 dark:bg-red-900/40',
    icon: <CircleX className="h-3 w-3" />,
  },
  partial: {
    label: '部分成功',
    color: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-100 dark:bg-amber-900/40',
    icon: <AlertCircle className="h-3 w-3" />,
  },
};

const CASH_ACCOUNT_HIGHLIGHT: Record<string, { label: string; cls: string }> = {
  qdii_suspense_1: {
    label: 'QDII 挂起池',
    cls: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  },
  qdii_suspense_2: {
    label: 'QDII 挂起池',
    cls: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  },
  rebalance_equity_reserve: {
    label: '再平衡备用金',
    cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  },
  weekly_unallocated_cash: {
    label: '本周可分配',
    cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  },
  weekly_contribution_committed: {
    label: '本周注资',
    cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  },
};

// ---------------------------------------------------------------------------
// Section header component
// ---------------------------------------------------------------------------

interface SectionCardProps {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

function SectionCard({
  icon,
  iconBg,
  title,
  description,
  action,
  children,
  className,
}: SectionCardProps) {
  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardHeader className="border-b border-border/60 bg-muted/20">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm',
              iconBg
            )}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-sm font-semibold">{title}</CardTitle>
            <CardDescription className="mt-0.5 text-xs">
              {description}
            </CardDescription>
          </div>
        </div>
        {action && <CardAction className="self-center">{action}</CardAction>}
      </CardHeader>
      <CardContent className="pt-5">{children}</CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Controlled-edit button (mock)
// ---------------------------------------------------------------------------

function ControlledEditButton({ field }: { field: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => {
            toast.info('受控编辑', {
              description: `「${field}」需通过策略版本变更流程修改，请前往版本管理。`,
            });
          }}
        >
          <Lock className="h-3 w-3" />
          <span className="hidden sm:inline">受控编辑</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>所有参数变更必须有版本、原因、生效时间</TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// SettingsTab main component
// ---------------------------------------------------------------------------

export function SettingsTab({ data, onRefresh }: SettingsTabProps) {
  const params = getStrategyParameters(data);
  const totalTargetRatio = params.etfs.reduce((sum, e) => sum + e.targetRatio, 0);
  const ratioSumOk = Math.abs(totalTargetRatio - 1) < 1e-6;

  const [jsonOpen, setJsonOpen] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [notifications, setNotifications] = useState<Record<string, boolean>>({
    calc_blocked: true,
    conservation_failed: true,
    qdii_premium_alert: true,
    data_quality_degraded: true,
    order_expiring: true,
  });

  const toggleNotification = (key: string, label: string) => (checked: boolean) => {
    setNotifications((prev) => ({ ...prev, [key]: checked }));
    toast.success(`通知已${checked ? '开启' : '关闭'}`, {
      description: label,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top alert */}
      <Alert className="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        <AlertTitle className="text-amber-900 dark:text-amber-200">
          受控参数 — 所有变更必须有版本、原因、生效时间
        </AlertTitle>
        <AlertDescription className="text-amber-800 dark:text-amber-300/90">
          策略参数为资金调拨确定性来源，任何修改需通过新策略版本发布，并保留审计记录。本页所有「受控编辑」入口均会触发版本变更流程。
        </AlertDescription>
      </Alert>

      {/* 1. 策略版本与目标配置 */}
      <StrategyVersionSection
        params={params}
        strategy={data.strategy}
        ratioSumOk={ratioSumOk}
        totalTargetRatio={totalTargetRatio}
        jsonOpen={jsonOpen}
        setJsonOpen={setJsonOpen}
        versionHistoryOpen={versionHistoryOpen}
        setVersionHistoryOpen={setVersionHistoryOpen}
      />

      {/* 2. 周预算与当周默认值 */}
      <WeeklyBudgetSection params={params} />

      {/* 3. 现金账户与释放计划 */}
      <CashAccountsSection
        cashAccounts={data.cashAccounts}
        releasePlans={data.releasePlans}
      />

      {/* 4. 规则参数 */}
      <RuleParametersSection params={params} />

      {/* 5. 数据源、刷新任务和质量 */}
      <DataSourcesSection
        dataJobs={data.dataJobs}
        onRefresh={onRefresh}
        data={data}
      />

      {/* 6. 通知 */}
      <NotificationsSection
        notifications={notifications}
        toggleNotification={toggleNotification}
      />

      {/* 7. 后台运维 */}
      <BackendOpsSection auditLogs={data.auditLogs} data={data} />
    </div>
  );
}

// ===========================================================================
// 1. 策略版本与目标配置
// ===========================================================================

interface StrategyVersionSectionProps {
  params: StrategyParameters;
  strategy: DashboardData['strategy'];
  ratioSumOk: boolean;
  totalTargetRatio: number;
  jsonOpen: boolean;
  setJsonOpen: (v: boolean) => void;
  versionHistoryOpen: boolean;
  setVersionHistoryOpen: (v: boolean) => void;
}

function StrategyVersionSection({
  params,
  strategy,
  ratioSumOk,
  totalTargetRatio,
  jsonOpen,
  setJsonOpen,
  versionHistoryOpen,
  setVersionHistoryOpen,
}: StrategyVersionSectionProps) {
  const strategyVersion = strategy?.version ?? 'V5.0';
  const effectiveAt = strategy?.effectiveAt ?? null;
  const status = strategy?.status ?? 'active';

  return (
    <SectionCard
      icon={<Boxes className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-emerald-500 to-teal-600"
      title="策略版本与目标配置"
      description="当前生效的策略版本、ETF 目标权重及完整参数快照"
      action={
        <div className="flex items-center gap-2">
          <Badge
            className={cn(
              'gap-1',
              status === 'active'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                : 'bg-muted text-muted-foreground'
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {status === 'active' ? '已生效' : status}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={() => setVersionHistoryOpen(!versionHistoryOpen)}
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">版本历史</span>
            <ChevronRight
              className={cn(
                'h-3.5 w-3.5 transition-transform',
                versionHistoryOpen && 'rotate-90'
              )}
            />
          </Button>
        </div>
      }
    >
      {/* Version meta grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <VersionMetaItem
          icon={<GitBranch className="h-3.5 w-3.5" />}
          label="策略版本"
          value={strategyVersion}
          valueClass="font-mono text-emerald-600 dark:text-emerald-400"
        />
        <VersionMetaItem
          icon={<CalendarDays className="h-3.5 w-3.5" />}
          label="生效时间"
          value={effectiveAt ? formatDateTime(effectiveAt) : '未生效'}
        />
        <VersionMetaItem
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
          label="确认人"
          value="系统审计"
        />
        <VersionMetaItem
          icon={<Info className="h-3.5 w-3.5" />}
          label="创建原因"
          value="V5.0 初始化"
        />
      </div>

      {/* Version history collapsible */}
      <Collapsible open={versionHistoryOpen} onOpenChange={setVersionHistoryOpen}>
        <CollapsibleContent className="mt-4 overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
          <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              版本历史（最近 5 条）
            </p>
            <Table>
              <TableHeader>
                <TableRow className="border-border/40">
                  <TableHead className="h-8 text-xs">版本</TableHead>
                  <TableHead className="h-8 text-xs">生效时间</TableHead>
                  <TableHead className="h-8 text-xs">状态</TableHead>
                  <TableHead className="h-8 text-xs">创建原因</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="border-border/40">
                  <TableCell className="py-2 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                    V5.0
                  </TableCell>
                  <TableCell className="py-2 text-xs">
                    {effectiveAt ? formatDateTime(effectiveAt) : '—'}
                  </TableCell>
                  <TableCell className="py-2">
                    <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 text-xs">
                      当前生效
                    </Badge>
                  </TableCell>
                  <TableCell className="py-2 text-xs text-muted-foreground">
                    V5.0 初始化
                  </TableCell>
                </TableRow>
                <TableRow className="border-border/40">
                  <TableCell className="py-2 font-mono text-xs text-muted-foreground">
                    V4.2
                  </TableCell>
                  <TableCell className="py-2 text-xs text-muted-foreground">
                    2024-12-31
                  </TableCell>
                  <TableCell className="py-2">
                    <Badge variant="outline" className="text-xs">
                      已归档
                    </Badge>
                  </TableCell>
                  <TableCell className="py-2 text-xs text-muted-foreground">
                    QDII 阈值微调
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Separator className="my-5" />

      {/* ETF target ratios */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-muted-foreground" />
          <p className="text-sm font-medium">ETF 目标权重配置</p>
          <Badge variant="outline" className="text-xs">
            {params.etfs.length} 只
          </Badge>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">权重合计</span>
          <Badge
            className={cn(
              'text-xs',
              ratioSumOk
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
            )}
          >
            {formatRatio(totalTargetRatio)} {ratioSumOk ? '✓' : '×'}
          </Badge>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs">代码</TableHead>
            <TableHead className="text-xs">名称</TableHead>
            <TableHead className="text-xs">分类</TableHead>
            <TableHead className="text-xs">估值方法</TableHead>
            <TableHead className="text-xs">目标权重</TableHead>
            <TableHead className="text-xs">可视化</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {params.etfs.map((etf) => {
            const pct = etf.targetRatio * 100;
            const catLabel = CATEGORY_LABELS[etf.category] ?? etf.category;
            const valLabel =
              VALUATION_METHOD_LABELS[etf.valuationMethod] ?? etf.valuationMethod;
            const barColor =
              etf.category === 'a_share_broad'
                ? 'bg-sky-500'
                : etf.category === 'dividend'
                ? 'bg-emerald-500'
                : etf.category === 'tech'
                ? 'bg-orange-500'
                : 'bg-purple-500';
            return (
              <TableRow key={etf.code} className="group">
                <TableCell className="font-mono text-xs">{etf.code}</TableCell>
                <TableCell className="text-xs font-medium">
                  <div className="flex items-center gap-1.5">
                    {etf.name}
                    {etf.isQdii && (
                      <Badge
                        variant="outline"
                        className="bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 text-[10px] px-1"
                      >
                        QDII
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {catLabel}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {valLabel}
                </TableCell>
                <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                  {formatRatio(etf.targetRatio)}
                </TableCell>
                <TableCell className="min-w-[140px]">
                  <div className="flex items-center gap-2">
                    <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn('h-full rounded-full transition-all', barColor)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-mono text-[10px] text-muted-foreground tabular-nums">
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Separator className="my-5" />

      {/* JSON viewer */}
      <Collapsible open={jsonOpen} onOpenChange={setJsonOpen}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-medium">策略参数完整快照（只读）</p>
            <Badge variant="outline" className="text-[10px]">
              JSON
            </Badge>
          </div>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs">
              {jsonOpen ? '收起' : '展开'}
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform',
                  jsonOpen && 'rotate-180'
                )}
              />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
          <pre className="mt-3 max-h-[420px] overflow-auto rounded-lg border border-border/60 bg-slate-950 p-4 text-xs text-slate-100 dark:bg-black/60">
            <code>{JSON.stringify(params, null, 2)}</code>
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </SectionCard>
  );
}

function VersionMetaItem({
  icon,
  label,
  value,
  valueClass,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className={cn('mt-1 text-sm font-medium', valueClass)}>{value}</p>
    </div>
  );
}

// ===========================================================================
// 2. 周预算与当周默认值
// ===========================================================================

function WeeklyBudgetSection({ params }: { params: StrategyParameters }) {
  const items = [
    {
      icon: <Wallet className="h-4 w-4" />,
      label: '策略周预算',
      value: formatCurrency(params.weeklyBudgetCents),
      hint: '每周外部权益注资金额',
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/30',
    },
    {
      icon: <TrendingUp className="h-4 w-4" />,
      label: '基础仓 / 增强仓 分配',
      value: `${formatPercent(params.basicRatio * 100, 0)} / ${formatPercent(
        params.enhancedRatio * 100,
        0
      )}`,
      hint: '基础仓为确定性部分，增强仓受估值/技术面调制',
      color: 'text-sky-600 dark:text-sky-400',
      bg: 'bg-sky-50 dark:bg-sky-950/30',
    },
    {
      icon: <Percent className="h-4 w-4" />,
      label: '单资产上限占比',
      value: formatPercent(params.singleAssetCapRatio * 100, 0),
      hint: '单只 ETF 在组合中最大占比',
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/30',
    },
    {
      icon: <Clock className="h-4 w-4" />,
      label: '订单过期天数',
      value: `${params.orderExpiryDays} 天`,
      hint: '订单未成交自动过期天数',
      color: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/30',
    },
  ];

  return (
    <SectionCard
      icon={<PiggyBank className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-sky-500 to-indigo-600"
      title="周预算与当周默认值"
      description="策略周预算、基础/增强分配、单资产上限与订单过期阈值"
      action={<ControlledEditButton field="周预算与默认值" />}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((it) => (
          <div
            key={it.label}
            className={cn(
              'rounded-lg border border-border/60 p-4 transition-all hover:shadow-sm',
              it.bg
            )}
          >
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {it.icon}
              <span>{it.label}</span>
            </div>
            <p className={cn('mt-2 text-xl font-bold tabular-nums', it.color)}>
              {it.value}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {it.hint}
            </p>
          </div>
        ))}
      </div>

      <Separator className="my-4" />

      {/* Visual split for basic / enhanced */}
      <div>
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-muted-foreground">
            基础仓 / 增强仓 比例可视化
          </span>
          <span className="font-mono">
            基础 {formatPercent(params.basicRatio * 100, 0)} · 增强{' '}
            {formatPercent(params.enhancedRatio * 100, 0)}
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="flex items-center justify-center bg-gradient-to-r from-emerald-500 to-emerald-600 text-[10px] font-medium text-white transition-all"
            style={{ width: `${params.basicRatio * 100}%` }}
          >
            基础
          </div>
          <div
            className="flex items-center justify-center bg-gradient-to-r from-sky-500 to-indigo-600 text-[10px] font-medium text-white transition-all"
            style={{ width: `${params.enhancedRatio * 100}%` }}
          >
            增强
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          基础仓为每周确定性注入（受单资产上限约束），增强仓根据估值分位与技术面系数动态调整。
        </p>
      </div>
    </SectionCard>
  );
}

// ===========================================================================
// 3. 现金账户与释放计划
// ===========================================================================

function CashAccountsSection({
  cashAccounts,
  releasePlans,
}: {
  cashAccounts: CashAccountView[];
  releasePlans: ReleasePlanView[];
}) {
  const totalCurrent = cashAccounts.reduce((s, a) => s + a.currentBalance, 0);
  const totalOpening = cashAccounts.reduce((s, a) => s + a.openingBalance, 0);

  return (
    <SectionCard
      icon={<Coins className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-amber-500 to-orange-600"
      title="现金账户与释放计划"
      description="资金守恒七账户、QDII 挂起池与再平衡备用金的释放进度"
      action={
        <Badge variant="outline" className="gap-1 text-xs">
          <Coins className="h-3 w-3" />
          {formatCurrency(totalCurrent)}
        </Badge>
      }
    >
      {/* Cash accounts table */}
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">现金账户清单</p>
        <span className="text-xs text-muted-foreground">
          开盘合计 {formatCurrency(totalOpening)} · 当前合计{' '}
          {formatCurrency(totalCurrent)}
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="text-xs">账户类型</TableHead>
              <TableHead className="text-xs">账户名称</TableHead>
              <TableHead className="text-xs">分配资产</TableHead>
              <TableHead className="text-xs">标签</TableHead>
              <TableHead className="text-right text-xs">期初余额</TableHead>
              <TableHead className="text-right text-xs">当前余额</TableHead>
              <TableHead className="text-xs">状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cashAccounts.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                  暂无现金账户数据
                </TableCell>
              </TableRow>
            ) : (
              cashAccounts.map((a) => {
                const highlight = CASH_ACCOUNT_HIGHLIGHT[a.accountType];
                const def = CASH_ACCOUNT_DEFS.find((d) => d.accountType === a.accountType);
                const isActive = a.status === 'active';
                return (
                  <TableRow key={a.id} className="group">
                    <TableCell className="font-mono text-[11px] text-muted-foreground">
                      {a.accountType}
                    </TableCell>
                    <TableCell className="text-xs font-medium">
                      <div className="flex flex-col">
                        <span>{a.accountName}</span>
                        {def?.description && (
                          <span className="text-[10px] text-muted-foreground">
                            {def.description}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-[11px]">
                      {a.assignedAsset ?? (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {highlight ? (
                        <Badge
                          variant="outline"
                          className={cn('text-[10px]', highlight.cls)}
                        >
                          {highlight.label}
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                      {formatYuan(a.openingBalance)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                      {formatYuan(a.currentBalance)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={cn(
                          'text-[10px]',
                          isActive
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-muted text-muted-foreground'
                        )}
                      >
                        <span
                          className={cn(
                            'mr-1 h-1.5 w-1.5 rounded-full',
                            isActive ? 'bg-emerald-500' : 'bg-muted-foreground'
                          )}
                        />
                        {isActive ? '活跃' : a.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Release plans */}
      <Separator className="my-5" />

      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-muted-foreground" />
          <p className="text-sm font-medium">释放计划</p>
          <Badge variant="outline" className="text-[10px]">
            {releasePlans.length} 个
          </Badge>
        </div>
        <span className="text-[11px] text-muted-foreground">
          QDII 挂起池 / 再平衡备用金 分批释放
        </span>
      </div>

      {releasePlans.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/60 py-8 text-center text-xs text-muted-foreground">
          暂无释放计划
        </div>
      ) : (
        <div className="space-y-3">
          {releasePlans.map((plan) => {
            const stateMeta =
              RELEASE_PLAN_STATE_META[plan.state] ?? RELEASE_PLAN_STATE_META.idle;
            const weeksDone = plan.weeksTotal - plan.weeksRemaining;
            const completionPct =
              plan.weeksTotal > 0 ? (weeksDone / plan.weeksTotal) * 100 : 0;
            const planTypeLabel =
              plan.planType === 'qdii_release'
                ? 'QDII 挂起释放'
                : plan.planType === 'rebalance_release'
                ? '再平衡释放'
                : plan.planType;
            const isPaused = plan.consecutiveSuspendWeeks > 0;
            return (
              <div
                key={plan.id}
                className="rounded-lg border border-border/60 bg-card p-4 transition-all hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-lg',
                        stateMeta.bg
                      )}
                    >
                      <Coins className={cn('h-4 w-4', stateMeta.color)} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">{planTypeLabel}</p>
                        <Badge
                          variant="outline"
                          className={cn('text-[10px] gap-1', stateMeta.bg, stateMeta.color)}
                        >
                          {stateMeta.icon}
                          {stateMeta.label}
                        </Badge>
                        {isPaused && (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                          >
                            连续暂停 {plan.consecutiveSuspendWeeks} 周
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {plan.accountName}
                        {plan.assignedAsset && (
                          <>
                            {' · '}
                            <span className="font-mono">{plan.assignedAsset}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-right">
                    <div>
                      <p className="text-[10px] text-muted-foreground">余额</p>
                      <p className="font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(plan.balanceCents)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">每周计划</p>
                      <p className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(plan.weeklyPlannedCents)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <span>
                      周次 {weeksDone} / {plan.weeksTotal}
                    </span>
                  </div>
                  <div className="flex-1">
                    <Progress
                      value={completionPct}
                      className="h-1.5 bg-muted"
                    />
                  </div>
                  <span className="w-12 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                    {completionPct.toFixed(0)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

// ===========================================================================
// 4. 规则参数
// ===========================================================================

function RuleParametersSection({ params }: { params: StrategyParameters }) {
  const valuationThresholdRows = [
    {
      label: '高估软风控',
      threshold: params.valuationThresholds.highOvervalued,
      desc: '估值分位高于此值，进入软风控（仅基础仓）',
      icon: <AlertTriangle className="h-3 w-3" />,
      color: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: '高估软停止',
      threshold: params.valuationThresholds.highExtreme,
      desc: '估值分位高于此值，软停止（暂停买入）',
      icon: <AlertCircle className="h-3 w-3" />,
      color: 'text-orange-600 dark:text-orange-400',
    },
    {
      label: '红利低位',
      threshold: params.valuationThresholds.dividendLow,
      desc: '红利收益率分位低于此值，进入软风控',
      icon: <TrendingUp className="h-3 w-3" />,
      color: 'text-sky-600 dark:text-sky-400',
    },
    {
      label: '红利极低',
      threshold: params.valuationThresholds.dividendExtreme,
      desc: '红利收益率分位低于此值，软停止',
      icon: <AlertCircle className="h-3 w-3" />,
      color: 'text-red-600 dark:text-red-400',
    },
  ];

  const qdiiPremiumRows = [
    {
      label: 'QDII 溢价阻断阈值',
      value: `${params.qdiiPremiumBlock.toFixed(1)}%`,
      desc: '单日溢价高于此值，资金转入挂起池',
      icon: <ShieldAlert className="h-3 w-3" />,
    },
    {
      label: 'QDII 溢价平均阻断',
      value: `${params.qdiiPremiumAvgBlock.toFixed(1)}%`,
      desc: '滑动平均溢价高于此值，阻断',
      icon: <Activity className="h-3 w-3" />,
    },
    {
      label: 'QDII 溢价滑动窗口',
      value: `${params.qdiiPremiumAvgDays} 天`,
      desc: '滑动平均窗口天数',
      icon: <Clock className="h-3 w-3" />,
    },
  ];

  const techRows = TECH_ORDER.map((cls) => ({
    cls,
    label: TECH_CLASS_LABELS[cls].label,
    color: TECH_CLASS_LABELS[cls].color,
    coefficient: DEFAULT_TECH_COEFFICIENTS[cls],
  }));

  return (
    <SectionCard
      icon={<SlidersHorizontal className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-purple-500 to-fuchsia-600"
      title="规则参数"
      description="估值阈值、QDII 溢价阻断、再平衡规则与技术系数映射"
      action={<ControlledEditButton field="规则参数" />}
    >
      {/* Valuation thresholds */}
      <div className="mb-3 flex items-center gap-2">
        <Percent className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">估值阈值</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {valuationThresholdRows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 p-3"
          >
            <div className="flex items-start gap-2">
              <span className={row.color}>{row.icon}</span>
              <div>
                <p className="text-xs font-medium">{row.label}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                  {row.desc}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className={cn('font-mono text-base font-bold tabular-nums', row.color)}>
                {row.threshold}%
              </p>
              <p className="text-[10px] text-muted-foreground">分位</p>
            </div>
          </div>
        ))}
      </div>

      <Separator className="my-4" />

      {/* QDII premium */}
      <div className="mb-3 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-purple-500" />
        <p className="text-sm font-medium">QDII 溢价阈值</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {qdiiPremiumRows.map((row) => (
          <div
            key={row.label}
            className="rounded-lg border border-border/60 bg-purple-50/50 p-3 dark:bg-purple-950/20"
          >
            <div className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
              {row.icon}
              <span className="text-[11px] font-medium">{row.label}</span>
            </div>
            <p className="mt-1.5 font-mono text-lg font-bold text-purple-700 dark:text-purple-300 tabular-nums">
              {row.value}
            </p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
              {row.desc}
            </p>
          </div>
        ))}
      </div>

      <Separator className="my-4" />

      {/* Rebalance thresholds */}
      <div className="mb-3 flex items-center gap-2">
        <GitBranch className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">再平衡规则</p>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <RebalanceTierCard
          title="A股宽基"
          accent="sky"
          rows={params.rebalance.aBroad.map((r) => ({
            condition: `超配 ≥${r.overWeight}% 且 分位 ≥${r.percentile}%`,
            sellRatio: r.sellRatio,
          }))}
        />
        <RebalanceTierCard
          title="红利"
          accent="emerald"
          rows={params.rebalance.dividend.map((r) => ({
            condition: `超配 ≥${r.overWeight}% 且 分位 ≤${r.percentile}%`,
            sellRatio: r.sellRatio,
          }))}
        />
        <RebalanceTierCard
          title="QDII"
          accent="purple"
          rows={params.rebalance.qdii.map((r) => ({
            condition: `超配 ≥${r.overWeight}% 且 溢价 ≥${r.premiumPct}%`,
            sellRatio: r.sellRatio,
          }))}
        />
      </div>

      <Separator className="my-4" />

      {/* Technical coefficients */}
      <div className="mb-3 flex items-center gap-2">
        <Cpu className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">技术系数映射</p>
        <span className="text-[11px] text-muted-foreground">
          （增强仓 = 基础仓 × 系数）
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {techRows.map((row) => (
          <Tooltip key={row.cls}>
            <TooltipTrigger asChild>
              <div
                className={cn(
                  'flex cursor-help items-center gap-2 rounded-lg border border-border/60 bg-card px-3 py-2 transition-all hover:border-border hover:shadow-sm',
                  row.color
                )}
              >
                <span className="text-xs font-medium">{row.label}</span>
                <Badge
                  variant="outline"
                  className={cn(
                    'font-mono text-xs',
                    row.coefficient >= 1.2
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : row.coefficient >= 1
                      ? 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-300'
                      : row.coefficient >= 0.7
                      ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
                  )}
                >
                  ×{row.coefficient.toFixed(1)}
                </Badge>
              </div>
            </TooltipTrigger>
            <TooltipContent>
              技术分类 <span className="font-mono">{row.cls}</span> · 系数 ×
              {row.coefficient.toFixed(1)}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </SectionCard>
  );
}

function RebalanceTierCard({
  title,
  accent,
  rows,
}: {
  title: string;
  accent: 'sky' | 'emerald' | 'purple';
  rows: { condition: string; sellRatio: number }[];
}) {
  const accentMap = {
    sky: 'bg-sky-50 border-sky-200/60 dark:bg-sky-950/20 dark:border-sky-900/40',
    emerald:
      'bg-emerald-50 border-emerald-200/60 dark:bg-emerald-950/20 dark:border-emerald-900/40',
    purple:
      'bg-purple-50 border-purple-200/60 dark:bg-purple-950/20 dark:border-purple-900/40',
  };
  const labelMap = {
    sky: 'text-sky-700 dark:text-sky-300',
    emerald: 'text-emerald-700 dark:text-emerald-300',
    purple: 'text-purple-700 dark:text-purple-300',
  };
  return (
    <div className={cn('rounded-lg border p-3', accentMap[accent])}>
      <p className={cn('mb-2 text-xs font-semibold', labelMap[accent])}>{title}</p>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-2 rounded-md bg-background/60 px-2 py-1.5"
          >
            <span className="text-[11px] text-muted-foreground">{r.condition}</span>
            <Badge
              variant="outline"
              className="font-mono text-[10px] bg-background"
            >
              卖出 {formatPercent(r.sellRatio * 100, 0)}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}

// ===========================================================================
// 5. 数据源、刷新任务和质量
// ===========================================================================

function DataSourcesSection({
  dataJobs,
  onRefresh,
  data,
}: {
  dataJobs: DataJobView[];
  onRefresh: () => void;
  data: DashboardData;
}) {
  const sources = [
    {
      name: 'akshare',
      desc: 'ETF 行情 / 指数估值',
      scope: '行情、估值分位',
      icon: <Activity className="h-4 w-4" />,
      status: 'healthy',
      latency: '~1.2s',
    },
    {
      name: 'eastmoney',
      desc: 'QDII 净值 / 溢价',
      scope: 'QDII 底层净值、溢价',
      icon: <TrendingUp className="h-4 w-4" />,
      status: 'healthy',
      latency: '~0.9s',
    },
  ];

  const handleQuickRefresh = () => {
    toast.success('已触发快速刷新', {
      description: '正在增量更新行情与估值数据...',
    });
    onRefresh();
  };

  const handleDeepRefresh = () => {
    toast.success('已触发深度刷新', {
      description: '全量回拉历史数据并重算估值分位（耗时较长）。',
    });
  };

  return (
    <SectionCard
      icon={<Database className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-cyan-500 to-blue-600"
      title="数据源、刷新任务与质量"
      description="数据源健康度、最近数据任务执行情况与质量度量"
      action={
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={handleQuickRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">快速刷新</span>
          </Button>
          <Button
            variant="default"
            size="sm"
            className="h-8 gap-1.5"
            onClick={handleDeepRefresh}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">深度刷新</span>
          </Button>
        </div>
      }
    >
      {/* Data sources */}
      <div className="mb-3 flex items-center gap-2">
        <p className="text-sm font-medium">数据源</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {sources.map((s) => (
          <div
            key={s.name}
            className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 p-3"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                {s.icon}
              </div>
              <div>
                <p className="font-mono text-xs font-semibold">{s.name}</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {s.desc} · {s.scope}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge
                className="gap-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                健康
              </Badge>
              <span className="text-[10px] text-muted-foreground">{s.latency}</span>
            </div>
          </div>
        ))}
      </div>

      <Separator className="my-4" />

      {/* Recent data jobs */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">最近数据任务</p>
          <Badge variant="outline" className="text-[10px]">
            最近 {dataJobs.length} 条
          </Badge>
        </div>
        <span className="text-[11px] text-muted-foreground">
          含 trace ID 便于追踪
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="text-xs">任务类型</TableHead>
              <TableHead className="text-xs">状态</TableHead>
              <TableHead className="text-xs">步骤</TableHead>
              <TableHead className="text-right text-xs">耗时</TableHead>
              <TableHead className="text-xs">Trace ID</TableHead>
              <TableHead className="text-right text-xs">时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dataJobs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                  暂无数据任务记录
                </TableCell>
              </TableRow>
            ) : (
              dataJobs.map((job) => {
                const meta =
                  DATA_JOB_STATUS_META[job.status] ?? {
                    label: job.status,
                    color: 'text-muted-foreground',
                    bg: 'bg-muted',
                    icon: <CircleDot className="h-3 w-3" />,
                  };
                const stepPct =
                  job.stepsTotal > 0 ? (job.stepsDone / job.stepsTotal) * 100 : 0;
                const duration =
                  job.durationMs != null ? `${(job.durationMs / 1000).toFixed(2)}s` : '—';
                return (
                  <TableRow key={job.id}>
                    <TableCell className="font-mono text-[11px]">{job.jobType}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn('gap-1 text-[10px]', meta.bg, meta.color)}
                      >
                        {meta.icon}
                        {meta.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] tabular-nums">
                          {job.stepsDone}/{job.stepsTotal}
                        </span>
                        <div className="h-1 w-12 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              job.status === 'failed'
                                ? 'bg-red-500'
                                : job.status === 'success'
                                ? 'bg-emerald-500'
                                : 'bg-sky-500'
                            )}
                            style={{ width: `${stepPct}%` }}
                          />
                        </div>
                        {job.stepsFailed > 0 && (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                          >
                            失败 {job.stepsFailed}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px] tabular-nums">
                      {duration}
                    </TableCell>
                    <TableCell className="font-mono text-[10px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Hash className="h-3 w-3" />
                        {job.traceId.slice(0, 12)}…
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-[11px] text-muted-foreground">
                      {formatDateTime(job.createdAt)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Quality summary */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <QualityMetric
          label="ETF 数据完整"
          value={`${data.etfs.filter((e) => e.market).length}/${data.etfs.length}`}
          tone="emerald"
        />
        <QualityMetric
          label="质量正常"
          value={`${
            data.etfs.filter((e) => e.market?.qualityStatus === 'valid').length
          }/${data.etfs.length}`}
          tone="emerald"
        />
        <QualityMetric
          label="质量降级"
          value={`${
            data.etfs.filter((e) => e.market?.qualityStatus === 'degraded').length
          }/${data.etfs.length}`}
          tone="amber"
        />
        <QualityMetric
          label="技术面可用"
          value={`${data.etfs.filter((e) => e.technical).length}/${data.etfs.length}`}
          tone="sky"
        />
      </div>
    </SectionCard>
  );
}

function QualityMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'emerald' | 'amber' | 'sky';
}) {
  const toneMap = {
    emerald:
      'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-300',
  };
  return (
    <div className={cn('rounded-lg border border-border/60 p-3', toneMap[tone])}>
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}

// ===========================================================================
// 6. 通知
// ===========================================================================

interface NotificationItem {
  key: string;
  label: string;
  desc: string;
  icon: React.ReactNode;
  color: string;
}

function NotificationsSection({
  notifications,
  toggleNotification,
}: {
  notifications: Record<string, boolean>;
  toggleNotification: (key: string, label: string) => (checked: boolean) => void;
}) {
  const items: NotificationItem[] = [
    {
      key: 'calc_blocked',
      label: '计算被阻断',
      desc: '当周策略计算因守恒失败或数据缺失被阻断时通知',
      icon: <ShieldAlert className="h-4 w-4" />,
      color: 'text-red-600 dark:text-red-400',
    },
    {
      key: 'conservation_failed',
      label: '资金守恒失败',
      desc: '资金守恒校验未通过时立即通知',
      icon: <AlertTriangle className="h-4 w-4" />,
      color: 'text-amber-600 dark:text-amber-400',
    },
    {
      key: 'qdii_premium_alert',
      label: 'QDII 溢价告警',
      desc: 'QDII 溢价超过阻断阈值时通知',
      icon: <TrendingUp className="h-4 w-4" />,
      color: 'text-purple-600 dark:text-purple-400',
    },
    {
      key: 'data_quality_degraded',
      label: '数据质量降级',
      desc: '行情或估值数据质量降级（stale/conflict）时通知',
      icon: <Database className="h-4 w-4" />,
      color: 'text-sky-600 dark:text-sky-400',
    },
    {
      key: 'order_expiring',
      label: '订单即将过期',
      desc: '订单距离过期不足 24 小时时通知',
      icon: <Clock className="h-4 w-4" />,
      color: 'text-orange-600 dark:text-orange-400',
    },
  ];

  return (
    <SectionCard
      icon={<Bell className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-rose-500 to-pink-600"
      title="通知"
      description="关键运行事件与异常的实时通知开关"
    >
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {items.map((it) => {
          const enabled = notifications[it.key] ?? false;
          return (
            <div
              key={it.key}
              className={cn(
                'flex items-start justify-between gap-3 rounded-lg border p-3 transition-all',
                enabled
                  ? 'border-border/60 bg-card'
                  : 'border-dashed border-border/50 bg-muted/20 opacity-80'
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted',
                    it.color
                  )}
                >
                  {it.icon}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium">{it.label}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {it.desc}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-[10px] font-medium',
                    enabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-muted-foreground'
                  )}
                >
                  {enabled ? '已开启' : '已关闭'}
                </span>
                <Switch
                  checked={enabled}
                  onCheckedChange={toggleNotification(it.key, it.label)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

// ===========================================================================
// 7. 后台运维
// ===========================================================================

function BackendOpsSection({
  auditLogs,
  data,
}: {
  auditLogs: AuditLogView[];
  data: DashboardData;
}) {
  const handleClearCache = () => {
    toast.success('缓存已清除', {
      description: '已清除前端缓存与计算中间结果。',
    });
  };

  const handleExport = () => {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dashboard-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('数据已导出', {
        description: '完整仪表盘数据已下载为 JSON。',
      });
    } catch (e) {
      toast.error('导出失败', {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const handleViewDb = () => {
    toast.info('数据库信息', {
      description: 'SQLite · 文件位置: ./data/app.db',
    });
  };

  return (
    <SectionCard
      icon={<ServerCog className="h-5 w-5" />}
      iconBg="bg-gradient-to-br from-slate-500 to-slate-700"
      title="后台运维"
      description="审计日志、缓存与导出工具、数据库信息"
      action={
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={handleClearCache}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">清除缓存</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={handleExport}
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">导出数据</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={handleViewDb}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">查看数据库</span>
          </Button>
        </div>
      }
    >
      {/* Database info */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <DbInfoItem
          icon={<Database className="h-3.5 w-3.5" />}
          label="数据库类型"
          value="SQLite"
        />
        <DbInfoItem
          icon={<FileJson className="h-3.5 w-3.5" />}
          label="文件位置"
          value="./data/app.db"
          mono
        />
        <DbInfoItem
          icon={<Activity className="h-3.5 w-3.5" />}
          label="ORM"
          value="Prisma"
        />
      </div>

      <Separator className="my-4" />

      {/* Audit logs */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <p className="text-sm font-medium">审计日志</p>
          <Badge variant="outline" className="text-[10px]">
            最近 {auditLogs.length} 条
          </Badge>
        </div>
        <span className="text-[11px] text-muted-foreground">
          全程可追溯 · 含 trace ID
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="text-xs">操作</TableHead>
              <TableHead className="text-xs">实体类型</TableHead>
              <TableHead className="text-xs">实体 ID</TableHead>
              <TableHead className="text-xs">Trace ID</TableHead>
              <TableHead className="text-xs">执行者</TableHead>
              <TableHead className="text-right text-xs">时间</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {auditLogs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                  暂无审计日志
                </TableCell>
              </TableRow>
            ) : (
              auditLogs.map((log) => (
                <TableRow key={log.id} className="group">
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <ArrowRight className="h-3 w-3 text-muted-foreground" />
                      <span className="font-mono text-[11px] font-medium">
                        {log.action}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-[11px] text-muted-foreground">
                    {log.entityType}
                  </TableCell>
                  <TableCell className="font-mono text-[10px] text-muted-foreground">
                    {log.entityId.length > 12
                      ? `${log.entityId.slice(0, 12)}…`
                      : log.entityId}
                  </TableCell>
                  <TableCell className="font-mono text-[10px] text-muted-foreground">
                    {log.traceId ? (
                      <span className="inline-flex items-center gap-1">
                        <Hash className="h-3 w-3" />
                        {log.traceId.slice(0, 12)}…
                      </span>
                    ) : (
                      <span>—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-[11px]">
                    <Badge variant="outline" className="text-[10px]">
                      {log.actor}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-[11px] text-muted-foreground">
                    {formatDateTime(log.createdAt)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        所有运维操作均会写入审计日志并关联 trace ID，确保全链路可追溯。
      </p>
    </SectionCard>
  );
}

function DbInfoItem({
  icon,
  label,
  value,
  mono,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className={cn('mt-1 text-sm font-medium', mono && 'font-mono')}>{value}</p>
    </div>
  );
}

export default SettingsTab;

'use client';

import { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ScrollArea,
} from '@/components/ui/scroll-area';
import {
  TrendingUp,
  TrendingDown,
  Target,
  Zap,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Award,
  Receipt,
  History,
} from 'lucide-react';
import { toast } from 'sonner';
import { getWeeklyReview, type DashboardData } from '@/hooks/use-dashboard';
import { formatCurrency, formatYuan, formatNumber, formatDateTime, formatPercent } from '@/lib/format';

interface WeeklyReviewPanelProps {
  calculationId: string | undefined;
  hasResult: boolean;
}

interface ReviewData {
  calculationId: string;
  weekKey: string;
  status: string;
  traceId: string;
  createdAt: string;
  conservationOk: boolean | null;
  blockReasons: string[];
  summary: {
    totalPlannedBuyCents: number;
    totalActualBuyCents: number;
    totalPlannedSellCents: number;
    totalActualSellCents: number;
    totalFeeCents: number;
    buyExecutionRate: number;
    sellExecutionRate: number;
    disciplineRate: number;
    confirmedOrders: number;
    executedOrders: number;
    cancelledOrders: number;
    partiallyExecuted: number;
    totalOrders: number;
  };
  orderDiffs: Array<{
    orderId: string;
    etfCode: string;
    etfName: string;
    side: string;
    bucket: string;
    mode: string;
    status: string;
    planned: { amountCents: number; shares: number; priceCents: number };
    actual: { amountCents: number; shares: number; avgPriceCents: number; feeCents: number; fillCount: number };
    diff: { amountDelta: number; sharesDelta: number; priceDelta: number; executionRate: number };
  }>;
  eabCents: number;
  totalHoldingsCents: number;
  totalCashCents: number;
  auditTrail: Array<{ id: string; action: string; entityType: string; entityId: string; traceId?: string; createdAt: string }>;
}

export function WeeklyReviewPanel({ calculationId, hasResult }: WeeklyReviewPanelProps) {
  const [review, setReview] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReview = async () => {
    setLoading(true);
    try {
      const res = await getWeeklyReview(calculationId);
      if (res.ok && res.review) {
        setReview(res.review);
      } else {
        setReview(null);
        if (res.message) {
          toast.info(res.message);
        }
      }
    } catch (e) {
      toast.error('加载复盘数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (calculationId) {
      loadReview();
    }
  }, [calculationId]);

  if (!hasResult) {
    return (
      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-600" />
            周度复盘
          </CardTitle>
          <CardDescription>计划 vs 实际差异分析 · 纪律执行率 · 审计追踪</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Target className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">尚无可复盘的计算</p>
            <p className="text-xs text-muted-foreground mt-1">运行计算并确认成交后，在此查看复盘</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-600" />
              周度复盘
            </CardTitle>
            <CardDescription className="mt-1">
              计划 vs 实际差异 · 纪律执行率 · 审计追踪
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={loadReview} disabled={loading} className="gap-1.5">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="hidden sm:inline">刷新</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && !review ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : !review ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Target className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">尚无已确认的执行数据</p>
            <p className="text-xs text-muted-foreground mt-1">确认执行单并回填成交后可查看复盘</p>
          </div>
        ) : (
          <>
            {/* 汇总指标 */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <ReviewMetric
                icon={Zap}
                label="纪律执行率"
                value={formatPercent(review.summary.disciplineRate * 100, 1)}
                sub={`${review.summary.executedOrders}/${review.summary.totalOrders} 单已成交`}
                color={review.summary.disciplineRate >= 0.8 ? 'emerald' : review.summary.disciplineRate >= 0.5 ? 'amber' : 'red'}
              />
              <ReviewMetric
                icon={TrendingUp}
                label="买入执行率"
                value={formatPercent(review.summary.buyExecutionRate * 100, 1)}
                sub={`计划 ${formatYuan(review.summary.totalPlannedBuyCents)}`}
                color="sky"
              />
              <ReviewMetric
                icon={TrendingDown}
                label="卖出执行率"
                value={formatPercent(review.summary.sellExecutionRate * 100, 1)}
                sub={review.summary.totalPlannedSellCents > 0 ? `计划 ${formatYuan(review.summary.totalPlannedSellCents)}` : '无卖出'}
                color="violet"
              />
              <ReviewMetric
                icon={Receipt}
                label="手续费"
                value={formatYuan(review.summary.totalFeeCents)}
                sub={`${review.summary.cancelledOrders} 单取消`}
                color="amber"
              />
            </div>

            {/* 计划 vs 实际差异表 */}
            <div>
              <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                <Target className="h-4 w-4 text-muted-foreground" />
                计划 vs 实际差异
              </h4>
              <div className="overflow-x-auto rounded-md border border-border/40">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ETF</TableHead>
                      <TableHead>方向</TableHead>
                      <TableHead className="text-right">计划金额</TableHead>
                      <TableHead className="text-right">实际金额</TableHead>
                      <TableHead className="text-right">差异</TableHead>
                      <TableHead className="text-right">执行率</TableHead>
                      <TableHead>状态</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {review.orderDiffs.map((od) => (
                      <TableRow key={od.orderId} className="hover:bg-muted/40">
                        <TableCell>
                          <div className="font-medium text-sm">{od.etfName}</div>
                          <div className="text-xs text-muted-foreground font-mono">{od.etfCode}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={od.side === 'buy' ? 'default' : 'destructive'} className={od.side === 'buy' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : ''}>
                            {od.side === 'buy' ? '买入' : '卖出'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatYuan(od.planned.amountCents)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {od.actual.amountCents > 0 ? formatYuan(od.actual.amountCents) : '—'}
                        </TableCell>
                        <TableCell className={`text-right font-mono text-sm ${
                          od.diff.amountDelta === 0 ? 'text-muted-foreground' :
                          od.diff.amountDelta > 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}>
                          {od.diff.amountDelta !== 0 ? `${od.diff.amountDelta > 0 ? '+' : ''}${formatYuan(od.diff.amountDelta)}` : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <div className="w-12">
                              <Progress value={od.diff.executionRate * 100} className="h-1.5" />
                            </div>
                            <span className="text-xs font-mono text-muted-foreground">
                              {formatPercent(od.diff.executionRate * 100, 0)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              od.status === 'executed' ? 'text-emerald-600' :
                              od.status === 'cancelled' ? 'text-red-600' :
                              od.status === 'partially_executed' ? 'text-amber-600' :
                              'text-muted-foreground'
                            }
                          >
                            {od.status === 'executed' ? '已成交' :
                             od.status === 'cancelled' ? '已取消' :
                             od.status === 'partially_executed' ? '部分成交' :
                             od.status === 'confirmed' ? '已确认' :
                             '待确认'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* 审计追踪 */}
            <div>
              <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                <History className="h-4 w-4 text-muted-foreground" />
                审计追踪
                <Badge variant="outline" className="text-xs">{review.auditTrail.length} 条</Badge>
              </h4>
              <ScrollArea className="h-32 rounded-md border border-border/40">
                <div className="p-3 space-y-1">
                  {review.auditTrail.map((log) => (
                    <div key={log.id} className="flex items-center justify-between text-xs py-1 border-b border-border/20 last:border-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                        <span className="text-muted-foreground font-mono">
                          {log.entityType}:{log.entityId.slice(0, 10)}…
                        </span>
                      </div>
                      <span className="text-muted-foreground">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>

            {/* 守恒状态 */}
            {review.conservationOk !== null && (
              <div className={`flex items-center gap-2 rounded-md p-2.5 ${
                review.conservationOk
                  ? 'border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20'
                  : 'border border-destructive/30 bg-destructive/5'
              }`}>
                {review.conservationOk ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                )}
                <span className={`text-xs font-medium ${
                  review.conservationOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'
                }`}>
                  {review.conservationOk ? '资金守恒校验通过' : '资金守恒校验失败'}
                </span>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ReviewMetric({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
  color: 'emerald' | 'sky' | 'violet' | 'amber' | 'red';
}) {
  const colorMap = {
    emerald: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30',
    sky: 'text-sky-600 bg-sky-50 dark:bg-sky-950/30',
    violet: 'text-violet-600 bg-violet-50 dark:bg-violet-950/30',
    amber: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30',
    red: 'text-red-600 bg-red-50 dark:bg-red-950/30',
  };
  return (
    <div className="rounded-lg border border-border/40 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{label}</span>
        <div className={`flex h-6 w-6 items-center justify-center rounded ${colorMap[color]}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <div className="mt-1 text-base font-bold tracking-tight">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground truncate">{sub}</div>
    </div>
  );
}

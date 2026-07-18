'use client';

import { useState, useMemo } from 'react';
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  FileCheck2,
  History,
  Loader2,
  Lock,
  PiggyBank,
  Play,
  Plus,
  Shield,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
  XCircle,
  Zap,
  Pencil,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  type DashboardData,
  runCalculation,
  confirmAllOrders,
  rejectOrder,
  fillOrder,
} from '@/hooks/use-dashboard';
import {
  RiskLevelBadge,
  TechClassBadge,
  QualityStatusBadge,
  ExecutionModeBadge,
  CategoryBadge,
  OrderStatusBadge,
  ConservationBadge,
} from './badges';
import {
  formatCurrency,
  formatYuan,
  formatPercent,
  formatRatio,
  formatNumber,
  formatDateTime,
  yuanInputToCents,
} from '@/lib/format';
import { HoldingEditDialog } from './holding-edit-dialog';
import { AiExplainPanel } from './ai-explain-panel';
import { WeeklyReviewPanel } from './weekly-review-panel';
import { CalcHistoryPanel } from './calc-history-panel';

export function OverviewTab({
  data,
  onRefresh,
}: {
  data: DashboardData;
  onRefresh: () => void;
}) {
  const [calculating, setCalculating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [fillDialogOrder, setFillDialogOrder] = useState<string | null>(null);
  const [fillPrice, setFillPrice] = useState('');
  const [fillShares, setFillShares] = useState('');
  const [fillFee, setFillFee] = useState('');
  const [rejectDialogOrder, setRejectDialogOrder] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [weeklyContribution, setWeeklyContribution] = useState('5000');
  const [holdingEdit, setHoldingEdit] = useState<{ open: boolean; etfCode?: string; etfName?: string; shares?: number; costPriceCents?: number; marketValueCents?: number }>({ open: false });

  const calc = data.latestCalculation;
  const result = calc?.result;
  const hasResult = !!result;

  const totalHoldings = useMemo(
    () => data.etfs.reduce((s, e) => s + (e.holding?.marketValueCents ?? 0), 0),
    [data.etfs]
  );

  const totalCash = useMemo(
    () => data.cashAccounts.reduce((s, a) => s + a.currentBalance, 0),
    [data.cashAccounts]
  );

  const totalAssets = totalHoldings + totalCash;

  // 任务状态计算
  const taskSteps = useMemo(() => {
    const steps = [
      { key: 'holdings', label: '持仓确认', done: data.etfs.every((e) => e.holding), icon: FileCheck2 },
      { key: 'data', label: '数据门禁', done: data.etfs.every((e) => e.market?.qualityStatus === 'valid'), icon: Database },
      { key: 'calc', label: '建议生成', done: hasResult, icon: Zap },
      { key: 'confirm', label: '用户确认', done: calc?.orders?.some((o) => o.status === 'confirmed' || o.status === 'executed') ?? false, icon: Shield },
      { key: 'fill', label: '成交回填', done: calc?.orders?.some((o) => o.status === 'executed') ?? false, icon: CheckCircle2 },
      { key: 'conserve', label: '资金守恒', done: calc?.conservationOk === true, icon: ShieldAlert },
    ];
    return steps;
  }, [data, calc, hasResult]);

  const completedSteps = taskSteps.filter((s) => s.done).length;

  const handleRunCalculation = async () => {
    setCalculating(true);
    try {
      const contribution = yuanInputToCents(weeklyContribution);
      const res = await runCalculation(contribution);
      if (res.ok) {
        toast.success('V5 计算完成', {
          description: res.calculationId ? `计算 ID: ${res.calculationId.slice(0, 12)}…` : undefined,
        });
        onRefresh();
      } else {
        toast.error('计算失败', { description: res.error });
      }
    } catch (e) {
      toast.error('计算请求失败', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setCalculating(false);
    }
  };

  const handleConfirmAll = async () => {
    if (!calc) return;
    setConfirming(true);
    try {
      const res = await confirmAllOrders(calc.id);
      if (res.ok) {
        toast.success('执行单已确认', { description: '可进入成交回填环节' });
        onRefresh();
      } else {
        toast.error('确认失败', { description: res.error });
      }
    } finally {
      setConfirming(false);
    }
  };

  const handleReject = async () => {
    if (!rejectDialogOrder) return;
    try {
      const res = await rejectOrder(rejectDialogOrder, rejectReason || '用户拒绝');
      if (res.ok) {
        toast.success('订单已拒绝');
        setRejectDialogOrder(null);
        setRejectReason('');
        onRefresh();
      } else {
        toast.error('拒绝失败', { description: res.error });
      }
    } catch (e) {
      toast.error('操作失败', { description: e instanceof Error ? e.message : String(e) });
    }
  };

  const handleFill = async () => {
    if (!fillDialogOrder) return;
    const order = calc?.orders?.find((o) => o.id === fillDialogOrder);
    if (!order) return;
    const price = yuanInputToCents(fillPrice);
    const shares = parseInt(fillShares, 10);
    const fee = yuanInputToCents(fillFee || '0');
    if (!price || !shares) {
      toast.error('请输入有效价格和份额');
      return;
    }
    const amount = Math.round((price * shares) / 100);
    try {
      const res = await fillOrder({
        orderId: fillDialogOrder,
        price,
        shares,
        amount,
        fee,
        status: 'filled',
      });
      if (res.ok) {
        toast.success('成交回填成功', { description: `订单状态: ${res.orderStatus}` });
        setFillDialogOrder(null);
        setFillPrice('');
        setFillShares('');
        setFillFee('');
        onRefresh();
      } else {
        toast.error('回填失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败', { description: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className="space-y-6">
        {/* ===== 1. 本周任务状态栏 ===== */}
        <Card className="overflow-hidden border-border/60 shadow-sm">
          <CardHeader className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 pb-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Activity className="h-5 w-5 text-emerald-600" />
                  本周执行闭环
                </CardTitle>
                <CardDescription className="mt-1">
                  {calc?.weekKey ? `第 ${calc.weekKey} 周` : '本周'} · 完成度 {completedSteps}/{taskSteps.length}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2">
                  <Label className="text-xs text-muted-foreground whitespace-nowrap">本周注资</Label>
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">¥</span>
                    <Input
                      type="number"
                      value={weeklyContribution}
                      onChange={(e) => setWeeklyContribution(e.target.value)}
                      className="w-28 pl-6 h-9"
                      disabled={calculating}
                    />
                  </div>
                </div>
                <Button
                  onClick={handleRunCalculation}
                  disabled={calculating}
                  className="gap-1.5"
                >
                  {calculating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {hasResult ? '重新计算' : '运行 V5 计算'}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {taskSteps.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.key}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border p-3 text-center transition-colors ${
                      step.done
                        ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30'
                        : 'border-border/60 bg-muted/30'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${step.done ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                    <span className={`text-xs font-medium ${step.done ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                      {step.label}
                    </span>
                    {step.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-muted-foreground/50" />
                    )}
                  </div>
                );
              })}
            </div>
            {calc?.blockReasons && calc.blockReasons.length > 0 && (
              <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-destructive">发布门禁阻断</p>
                    <ul className="mt-1 space-y-0.5">
                      {calc.blockReasons.map((r, i) => (
                        <li key={i} className="text-xs text-destructive/80">• {r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ===== 资产总览 ===== */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            icon={TrendingUp}
            label="持仓市值"
            value={formatCurrency(totalHoldings)}
            sub={`${data.etfs.filter((e) => e.holding).length}/${data.etfs.length} 只 ETF`}
            color="emerald"
          />
          <MetricCard
            icon={Wallet}
            label="现金总额"
            value={formatCurrency(totalCash)}
            sub={`${data.cashAccounts.filter((a) => a.currentBalance > 0).length} 个账户`}
            color="sky"
          />
          <MetricCard
            icon={PiggyBank}
            label="总资产"
            value={formatCurrency(totalAssets)}
            sub={result ? `EAB: ${formatCurrency(result.eabCents)}` : '权益配置基准待计算'}
            color="violet"
          />
          <MetricCard
            icon={Shield}
            label="资金守恒"
            value={calc?.conservationOk === true ? '通过' : calc?.conservationOk === false ? '失败' : '未校验'}
            sub={result ? `逐账户: ${result.conservation.perAccountOk ? '✓' : '✗'}` : '运行计算后校验'}
            color={calc?.conservationOk === true ? 'emerald' : calc?.conservationOk === false ? 'red' : 'amber'}
          />
        </div>

        {/* ===== 2. 持仓与资金输入 ===== */}
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FileCheck2 className="h-5 w-5 text-sky-600" />
                  持仓与资金输入
                </CardTitle>
                <CardDescription className="mt-1">当前持仓快照与现金账户余额</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5"
                  onClick={() => setHoldingEdit({ open: true })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增持仓
                </Button>
                <Badge variant="outline" className="gap-1">
                  <Lock className="h-3 w-3" />
                  快照已冻结
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ETF</TableHead>
                  <TableHead className="text-right">持仓份额</TableHead>
                  <TableHead className="text-right">成本价</TableHead>
                  <TableHead className="text-right">现价</TableHead>
                  <TableHead className="text-right">市值</TableHead>
                  <TableHead className="text-right">目标占比</TableHead>
                  <TableHead className="text-right">实际占比</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.etfs.map((etf) => {
                  const actualRatio = totalHoldings > 0 && etf.holding ? etf.holding.marketValueCents / totalHoldings : 0;
                  return (
                    <TableRow key={etf.code} className="hover:bg-muted/40">
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div>
                            <div className="font-medium">{etf.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">{etf.code}</div>
                          </div>
                          <CategoryBadge category={etf.category} />
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        {etf.holding ? formatNumber(etf.holding.shares) : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm text-muted-foreground">
                        {etf.holding ? formatYuan(etf.holding.costPriceCents) : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        {etf.market ? formatYuan(etf.market.priceCents) : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm font-medium">
                        {etf.holding ? formatCurrency(etf.holding.marketValueCents) : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-mono text-sm">{formatRatio(etf.targetRatio)}</span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16">
                            <Progress value={actualRatio * 100} className="h-1.5" />
                          </div>
                          <span className={`font-mono text-sm ${Math.abs(actualRatio - etf.targetRatio) > 0.03 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                            {formatRatio(actualRatio)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => setHoldingEdit({
                            open: true,
                            etfCode: etf.code,
                            etfName: etf.name,
                            shares: etf.holding?.shares,
                            costPriceCents: etf.holding?.costPriceCents,
                            marketValueCents: etf.holding?.marketValueCents,
                          })}
                        >
                          <Pencil className="h-3 w-3" />
                          编辑
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* ===== 3. 数据门禁摘要 ===== */}
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5 text-amber-600" />
                数据门禁摘要
              </CardTitle>
              <CardDescription>行情、估值、技术数据质量状态</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.etfs.map((etf) => (
                <div
                  key={etf.code}
                  className="flex items-center justify-between rounded-md border border-border/40 px-3 py-2 hover:bg-muted/30"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{etf.name}</span>
                    <span className="text-xs text-muted-foreground font-mono">{etf.code}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {etf.market && (
                      <>
                        {etf.market.valuationPct !== null && etf.market.valuationPct !== undefined && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-xs font-mono text-muted-foreground cursor-help">
                                估值 {etf.market.valuationPct.toFixed(0)}%
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>估值分位: {etf.market.valuationPct.toFixed(1)}%</p>
                              <p className="text-xs text-muted-foreground">数据源: {etf.market.source}</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {etf.isQdii && etf.market.premiumPct !== null && etf.market.premiumPct !== undefined && (
                          <span className={`text-xs font-mono ${etf.market.premiumPct > 3 ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>
                            溢价 {etf.market.premiumPct.toFixed(2)}%
                          </span>
                        )}
                        <QualityStatusBadge status={etf.market.qualityStatus} />
                      </>
                    )}
                  </div>
                </div>
              ))}
              <Separator className="my-2" />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>数据时间</span>
                <span className="font-mono">
                  {data.etfs[0]?.market ? formatDateTime(data.etfs[0].market.asOf) : '—'}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* ===== 5. 风控与再平衡 ===== */}
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-orange-600" />
                风控与再平衡
              </CardTitle>
              <CardDescription>硬否决、软风控、软停止与再平衡建议</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {result?.perEtf.map((per) => (
                <div
                  key={per.etfCode}
                  className="flex items-start justify-between rounded-md border border-border/40 px-3 py-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="font-medium text-sm">{per.etfName}</span>
                      <RiskLevelBadge level={per.riskLevel} />
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{per.riskReason}</p>
                  </div>
                  <div className="flex items-center gap-2 ml-2 shrink-0">
                    {per.suspendedCents > 0 && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge variant="destructive" className="text-xs">
                            挂起 {formatYuan(per.suspendedCents)}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent>资金进入 QDII 挂起池</TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>
              )) ?? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4 mr-2" />
                  运行 V5 计算后显示风控结果
                </div>
              )}
              {result?.rebalance && result.rebalance.length > 0 && (
                <>
                  <Separator className="my-2" />
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">再平衡卖出建议</p>
                    {result.rebalance.map((rb) => (
                      <div key={rb.etfCode} className="flex items-center justify-between rounded-md border border-orange-200 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/20 px-3 py-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <TrendingDown className="h-4 w-4 text-orange-600" />
                            <span className="font-medium text-sm">{rb.etfName}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{rb.reason}</p>
                        </div>
                        <Badge variant="destructive" className="font-mono">
                          -{formatCurrency(rb.sellAmountCents)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ===== 4. 本周资金调拨执行单 ===== */}
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Coins className="h-5 w-5 text-violet-600" />
                  本周资金调拨执行单
                </CardTitle>
                <CardDescription className="mt-1">
                  V5 规则引擎输出 · 基础仓 40% / 增强仓 60% · 单标的上限 70%
                </CardDescription>
              </div>
              {hasResult && calc?.status === 'ready_for_review' && (
                <Button onClick={handleConfirmAll} disabled={confirming} className="gap-1.5">
                  {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                  确认全部执行单
                </Button>
              )}
              {calc?.status === 'confirmed' && (
                <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                  已确认
                </Badge>
              )}
              {calc?.status === 'blocked' && (
                <Badge variant="destructive">
                  <AlertTriangle className="h-3.5 w-3.5 mr-1" />
                  已阻断
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {result ? (
              <div className="space-y-4">
                {/* 执行单表格 */}
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>ETF</TableHead>
                        <TableHead className="text-right">目标市值</TableHead>
                        <TableHead className="text-right">合成持仓</TableHead>
                        <TableHead className="text-right">缺口</TableHead>
                        <TableHead>风控</TableHead>
                        <TableHead>技术</TableHead>
                        <TableHead className="text-right">基础仓</TableHead>
                        <TableHead className="text-right">增强仓</TableHead>
                        <TableHead className="text-right">释放</TableHead>
                        <TableHead className="text-right">合计买入</TableHead>
                        <TableHead className="text-right">份额</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.perEtf.map((per) => (
                        <TableRow key={per.etfCode} className="hover:bg-muted/40">
                          <TableCell>
                            <div className="font-medium text-sm">{per.etfName}</div>
                            <div className="text-xs text-muted-foreground font-mono">{per.etfCode}</div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            {formatYuan(per.targetValueCents)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatYuan(per.syntheticValueCents)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            <span className={per.gapCents > 0 ? 'text-emerald-600' : 'text-muted-foreground'}>
                              {formatYuan(per.gapCents)}
                            </span>
                          </TableCell>
                          <TableCell><RiskLevelBadge level={per.riskLevel} /></TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <TechClassBadge cls={per.technicalClass} />
                              <ExecutionModeBadge mode={per.executionMode} />
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm">
                            {per.basicAmountCents > 0 ? formatYuan(per.basicAmountCents) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm">
                            {per.enhancedAmountCents > 0 ? formatYuan(per.enhancedAmountCents) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm text-sky-600">
                            {per.releaseAmountCents > 0 ? formatYuan(per.releaseAmountCents) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm font-semibold">
                            {per.totalBuyCents > 0 ? formatCurrency(per.totalBuyCents) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            {per.plannedShares > 0 ? formatNumber(per.plannedShares) : '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* 汇总 */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <SummaryTile label="基础仓合计" value={formatCurrency(result.perEtf.reduce((s, p) => s + p.basicAmountCents, 0))} color="text-emerald-600" />
                  <SummaryTile label="增强仓合计" value={formatCurrency(result.perEtf.reduce((s, p) => s + p.enhancedAmountCents, 0))} color="text-sky-600" />
                  <SummaryTile label="释放合计" value={formatCurrency(result.perEtf.reduce((s, p) => s + p.releaseAmountCents, 0))} color="text-violet-600" />
                  <SummaryTile label="挂起合计" value={formatCurrency(result.perEtf.reduce((s, p) => s + p.suspendedCents, 0))} color="text-orange-600" />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Zap className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">尚未生成执行单</p>
                <p className="text-xs text-muted-foreground mt-1">点击上方"运行 V5 计算"生成本周资金调拨建议</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ===== 6. 现金子账户流水 ===== */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-sky-600" />
                现金子账户
              </CardTitle>
              <CardDescription>每个账户独立守恒 · 期初 + 流入 - 流出 = 期末</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-80 overflow-y-auto pr-1 -mr-1 space-y-2">
                {result?.conservation.accountChecks.map((ac) => {
                  const account = data.cashAccounts.find((a) => a.accountType === ac.accountType);
                  return (
                    <div key={ac.accountType} className="rounded-md border border-border/40 p-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{account?.accountName ?? ac.accountType}</span>
                          {ac.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-red-500" />
                          )}
                        </div>
                        {account?.assignedAsset && (
                          <Badge variant="outline" className="text-xs font-mono">{account.assignedAsset}</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-xs font-mono text-muted-foreground">
                        <span>{formatYuan(ac.opening)}</span>
                        <ArrowRight className="h-3 w-3" />
                        <span className="text-emerald-600">+{formatYuan(ac.inflow)}</span>
                        <ArrowRight className="h-3 w-3" />
                        <span className="text-red-600">-{formatYuan(ac.outflow)}</span>
                        <ArrowRight className="h-3 w-3" />
                        <span className="font-semibold text-foreground">{formatYuan(ac.closing)}</span>
                      </div>
                    </div>
                  );
                }) ?? data.cashAccounts.map((a) => (
                  <div key={a.id} className="rounded-md border border-border/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{a.accountName}</span>
                      <span className="font-mono text-sm font-semibold">{formatCurrency(a.currentBalance)}</span>
                    </div>
                    {a.assignedAsset && (
                      <Badge variant="outline" className="text-xs font-mono mt-1">{a.assignedAsset}</Badge>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* ===== 释放计划 ===== */}
          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PiggyBank className="h-5 w-5 text-violet-600" />
                释放计划
              </CardTitle>
              <CardDescription>QDII 挂起池与再平衡备用金释放进度</CardDescription>
            </CardHeader>
            <CardContent>
              {data.releasePlans.length > 0 ? (
                <div className="space-y-3">
                  {data.releasePlans.map((plan) => {
                    const progress = ((plan.weeksTotal - plan.weeksRemaining) / plan.weeksTotal) * 100;
                    return (
                      <div key={plan.id} className="rounded-md border border-border/40 p-3">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm">{plan.accountName}</span>
                              <Badge
                                variant="outline"
                                className={
                                  plan.state === 'releasing' ? 'text-sky-600' :
                                  plan.state === 'completed' ? 'text-emerald-600' :
                                  plan.state === 'paused' ? 'text-amber-600' :
                                  'text-muted-foreground'
                                }
                              >
                                {plan.state === 'releasing' ? '释放中' : plan.state === 'completed' ? '已完成' : plan.state === 'paused' ? '已暂停' : '空闲'}
                              </Badge>
                            </div>
                            {plan.assignedAsset && (
                              <span className="text-xs text-muted-foreground font-mono">{plan.assignedAsset}</span>
                            )}
                          </div>
                          <span className="font-mono text-sm font-semibold">{formatCurrency(plan.balanceCents)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Progress value={progress} className="h-1.5 flex-1" />
                          <span className="text-xs text-muted-foreground font-mono whitespace-nowrap">
                            {plan.weeksTotal - plan.weeksRemaining}/{plan.weeksTotal} 周
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                          <span>每周计划: {formatYuan(plan.weeklyPlannedCents)}</span>
                          {plan.consecutiveSuspendWeeks >= 4 && (
                            <span className="text-amber-600">⚠ 连续挂起 {plan.consecutiveSuspendWeeks} 周</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <PiggyBank className="h-6 w-6 text-muted-foreground/40 mb-2" />
                  <p className="text-xs text-muted-foreground">暂无释放计划</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ===== 7. 执行确认与成交回填 ===== */}
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              执行确认与成交回填
            </CardTitle>
            <CardDescription>
              用户确认后记录实际成交 · 支持部分成交与未成交 · 幂等保护
            </CardDescription>
          </CardHeader>
          <CardContent>
            {calc?.orders && calc.orders.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ETF</TableHead>
                      <TableHead>方向</TableHead>
                      <TableHead>分桶</TableHead>
                      <TableHead className="text-right">计划金额</TableHead>
                      <TableHead className="text-right">份额</TableHead>
                      <TableHead className="text-right">价格</TableHead>
                      <TableHead>模式</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {calc.orders.map((order) => (
                      <TableRow key={order.id} className="hover:bg-muted/40">
                        <TableCell>
                          <div className="font-medium text-sm">{order.etfName}</div>
                          <div className="text-xs text-muted-foreground font-mono">{order.etfCode}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={order.side === 'buy' ? 'default' : 'destructive'} className={order.side === 'buy' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : ''}>
                            {order.side === 'buy' ? '买入' : '卖出'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {order.bucket === 'basic' ? '基础仓' : order.bucket === 'enhanced' ? '增强仓' : order.bucket === 'release' ? '释放' : '再平衡'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-medium">
                          {formatCurrency(order.plannedAmount)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatNumber(order.plannedShares)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-muted-foreground">
                          {formatYuan(order.plannedPrice)}
                        </TableCell>
                        <TableCell><ExecutionModeBadge mode={order.mode} /></TableCell>
                        <TableCell><OrderStatusBadge status={order.status} /></TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {order.status === 'pending' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    confirmAllOrders(calc.id);
                                  }}
                                >
                                  确认
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-destructive"
                                  onClick={() => setRejectDialogOrder(order.id)}
                                >
                                  拒绝
                                </Button>
                              </>
                            )}
                            {(order.status === 'confirmed' || order.status === 'partially_executed') && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs gap-1"
                                onClick={() => {
                                  setFillDialogOrder(order.id);
                                  setFillPrice(formatYuan(order.plannedPrice));
                                  setFillShares(String(order.plannedShares));
                                }}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                回填成交
                              </Button>
                            )}
                            {order.status === 'executed' && order.fills.length > 0 && (
                              <span className="text-xs text-muted-foreground font-mono">
                                成交 {formatNumber(order.fills[0].shares)} @ {formatYuan(order.fills[0].price)}
                              </span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="h-8 w-8 text-muted-foreground/40 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">暂无执行订单</p>
                <p className="text-xs text-muted-foreground mt-1">运行计算并确认后，在此回填实际成交</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ===== AI 解释 + 周度复盘 ===== */}
        <div className="grid gap-6 lg:grid-cols-2">
          <AiExplainPanel calculationId={calc?.id} hasResult={hasResult} />
          <WeeklyReviewPanel calculationId={calc?.id} hasResult={hasResult} />
        </div>

        {/* ===== 计算历史与回放 ===== */}
        <CalcHistoryPanel />

        {/* ===== 8. 历史记录入口 ===== */}
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-muted-foreground" />
              审计日志
            </CardTitle>
            <CardDescription>所有关键操作均记录 trace ID · 审计不可直接删除</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-64 overflow-y-auto pr-1 -mr-1">
              {data.auditLogs.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>操作</TableHead>
                      <TableHead>实体</TableHead>
                      <TableHead>Trace ID</TableHead>
                      <TableHead className="text-right">时间</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.auditLogs.map((log) => (
                      <TableRow key={log.id} className="hover:bg-muted/40">
                        <TableCell>
                          <Badge variant="outline" className="text-xs font-mono">
                            {log.action}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-mono">
                          {log.entityType}:{log.entityId.slice(0, 12)}…
                        </TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">
                          {log.traceId ? log.traceId.slice(0, 16) : '—'}…
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {formatDateTime(log.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  暂无审计记录
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ===== 成交回填对话框 ===== */}
        <Dialog open={!!fillDialogOrder} onOpenChange={(open) => !open && setFillDialogOrder(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>成交回填</DialogTitle>
              <DialogDescription>
                记录实际成交价格、份额和手续费。回填后自动更新持仓与现金账本。
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="fill-price">成交价格 (元)</Label>
                  <Input id="fill-price" type="number" step="0.001" value={fillPrice} onChange={(e) => setFillPrice(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="fill-shares">成交份额</Label>
                  <Input id="fill-shares" type="number" value={fillShares} onChange={(e) => setFillShares(e.target.value)} />
                </div>
              </div>
              <div>
                <Label htmlFor="fill-fee">手续费 (元)</Label>
                <Input id="fill-fee" type="number" step="0.01" value={fillFee} onChange={(e) => setFillFee(e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setFillDialogOrder(null)}>取消</Button>
              <Button onClick={handleFill}>确认回填</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ===== 拒绝订单对话框 ===== */}
        <Dialog open={!!rejectDialogOrder} onOpenChange={(open) => !open && setRejectDialogOrder(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>拒绝订单</DialogTitle>
              <DialogDescription>拒绝后保留审计记录，不产生账本和成交。资金保持原身份。</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Label htmlFor="reject-reason">拒绝原因</Label>
              <Input id="reject-reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="例如：数据异常、价格波动过大" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRejectDialogOrder(null)}>取消</Button>
              <Button variant="destructive" onClick={handleReject}>确认拒绝</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ===== 持仓编辑对话框 ===== */}
        <HoldingEditDialog
          open={holdingEdit.open}
          onOpenChange={(open) => setHoldingEdit({ open })}
          etfCode={holdingEdit.etfCode}
          etfName={holdingEdit.etfName}
          currentShares={holdingEdit.shares}
          currentCostPriceCents={holdingEdit.costPriceCents}
          currentMarketValueCents={holdingEdit.marketValueCents}
          allEtfs={data.etfs.map((e) => ({ code: e.code, name: e.name }))}
          onSaved={onRefresh}
        />
      </div>
    </TooltipProvider>
  );
}

function MetricCard({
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
    <Card className="border-border/60 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${colorMap[color]}`}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-2 text-xl font-bold tracking-tight">{value}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>
      </CardContent>
    </Card>
  );
}

function SummaryTile({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-lg border border-border/40 bg-muted/30 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono text-sm font-semibold ${color}`}>{value}</div>
    </div>
  );
}

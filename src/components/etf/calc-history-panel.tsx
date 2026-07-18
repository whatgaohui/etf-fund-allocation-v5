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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ScrollArea,
} from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  History,
  Play,
  Loader2,
  GitCompare,
  ArrowRight,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { getCalculationHistory, runReplay } from '@/hooks/use-dashboard';
import { formatCurrency, formatDateTime } from '@/lib/format';

interface CalcHistoryItem {
  id: string;
  weekKey: string;
  status: string;
  strategyVersionId: string;
  conservationOk: boolean | null;
  blockReasons: string[];
  traceId: string;
  createdAt: string;
}

interface DiffResult {
  totalDiffs: number;
  diffs: Array<{
    field: string;
    source: any;
    replay: any;
    delta?: number;
  }>;
  summary: {
    eabChanged: boolean;
    ordersChanged: boolean;
    conservationChanged: boolean;
    rebalanceChanged: boolean;
  };
}

export function CalcHistoryPanel() {
  const [history, setHistory] = useState<CalcHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [replayDialog, setReplayDialog] = useState<CalcHistoryItem | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [replayResult, setReplayResult] = useState<{ diff: DiffResult; sourceEab: number; replayEab: number } | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await getCalculationHistory();
      setHistory(res.calculations || []);
    } catch (e) {
      toast.error('加载历史失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleReplay = async (item: CalcHistoryItem) => {
    setReplaying(true);
    setReplayResult(null);
    try {
      const res = await runReplay(item.id);
      if (res.ok) {
        setReplayResult({
          diff: res.diff,
          sourceEab: res.sourceResult.eabCents,
          replayEab: res.replayResult.eabCents,
        });
        toast.success('回放完成', {
          description: `发现 ${res.diff.totalDiffs} 处差异`,
        });
      } else {
        toast.error('回放失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败');
    } finally {
      setReplaying(false);
    }
  };

  return (
    <>
      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-muted-foreground" />
                计算历史与回放
              </CardTitle>
              <CardDescription className="mt-1">
                使用冻结快照重放历史计算 · 不污染真实账本 · 支持策略版本对比
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={loadHistory} disabled={loading} className="gap-1.5">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <History className="h-4 w-4" />}
              <span className="hidden sm:inline">刷新</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <History className="h-8 w-8 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-medium text-muted-foreground">暂无计算历史</p>
            </div>
          ) : (
            <ScrollArea className="h-64 rounded-md border border-border/40">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>周次</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>守恒</TableHead>
                    <TableHead>Trace ID</TableHead>
                    <TableHead className="text-right">时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((item) => (
                    <TableRow key={item.id} className="hover:bg-muted/40">
                      <TableCell className="font-mono text-sm font-medium">{item.weekKey}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            item.status === 'ready_for_review' ? 'text-sky-600' :
                            item.status === 'confirmed' ? 'text-emerald-600' :
                            item.status === 'executed' ? 'text-emerald-600' :
                            item.status === 'blocked' ? 'text-red-600' :
                            item.status === 'reconciled' ? 'text-violet-600' :
                            'text-muted-foreground'
                          }
                        >
                          {item.status === 'ready_for_review' ? '待审核' :
                           item.status === 'confirmed' ? '已确认' :
                           item.status === 'executed' ? '已成交' :
                           item.status === 'blocked' ? '已阻断' :
                           item.status === 'reconciled' ? '已对账' :
                           item.status === 'partially_executed' ? '部分成交' :
                           item.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {item.conservationOk === null ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : item.conservationOk ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-500" />
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">
                        {item.traceId.slice(0, 14)}…
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {formatDateTime(item.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 text-xs"
                          onClick={() => {
                            setReplayDialog(item);
                            setReplayResult(null);
                          }}
                        >
                          <GitCompare className="h-3 w-3" />
                          回放
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* 回放对话框 */}
      <Dialog open={!!replayDialog} onOpenChange={(open) => !open && setReplayDialog(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitCompare className="h-5 w-5 text-violet-600" />
              历史回放
            </DialogTitle>
            <DialogDescription>
              使用源计算的冻结输入快照，以当前策略参数重新计算。结果不写入真实账本。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border border-border/40 p-3">
                <p className="text-xs text-muted-foreground">源计算</p>
                <p className="font-mono text-xs mt-1">{replayDialog?.id.slice(0, 20)}…</p>
                <p className="text-xs mt-1">周次: <span className="font-mono">{replayDialog?.weekKey}</span></p>
              </div>
              <div className="rounded-md border border-border/40 p-3">
                <p className="text-xs text-muted-foreground">回放策略</p>
                <p className="font-mono text-xs mt-1">V5.0 (当前激活)</p>
                <p className="text-xs mt-1">不写入真实账本</p>
              </div>
            </div>

            {!replayResult && !replaying && (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <GitCompare className="h-8 w-8 text-violet-400/50 mb-2" />
                <p className="text-sm text-muted-foreground">点击下方按钮运行回放</p>
              </div>
            )}

            {replaying && (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-violet-500" />
                <span className="ml-2 text-sm text-muted-foreground">正在回放计算...</span>
              </div>
            )}

            {replayResult && (
              <div className="space-y-3">
                {/* EAB 对比 */}
                <div className="flex items-center justify-center gap-4 rounded-md border border-border/40 p-4">
                  <div className="text-center">
                    <p className="text-xs text-muted-foreground">源 EAB</p>
                    <p className="font-mono text-lg font-bold">{formatCurrency(replayResult.sourceEab)}</p>
                  </div>
                  <ArrowRight className="h-5 w-5 text-muted-foreground" />
                  <div className="text-center">
                    <p className="text-xs text-muted-foreground">回放 EAB</p>
                    <p className={`font-mono text-lg font-bold ${
                      replayResult.replayEab === replayResult.sourceEab ? 'text-emerald-600' : 'text-amber-600'
                    }`}>
                      {formatCurrency(replayResult.replayEab)}
                    </p>
                  </div>
                </div>

                {/* 差异摘要 */}
                <div className="grid grid-cols-2 gap-2">
                  <DiffTile label="EAB 变化" changed={replayResult.diff.summary.eabChanged} />
                  <DiffTile label="订单变化" changed={replayResult.diff.summary.ordersChanged} />
                  <DiffTile label="守恒变化" changed={replayResult.diff.summary.conservationChanged} />
                  <DiffTile label="再平衡变化" changed={replayResult.diff.summary.rebalanceChanged} />
                </div>

                {/* 差异详情 */}
                {replayResult.diff.diffs.length > 0 ? (
                  <div>
                    <p className="text-sm font-medium mb-2 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-amber-500" />
                      差异详情 ({replayResult.diff.totalDiffs} 处)
                    </p>
                    <ScrollArea className="h-40 rounded-md border border-border/40">
                      <div className="p-2 space-y-1">
                        {replayResult.diff.diffs.map((d, i) => (
                          <div key={i} className="flex items-center justify-between text-xs py-1 px-2 rounded hover:bg-muted/40">
                            <span className="font-mono text-muted-foreground">{d.field}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-red-500">{typeof d.source === 'number' ? formatCurrency(d.source) : String(d.source)}</span>
                              <ArrowRight className="h-3 w-3 text-muted-foreground" />
                              <span className="text-emerald-600">{typeof d.replay === 'number' ? formatCurrency(d.replay) : String(d.replay)}</span>
                              {d.delta !== undefined && (
                                <Badge variant="outline" className={`text-[10px] ${d.delta > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                  {d.delta > 0 ? '+' : ''}{formatCurrency(d.delta)}
                                </Badge>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20 p-3">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="text-sm text-emerald-700 dark:text-emerald-400">
                      回放结果与源计算完全一致，策略确定性验证通过
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReplayDialog(null)}>关闭</Button>
            <Button onClick={() => replayDialog && handleReplay(replayDialog)} disabled={replaying} className="gap-1.5">
              {replaying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {replayResult ? '重新回放' : '运行回放'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DiffTile({ label, changed }: { label: string; changed: boolean }) {
  return (
    <div className={`flex items-center gap-2 rounded-md border p-2.5 ${
      changed
        ? 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20'
        : 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20'
    }`}>
      {changed ? (
        <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
      ) : (
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
      )}
      <span className={`text-xs font-medium ${
        changed ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
      }`}>
        {label}
      </span>
    </div>
  );
}

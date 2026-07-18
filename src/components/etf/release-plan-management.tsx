'use client';

import { useState } from 'react';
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  PiggyBank,
  Play,
  Pause,
  RotateCcw,
  AlertTriangle,
  Clock,
  Loader2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { updateReleasePlan, type DashboardData } from '@/hooks/use-dashboard';
import { formatCurrency, formatYuan } from '@/lib/format';

interface ReleasePlanManagementProps {
  data: DashboardData;
  onRefresh: () => void;
}

export function ReleasePlanManagement({ data, onRefresh }: ReleasePlanManagementProps) {
  const [actionDialog, setActionDialog] = useState<{
    planId: string;
    action: 'pause' | 'resume' | 'reset';
    planName: string;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const handleAction = async () => {
    if (!actionDialog) return;
    setProcessing(true);
    try {
      const res = await updateReleasePlan(actionDialog.planId, actionDialog.action, reason || undefined);
      if (res.ok) {
        toast.success('操作成功', {
          description: `${actionDialog.planName}: ${res.previousState} → ${res.newState}`,
        });
        setActionDialog(null);
        setReason('');
        onRefresh();
      } else {
        toast.error('操作失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败');
    } finally {
      setProcessing(false);
    }
  };

  const stateConfig: Record<string, { label: string; color: string; icon: any }> = {
    idle: { label: '空闲', color: 'text-muted-foreground', icon: Clock },
    releasing: { label: '释放中', color: 'text-sky-600', icon: TrendingUp },
    paused: { label: '已暂停', color: 'text-amber-600', icon: Pause },
    completed: { label: '已完成', color: 'text-emerald-600', icon: PiggyBank },
  };

  return (
    <>
      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PiggyBank className="h-5 w-5 text-violet-600" />
            释放计划管理
          </CardTitle>
          <CardDescription>
            QDII 挂起池与再平衡备用金 · 完整状态机 (idle → releasing → paused → completed)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.releasePlans.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <PiggyBank className="h-8 w-8 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-medium text-muted-foreground">暂无释放计划</p>
              <p className="text-xs text-muted-foreground mt-1">QDII 高溢价挂起或再平衡卖出后将自动创建</p>
            </div>
          ) : (
            <div className="space-y-4">
              {data.releasePlans.map((plan) => {
                const cfg = stateConfig[plan.state] || stateConfig.idle;
                const StateIcon = cfg.icon;
                const progress = plan.weeksTotal > 0
                  ? ((plan.weeksTotal - plan.weeksRemaining) / plan.weeksTotal) * 100
                  : 0;

                return (
                  <div
                    key={plan.id}
                    className="rounded-lg border border-border/60 p-4 hover:shadow-md transition-shadow"
                  >
                    {/* 头部 */}
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-semibold text-sm">{plan.accountName}</h4>
                          <Badge variant="outline" className={`${cfg.color} gap-1`}>
                            <StateIcon className="h-3 w-3" />
                            {cfg.label}
                          </Badge>
                          {plan.consecutiveSuspendWeeks >= 4 && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge variant="destructive" className="text-[10px] gap-0.5 cursor-help">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  连续挂起 {plan.consecutiveSuspendWeeks} 周
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>连续挂起超过 4 周，建议考虑替代方案</p>
                                <p className="text-xs text-muted-foreground">12 周将触发人工复核</p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        {plan.assignedAsset && (
                          <p className="text-xs text-muted-foreground font-mono">
                            关联 ETF: {plan.assignedAsset}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">余额</p>
                        <p className="font-mono text-lg font-bold">{formatYuan(plan.balanceCents)}</p>
                      </div>
                    </div>

                    {/* 进度条 */}
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
                        <span>释放进度</span>
                        <span className="font-mono">
                          {plan.weeksTotal - plan.weeksRemaining} / {plan.weeksTotal} 周
                          ({progress.toFixed(0)}%)
                        </span>
                      </div>
                      <Progress value={progress} className="h-2" />
                    </div>

                    {/* 详细信息 */}
                    <div className="grid grid-cols-3 gap-2 mb-3 text-xs">
                      <div className="rounded border border-border/40 p-2">
                        <p className="text-muted-foreground">每周计划</p>
                        <p className="font-mono font-medium">{formatYuan(plan.weeklyPlannedCents)}</p>
                      </div>
                      <div className="rounded border border-border/40 p-2">
                        <p className="text-muted-foreground">剩余周数</p>
                        <p className="font-mono font-medium">{plan.weeksRemaining} 周</p>
                      </div>
                      <div className="rounded border border-border/40 p-2">
                        <p className="text-muted-foreground">连续挂起</p>
                        <p className={`font-mono font-medium ${plan.consecutiveSuspendWeeks >= 4 ? 'text-amber-600' : ''}`}>
                          {plan.consecutiveSuspendWeeks} 周
                        </p>
                      </div>
                    </div>

                    {/* 操作按钮 */}
                    <div className="flex items-center gap-2">
                      {plan.state === 'releasing' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-xs h-8"
                          onClick={() => setActionDialog({
                            planId: plan.id,
                            action: 'pause',
                            planName: plan.accountName,
                          })}
                        >
                          <Pause className="h-3.5 w-3.5" />
                          暂停释放
                        </Button>
                      )}
                      {plan.state === 'paused' && (
                        <Button
                          variant="default"
                          size="sm"
                          className="gap-1.5 text-xs h-8"
                          onClick={() => setActionDialog({
                            planId: plan.id,
                            action: 'resume',
                            planName: plan.accountName,
                          })}
                        >
                          <Play className="h-3.5 w-3.5" />
                          恢复释放
                        </Button>
                      )}
                      {plan.state === 'completed' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-xs h-8"
                          onClick={() => setActionDialog({
                            planId: plan.id,
                            action: 'reset',
                            planName: plan.accountName,
                          })}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          重置计划
                        </Button>
                      )}
                      <span className="text-xs text-muted-foreground ml-auto">
                        {plan.state === 'releasing' && '暂停周不减少剩余周数'}
                        {plan.state === 'paused' && '可恢复继续释放'}
                        {plan.state === 'completed' && '可重置开启新一轮'}
                        {plan.state === 'idle' && '等待触发释放'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 操作确认对话框 */}
      <Dialog open={!!actionDialog} onOpenChange={(open) => !open && setActionDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionDialog?.action === 'pause' && <Pause className="h-5 w-5 text-amber-600" />}
              {actionDialog?.action === 'resume' && <Play className="h-5 w-5 text-emerald-600" />}
              {actionDialog?.action === 'reset' && <RotateCcw className="h-5 w-5 text-sky-600" />}
              {actionDialog?.action === 'pause' ? '暂停释放计划' : actionDialog?.action === 'resume' ? '恢复释放计划' : '重置释放计划'}
            </DialogTitle>
            <DialogDescription>
              {actionDialog?.planName} · 此操作将记录审计日志
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="action-reason">操作原因（可选）</Label>
            <Textarea
              id="action-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                actionDialog?.action === 'pause' ? '如：市场波动较大，暂停释放等待时机' :
                actionDialog?.action === 'resume' ? '如：市场恢复稳定，继续释放' :
                '如：新一轮挂起开始'
              }
              className="mt-1.5 min-h-[80px]"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActionDialog(null)}>取消</Button>
            <Button
              onClick={handleAction}
              disabled={processing}
              variant={actionDialog?.action === 'pause' ? 'destructive' : 'default'}
              className="gap-1.5"
            >
              {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Zap,
  Database,
  Loader2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Activity,
  Clock,
  ListChecks,
} from 'lucide-react';
import { toast } from 'sonner';
import { runDataJob, getDataJobs } from '@/hooks/use-dashboard';
import { formatDateTime } from '@/lib/format';

interface DataJob {
  id: string;
  jobType: string;
  status: string;
  stepsTotal: number;
  stepsDone: number;
  stepsFailed: number;
  durationMs: number | null;
  traceId: string;
  error?: string | null;
  resultJson?: any;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export function DataJobPanel() {
  const [jobs, setJobs] = useState<DataJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [detailJob, setDetailJob] = useState<DataJob | null>(null);

  const loadJobs = async () => {
    setLoading(true);
    try {
      const res = await getDataJobs();
      setJobs(res.jobs || []);
    } catch (e) {
      toast.error('加载任务失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
    // 自动刷新运行中的任务
    const interval = setInterval(() => {
      if (jobs.some((j) => j.status === 'running')) {
        loadJobs();
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [jobs]);

  const handleRunJob = async (jobType: 'quick_refresh' | 'deep_refresh') => {
    setRunning(true);
    try {
      const res = await runDataJob(jobType);
      if (res.ok) {
        toast.success(`${jobType === 'quick_refresh' ? '快速刷新' : '深度刷新'}已启动`, {
          description: `任务 ID: ${res.traceId?.slice(0, 16)}…`,
        });
        loadJobs();
      } else {
        toast.error('启动失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败');
    } finally {
      setRunning(false);
    }
  };

  const statusConfig: Record<string, { label: string; color: string; icon: any; variant: any }> = {
    running: { label: '运行中', color: 'text-sky-600', icon: Loader2, variant: 'default' },
    succeeded: { label: '成功', color: 'text-emerald-600', icon: CheckCircle2, variant: 'default' },
    failed: { label: '失败', color: 'text-red-600', icon: XCircle, variant: 'destructive' },
    partial: { label: '部分成功', color: 'text-amber-600', icon: AlertCircle, variant: 'default' },
    pending: { label: '等待中', color: 'text-muted-foreground', icon: Clock, variant: 'secondary' },
    cancelled: { label: '已取消', color: 'text-muted-foreground', icon: XCircle, variant: 'secondary' },
  };

  return (
    <>
      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5 text-sky-600" />
                数据刷新任务
              </CardTitle>
              <CardDescription className="mt-1">
                后台任务化执行 · 支持进度追踪、失败重试、分项结果
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRunJob('quick_refresh')}
                disabled={running}
                className="gap-1.5"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                <span className="hidden sm:inline">快速刷新</span>
              </Button>
              <Button
                onClick={() => handleRunJob('deep_refresh')}
                disabled={running}
                size="sm"
                className="gap-1.5"
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
                <span className="hidden sm:inline">深度刷新</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading && jobs.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Database className="h-8 w-8 text-muted-foreground/40 mb-3" />
              <p className="text-sm font-medium text-muted-foreground">暂无刷新任务</p>
              <p className="text-xs text-muted-foreground mt-1">点击上方按钮启动快速或深度刷新</p>
            </div>
          ) : (
            <ScrollArea className="h-72 rounded-md border border-border/40">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>类型</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>进度</TableHead>
                    <TableHead className="text-right">耗时</TableHead>
                    <TableHead className="text-right">时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((job) => {
                    const cfg = statusConfig[job.status] || statusConfig.pending;
                    const Icon = cfg.icon;
                    const progress = job.stepsTotal > 0 ? (job.stepsDone / job.stepsTotal) * 100 : 0;
                    return (
                      <TableRow key={job.id} className="hover:bg-muted/40 cursor-pointer" onClick={() => setDetailJob(job)}>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {job.jobType === 'quick_refresh' ? '快速刷新' : '深度刷新'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Icon className={`h-3.5 w-3.5 ${cfg.color} ${job.status === 'running' ? 'animate-spin' : ''}`} />
                            <span className={`text-xs font-medium ${cfg.color}`}>{cfg.label}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 w-32">
                            <Progress value={progress} className="h-1.5" />
                            <span className="text-xs font-mono text-muted-foreground whitespace-nowrap">
                              {job.stepsDone}/{job.stepsTotal}
                            </span>
                            {job.stepsFailed > 0 && (
                              <Badge variant="destructive" className="text-[10px] h-4 px-1">
                                {job.stepsFailed}失败
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono text-muted-foreground">
                          {job.durationMs ? `${(job.durationMs / 1000).toFixed(1)}s` : '—'}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {formatDateTime(job.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailJob(job);
                            }}
                          >
                            详情
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* 任务详情对话框 */}
      <Dialog open={!!detailJob} onOpenChange={(open) => !open && setDetailJob(null)}>
        <DialogContent className="sm:max-w-lg max-h-[70vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-sky-600" />
              任务详情
            </DialogTitle>
            <DialogDescription>
              {detailJob?.jobType === 'quick_refresh' ? '快速刷新' : '深度刷新'} · Trace: {detailJob?.traceId.slice(0, 20)}…
            </DialogDescription>
          </DialogHeader>
          {detailJob && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-md border border-border/40 p-3">
                  <p className="text-xs text-muted-foreground">总步骤</p>
                  <p className="font-mono text-lg font-bold">{detailJob.stepsTotal}</p>
                </div>
                <div className="rounded-md border border-border/40 p-3">
                  <p className="text-xs text-muted-foreground">完成 / 失败</p>
                  <p className="font-mono text-lg font-bold">
                    <span className="text-emerald-600">{detailJob.stepsDone}</span>
                    {detailJob.stepsFailed > 0 && (
                      <span className="text-red-600"> / {detailJob.stepsFailed}</span>
                    )}
                  </p>
                </div>
                <div className="rounded-md border border-border/40 p-3">
                  <p className="text-xs text-muted-foreground">耗时</p>
                  <p className="font-mono text-lg font-bold">
                    {detailJob.durationMs ? `${(detailJob.durationMs / 1000).toFixed(2)}s` : '—'}
                  </p>
                </div>
                <div className="rounded-md border border-border/40 p-3">
                  <p className="text-xs text-muted-foreground">状态</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {(() => {
                      const cfg = statusConfig[detailJob.status] || statusConfig.pending;
                      const Icon = cfg.icon;
                      return (
                        <>
                          <Icon className={`h-4 w-4 ${cfg.color} ${detailJob.status === 'running' ? 'animate-spin' : ''}`} />
                          <span className={`text-sm font-medium ${cfg.color}`}>{cfg.label}</span>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {detailJob.error && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-xs font-medium text-destructive">错误信息</p>
                  <p className="text-xs text-destructive/80 mt-1 font-mono">{detailJob.error}</p>
                </div>
              )}

              {detailJob.resultJson && Array.isArray(detailJob.resultJson) && detailJob.resultJson.length > 0 && (
                <div>
                  <p className="text-sm font-medium mb-2 flex items-center gap-2">
                    <ListChecks className="h-4 w-4 text-muted-foreground" />
                    分项结果 ({detailJob.resultJson.length})
                  </p>
                  <ScrollArea className="h-40 rounded-md border border-border/40">
                    <div className="p-2 space-y-1">
                      {detailJob.resultJson.map((r: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs py-1 px-2 rounded hover:bg-muted/40">
                          <div className="flex items-center gap-2">
                            {r.status === 'success' ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-red-500" />
                            )}
                            <span className="font-mono">{r.etfCode}</span>
                            <Badge variant="outline" className="text-[10px]">{r.step}</Badge>
                          </div>
                          {r.error && (
                            <span className="text-red-500 text-[10px] truncate max-w-[150px]">{r.error}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

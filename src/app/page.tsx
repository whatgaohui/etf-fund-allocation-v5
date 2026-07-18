'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LayoutDashboard, TrendingUp, Settings, Activity } from 'lucide-react';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { useDashboardData } from '@/hooks/use-dashboard';
import { OverviewTab } from '@/components/etf/overview-tab';
import { TrendsTab } from '@/components/etf/trends-tab';
import { SettingsTab } from '@/components/etf/settings-tab';
import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

export default function Home() {
  const [tab, setTab] = useState('overview');
  const { data, loading, error, refresh } = useDashboardData();

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border/60 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight sm:text-lg">
                  ETF 资金调拨辅助系统
                </h1>
                <p className="hidden text-xs text-muted-foreground sm:block">
                  V5.0 · 确定性策略计算与人工执行辅助平台
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {data?.strategy && (
                <div className="hidden items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-3 py-1.5 text-xs sm:flex">
                  <span className="text-muted-foreground">策略版本</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {data.strategy.version}
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground">生效</span>
                  <span className="font-mono">
                    {data.strategy.effectiveAt
                      ? new Date(data.strategy.effectiveAt).toLocaleDateString('zh-CN')
                      : '-'}
                  </span>
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={refresh}
                disabled={loading}
                className="h-9 gap-1.5"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">刷新</span>
              </Button>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8 py-6">
        {error ? (
          <div className="flex flex-col items-center justify-center gap-4 py-20">
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
              <p className="text-sm font-medium text-destructive">数据加载失败</p>
              <p className="mt-1 text-xs text-muted-foreground">{error}</p>
              <Button onClick={refresh} className="mt-4" size="sm">
                重试
              </Button>
            </div>
          </div>
        ) : loading && !data ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab} className="w-full">
            <TabsList className="grid w-full max-w-md grid-cols-3 h-11">
              <TabsTrigger value="overview" className="gap-1.5">
                <LayoutDashboard className="h-4 w-4" />
                <span>总览</span>
              </TabsTrigger>
              <TabsTrigger value="trends" className="gap-1.5">
                <TrendingUp className="h-4 w-4" />
                <span>趋势</span>
              </TabsTrigger>
              <TabsTrigger value="settings" className="gap-1.5">
                <Settings className="h-4 w-4" />
                <span>设置</span>
              </TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="mt-6">
              {data && <OverviewTab data={data} onRefresh={refresh} />}
            </TabsContent>
            <TabsContent value="trends" className="mt-6">
              {data && <TrendsTab data={data} />}
            </TabsContent>
            <TabsContent value="settings" className="mt-6">
              {data && <SettingsTab data={data} onRefresh={refresh} />}
            </TabsContent>
          </Tabs>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-border/60 bg-background/50 backdrop-blur-sm">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col items-center justify-between gap-2 text-xs text-muted-foreground sm:flex-row">
            <p>
              ETF 资金调拨辅助系统 V5.0 · 确定性策略 · 资金守恒 · 全程可追溯
            </p>
            <p className="font-mono">
              {data?.latestCalculation?.traceId
                ? `trace: ${data.latestCalculation.traceId.slice(0, 16)}…`
                : '尚未运行计算'}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

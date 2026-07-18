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
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import {
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Bot,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { explainCalculation } from '@/hooks/use-dashboard';
import { cn } from '@/lib/utils';

interface AiExplainPanelProps {
  calculationId: string | undefined;
  hasResult: boolean;
}

export function AiExplainPanel({ calculationId, hasResult }: AiExplainPanelProps) {
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(false);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [consistencyOk, setConsistencyOk] = useState<boolean | null>(null);
  const [consistencyIssues, setConsistencyIssues] = useState<string[]>([]);
  const [question, setQuestion] = useState('');

  const handleExplain = async (customQuestion?: string) => {
    if (!calculationId) {
      toast.error('请先运行 V5 计算');
      return;
    }
    setLoading(true);
    setExplanation('');
    setConsistencyOk(null);
    setConsistencyIssues([]);
    try {
      const res = await explainCalculation(calculationId, customQuestion);
      if (res.ok) {
        setExplanation(res.explanation);
        setFallbackUsed(res.fallbackUsed ?? false);
        setConsistencyOk(res.consistencyCheck?.ok ?? true);
        setConsistencyIssues(res.consistencyCheck?.issues ?? []);
        if (res.fallbackUsed) {
          toast.info('AI 服务暂不可用，使用模板解释');
        } else {
          toast.success('AI 解释已生成');
        }
      } else {
        toast.error('解释失败', { description: res.error });
      }
    } catch (e) {
      toast.error('请求失败', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setLoading(false);
    }
  };

  const quickQuestions = [
    '为什么纳指100被硬否决？',
    '本周基础仓和增强仓的分配逻辑是什么？',
    '资金守恒是如何保证的？',
    '哪些 ETF 没有获得分配，为什么？',
  ];

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-purple-600 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              AI 策略解释
            </CardTitle>
            <CardDescription className="mt-1">
              AI 只解释结构化结果，不修改金额、标的或资金去向
            </CardDescription>
          </div>
          {consistencyOk !== null && (
            <Badge
              variant={consistencyOk ? 'default' : 'destructive'}
              className={consistencyOk ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : ''}
            >
              {consistencyOk ? (
                <>
                  <ShieldCheck className="h-3 w-3 mr-1" />
                  一致性通过
                </>
              ) : (
                <>
                  <AlertCircle className="h-3 w-3 mr-1" />
                  越权检测
                </>
              )}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!hasResult ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Bot className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm font-medium text-muted-foreground">尚未生成计算结果</p>
            <p className="text-xs text-muted-foreground mt-1">运行 V5 计算后可获得 AI 解释</p>
          </div>
        ) : (
          <>
            {/* 快捷问题 */}
            <div className="flex flex-wrap gap-2">
              {quickQuestions.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={loading}
                  onClick={() => handleExplain(q)}
                >
                  {q}
                </Button>
              ))}
            </div>

            <Separator />

            {/* 自定义问题 */}
            <div className="flex gap-2">
              <Textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="输入自定义问题，或点击上方快捷问题..."
                className="min-h-[60px] text-sm"
                disabled={loading}
              />
              <Button
                onClick={() => handleExplain(question || undefined)}
                disabled={loading || !calculationId}
                className="shrink-0"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              </Button>
            </div>

            {/* 解释结果 */}
            {loading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-violet-500" />
                <span className="ml-2 text-sm text-muted-foreground">AI 正在分析计算结果...</span>
              </div>
            )}

            {!loading && explanation && (
              <div className="space-y-3">
                {fallbackUsed && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20 p-2.5">
                    <AlertCircle className="h-4 w-4 mt-0.5 text-amber-600 shrink-0" />
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      AI 服务暂不可用，已使用确定性模板解释。规则引擎金额仍为唯一权威。
                    </p>
                  </div>
                )}
                {consistencyIssues.length > 0 && (
                  <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5">
                    <AlertCircle className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
                    <div>
                      <p className="text-xs font-medium text-destructive">AI 越权检测</p>
                      <ul className="mt-1 space-y-0.5">
                        {consistencyIssues.map((issue, i) => (
                          <li key={i} className="text-xs text-destructive/80">• {issue}</li>
                        ))}
                      </ul>
                      <p className="mt-1 text-xs text-muted-foreground">规则引擎结果不受影响，已保留结构化金额。</p>
                    </div>
                  </div>
                )}
                <div className="rounded-lg border border-border/60 bg-muted/30 p-4">
                  <div className="prose prose-sm dark:prose-invert max-w-none">
                    <MarkdownRenderer content={explanation} />
                  </div>
                </div>
              </div>
            )}

            {!loading && !explanation && (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <Sparkles className="h-6 w-6 text-violet-400/50 mb-2" />
                <p className="text-xs text-muted-foreground">
                  点击快捷问题或输入自定义问题获取 AI 解释
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// 简单的 Markdown 渲染器
function MarkdownRenderer({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let inList = false;
  let listItems: string[] = [];

  const flushList = () => {
    if (inList && listItems.length > 0) {
      elements.push(
        <ul key={`list-${elements.length}`} className="space-y-1 my-2">
          {listItems.map((item, i) => (
            <li key={i} className="text-sm flex items-start gap-2">
              <span className="text-violet-500 mt-0.5">•</span>
              <span className="flex-1">{renderInline(item)}</span>
            </li>
          ))}
        </ul>
      );
      listItems = [];
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('# ')) {
      flushList();
      elements.push(<h3 key={`h1-${elements.length}`} className="text-base font-bold mt-3 mb-1">{renderInline(trimmed.slice(2))}</h3>);
    } else if (trimmed.startsWith('## ')) {
      flushList();
      elements.push(<h4 key={`h2-${elements.length}`} className="text-sm font-semibold mt-3 mb-1 text-violet-600 dark:text-violet-400">{renderInline(trimmed.slice(3))}</h4>);
    } else if (trimmed.startsWith('### ')) {
      flushList();
      elements.push(<h5 key={`h3-${elements.length}`} className="text-sm font-medium mt-2 mb-1">{renderInline(trimmed.slice(4))}</h5>);
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      inList = true;
      listItems.push(trimmed.slice(2));
    } else if (trimmed.startsWith('> ')) {
      flushList();
      elements.push(
        <blockquote key={`bq-${elements.length}`} className="border-l-2 border-violet-300 dark:border-violet-700 pl-3 my-2 text-sm text-muted-foreground italic">
          {renderInline(trimmed.slice(2))}
        </blockquote>
      );
    } else if (trimmed === '') {
      flushList();
      elements.push(<div key={`br-${elements.length}`} className="h-2" />);
    } else {
      flushList();
      elements.push(<p key={`p-${elements.length}`} className="text-sm leading-relaxed">{renderInline(trimmed)}</p>);
    }
  }
  flushList();

  return <div className="space-y-0.5">{elements}</div>;
}

function renderInline(text: string): React.ReactNode {
  // 处理 **bold** 和 `code`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="rounded bg-muted px-1 py-0.5 text-xs font-mono">{part.slice(1, -1)}</code>;
    }
    return <span key={i}>{part}</span>;
  });
}

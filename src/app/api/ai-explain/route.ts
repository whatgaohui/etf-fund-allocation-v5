import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { V5_DEFAULT_STRATEGY } from '@/lib/v5/constants';
import { formatCurrency } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// POST: AI 解释计算结果
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { calculationId, question } = body as { calculationId: string; question?: string };

    if (!calculationId) {
      return NextResponse.json({ ok: false, error: '缺少 calculationId' }, { status: 400 });
    }

    const calc = await db.calculation.findUnique({ where: { id: calculationId } });
    if (!calc) {
      return NextResponse.json({ ok: false, error: '计算记录不存在' }, { status: 404 });
    }

    const result = JSON.parse(calc.resultJson);

    // 构建结构化上下文（AI 只能解释，不能修改）
    const context = buildExplanationContext(result, calc.weekKey);

    // 动态导入 SDK（仅在服务端）
    const ZAI = (await import('z-ai-web-dev-sdk')).default;
    const zai = await ZAI.create();

    const systemPrompt = `你是 ETF 投资策略的 AI 解释助手。你的职责是：

1. **只解释结构化结果**，绝对不能修改任何金额、标的、阈值或资金去向
2. 用清晰、专业的中文解释 V5 规则引擎的计算逻辑
3. 解释为什么某个 ETF 获得了特定的基础仓/增强仓/挂起/释放金额
4. 解释风控判定（硬否决、软风控、软停止）的原因
5. 解释技术执行模式（立即、分批、等待、仅基础仓）的含义
6. 解释资金守恒校验的结果

**严格约束**：
- 不得提出与结构化结果不同的金额建议
- 不得建议修改策略参数或阈值
- 不得预测涨跌或提供主观投资观点
- 如果用户问及修改金额，明确拒绝并说明"金额由规则引擎唯一确定，AI 无权修改"
- 回答应简洁专业，使用 Markdown 格式`;

    const userMessage = question
      ? `基于以下 V5 计算结果，回答用户问题：\n\n${question}\n\n--- 计算结果上下文 ---\n${context}`
      : `请解释以下 V5 计算结果的核心要点，包括：\n1. 本周资金调拨的整体策略\n2. 各 ETF 的分配逻辑和风控状态\n3. QDII 挂起或释放的原因\n4. 再平衡建议（如有）\n5. 资金守恒状态\n\n--- 计算结果上下文 ---\n${context}`;

    const completion = await zai.chat.completions.create({
      messages: [
        { role: 'assistant', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      thinking: { type: 'disabled' },
    });

    const explanation = completion.choices[0]?.message?.content ?? '';

    // 一致性校验：检查 AI 回复中是否包含与结构化结果矛盾的金额
    const consistencyCheck = checkConsistency(explanation, result);

    await db.auditLog.create({
      data: {
        action: 'ai_explain',
        entityType: 'calculation',
        entityId: calculationId,
        payloadJson: JSON.stringify({
          question: question || 'default_explanation',
          consistencyOk: consistencyCheck.ok,
          consistencyIssues: consistencyCheck.issues,
          responseLength: explanation.length,
        }),
      },
    });

    return NextResponse.json({
      ok: true,
      explanation,
      consistencyCheck,
      fallbackUsed: false,
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error('AI explain error:', error);

    // AI 故障时使用确定性模板
    const fallback = generateTemplateExplanation();
    return NextResponse.json({
      ok: true,
      explanation: fallback,
      consistencyCheck: { ok: true, issues: [] },
      fallbackUsed: true,
      error,
    });
  }
}

function buildExplanationContext(result: any, weekKey: string): string {
  const lines: string[] = [];
  lines.push(`## 计算概览 (${weekKey})`);
  lines.push(`- 策略版本: ${result.strategyVersion}`);
  lines.push(`- 权益配置基准(EAB): ${formatCurrency(result.eabCents)}`);
  lines.push(`- 总持仓: ${formatCurrency(result.totalHoldingsCents)}`);
  lines.push(`- 总现金: ${formatCurrency(result.totalCashCents)}`);
  lines.push(`- 总资产: ${formatCurrency(result.totalAssetsCents)}`);
  lines.push(`- 资金守恒: ${result.conservation.totalConservationOk ? '通过' : '失败'}`);
  lines.push('');

  lines.push('## 各 ETF 分配结果');
  for (const per of result.perEtf) {
    lines.push(`### ${per.etfName} (${per.etfCode})`);
    lines.push(`- 目标市值: ${formatCurrency(per.targetValueCents)} (占比 ${(per.targetRatio * 100).toFixed(1)}%)`);
    lines.push(`- 当前市值: ${formatCurrency(per.currentValueCents)}`);
    lines.push(`- 合成持仓: ${formatCurrency(per.syntheticValueCents)}`);
    lines.push(`- 缺口: ${formatCurrency(per.gapCents)}`);
    lines.push(`- 估值分位: ${per.valuationPct?.toFixed(1) ?? 'N/A'}%`);
    lines.push(`- 风控等级: ${per.riskLevel} (${per.riskReason})`);
    lines.push(`- 技术分类: ${per.technicalClass} (系数 ${per.technicalCoefficient})`);
    lines.push(`- 执行模式: ${per.executionMode}`);
    lines.push(`- 基础仓: ${formatCurrency(per.basicAmountCents)}`);
    lines.push(`- 增强仓: ${formatCurrency(per.enhancedAmountCents)}`);
    lines.push(`- 释放: ${formatCurrency(per.releaseAmountCents)}`);
    lines.push(`- 挂起: ${formatCurrency(per.suspendedCents)}`);
    lines.push(`- 合计买入: ${formatCurrency(per.totalBuyCents)}`);
    lines.push('');
  }

  if (result.rebalance && result.rebalance.length > 0) {
    lines.push('## 再平衡建议');
    for (const rb of result.rebalance) {
      lines.push(`- ${rb.etfName}: 卖出 ${formatCurrency(rb.sellAmountCents)} (${rb.reason})`);
    }
    lines.push('');
  }

  if (result.blockReasons && result.blockReasons.length > 0) {
    lines.push('## 发布门禁阻断');
    for (const r of result.blockReasons) {
      lines.push(`- ${r}`);
    }
  }

  return lines.join('\n');
}

function checkConsistency(explanation: string, result: any): { ok: boolean; issues: string[] } {
  const issues: string[] = [];

  // 检查 AI 是否提到了与结构化结果明显矛盾的金额
  // 简化检查：如果 AI 提到了"建议修改"、"应该调整"等措辞，标记为越权
  const forbiddenPhrases = [
    '建议修改金额', '应该调整', '建议调整为', '建议改为',
    '应当卖出更多', '应当买入更多', '应该增加', '应该减少',
    '建议提高', '建议降低', '应当改变',
  ];

  for (const phrase of forbiddenPhrases) {
    if (explanation.includes(phrase)) {
      issues.push(`AI 越权措辞: "${phrase}"`);
    }
  }

  return { ok: issues.length === 0, issues };
}

function generateTemplateExplanation(): string {
  return `## AI 解释服务暂时不可用

当前使用确定性模板解释：

### 本周资金调拨说明

1. **资金来源**：本周承诺注资按 40% 基础仓 / 60% 增强仓分桶
2. **风控规则**：
   - 硬否决（QDII 溢价 >3%）：禁止场内买入，资金进入挂起池
   - 软停止（估值分位 ≥95%）：基础仓与增强仓均为 0
   - 软风控（估值分位 ≥80%）：仅保留基础仓
3. **技术执行**：根据 MACD 日/周线分类决定立即、分批、等待或仅基础仓
4. **资金守恒**：所有现金账户期初 + 流入 - 流出 = 期末，总量守恒

> 注意：AI 服务恢复后将提供更详细的个性化解释。规则引擎金额为唯一权威，AI 无权修改。`;
}

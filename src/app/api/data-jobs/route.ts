import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { fetchCompleteMarketData, fetchKLine } from '@/lib/v5/market-data';
import { calculateTechnicalIndicators } from '@/lib/v5/technical';
import { getWeekKey } from '@/lib/v5/engine';

export const dynamic = 'force-dynamic';

// GET: 获取数据任务列表
export async function GET() {
  const jobs = await db.dataJob.findMany({
    orderBy: { createdAt: 'desc' },
    take: 20,
  });

  return NextResponse.json({
    jobs: jobs.map((j) => ({
      id: j.id,
      jobType: j.jobType,
      status: j.status,
      stepsTotal: j.stepsTotal,
      stepsDone: j.stepsDone,
      stepsFailed: j.stepsFailed,
      durationMs: j.durationMs,
      traceId: j.traceId,
      error: j.error,
      resultJson: j.resultJson ? JSON.parse(j.resultJson) : null,
      startedAt: j.startedAt,
      finishedAt: j.finishedAt,
      createdAt: j.createdAt,
    })),
  });
}

// POST: 运行数据刷新任务（真实数据）
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { jobType = 'quick_refresh' } = body as { jobType?: 'quick_refresh' | 'deep_refresh' };

    const etfs = await db.etf.findMany();
    const stepsTotal = jobType === 'quick_refresh' ? etfs.length : etfs.length * 2;

    // 创建任务
    const job = await db.dataJob.create({
      data: {
        jobType,
        status: 'running',
        stepsTotal,
        stepsDone: 0,
        stepsFailed: 0,
        startedAt: new Date(),
        traceId: `job_${Date.now().toString(36)}`,
      },
    });

    const traceId = job.traceId;

    // 异步执行任务（不阻塞响应）
    executeJob(job.id, jobType, etfs, traceId).catch((e) => {
      console.error('Job execution error:', e);
    });

    return NextResponse.json({
      ok: true,
      jobId: job.id,
      traceId,
      jobType,
      stepsTotal,
      message: '任务已启动，正在从东方财富/腾讯获取真实行情数据',
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// 异步执行任务（真实数据获取）
async function executeJob(jobId: string, jobType: string, etfs: any[], traceId: string) {
  let stepsDone = 0;
  let stepsFailed = 0;
  const results: any[] = [];
  const startTime = Date.now();

  try {
    for (const etf of etfs) {
      try {
        // Step 1: 刷新行情（真实数据）
        const marketData = await fetchCompleteMarketData(etf.code);
        if (!marketData) {
          throw new Error('无法获取行情数据');
        }

        await db.marketData.create({
          data: {
            etfCode: etf.code,
            priceCents: marketData.priceCents,
            prevCloseCents: marketData.prevCloseCents,
            changePct: marketData.changePct,
            peTtm: marketData.peTtm,
            pb: marketData.pb,
            dividendYield: marketData.dividendYield,
            premiumPct: marketData.premiumPct,
            navPremiumPct: marketData.navPremiumPct,
            valuationPct: marketData.valuationPct,
            valuationMethod: marketData.valuationMethod,
            qualityStatus: marketData.qualityStatus,
            qualityReason: marketData.qualityReason,
            source: marketData.source,
            asOf: new Date(marketData.asOf),
          },
        });

        stepsDone++;
        results.push({
          etfCode: etf.code,
          etfName: etf.name,
          step: 'market_data',
          status: 'success',
          detail: `price=${(marketData.priceCents / 100).toFixed(3)}, valPct=${marketData.valuationPct?.toFixed(1) ?? 'N/A'}%`,
        });

        await db.dataJob.update({
          where: { id: jobId },
          data: { stepsDone, resultJson: JSON.stringify(results) },
        });

        // Step 2: 深度刷新额外计算技术指标
        if (jobType === 'deep_refresh') {
          await calculateAndSaveTechnical(etf.code);
          stepsDone++;
          results.push({ etfCode: etf.code, etfName: etf.name, step: 'technical', status: 'success' });

          await db.dataJob.update({
            where: { id: jobId },
            data: { stepsDone, resultJson: JSON.stringify(results) },
          });
        }
      } catch (e) {
        stepsFailed++;
        const errorMsg = e instanceof Error ? e.message : String(e);
        results.push({ etfCode: etf.code, etfName: etf.name, step: 'unknown', status: 'failed', error: errorMsg });
        await db.dataJob.update({
          where: { id: jobId },
          data: { stepsFailed, resultJson: JSON.stringify(results) },
        });
      }
    }

    const finalStatus = stepsFailed === 0 ? 'succeeded' : stepsFailed < stepsDone ? 'partial' : 'failed';
    await db.dataJob.update({
      where: { id: jobId },
      data: {
        status: finalStatus,
        stepsDone,
        stepsFailed,
        finishedAt: new Date(),
        durationMs: Date.now() - startTime,
        resultJson: JSON.stringify(results),
      },
    });

    await db.auditLog.create({
      data: {
        action: 'data_job_complete',
        entityType: 'data_job',
        entityId: jobId,
        traceId,
        payloadJson: JSON.stringify({ jobType, status: finalStatus, stepsDone, stepsFailed, durationMs: Date.now() - startTime, source: 'eastmoney+tencent' }),
      },
    });
  } catch (e) {
    await db.dataJob.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        stepsDone,
        stepsFailed,
        finishedAt: new Date(),
        durationMs: Date.now() - startTime,
        error: e instanceof Error ? e.message : String(e),
      },
    });
  }
}

// 计算并保存技术指标（使用真实 K 线）
async function calculateAndSaveTechnical(etfCode: string) {
  const etf = await db.etf.findUnique({ where: { code: etfCode } });
  if (!etf) throw new Error(`ETF 不存在: ${etfCode}`);

  // 获取真实 K 线
  const kline = await fetchKLine(etfCode, 'daily', 250);
  if (kline.length < 60) throw new Error(`K线数据不足: ${kline.length} 条`);

  const closes = kline.map((k) => k.close);
  const dates = kline.map((k) => k.date);
  const currentPrice = closes[closes.length - 1];

  const indicators = calculateTechnicalIndicators(closes, dates, currentPrice);
  if (!indicators) throw new Error(`技术指标计算失败: ${etfCode}`);

  const weekKey = getWeekKey();
  const existing = await db.technicalState.findFirst({
    where: { etfCode, weekKey },
  });

  const data = {
    etfCode,
    weekKey,
    macdDaily: indicators.macdDaily.macd,
    macdSignalDaily: indicators.macdDaily.signal,
    macdHistDaily: indicators.macdDaily.histogram,
    macdWeekly: indicators.macdWeekly.macd,
    macdSignalWeekly: indicators.macdWeekly.signal,
    macdHistWeekly: indicators.macdWeekly.histogram,
    ma20w: indicators.ma20w,
    ma40w: indicators.ma40w,
    weeklyAtomic: indicators.weeklyAtomic,
    dailyAtomic: indicators.dailyAtomic,
    finalClassification: indicators.finalClassification,
    coefficient: indicators.coefficient,
    executionMode: indicators.executionMode,
    asOf: new Date(),
  };

  if (existing) {
    await db.technicalState.update({ where: { id: existing.id }, data });
  } else {
    await db.technicalState.create({ data });
  }
}

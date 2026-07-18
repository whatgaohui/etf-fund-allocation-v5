import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateMockKLine, calculateTechnicalIndicators } from '@/lib/v5/technical';
import { SEED_MARKET_DATA } from '@/lib/seed';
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

// POST: 运行数据刷新任务
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { jobType = 'quick_refresh' } = body as { jobType?: 'quick_refresh' | 'deep_refresh' };

    const etfs = await db.etf.findMany();
    const stepsTotal = jobType === 'quick_refresh' ? etfs.length : etfs.length * 2; // 深度刷新包含行情+技术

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
    const results: { etfCode: string; step: string; status: string; detail?: string }[] = [];
    let stepsDone = 0;
    let stepsFailed = 0;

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
      message: '任务已启动，请通过 GET 接口或刷新页面查看进度',
    });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}

// 异步执行任务
async function executeJob(jobId: string, jobType: string, etfs: any[], traceId: string) {
  let stepsDone = 0;
  let stepsFailed = 0;
  const results: any[] = [];
  const startTime = Date.now();

  try {
    for (const etf of etfs) {
      try {
        // Step 1: 刷新行情
        await refreshMarketData(etf.code);
        stepsDone++;
        results.push({ etfCode: etf.code, step: 'market_data', status: 'success' });

        await db.dataJob.update({
          where: { id: jobId },
          data: { stepsDone, resultJson: JSON.stringify(results) },
        });

        // 模拟网络延迟
        await sleep(100);

        // Step 2: 深度刷新额外计算技术指标
        if (jobType === 'deep_refresh') {
          await calculateAndSaveTechnical(etf.code);
          stepsDone++;
          results.push({ etfCode: etf.code, step: 'technical', status: 'success' });

          await db.dataJob.update({
            where: { id: jobId },
            data: { stepsDone, resultJson: JSON.stringify(results) },
          });
          await sleep(150);
        }
      } catch (e) {
        stepsFailed++;
        const errorMsg = e instanceof Error ? e.message : String(e);
        results.push({ etfCode: etf.code, step: 'unknown', status: 'failed', error: errorMsg });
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
        payloadJson: JSON.stringify({ jobType, status: finalStatus, stepsDone, stepsFailed, durationMs: Date.now() - startTime }),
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

async function refreshMarketData(etfCode: string) {
  // 获取现有行情作为基础，模拟小幅波动
  const existing = await db.marketData.findFirst({
    where: { etfCode },
    orderBy: { asOf: 'desc' },
  });

  if (!existing) {
    // 使用 seed 数据
    const seed = SEED_MARKET_DATA.find((s) => s.etfCode === etfCode);
    if (!seed) throw new Error(`无 seed 数据: ${etfCode}`);
    await db.marketData.create({
      data: {
        etfCode,
        priceCents: seed.priceCents,
        prevCloseCents: seed.priceCents,
        changePct: 0,
        peTtm: seed.peTtm,
        pb: seed.pb,
        dividendYield: seed.dividendYield,
        premiumPct: seed.premiumPct,
        navPremiumPct: seed.navPremiumPct,
        valuationPct: seed.valuationPct,
        valuationMethod: seed.valuationMethod,
        qualityStatus: 'valid',
        source: 'simulated_refresh',
        asOf: new Date(),
      },
    });
    return;
  }

  // 模拟价格波动 (-1% ~ +1%)
  const volatility = (Math.random() - 0.5) * 0.02;
  const newPrice = Math.round(existing.priceCents * (1 + volatility));
  const changePct = ((newPrice - existing.prevCloseCents) / existing.prevCloseCents) * 100;

  // 估值分位小幅波动
  const valPctChange = (Math.random() - 0.5) * 2;
  const newValuationPct = existing.valuationPct !== null
    ? Math.max(0, Math.min(100, existing.valuationPct + valPctChange))
    : null;

  // 溢价率小幅波动（QDII）
  const premiumChange = existing.premiumPct !== null ? (Math.random() - 0.5) * 0.3 : null;

  await db.marketData.create({
    data: {
      etfCode,
      priceCents: newPrice,
      prevCloseCents: existing.priceCents,
      changePct,
      peTtm: existing.peTtm,
      pb: existing.pb,
      dividendYield: existing.dividendYield,
      premiumPct: premiumChange !== null ? Math.max(0, (existing.premiumPct ?? 0) + premiumChange) : existing.premiumPct,
      navPremiumPct: premiumChange !== null ? Math.max(0, (existing.premiumPct ?? 0) + premiumChange) : existing.navPremiumPct,
      valuationPct: newValuationPct,
      valuationMethod: existing.valuationMethod,
      qualityStatus: 'valid',
      source: 'simulated_refresh',
      asOf: new Date(),
    },
  });
}

async function calculateAndSaveTechnical(etfCode: string) {
  const etf = await db.etf.findUnique({ where: { code: etfCode } });
  if (!etf) throw new Error(`ETF 不存在: ${etfCode}`);

  const latestMd = await db.marketData.findFirst({
    where: { etfCode },
    orderBy: { asOf: 'desc' },
  });
  if (!latestMd) throw new Error(`无行情数据: ${etfCode}`);

  const currentPrice = latestMd.priceCents / 100;
  const kline = generateMockKLine(etfCode, currentPrice, 120);
  const closes = kline.map((k) => k.close);
  const dates = kline.map((k) => k.date);

  const indicators = calculateTechnicalIndicators(closes, dates, currentPrice);
  if (!indicators) throw new Error(`K线数据不足: ${etfCode}`);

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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

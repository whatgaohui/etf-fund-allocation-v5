'use client';

import { useEffect, useState, useCallback } from 'react';

export interface DashboardData {
  strategy: {
    id: string;
    version: string;
    status: string;
    effectiveAt: string | null;
    parameters: unknown;
  } | null;
  etfs: EtfView[];
  cashAccounts: CashAccountView[];
  releasePlans: ReleasePlanView[];
  latestCalculation: LatestCalculation | null;
  dataJobs: DataJobView[];
  auditLogs: AuditLogView[];
}

export interface EtfView {
  code: string;
  name: string;
  category: string;
  isQdii: boolean;
  underlyingIndex?: string;
  lotSize: number;
  targetRatio: number;
  valuationMethod: string;
  holding: {
    shares: number;
    costPriceCents: number;
    marketValueCents: number;
    source: string;
    confirmedAt: string | null;
  } | null;
  market: {
    priceCents: number;
    prevCloseCents: number;
    changePct: number;
    peTtm?: number | null;
    pb?: number | null;
    dividendYield?: number | null;
    premiumPct?: number | null;
    navPremiumPct?: number | null;
    valuationPct?: number | null;
    asOf: string;
    qualityStatus: string;
    qualityReason?: string | null;
    source: string;
  } | null;
  technical: {
    finalClassification: string | null;
    coefficient: number;
    executionMode: string | null;
    weeklyAtomic: string | null;
    dailyAtomic: string | null;
    weekKey: string;
  } | null;
}

export interface CashAccountView {
  id: string;
  accountType: string;
  accountName: string;
  assignedAsset?: string | null;
  openingBalance: number;
  currentBalance: number;
  status: string;
  description?: string | null;
}

export interface ReleasePlanView {
  id: string;
  planType: string;
  accountType: string;
  accountName: string;
  assignedAsset?: string | null;
  state: string;
  weeksTotal: number;
  weeksRemaining: number;
  balanceCents: number;
  weeklyPlannedCents: number;
  consecutiveSuspendWeeks: number;
}

export interface LatestCalculation {
  id: string;
  weekKey: string;
  status: string;
  conservationOk: boolean | null;
  blockReasons: string[];
  traceId: string;
  createdAt: string;
  result: V5Result | null;
  orders: OrderView[];
}

export interface V5Result {
  weekKey: string;
  strategyVersion: string;
  frozenAt: string;
  eabCents: number;
  totalHoldingsCents: number;
  totalCashCents: number;
  totalAssetsCents: number;
  perEtf: PerEtfResult[];
  orders: OrderResult[];
  cashAccounts: CashAccountStateResult[];
  ledgerEntries: LedgerEntryResult[];
  conservation: ConservationResult;
  blockReasons: string[];
  audit: CalculationAudit;
  rebalance?: RebalanceResult[];
}

export interface PerEtfResult {
  etfCode: string;
  etfName: string;
  category: string;
  targetRatio: number;
  targetValueCents: number;
  currentValueCents: number;
  syntheticValueCents: number;
  gapCents: number;
  valuationPct?: number;
  valuationMethod?: string;
  riskLevel: string;
  riskReason?: string;
  technicalClass: string;
  technicalCoefficient: number;
  executionMode: string;
  basicAmountCents: number;
  enhancedAmountCents: number;
  releaseAmountCents: number;
  totalBuyCents: number;
  plannedShares: number;
  suspendedCents: number;
  qualityStatus: string;
}

export interface OrderResult {
  etfCode: string;
  etfName: string;
  side: string;
  bucket: string;
  plannedAmountCents: number;
  plannedShares: number;
  plannedPriceCents: number;
  mode: string;
}

export interface CashAccountStateResult {
  accountType: string;
  accountName: string;
  assignedAsset?: string;
  openingBalance: number;
  currentBalance: number;
}

export interface LedgerEntryResult {
  debitAccountType: string;
  creditAccountType: string;
  amount: number;
  sourceEvent: string;
  referenceId?: string;
  memo?: string;
}

export interface ConservationResult {
  totalConservationOk: boolean;
  perAccountOk: boolean;
  accountChecks: {
    accountType: string;
    opening: number;
    inflow: number;
    outflow: number;
    closing: number;
    ok: boolean;
  }[];
  totalInflow: number;
  totalOutflow: number;
  totalSources: number;
  totalDestinations: number;
}

export interface CalculationAudit {
  strategyVersion: string;
  inputHashes: { holdings: string; cash: string; market: string };
  steps: AuditStep[];
  traceId: string;
}

export interface AuditStep {
  name: string;
  description: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  durationMs: number;
}

export interface RebalanceResult {
  etfCode: string;
  etfName: string;
  sellAmountCents: number;
  reason: string;
  tier: string;
}

export interface OrderView {
  id: string;
  calculationId: string;
  etfCode: string;
  etfName: string;
  side: string;
  plannedAmount: number;
  plannedShares: number;
  plannedPrice: number;
  bucket: string;
  mode: string;
  status: string;
  rejectReason?: string | null;
  plannedDate: string | null;
  expiresAt: string | null;
  createdAt: string;
  fills: FillView[];
}

export interface FillView {
  id: string;
  price: number;
  shares: number;
  amount: number;
  fee: number;
  status: string;
  executedAt: string;
}

export interface DataJobView {
  id: string;
  jobType: string;
  status: string;
  stepsTotal: number;
  stepsDone: number;
  stepsFailed: number;
  durationMs: number | null;
  traceId: string;
  error?: string | null;
  createdAt: string;
}

export interface AuditLogView {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  traceId?: string | null;
  actor: string;
  createdAt: string;
}

export function useDashboardData() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    // Use a microtask to avoid synchronous setState in effect body
    Promise.resolve().then(() => {
      if (!cancelled) setLoading(true);
    });
    fetch('/api/dashboard', { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled && e.name !== 'AbortError') setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [refreshKey]);

  return { data, loading, error, refresh, refreshKey };
}

export async function runCalculation(weeklyContributionCents?: number) {
  const res = await fetch('/api/calculations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ weeklyContributionCents }),
  });
  return res.json();
}

export async function confirmAllOrders(calculationId: string) {
  const res = await fetch('/api/execution-orders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'confirm_all', calculationId }),
  });
  return res.json();
}

export async function rejectOrder(orderId: string, reason: string) {
  const res = await fetch('/api/execution-orders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reject', orderId, reason }),
  });
  return res.json();
}

export async function fillOrder(params: {
  orderId: string;
  price: number;
  shares: number;
  amount: number;
  fee?: number;
  status?: string;
  memo?: string;
}) {
  const res = await fetch('/api/execution-fills', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function updateHolding(params: {
  etfCode: string;
  shares: number;
  costPriceCents: number;
  marketValueCents?: number;
  source?: string;
}) {
  const res = await fetch('/api/holdings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function deleteHolding(id: string) {
  const res = await fetch(`/api/holdings?id=${id}`, { method: 'DELETE' });
  return res.json();
}

export async function updateMarketData(params: {
  etfCode: string;
  priceCents: number;
  prevCloseCents?: number;
  changePct?: number;
  peTtm?: number;
  pb?: number;
  dividendYield?: number;
  premiumPct?: number;
  navPremiumPct?: number;
  valuationPct?: number;
  valuationMethod?: string;
  qualityStatus?: string;
  qualityReason?: string;
  source?: string;
}) {
  const res = await fetch('/api/market-data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function explainCalculation(calculationId: string, question?: string) {
  const res = await fetch('/api/ai-explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ calculationId, question }),
  });
  return res.json();
}

export async function runReplay(sourceCalculationId: string, strategyVersionId?: string, customParameters?: any) {
  const res = await fetch('/api/replays', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sourceCalculationId, strategyVersionId, customParameters }),
  });
  return res.json();
}

export async function getWeeklyReview(calculationId?: string) {
  const url = calculationId ? `/api/weekly-review?calculationId=${calculationId}` : '/api/weekly-review';
  const res = await fetch(url);
  return res.json();
}

export async function getCalculationHistory() {
  const res = await fetch('/api/calculations');
  return res.json();
}

export async function getReplays() {
  const res = await fetch('/api/replays');
  return res.json();
}

export async function calculateTechnicals(etfCode?: string) {
  const res = await fetch('/api/technical/calc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ etfCode, useMockData: true }),
  });
  return res.json();
}

export async function getKline(etfCode: string, period: 'daily' | 'weekly' = 'daily') {
  const res = await fetch(`/api/kline?etfCode=${etfCode}&period=${period}`);
  return res.json();
}

export async function runDataJob(jobType: 'quick_refresh' | 'deep_refresh') {
  const res = await fetch('/api/data-jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobType }),
  });
  return res.json();
}

export async function getDataJobs() {
  const res = await fetch('/api/data-jobs');
  return res.json();
}

export async function updateReleasePlan(id: string, action: 'pause' | 'resume' | 'reset', reason?: string) {
  const res = await fetch(`/api/release-plans/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, reason }),
  });
  return res.json();
}

export async function getManualOverrides() {
  const res = await fetch('/api/manual-overrides');
  return res.json();
}

export async function createManualOverride(params: {
  rule: string;
  target?: string;
  beforeValue: any;
  afterValue: any;
  reason: string;
  expiresAt?: string;
}) {
  const res = await fetch('/api/manual-overrides', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function deleteManualOverride(id: string) {
  const res = await fetch(`/api/manual-overrides?id=${id}`, { method: 'DELETE' });
  return res.json();
}

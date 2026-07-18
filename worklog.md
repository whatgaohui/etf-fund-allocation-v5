# 项目工作日志 — ETF 资金调拨辅助系统 V5.0

## 项目当前状态描述/判断

**阶段**: Sprint 3 迭代完成 — 技术指标实时计算、数据刷新任务化、释放计划状态机、人工覆盖管理已实现

**总体状态**: 系统功能完整度进一步提升，已覆盖 PRD 中 Sprint 2-3 的核心需求：
- 策略版本管理（V5.0 已激活）
- V5 规则引擎（目标缺口、基础/增强分桶、估值风控、QDII 硬否决、再平衡）
- 现金账本与守恒校验（总量 + 逐账户，已通过）
- 执行单状态机（draft → ready_for_review → confirmed → executed → reconciled）
- 成交回填（幂等保护、部分成交、手续费、release bucket 正确扣减、释放计划自动迁移）
- 持仓手工录入/编辑
- AI 结构化解释（LLM Skill，一致性校验，模板回退）
- 历史回放（差异对比，不污染真实账本）
- 周度复盘（计划 vs 实际差异、纪律执行率、审计追踪）
- 计算历史与回放可视化
- **技术指标实时计算**（MACD 12/26/9、MA20周、MA40周、原子状态分类器、确定性 Mock K线）
- **数据刷新后台任务化**（快速/深度刷新、进度追踪、分项结果、失败统计）
- **释放计划完整状态机**（idle → releasing → paused → completed，支持暂停/恢复/重置 UI）
- **人工覆盖管理**（CRUD API，不可覆盖规则校验，审计追踪）
- 三大工作区（总览/趋势/设置）完整 UI
- 审计日志与 trace ID 追踪

**技术栈**: Next.js 16 + TypeScript + Tailwind CSS 4 + shadcn/ui + Prisma (SQLite) + z-ai-web-dev-sdk (LLM)

---

## 当前目标/已完成的修改/验证结果

### 已完成（Iteration 3 — 本次迭代）

#### 1. 技术指标计算模块 (`src/lib/v5/technical.ts`)
- [x] **EMA 计算**: 指数移动平均（用于 MACD 快慢线）
- [x] **MACD 计算**: 标准 MACD(12, 26, 9) — DIF、DEA、柱状图
- [x] **SMA 计算**: 简单移动平均（用于 MA20周、MA40周）
- [x] **周线聚合**: 将日线 OHLC 聚合为周线（ISO 周一为起始）
- [x] **周线原子状态分类**: gold_cross / dead_cross / above_ma / below_ma / none
- [x] **日线原子状态分类**: confirm_up / confirm_down / divergence / none
- [x] **最终互斥分类**: strong / conflict / very_weak / improving / weak / neutral / unavailable
- [x] **技术系数映射**: strong=1.5, improving=1.2, neutral=1.0, weak=0.8, very_weak=0.5
- [x] **执行模式映射**: strong→staged, conflict→wait_pullback, very_weak/weak→base_only
- [x] **确定性 Mock K 线生成**: 基于 ETF code 作为种子的伪随机价格序列，确保可复现

#### 2. 技术指标计算 API (`src/app/api/technical/calc/route.ts`)
- [x] **POST**: 计算并保存所有 ETF（或指定 ETF）的技术指标
- [x] **GET**: 获取技术状态列表
- [x] 自动生成 Mock K 线（120 天）用于计算
- [x] 保存到 TechnicalState 表（支持 upsert）

#### 3. K 线数据 API (`src/app/api/kline/route.ts`)
- [x] **GET**: 获取 K 线数据（日线/周线可选）
- [x] 返回 OHLCV + MACD + MA20 + MA40 完整指标序列
- [x] 180 天日线数据，确定性生成

#### 4. 数据刷新任务系统 (`src/app/api/data-jobs/route.ts`)
- [x] **POST**: 启动快速刷新或深度刷新任务
- [x] **GET**: 查询任务列表及状态
- [x] **后台异步执行**: 不阻塞 HTTP 响应
- [x] **进度追踪**: stepsTotal / stepsDone / stepsFailed 实时更新
- [x] **分项结果**: 每个 ETF 的刷新结果（成功/失败+错误信息）
- [x] **快速刷新**: 仅刷新行情数据（6 步）
- [x] **深度刷新**: 行情 + 技术指标计算（12 步）
- [x] **模拟价格波动**: 基于现有行情生成小幅波动（±1%）
- [x] **审计日志**: 记录任务完成状态

#### 5. 释放计划状态机管理 (`src/app/api/release-plans/[id]/route.ts`)
- [x] **PATCH**: 支持暂停 (pause) / 恢复 (resume) / 重置 (reset) 操作
- [x] **状态机校验**: 合法迁移表校验，拒绝非法跳转
  - idle → releasing
  - releasing → paused / completed
  - paused → releasing / completed
  - completed → idle (重置)
- [x] **审计日志**: 记录状态迁移前后和原因

#### 6. 人工覆盖管理 API (`src/app/api/manual-overrides/route.ts`)
- [x] **GET**: 获取人工覆盖列表
- [x] **POST**: 创建人工覆盖
  - 不可覆盖规则校验（hard_veto / blacklist / suspended / data_conflict_critical）
  - 关联当前策略版本
  - 支持过期时间
- [x] **DELETE**: 撤销人工覆盖
- [x] **审计日志**: 记录创建和撤销

#### 7. 前端 UI 新增组件
- [x] **`data-job-panel.tsx`**: 数据刷新任务面板
  - 快速/深度刷新按钮
  - 任务列表（类型、状态、进度条、耗时、时间）
  - 自动刷新运行中任务（2 秒轮询）
  - 任务详情对话框（步骤统计、错误信息、分项结果列表）
- [x] **`release-plan-management.tsx`**: 释放计划管理面板
  - 完整状态机展示（idle/releasing/paused/completed）
  - 进度条（已完成周数/总周数）
  - 每周计划金额、剩余周数、连续挂起周数
  - 暂停/恢复/重置操作按钮 + 确认对话框
  - 连续挂起 4 周警告提示 + 12 周人工复核 tooltip

#### 8. Overview Tab 集成增强
- [x] 替换简单释放计划卡片为完整 ReleasePlanManagement 组件
- [x] 新增 DataJobPanel 面板（在 AI 解释之前）

### 验证结果
- [x] ESLint: 0 errors, 0 warnings
- [x] Dev server: 启动正常
- [x] Dashboard API: 200 OK
- [x] Calculation API: 200 OK，守恒通过，生成 4 个订单
- [x] **Technical Calc API: 200 OK，6 个 ETF 技术指标计算完成**
- [x] **K-line API: 200 OK，129 个 K 线点，MACD/MA 指标正确**
- [x] **Data Job API: 200 OK，任务启动→执行→成功完成（6/6 步）**
- [x] **Manual Overrides API: 200 OK**
- [x] **Release Plan API: 状态机迁移校验正常**
- [x] 控制台无错误

### API 测试结果
```
Dashboard:         200 OK
Calculation:       200 OK | Conservation: True | 4 orders
Technical Calc:    200 OK | 6 ETFs calculated
K-line:            200 OK | 129 candles | MACD/MA correct
Data Job:          200 OK | Job succeeded 6/6 steps
Manual Overrides:  200 OK
```

---

## 未解决问题或风险，建议下一阶段优先事项

### 已知限制
1. **行情数据为模拟波动**: 数据刷新基于现有 seed 数据生成小幅随机波动，未接入真实 akshare/eastmoney
2. **K 线为确定性 Mock**: 技术指标基于确定性伪随机 K 线计算，非真实历史数据
3. **无 OCR 持仓录入**: 持仓支持手工编辑但无截图 OCR
4. **回放使用当前数据**: 回放时使用当前持仓/行情而非冻结快照
5. **AI 解释无流式输出**: 当前为一次性返回
6. **人工覆盖无前端 UI**: API 已实现但设置页未集成管理界面
7. **策略版本创建 UI 缺失**: 当前仅 V5.0 只读

### 下一阶段优先事项（Sprint 4-5）

**P0 — 真实数据接入**
- [ ] 接入 akshare/eastmoney 真实行情 API（替换模拟波动）
- [ ] 接入真实历史 K 线数据（替换 Mock K 线）
- [ ] 冻结快照完整实现（CalculationSnapshot 持久化输入哈希）

**P0 — UI 完善**
- [ ] 人工覆盖管理界面集成到设置页
- [ ] 策略版本创建/激活 UI
- [ ] 行情数据手工编辑界面（趋势页）
- [ ] 移动端适配优化

**P1 — 高级功能**
- [ ] 月度/季度/年度复盘看板
- [ ] 策略参数敏感性分析沙盒
- [ ] 通知与待办系统
- [ ] AI 解释流式输出
- [ ] 零注资周释放上限计算

**P2 — 未来规划**
- [ ] OCR 持仓截图识别（VLM Skill）
- [ ] 券商只读持仓同步评估
- [ ] 场外替代产品人工方案管理
- [ ] 自动下单（另立项目）

---

## 文件结构

```
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── api/
│       ├── dashboard/route.ts
│       ├── calculations/route.ts
│       ├── strategy-versions/route.ts
│       ├── etfs/route.ts
│       ├── holdings/route.ts
│       ├── market-data/route.ts
│       ├── cash/accounts/route.ts
│       ├── release-plans/route.ts
│       ├── release-plans/[id]/route.ts   # [NEW] 状态机迁移
│       ├── execution-orders/route.ts
│       ├── execution-fills/route.ts
│       ├── ai-explain/route.ts
│       ├── replays/route.ts
│       ├── weekly-review/route.ts
│       ├── technical/calc/route.ts        # [NEW] 技术指标计算
│       ├── kline/route.ts                 # [NEW] K线数据
│       ├── data-jobs/route.ts             # [NEW] 数据刷新任务
│       ├── manual-overrides/route.ts      # [NEW] 人工覆盖 CRUD
│       └── seed/route.ts
├── components/
│   ├── etf/
│   │   ├── overview-tab.tsx
│   │   ├── trends-tab.tsx
│   │   ├── settings-tab.tsx
│   │   ├── badges.tsx
│   │   ├── holding-edit-dialog.tsx
│   │   ├── ai-explain-panel.tsx
│   │   ├── weekly-review-panel.tsx
│   │   ├── calc-history-panel.tsx
│   │   ├── release-plan-management.tsx   # [NEW] 释放计划管理
│   │   └── data-job-panel.tsx            # [NEW] 数据刷新任务面板
│   └── theme/
├── hooks/
│   └── use-dashboard.ts                  # 新增 8 个 API 函数
└── lib/
    ├── v5/
    │   ├── types.ts
    │   ├── constants.ts
    │   ├── engine.ts
    │   └── technical.ts                  # [NEW] 技术指标计算模块
    ├── seed.ts
    ├── format.ts
    └── db.ts
```

---

## 迭代历史

### Iteration 1 (Sprint 0+1)
- 基础架构搭建：Prisma schema、V5 引擎、API 路由、三大工作区 UI
- 核心闭环打通：计算 → 确认 → 成交回填 → 守恒校验

### Iteration 2 (Sprint 2)
- 成交回填逻辑修复（release bucket、释放计划迁移）
- 持仓手工录入/编辑
- AI 结构化解释（LLM Skill + 一致性校验）
- 历史回放（差异对比、不污染账本）
- 周度复盘（计划 vs 实际、纪律执行率）
- 计算历史可视化

### Iteration 3 (Sprint 3 — 本次)
- 技术指标实时计算模块（MACD/MA/原子状态分类器/确定性 Mock K线）
- 技术指标计算 API + K 线数据 API
- 数据刷新后台任务化（快速/深度刷新、进度追踪、分项结果）
- 释放计划完整状态机（暂停/恢复/重置 API + UI）
- 人工覆盖管理 API（CRUD + 不可覆盖规则校验）
- 数据刷新任务面板 UI
- 释放计划管理面板 UI

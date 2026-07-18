# 项目工作日志 — ETF 资金调拨辅助系统 V5.0

## 项目当前状态描述/判断

**阶段**: Sprint 0 + Sprint 1 基础完成，已实现 V5 策略内核与核心闭环展示

**总体状态**: 系统已可运行，核心功能闭环已打通。包括：
- 策略版本管理（V5.0 已激活）
- V5 规则引擎（目标缺口、基础/增强分桶、估值风控、QDII 硬否决、再平衡）
- 现金账本与守恒校验（总量 + 逐账户，已通过）
- 执行单状态机（draft → ready_for_review → confirmed → executed）
- 成交回填（幂等保护、部分成交、手续费）
- 三大工作区（总览/趋势/设置）完整 UI
- 审计日志与 trace ID 追踪

**技术栈**: Next.js 16 + TypeScript + Tailwind CSS 4 + shadcn/ui + Prisma (SQLite)

---

## 当前目标/已完成的修改/验证结果

### 已完成（Iteration 1）

#### 数据层
- [x] Prisma schema 完整定义 13 个模型：StrategyVersion, CalculationSnapshot, Calculation, CashAccount, CashLedgerEntry, ReleasePlan, ExecutionOrder, ExecutionFill, ManualOverride, ReplayRun, Etf, Holding, MarketData, TechnicalState, DataJob, AuditLog
- [x] 种子数据：6 只核心 ETF（沪深300/中证500/红利/科创50/纳指100/标普500）、V5.0 策略参数、持仓快照、行情数据、技术状态、现金账户、释放计划
- [x] 金额统一使用整数分（cents），避免浮点误差

#### V5 规则引擎 (`src/lib/v5/engine.ts`)
- [x] 数据门禁评估（global_block / per_asset_block / disable_enhanced / technical_fallback）
- [x] EAB 计算（权益配置基准 = 持仓 + 注资 + QDII挂起 + 再平衡备用金）
- [x] 合成持仓计算（含 QDII 挂起资金战略归属）
- [x] 目标缺口计算
- [x] 估值风控判定（PE正向/PB保守/红利反向/QDII底层/A500代理）
- [x] 风险分级（none / soft_control / soft_stop / hard_veto）
- [x] 基础仓/增强仓 40%/60% 分桶
- [x] 技术系数调整增强仓
- [x] 单标的上限 70%
- [x] 按手数取整与尾差处理
- [x] QDII 高溢价硬否决（>3%）+ 挂起池
- [x] 释放计划计算（planned_release / actual_release 公式）
- [x] 再平衡计算（A股宽基/红利/QDII 分档卖出）
- [x] 现金账本成对借贷记账
- [x] 总量 + 逐账户守恒校验
- [x] 发布门禁检查（目标比例/守恒/硬否决穿透/超额）
- [x] 完整审计步骤输出（trace ID + 中间值）

#### API 路由
- [x] `GET /api/dashboard` — 聚合所有数据（自动播种）
- [x] `POST /api/calculations` — 运行 V5 计算
- [x] `GET /api/calculations` — 计算历史
- [x] `GET /api/strategy-versions` — 策略版本列表
- [x] `GET /api/etfs` — ETF 配置
- [x] `GET /api/cash/accounts` — 现金账户与流水
- [x] `GET /api/release-plans` — 释放计划
- [x] `GET/PATCH /api/execution-orders` — 执行单管理（确认/拒绝/批量确认）
- [x] `POST /api/execution-fills` — 成交回填（幂等保护、账本流水、持仓更新）
- [x] `GET/POST /api/seed` — 手动播种

#### 前端 UI
- [x] **总览页** (8 个区域):
  1. 本周任务状态栏（6 步闭环进度：持仓确认→数据门禁→建议生成→用户确认→成交回填→资金守恒）
  2. 资产总览卡片（持仓市值/现金总额/总资产/资金守恒）
  3. 持仓与资金输入表（6 只 ETF 持仓详情 + 目标/实际占比对比）
  4. 数据门禁摘要（估值分位/溢价/质量状态）
  5. 风控与再平衡面板（风险等级 + 再平衡卖出建议）
  6. 本周资金调拨执行单（完整分桶表格 + 汇总）
  7. 现金子账户流水（逐账户守恒检查）+ 释放计划进度
  8. 执行确认与成交回填（订单表 + 确认/拒绝/回填对话框）
  9. 审计日志入口
- [x] **趋势页**: ETF 选择器、估值仪表盘、K线图（recharts 蜡烛图）、MACD 直方图、技术状态分类流程图、QDII 溢价/红利专项指标、数据血缘、本周规则命中
- [x] **设置页**: 策略版本管理、周预算配置、现金账户与释放计划、规则参数（受控编辑）、数据源与刷新任务、通知开关、后台运维（审计日志/导出/清缓存）
- [x] 主题切换（light/dark）、响应式布局、粘性页脚

### 验证结果
- [x] ESLint: 0 errors, 0 warnings
- [x] Dev server: 启动正常，无运行时错误
- [x] Dashboard API: 200 OK，自动播种成功
- [x] Calculation API: 200 OK，守恒校验通过，生成 4 个买入订单
- [x] 浏览器验证 (agent-browser): 三页签均可切换，执行单表格渲染正确，守恒状态显示"通过"
- [x] 控制台无错误

### 计算结果示例（5000 元周注资）
- EAB: ¥361,915.00
- 总持仓: ¥352,415.00 | 总现金: ¥17,700.00
- 守恒: ✓ 总量通过 ✓ 逐账户通过
- 订单: 沪深300 (基础435+增强870), 红利 (基础298+增强596)
- 纳指100: 硬否决（溢价4.32%>3%），无场内买入
- 再平衡: 纳指100 超配56.2%+溢价4.32%，建议卖出 ¥6,103

---

## 未解决问题或风险，建议下一阶段优先事项

### 已知限制
1. **行情数据为模拟**: 当前使用 seed 数据，未接入真实数据源（akshare/eastmoney）
2. **技术指标为静态**: MACD/MA 未实时计算，需接入历史 K 线数据
3. **无 OCR 持仓录入**: 持仓仅支持手工 seed，未实现截图 OCR
4. **无历史回放**: ReplayRun 模型已定义但未实现回放 API
5. **无 AI 解释**: LLM 解释功能未接入
6. **释放计划未持久化状态迁移**: 计算时读取但未写回更新后的余额和剩余周数

### 下一阶段优先事项（Sprint 2-3）

**P0 — 资金账本闭环**
- [ ] 成交回填后自动更新现金账户余额到数据库（当前仅更新持仓）
- [ ] 释放计划状态机迁移持久化（releasing → completed）
- [ ] QDII 挂起池余额在成交后扣减
- [ ] 再平衡卖出款写入 rebalance_equity_reserve

**P0 — 审计与回放**
- [ ] 实现历史计算重放 API（使用冻结快照重新计算）
- [ ] 策略版本对比（新旧版本并行计算差异）
- [ ] 周度复盘看板（计划 vs 实际差异）

**P1 — 数据接入**
- [ ] 接入 akshare/eastmoney 真实行情
- [ ] 实现 MACD/MA 技术指标实时计算
- [ ] 数据刷新后台任务化（DataJob 完整流程）

**P1 — 交互增强**
- [ ] 持仓手工录入/编辑界面
- [ ] 周注资动态调整
- [ ] 人工覆盖管理界面
- [ ] 移动端适配优化

**P2 — 高级功能**
- [ ] AI 结构化解释（LLM Skill）
- [ ] OCR 持仓截图识别
- [ ] 月/季/年复盘看板
- [ ] 策略参数敏感性分析

---

## 文件结构

```
src/
├── app/
│   ├── layout.tsx              # 根布局（主题 + Toaster）
│   ├── page.tsx                # 主页面（三页签）
│   └── api/
│       ├── dashboard/route.ts  # 聚合数据 API
│       ├── calculations/route.ts
│       ├── strategy-versions/route.ts
│       ├── etfs/route.ts
│       ├── cash/accounts/route.ts
│       ├── release-plans/route.ts
│       ├── execution-orders/route.ts
│       ├── execution-fills/route.ts
│       └── seed/route.ts
├── components/
│   ├── etf/
│   │   ├── overview-tab.tsx    # 总览页
│   │   ├── trends-tab.tsx      # 趋势页
│   │   ├── settings-tab.tsx    # 设置页
│   │   └── badges.tsx          # 状态徽章
│   └── theme/
│       ├── theme-provider.tsx
│       └── theme-toggle.tsx
├── hooks/
│   └── use-dashboard.ts        # 数据获取 + API 调用
└── lib/
    ├── v5/
    │   ├── types.ts            # V5 类型定义
    │   ├── constants.ts        # 策略参数 + ETF 配置
    │   └── engine.ts           # V5 规则引擎
    ├── seed.ts                 # 种子数据
    ├── format.ts               # 格式化工具
    └── db.ts                   # Prisma 客户端
```

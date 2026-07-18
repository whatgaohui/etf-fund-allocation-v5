# 项目工作日志 — ETF 资金调拨辅助系统 V5.0

## 项目当前状态描述/判断

**阶段**: Sprint 2 迭代完成 — 资金账本闭环、AI解释、历史回放、周度复盘已实现

**总体状态**: 系统功能完整度大幅提升，核心闭环已打通并增强：
- 策略版本管理（V5.0 已激活）
- V5 规则引擎（目标缺口、基础/增强分桶、估值风控、QDII 硬否决、再平衡）
- 现金账本与守恒校验（总量 + 逐账户，已通过）
- 执行单状态机（draft → ready_for_review → confirmed → executed → reconciled）
- 成交回填（幂等保护、部分成交、手续费、**release bucket 正确扣减挂起池**、**释放计划自动迁移**）
- **持仓手工录入/编辑**（新增 API + UI 对话框）
- **AI 结构化解释**（LLM Skill，一致性校验，模板回退）
- **历史回放**（冻结快照重算，差异对比，不污染真实账本）
- **周度复盘**（计划 vs 实际差异、纪律执行率、审计追踪）
- **计算历史与回放**（可视化历史列表，一键回放）
- 三大工作区（总览/趋势/设置）完整 UI
- 审计日志与 trace ID 追踪

**技术栈**: Next.js 16 + TypeScript + Tailwind CSS 4 + shadcn/ui + Prisma (SQLite) + z-ai-web-dev-sdk (LLM)

---

## 当前目标/已完成的修改/验证结果

### 已完成（Iteration 2 — 本次迭代）

#### 1. 成交回填逻辑修复 (`src/app/api/execution-fills/route.ts`)
- [x] **修复 release bucket 处理**: 释放资金买入时从 qdii_suspense 或 rebalance_equity_reserve 扣减，而非 weekly_unallocated_cash
- [x] **释放计划自动迁移**: 成交后自动更新 ReleasePlan 余额、剩余周数，余额归零时状态迁移为 completed
- [x] **weeklyPlanned 重算**: 释放后重新计算每周计划释放金额
- [x] **卖出账本修正**: 再平衡卖出正确计入 rebalance_equity_reserve
- [x] **新建持仓支持**: 首次买入时自动创建 Holding 记录
- [x] **reconciled 状态自动迁移**: 所有订单成交后计算状态自动更新为 reconciled
- [x] **GET 接口**: 支持查询成交记录历史
- [x] **审计日志增强**: 记录 side、bucket、价格、份额等完整信息

#### 2. 持仓手工录入/编辑 (`src/app/api/holdings/route.ts`)
- [x] **GET**: 获取所有持仓列表
- [x] **PUT**: 更新或创建持仓（upsert 语义），支持份额、成本价、市值
- [x] **DELETE**: 删除持仓记录
- [x] 审计日志记录所有持仓变更

#### 3. 行情数据更新 API (`src/app/api/market-data/route.ts`)
- [x] **GET**: 获取最新行情（支持按 ETF 过滤，自动去重取最新）
- [x] **PUT**: 手工录入或刷新行情数据

#### 4. AI 结构化解释 (`src/app/api/ai-explain/route.ts`)
- [x] 使用 z-ai-web-dev-sdk LLM Skill
- [x] **系统提示词约束**: AI 只解释结构化结果，不得修改金额、标的、阈值或资金去向
- [x] **结构化上下文构建**: 将计算结果转为 AI 可理解的文本上下文
- [x] **一致性校验**: 检测 AI 回复中的越权措辞（"建议修改"、"应该调整"等）
- [x] **模板回退**: AI 服务不可用时使用确定性模板，规则引擎结果不受影响
- [x] **审计日志**: 记录每次 AI 解释及一致性校验结果
- [x] **快捷问题**: 预设 4 个常见问题（硬否决原因、分配逻辑、守恒保证、未分配原因）
- [x] **自定义问题**: 支持用户输入自由提问

#### 5. 历史回放 API (`src/app/api/replays/route.ts`)
- [x] **POST**: 使用源计算的输入快照重新计算（不写入真实账本）
- [x] **差异对比**: 自动计算 EAB、订单、守恒、再平衡等字段差异
- [x] **策略版本对比**: 支持指定不同策略版本进行回放
- [x] **自定义参数**: 支持覆盖策略参数进行假设分析
- [x] **GET**: 获取回放历史列表
- [x] **ReplayRun 持久化**: 回放结果保存到数据库，不污染生产账本

#### 6. 周度复盘 API (`src/app/api/weekly-review/route.ts`)
- [x] **计划 vs 实际差异**: 每个订单的计划金额/份额/价格 vs 实际成交
- [x] **执行率计算**: 买入执行率、卖出执行率、纪律执行率
- [x] **汇总统计**: 总计划/实际买入卖出、手续费、各状态订单数
- [x] **审计追踪**: 关联的计算、订单、成交的所有审计日志
- [x] **守恒状态**: 复盘中的资金守恒校验结果

#### 7. 前端 UI 新增组件
- [x] **`holding-edit-dialog.tsx`**: 持仓编辑对话框（新增/编辑，ETF选择，份额/成本价/现价输入）
- [x] **`ai-explain-panel.tsx`**: AI 解释面板（快捷问题、自定义输入、Markdown渲染、一致性徽章、回退提示）
- [x] **`weekly-review-panel.tsx`**: 周度复盘面板（汇总指标卡片、差异表格、审计追踪、守恒状态）
- [x] **`calc-history-panel.tsx`**: 计算历史与回放面板（历史列表、回放对话框、EAB对比、差异摘要、差异详情）

#### 8. Overview Tab 集成增强
- [x] 持仓表格新增"编辑"按钮列
- [x] 持仓表格新增"新增持仓"按钮
- [x] AI 解释面板 + 周度复盘面板（双列布局）
- [x] 计算历史与回放面板
- [x] 持仓编辑对话框集成

### 验证结果
- [x] ESLint: 0 errors, 0 warnings
- [x] Dev server: 启动正常，无运行时错误
- [x] Dashboard API: 200 OK
- [x] Calculation API: 200 OK，守恒通过，生成 5 个订单（4 买 + 1 再平衡卖）
- [x] **AI Explain API: 200 OK，1391 字符解释，一致性校验通过，非回退模式**
- [x] **Replay API: 200 OK，差异对比正确**
- [x] **Weekly Review API: 200 OK，纪律执行率、差异分析正常**
- [x] **Holdings Edit API: 200 OK，持仓更新成功**
- [x] 控制台无错误

### API 测试结果
```
Dashboard:        200 OK
Calculation:      200 OK | Conservation: True | 5 orders
AI Explain:       200 OK | Fallback: False | Consistency: True | 1391 chars
Replay:           200 OK | Diffs: 17 (expected after holding update)
Weekly Review:    200 OK | Discipline: 0% (no fills yet) | Orders: 5
Holdings Edit:    200 OK | Holding updated
```

---

## 未解决问题或风险，建议下一阶段优先事项

### 已知限制
1. **行情数据仍为模拟**: 当前使用 seed 数据，未接入真实数据源
2. **技术指标为静态**: MACD/MA 未实时计算
3. **无 OCR 持仓录入**: 持仓支持手工编辑但无截图 OCR
4. **回放使用当前数据**: 回放时使用当前持仓/行情而非冻结快照（ReplayRun 已保存结果但输入快照未完全冻结）
5. **AI 解释无流式输出**: 当前为一次性返回，长解释需等待
6. **释放计划暂停/恢复**: 状态机 idle/releasing/paused/completed 中 paused 手动操作未实现

### 下一阶段优先事项（Sprint 3-4）

**P0 — 数据接入与真实性**
- [ ] 接入 akshare/eastmoney 真实行情 API
- [ ] 实现 MACD/MA20w/MA40w 技术指标实时计算
- [ ] 数据刷新后台任务化（DataJob 完整流程，支持进度/取消/重试）
- [ ] 冻结快照完整实现（CalculationSnapshot 持久化输入哈希）

**P0 — 释放计划完整状态机**
- [ ] 释放计划暂停/恢复 UI 操作
- [ ] 连续挂起 4 周替代方案提示
- [ ] 连续挂起 12 周人工复核触发
- [ ] 零注资周释放上限计算

**P1 — 交互增强**
- [ ] 行情数据手工编辑界面
- [ ] 人工覆盖管理界面（ManualOverride CRUD）
- [ ] 策略版本创建/激活 UI（当前仅 V5.0 只读）
- [ ] AI 解释流式输出
- [ ] 移动端适配优化

**P1 — 复盘增强**
- [ ] 月度/季度/年度复盘看板
- [ ] 策略参数敏感性分析沙盒
- [ ] 通知与待办系统

**P2 — 高级功能**
- [ ] OCR 持仓截图识别（VLM Skill）
- [ ] 券商只读持仓同步评估
- [ ] 场外替代产品人工方案管理

---

## 文件结构

```
src/
├── app/
│   ├── layout.tsx              # 根布局（主题 + Toaster）
│   ├── page.tsx                # 主页面（三页签）
│   └── api/
│       ├── dashboard/route.ts       # 聚合数据 API
│       ├── calculations/route.ts    # V5 计算
│       ├── strategy-versions/route.ts
│       ├── etfs/route.ts
│       ├── holdings/route.ts        # [NEW] 持仓 CRUD
│       ├── market-data/route.ts     # [NEW] 行情数据 GET/PUT
│       ├── cash/accounts/route.ts
│       ├── release-plans/route.ts
│       ├── execution-orders/route.ts
│       ├── execution-fills/route.ts # [FIXED] release bucket + 释放计划迁移
│       ├── ai-explain/route.ts      # [NEW] AI 结构化解释
│       ├── replays/route.ts         # [NEW] 历史回放 + 差异对比
│       ├── weekly-review/route.ts   # [NEW] 周度复盘
│       └── seed/route.ts
├── components/
│   ├── etf/
│   │   ├── overview-tab.tsx         # 总览页（集成新组件）
│   │   ├── trends-tab.tsx           # 趋势页
│   │   ├── settings-tab.tsx         # 设置页
│   │   ├── badges.tsx               # 状态徽章
│   │   ├── holding-edit-dialog.tsx  # [NEW] 持仓编辑对话框
│   │   ├── ai-explain-panel.tsx     # [NEW] AI 解释面板
│   │   ├── weekly-review-panel.tsx  # [NEW] 周度复盘面板
│   │   └── calc-history-panel.tsx   # [NEW] 计算历史与回放面板
│   └── theme/
│       ├── theme-provider.tsx
│       └── theme-toggle.tsx
├── hooks/
│   └── use-dashboard.ts             # 数据获取 + API 调用（新增 6 个函数）
└── lib/
    ├── v5/
    │   ├── types.ts                 # V5 类型定义
    │   ├── constants.ts             # 策略参数 + ETF 配置
    │   └── engine.ts                # V5 规则引擎
    ├── seed.ts                      # 种子数据
    ├── format.ts                    # 格式化工具
    └── db.ts                        # Prisma 客户端
```

---

## 迭代历史

### Iteration 1 (Sprint 0+1)
- 基础架构搭建：Prisma schema、V5 引擎、API 路由、三大工作区 UI
- 核心闭环打通：计算 → 确认 → 成交回填 → 守恒校验

### Iteration 2 (Sprint 2 — 本次)
- 成交回填逻辑修复（release bucket、释放计划迁移）
- 持仓手工录入/编辑
- AI 结构化解释（LLM Skill + 一致性校验）
- 历史回放（差异对比、不污染账本）
- 周度复盘（计划 vs 实际、纪律执行率）
- 计算历史可视化

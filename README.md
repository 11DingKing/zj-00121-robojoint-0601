# 机器人关节电机全生命周期管理系统

RoboJoint Lifecycle Management System

从研发到供货的完整追踪系统，管理机器人关节电机的全生命周期。

## 功能概述

### 1. 电机型号建档
- 记录每款电机的功率密度、额定扭矩、控制精度、适配部位（髋、膝、肘、腕）
- 绑定研发记录，标明立项目标和已申请专利点
- 状态管理：研发中 → 测试中 → 验证通过 → 批量供货 → 淘汰

### 2. 台架测试管理
- 多轮测试记录，录入功率密度、控制响应、连续运行寿命实测值
- 自动对比研发目标，判断是否达标
- 未达标型号自动打回继续调试，禁止进入供货阶段
- 支持一次通过率统计

### 3. 供货订单管理
- 按整机厂订单排产，记录交付批次、数量、到货状态
- 自动检查产能，单型号累计供货量不超过当期产能上限
- 订单状态流转：待排产 → 生产中 → 已发货 → 已到货

### 4. 统计分析
- 各型号研发阶段分布
- 台架测试一次通过率
- 各整机厂供货占比
- 产能利用率分析
- 研发进度追踪

## 快速开始

### 前置要求
- Node.js >= 18.x
- npm >= 9.x

### 安装与启动

```bash
# 1. 安装依赖
npm install

# 2. 初始化数据库和基础数据
npm run seed

# 3. 启动服务
npm start

# 或者一键初始化并启动
npm run init
```

服务启动后访问：
- 服务地址：http://localhost:3005
- 健康检查：http://localhost:3005/api/health
- API根路径：http://localhost:3005/

### 重置数据
如需重新初始化数据，删除数据库文件后重新执行seed：
```bash
rm -f data/robojoint.db
npm run seed
```

## API 接口文档

### 1. 电机型号管理 `/api/motor-models`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/motor-models` | 获取电机型号列表 |
| GET | `/api/motor-models/:id` | 获取单个型号详情（含研发记录、测试历史、订单） |
| POST | `/api/motor-models` | 创建新电机型号 |
| PUT | `/api/motor-models/:id` | 更新电机型号 |
| PATCH | `/api/motor-models/:id/status` | 更新型号状态 |
| DELETE | `/api/motor-models/:id` | 删除电机型号 |

**查询参数：**
- `status`: 按状态筛选 (rnd/testing/qualified/production/obsolete)
- `applicablePart`: 按适配部位筛选 (hip/knee/elbow/wrist)

**创建/更新字段：**
```json
{
  "modelCode": "RJB-HIP-001",
  "name": "重载型髋关节伺服电机",
  "powerDensity": 5.8,
  "ratedTorque": 120.0,
  "controlPrecision": 0.005,
  "applicablePart": "hip",
  "productionCapacity": 150,
  "description": "适用于人形机器人髋关节"
}
```

### 2. 研发记录管理 `/api/rd-records`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/rd-records` | 获取研发记录列表 |
| GET | `/api/rd-records/:id` | 获取单条研发记录详情 |
| POST | `/api/rd-records` | 创建研发记录（每型号限一条） |
| PUT | `/api/rd-records/:id` | 更新研发记录 |
| PATCH | `/api/rd-records/:id/progress` | 更新研发进度/阶段 |
| DELETE | `/api/rd-records/:id` | 删除研发记录 |

**创建字段：**
```json
{
  "motorModelId": 1,
  "projectCode": "PRJ-HIP-2025-001",
  "projectName": "重载型髋关节伺服电机研发",
  "projectTarget": "研制适用于100kg级人形机器人的高功率密度髋关节电机",
  "targetPowerDensity": 5.5,
  "targetControlResponse": 15,
  "targetLifespan": 10000,
  "patentPoints": ["专利点1", "专利点2"],
  "projectLeader": "张工",
  "startDate": "2025-01-15",
  "expectedEndDate": "2025-12-31",
  "currentPhase": "testing",
  "progress": 75
}
```

**研发阶段：**
- `requirement`: 需求分析
- `design`: 方案设计
- `prototype`: 原型制作
- `testing`: 测试验证
- `completed`: 研发完成

### 3. 台架测试管理 `/api/bench-tests`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/bench-tests` | 获取测试记录列表 |
| GET | `/api/bench-tests/:id` | 获取单条测试详情 |
| GET | `/api/bench-tests/targets/:motorModelId` | 获取某型号测试目标值 |
| GET | `/api/bench-tests/history/:motorModelId` | 获取某型号测试历史 |
| POST | `/api/bench-tests` | 创建测试记录（自动评估） |
| POST | `/api/bench-tests/re-evaluate/:id` | 重新评估测试结果 |
| PUT | `/api/bench-tests/:id` | 更新测试记录 |
| DELETE | `/api/bench-tests/:id` | 删除测试记录 |

**创建字段：**
```json
{
  "motorModelId": 1,
  "testRound": 1,
  "testCode": "TEST-HIP-001-R01",
  "sampleCode": "HIP-001-S001",
  "testDate": "2025-08-15",
  "tester": "刘测试",
  "measuredPowerDensity": 5.2,
  "measuredControlResponse": 18,
  "measuredLifespan": 8500,
  "improvementSuggestions": "改进建议",
  "testReport": "测试报告摘要"
}
```

**自动评估规则：**
- 功率密度 ≥ 目标值 → 合格
- 控制响应 ≤ 目标值 → 合格
- 连续运行寿命 ≥ 目标值 → 合格
- 三项全部合格 → 综合通过，型号状态更新为"验证通过"
- 任一项不合格 → 综合不通过，型号状态保持"测试中"

### 4. 供货订单管理 `/api/supply-orders`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/supply-orders` | 获取订单列表 |
| GET | `/api/supply-orders/:id` | 获取订单详情 |
| GET | `/api/supply-orders/capacity/:motorModelId/:period?` | 获取某型号某期产能使用情况 |
| GET | `/api/supply-orders/cumulative/:motorModelId` | 获取某型号累计供货量 |
| GET | `/api/supply-orders/check-capacity/:motorModelId/:quantity/:period?` | 检查产能是否充足 |
| POST | `/api/supply-orders` | 创建订单（自动检查验证状态和产能） |
| PATCH | `/api/supply-orders/:id/status` | 更新订单状态 |
| PUT | `/api/supply-orders/:id` | 修改订单（仅限待排产状态） |
| DELETE | `/api/supply-orders/:id` | 删除订单 |

**前置检查（创建订单时自动执行）：**
1. 电机型号必须通过台架测试验证（状态为qualified或production）
2. 当期已分配数量 + 本次订购数量 ≤ 产能上限

**创建字段：**
```json
{
  "motorModelId": 1,
  "orderCode": "ORD-2026-0001",
  "batchCode": "BATCH-HIP-001-202601",
  "factoryName": "优必选机器人有限公司",
  "factoryContact": "采购部-李经理",
  "factoryPhone": "13800138001",
  "quantity": 50,
  "unitPrice": 12800.00,
  "orderDate": "2026-01-05",
  "scheduledDeliveryDate": "2026-02-15",
  "productionPeriod": "2026-01",
  "remarks": "首批小批量试产订单"
}
```

**订单状态流转：**
```
待排产(pending) → 生产中(producing) → 已发货(shipped) → 已到货(delivered)
               ↓            ↓              ↓
            取消(cancelled)  取消(cancelled)  取消(cancelled)
```

### 5. 统计分析 `/api/statistics`

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/statistics/overview` | 总体统计概览 |
| GET | `/api/statistics/dashboard` | 完整仪表盘数据 |
| GET | `/api/statistics/models/status` | 型号状态分布 |
| GET | `/api/statistics/first-pass-rate` | 台架测试一次通过率 |
| GET | `/api/statistics/test-pass-rate/:motorModelId` | 单型号测试通过率 |
| GET | `/api/statistics/factory-share` | 各整机厂供货占比 |
| GET | `/api/statistics/supply-by-model/:motorModelId` | 单型号供货统计 |
| GET | `/api/statistics/rnd-progress` | 研发进度报告 |
| GET | `/api/statistics/capacity-utilization/:period?` | 产能利用率报告 |

## 初始化数据说明

系统预置了完整的演示数据，包括：

### 电机型号（5款）
| 型号编码 | 名称 | 适配部位 | 状态 |
|----------|------|----------|------|
| RJB-HIP-001 | 重载型髋关节伺服电机 | 髋关节 | 验证通过 |
| RJB-KNE-001 | 高效能膝关节驱动电机 | 膝关节 | 验证通过 |
| RJB-ELB-001 | 轻量化肘关节电机 | 肘关节 | 验证通过 |
| RJB-WRS-001 | 高精度腕关节力矩电机 | 腕关节 | 测试中 |
| RJB-HIP-002 | 新一代紧凑型髋关节电机 | 髋关节 | 研发中 |

### 台架测试（7条）
- 髋关节电机：2轮测试（第1轮失败，第2轮通过）
- 膝关节电机：3轮测试（前2轮失败，第3轮通过）
- 肘关节电机：1轮测试（一次通过）
- 腕关节电机：1轮测试（功率密度未达标，打回调试）

### 供货订单（8条）
覆盖4家整机厂：优必选、波士顿动力、特斯拉、小米

## 目录结构

```
zj-00121-robojoint/
├── src/
│   ├── config/
│   │   └── database.js          # 数据库配置
│   ├── models/
│   │   ├── index.js             # 模型关联与初始化
│   │   ├── MotorModel.js        # 电机型号模型
│   │   ├── RDRecord.js          # 研发记录模型
│   │   ├── BenchTest.js         # 台架测试模型
│   │   └── SupplyOrder.js       # 供货订单模型
│   ├── services/
│   │   ├── TestValidationService.js    # 测试验证服务
│   │   ├── ProductionControlService.js # 生产管控服务
│   │   └── StatisticsService.js        # 统计分析服务
│   ├── validations/
│   │   └── schemas.js           # 参数校验schema
│   ├── routes/
│   │   ├── motorModels.js       # 电机型号接口
│   │   ├── rdRecords.js         # 研发记录接口
│   │   ├── benchTests.js        # 台架测试接口
│   │   ├── supplyOrders.js      # 供货订单接口
│   │   └── statistics.js        # 统计分析接口
│   ├── seeders/
│   │   └── initData.js          # 初始化数据脚本
│   └── server.js                # 服务入口
├── data/
│   └── robojoint.db             # SQLite数据库文件
├── package.json
├── .env
└── README.md
```

## 技术栈

- **运行时**: Node.js 18+
- **Web框架**: Express 4.x
- **ORM**: Sequelize 6.x
- **数据库**: SQLite 3
- **参数校验**: Joi 17.x
- **跨域支持**: CORS

## 核心业务规则

### 1. 研发记录绑定
- 每款电机型号只能绑定一条研发记录
- 研发记录包含测试目标值（功率密度、控制响应、寿命）

### 2. 测试验证流程
- 测试记录自动与研发目标对比
- 三项指标全部达标才算通过
- 测试未通过的型号状态保持"测试中"，禁止供货
- 测试通过后型号状态自动更新为"验证通过"

### 3. 供货管控
- 只有"验证通过"或"批量供货"状态的型号才能创建订单
- 每期产能独立计算，按月度管控
- 已取消订单不计入产能占用
- 订单创建后自动将型号状态从"验证通过"更新为"批量供货"

### 4. 数据完整性
- 所有删除操作采用软删除（保留操作痕迹）
- 关键编号（型号编码、项目编号、测试编号、订单编号）全局唯一

## 常见问题

**Q: 如何修改端口？**
A: 修改 `.env` 文件中的 `PORT` 配置。

**Q: 如何重置数据库？**
A: 删除 `data/robojoint.db` 文件，然后执行 `npm run seed`。

**Q: 测试不通过的型号如何重新进入供货？**
A: 需要继续调试后创建新的测试轮次，直到所有指标达标。

**Q: 产能不足时如何处理？**
A: 系统会拒绝创建超出产能的订单，可调整生产期或提高该型号的产能上限。

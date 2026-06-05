const {
  initDatabase,
  MotorModel,
  RDRecord,
  BenchTest,
  SupplyOrder,
} = require("../models");
const TestValidationService = require("../services/TestValidationService");
const ProductionControlService = require("../services/ProductionControlService");

const motorModelsData = [
  {
    modelCode: "RJB-HIP-001",
    name: "重载型髋关节伺服电机",
    powerDensity: 5.8,
    ratedTorque: 120.0,
    controlPrecision: 0.005,
    applicablePart: "hip",
    status: "rnd",
    productionCapacity: 150,
    description: "适用于人形机器人髋关节，支持大负载动态运动",
  },
  {
    modelCode: "RJB-KNE-001",
    name: "高效能膝关节驱动电机",
    powerDensity: 6.2,
    ratedTorque: 95.0,
    controlPrecision: 0.008,
    applicablePart: "knee",
    status: "rnd",
    productionCapacity: 200,
    description: "专为膝关节设计，具备能量回收功能",
  },
  {
    modelCode: "RJB-ELB-001",
    name: "轻量化肘关节电机",
    powerDensity: 7.5,
    ratedTorque: 45.0,
    controlPrecision: 0.003,
    applicablePart: "elbow",
    status: "rnd",
    productionCapacity: 180,
    description: "超轻量化设计，适用于上肢肘关节",
  },
  {
    modelCode: "RJB-WRS-001",
    name: "高精度腕关节力矩电机",
    powerDensity: 4.8,
    ratedTorque: 25.0,
    controlPrecision: 0.001,
    applicablePart: "wrist",
    status: "rnd",
    productionCapacity: 120,
    description: "直驱式设计，提供亚毫弧度级控制精度",
  },
  {
    modelCode: "RJB-HIP-002",
    name: "新一代紧凑型髋关节电机",
    powerDensity: 7.2,
    ratedTorque: 150.0,
    controlPrecision: 0.004,
    applicablePart: "hip",
    status: "rnd",
    productionCapacity: 100,
    description: "采用新型磁路设计，功率密度提升24%",
  },
];

const rdRecordsData = [
  {
    projectCode: "PRJ-HIP-2025-001",
    projectName: "重载型髋关节伺服电机研发",
    projectTarget:
      "研制适用于100kg级人形机器人的高功率密度髋关节电机，突破大扭矩密度集成设计技术，实现动态性能提升30%",
    targetPowerDensity: 5.5,
    targetControlResponse: 15,
    targetLifespan: 10000,
    patentPoints: JSON.stringify([
      "一种模块化磁阻式旋转变压器集成结构",
      "高功率密度谐波减速器与电机一体化设计",
      "基于力反馈的关节动态柔顺控制方法",
    ]),
    projectLeader: "张工",
    startDate: "2025-01-15",
    expectedEndDate: "2025-12-31",
    currentPhase: "testing",
    progress: 75,
  },
  {
    projectCode: "PRJ-KNE-2025-001",
    projectName: "带能量回收的膝关节驱动系统",
    projectTarget:
      "开发具有能量回收功能的膝关节驱动单元，在下蹲和行走过程中回收制动能量，整体能效提升25%",
    targetPowerDensity: 6.0,
    targetControlResponse: 12,
    targetLifespan: 12000,
    patentPoints: JSON.stringify([
      "一种具有能量回收功能的膝关节驱动装置",
      "双模式切换的膝关节运动控制算法",
      "轻量化行星齿轮传动系统",
    ]),
    projectLeader: "李工",
    startDate: "2025-02-20",
    expectedEndDate: "2026-03-31",
    currentPhase: "testing",
    progress: 68,
  },
  {
    projectCode: "PRJ-ELB-2025-001",
    projectName: "碳纤维轻量化肘关节电机",
    projectTarget:
      "采用碳纤维壳体和新型绕组工艺，实现肘关节电机重量降低40%，同时保持输出扭矩不变",
    targetPowerDensity: 7.0,
    targetControlResponse: 10,
    targetLifespan: 8000,
    patentPoints: JSON.stringify([
      "碳纤维复合材料电机壳体成型工艺",
      "一种新型集中式绕组布线方式",
      "小型化多圈绝对值编码器",
    ]),
    projectLeader: "王工",
    startDate: "2025-03-10",
    expectedEndDate: "2025-11-30",
    currentPhase: "completed",
    progress: 100,
    actualEndDate: "2025-11-15",
  },
  {
    projectCode: "PRJ-WRS-2025-001",
    projectName: "超精密腕关节力矩电机",
    projectTarget:
      "研制具有亚毫弧度级控制精度的直驱式腕关节电机，实现复杂装配操作的力觉感知与精密控制",
    targetPowerDensity: 5.0,
    targetControlResponse: 8,
    targetLifespan: 15000,
    patentPoints: JSON.stringify([
      "分体式力矩电机结构设计",
      "基于干扰观测器的高精度位置控制方法",
      "嵌入式多维力传感器集成技术",
    ]),
    projectLeader: "陈工",
    startDate: "2025-04-01",
    expectedEndDate: "2026-06-30",
    currentPhase: "testing",
    progress: 55,
  },
  {
    projectCode: "PRJ-HIP-2026-001",
    projectName: "下一代超高功率密度髋关节电机",
    projectTarget:
      "采用新型稀土永磁材料和增材制造工艺，实现功率密度突破7kW/kg，扭矩密度提升50%",
    targetPowerDensity: 7.0,
    targetControlResponse: 10,
    targetLifespan: 20000,
    patentPoints: JSON.stringify([
      "增材制造的空心杯绕组结构",
      "基于AI的磁钢排布优化设计",
      "新型高温永磁材料应用方案",
    ]),
    projectLeader: "张工",
    startDate: "2026-01-05",
    expectedEndDate: "2026-12-31",
    currentPhase: "design",
    progress: 25,
  },
];

const benchTestsData = [
  {
    motorModelIndex: 0,
    testRound: 1,
    testCode: "TEST-HIP-001-R01",
    sampleCode: "HIP-001-S001",
    testDate: "2025-08-15",
    tester: "刘测试",
    measuredPowerDensity: 5.2,
    measuredControlResponse: 18,
    measuredLifespan: 8500,
    improvementSuggestions:
      "功率密度偏低，建议优化磁钢利用率；控制响应需改进驱动器带宽",
    testReport:
      "第一轮原型机测试，功率密度未达目标，控制响应偏慢，寿命测试达标",
  },
  {
    motorModelIndex: 0,
    testRound: 2,
    testCode: "TEST-HIP-001-R02",
    sampleCode: "HIP-001-S002",
    testDate: "2025-10-20",
    tester: "刘测试",
    measuredPowerDensity: 5.9,
    measuredControlResponse: 12,
    measuredLifespan: 11200,
    improvementSuggestions: "各项指标均达标，可进入小批量试产",
    testReport:
      "第二轮优化后测试，采用新型磁钢和改进驱动器，全部指标达到或超过目标值",
  },
  {
    motorModelIndex: 1,
    testRound: 1,
    testCode: "TEST-KNE-001-R01",
    sampleCode: "KNE-001-S001",
    testDate: "2025-09-10",
    tester: "赵测试",
    measuredPowerDensity: 5.5,
    measuredControlResponse: 16,
    measuredLifespan: 9800,
    improvementSuggestions:
      "功率密度和控制响应均未达标，能量回收效率仅15%，低于目标25%",
    testReport: "第一轮测试发现多项问题，需要重新设计电机绕组和能量回收电路",
  },
  {
    motorModelIndex: 1,
    testRound: 2,
    testCode: "TEST-KNE-001-R02",
    sampleCode: "KNE-001-S002",
    testDate: "2025-11-05",
    tester: "赵测试",
    measuredPowerDensity: 5.9,
    measuredControlResponse: 14,
    measuredLifespan: 11500,
    improvementSuggestions:
      "功率密度仍有提升空间，控制响应接近目标，能量回收效率提升至22%",
    testReport: "第二轮测试部分达标，控制响应仍需优化，建议调整PID参数",
  },
  {
    motorModelIndex: 1,
    testRound: 3,
    testCode: "TEST-KNE-001-R03",
    sampleCode: "KNE-001-S003",
    testDate: "2025-12-18",
    tester: "赵测试",
    measuredPowerDensity: 6.3,
    measuredControlResponse: 10,
    measuredLifespan: 12800,
    improvementSuggestions: "全部指标达标，能量回收效率达到26%，超过目标值",
    testReport: "第三轮测试全部通过，可进入小批量生产验证",
  },
  {
    motorModelIndex: 2,
    testRound: 1,
    testCode: "TEST-ELB-001-R01",
    sampleCode: "ELB-001-S001",
    testDate: "2025-09-25",
    tester: "孙测试",
    measuredPowerDensity: 7.8,
    measuredControlResponse: 8,
    measuredLifespan: 8900,
    improvementSuggestions:
      "一次通过测试，各项指标优异，重量仅1.2kg，减重效果明显",
    testReport:
      "首轮测试即全部通过，碳纤维壳体减重效果显著，可直接进入小批量供货",
  },
  {
    motorModelIndex: 3,
    testRound: 1,
    testCode: "TEST-WRS-001-R01",
    sampleCode: "WRS-001-S001",
    testDate: "2026-01-12",
    tester: "周测试",
    measuredPowerDensity: 4.6,
    measuredControlResponse: 10,
    measuredLifespan: 12000,
    improvementSuggestions:
      "功率密度未达目标，主要受直驱结构限制，需优化磁路设计或考虑准直驱方案",
    testReport:
      "第一轮测试，功率密度未达标，但控制精度达到0.0008°，寿命测试良好。需进一步优化功率密度",
  },
];

const supplyOrdersData = [
  {
    motorModelIndex: 2,
    orderCode: "ORD-2026-0001",
    batchCode: "BATCH-ELB-001-202601",
    factoryName: "优必选机器人有限公司",
    factoryContact: "采购部-李经理",
    factoryPhone: "13800138001",
    quantity: 50,
    unitPrice: 12800.0,
    orderDate: "2026-01-05",
    scheduledDeliveryDate: "2026-02-15",
    actualDeliveryDate: "2026-02-10",
    status: "delivered",
    isArrived: true,
    arrivalDate: "2026-02-12",
    productionPeriod: "2026-01",
    qualityInspection: "出厂检验合格，质检报告编号：QC-ELB-202601-001",
    remarks: "首批小批量试产订单，用于人形机器人上肢装配验证",
  },
  {
    motorModelIndex: 2,
    orderCode: "ORD-2026-0002",
    batchCode: "BATCH-ELB-001-202602",
    factoryName: "优必选机器人有限公司",
    factoryContact: "采购部-李经理",
    factoryPhone: "13800138001",
    quantity: 80,
    unitPrice: 12500.0,
    orderDate: "2026-02-20",
    scheduledDeliveryDate: "2026-03-25",
    actualDeliveryDate: "2026-03-20",
    status: "delivered",
    isArrived: true,
    arrivalDate: "2026-03-22",
    productionPeriod: "2026-02",
    qualityInspection: "出厂检验合格，质检报告编号：QC-ELB-202602-001",
    remarks: "第二批量产订单，价格下调2.3%",
  },
  {
    motorModelIndex: 0,
    orderCode: "ORD-2026-0003",
    batchCode: "BATCH-HIP-001-202601",
    factoryName: "波士顿动力科技（中国）有限公司",
    factoryContact: "供应链-王总监",
    factoryPhone: "13900139001",
    quantity: 60,
    unitPrice: 18500.0,
    orderDate: "2026-01-18",
    scheduledDeliveryDate: "2026-03-01",
    actualDeliveryDate: "2026-02-28",
    status: "delivered",
    isArrived: true,
    arrivalDate: "2026-03-02",
    productionPeriod: "2026-01",
    qualityInspection: "出厂检验合格，质检报告编号：QC-HIP-202601-001",
    remarks: "首批髋关节电机订单，用于新一代人形机器人原型机",
  },
  {
    motorModelIndex: 0,
    orderCode: "ORD-2026-0004",
    batchCode: "BATCH-HIP-001-202602",
    factoryName: "波士顿动力科技（中国）有限公司",
    factoryContact: "供应链-王总监",
    factoryPhone: "13900139001",
    quantity: 40,
    unitPrice: 18500.0,
    orderDate: "2026-03-05",
    scheduledDeliveryDate: "2026-04-10",
    actualDeliveryDate: "2026-04-08",
    status: "shipped",
    isArrived: false,
    productionPeriod: "2026-02",
    qualityInspection: "出厂检验合格，质检报告编号：QC-HIP-202602-001",
    remarks: "追加订单，运输途中",
  },
  {
    motorModelIndex: 2,
    orderCode: "ORD-2026-0005",
    batchCode: "BATCH-ELB-001-202603",
    factoryName: "特斯拉机器人（上海）有限公司",
    factoryContact: "采购-张主管",
    factoryPhone: "13700137001",
    quantity: 100,
    unitPrice: 12200.0,
    orderDate: "2026-03-15",
    scheduledDeliveryDate: "2026-04-30",
    status: "producing",
    isArrived: false,
    productionPeriod: "2026-03",
    remarks: "Optimus第三代机器人批量订单",
  },
  {
    motorModelIndex: 1,
    orderCode: "ORD-2026-0006",
    batchCode: "BATCH-KNE-001-202601",
    factoryName: "优必选机器人有限公司",
    factoryContact: "采购部-李经理",
    factoryPhone: "13800138001",
    quantity: 30,
    unitPrice: 16800.0,
    orderDate: "2026-01-20",
    scheduledDeliveryDate: "2026-03-15",
    actualDeliveryDate: "2026-03-12",
    status: "delivered",
    isArrived: true,
    arrivalDate: "2026-03-14",
    productionPeriod: "2026-01",
    qualityInspection: "出厂检验合格，质检报告编号：QC-KNE-202601-001",
    remarks: "膝关节电机首批试产订单",
  },
  {
    motorModelIndex: 1,
    orderCode: "ORD-2026-0007",
    batchCode: "BATCH-KNE-001-202602",
    factoryName: "特斯拉机器人（上海）有限公司",
    factoryContact: "采购-张主管",
    factoryPhone: "13700137001",
    quantity: 70,
    unitPrice: 16500.0,
    orderDate: "2026-02-28",
    scheduledDeliveryDate: "2026-04-15",
    status: "pending",
    isArrived: false,
    productionPeriod: "2026-02",
    remarks: "大订单，等待排产",
  },
  {
    motorModelIndex: 0,
    orderCode: "ORD-2026-0008",
    batchCode: "BATCH-HIP-001-202603",
    factoryName: "小米机器人有限公司",
    factoryContact: "供应链-刘经理",
    factoryPhone: "13600136001",
    quantity: 45,
    unitPrice: 18200.0,
    orderDate: "2026-03-10",
    scheduledDeliveryDate: "2026-05-01",
    status: "producing",
    isArrived: false,
    productionPeriod: "2026-03",
    remarks: "CyberOne二代机器人项目订单",
  },
];

const seedData = async () => {
  console.log("========================================");
  console.log("  正在初始化数据库基础数据...");
  console.log("========================================\n");

  const existingModels = await MotorModel.count();
  if (existingModels > 0) {
    console.log(`检测到现有数据（${existingModels}个电机型号），跳过初始化...`);
    console.log("如需重新初始化，请先删除 data/robojoint.db 文件\n");
    return;
  }

  console.log(">>> 正在创建电机型号...");
  const createdModels = [];
  for (let i = 0; i < motorModelsData.length; i++) {
    const model = await MotorModel.create(motorModelsData[i]);
    createdModels.push(model);
    console.log(`  ✓ ${model.modelCode} - ${model.name}`);
  }
  console.log(`  共创建 ${createdModels.length} 款电机型号\n`);

  console.log(">>> 正在创建研发记录...");
  for (let i = 0; i < rdRecordsData.length; i++) {
    const rdRecord = await RDRecord.create({
      ...rdRecordsData[i],
      motorModelId: createdModels[i].id,
    });
    console.log(`  ✓ ${rdRecord.projectCode} - ${rdRecord.projectName}`);
  }
  console.log(`  共创建 ${rdRecordsData.length} 条研发记录\n`);

  console.log(">>> 正在创建台架测试记录（自动评估测试结果）...");
  for (const testData of benchTestsData) {
    const motorModel = createdModels[testData.motorModelIndex];
    const benchTest = BenchTest.build({
      ...testData,
      motorModelId: motorModel.id,
    });
    const evaluatedTest =
      await TestValidationService.evaluateTestResult(benchTest);
    const status = evaluatedTest.overallPass ? "✓ 通过" : "✗ 未通过";
    console.log(
      `  ${status} ${evaluatedTest.testCode} - ${motorModel.modelCode} 第${evaluatedTest.testRound}轮`,
    );
  }
  console.log(`  共创建 ${benchTestsData.length} 条测试记录\n`);

  console.log(">>> 正在创建供货订单（自动检查产能与资质）...");
  for (let i = 0; i < supplyOrdersData.length; i++) {
    const orderData = supplyOrdersData[i];
    const motorModel = createdModels[orderData.motorModelIndex];

    try {
      const targetStatus = orderData.status || "pending";
      const isArrived = orderData.isArrived || false;
      const arrivalDate = orderData.arrivalDate || null;
      const actualDeliveryDate = orderData.actualDeliveryDate || null;

      const order = await ProductionControlService.createSupplyOrder({
        motorModelId: motorModel.id,
        orderCode: orderData.orderCode,
        batchCode: orderData.batchCode,
        factoryName: orderData.factoryName,
        factoryContact: orderData.factoryContact,
        factoryPhone: orderData.factoryPhone,
        quantity: orderData.quantity,
        unitPrice: orderData.unitPrice,
        orderDate: orderData.orderDate,
        scheduledDeliveryDate: orderData.scheduledDeliveryDate,
        productionPeriod: orderData.productionPeriod,
        qualityInspection: orderData.qualityInspection,
        remarks: orderData.remarks,
      });

      if (targetStatus !== "pending") {
        if (targetStatus === "producing") {
          await ProductionControlService.updateOrderStatus(
            order.id,
            "producing",
          );
        }
        if (targetStatus === "shipped" || targetStatus === "delivered") {
          await ProductionControlService.updateOrderStatus(
            order.id,
            "producing",
          );
          await ProductionControlService.updateOrderStatus(
            order.id,
            "shipped",
            { shipDate: actualDeliveryDate },
          );
        }
        if (targetStatus === "delivered") {
          await ProductionControlService.updateOrderStatus(
            order.id,
            "delivered",
            { arrivalDate },
          );
        }
      }

      const freshOrder = await SupplyOrder.findByPk(order.id);
      const statusText = freshOrder.getStatusText();
      console.log(
        `  ✓ ${freshOrder.orderCode} - ${motorModel.modelCode} x ${freshOrder.quantity}台 [${statusText}]`,
      );
    } catch (error) {
      console.log(`  ✗ ${orderData.orderCode} - ${error.message}`);
    }
  }
  console.log(`  共创建 ${supplyOrdersData.length} 条供货订单\n`);

  console.log("========================================");
  console.log("  数据初始化完成！");
  console.log("========================================");
  console.log("\n统计摘要：");
  console.log(`  电机型号: ${createdModels.length} 款`);
  console.log(`  研发记录: ${rdRecordsData.length} 条`);
  console.log(`  台架测试: ${benchTestsData.length} 条`);
  console.log(`  供货订单: ${supplyOrdersData.length} 条`);
  console.log("\n覆盖部位：髋关节、膝关节、肘关节、腕关节");
  console.log("整机厂客户：优必选、波士顿动力、特斯拉、小米");
  console.log("");
};

const runSeeder = async () => {
  try {
    await initDatabase();
    await seedData();
    process.exit(0);
  } catch (error) {
    console.error("数据初始化失败:", error);
    process.exit(1);
  }
};

if (require.main === module) {
  runSeeder();
}

module.exports = seedData;

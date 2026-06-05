const { MotorModel, RDRecord, BenchTest, SupplyOrder } = require('../models');
const { Op, fn, col, literal } = require('sequelize');
const ProductionControlService = require('./ProductionControlService');

class StatisticsService {
  static async getOverallStats() {
    const [totalModels, totalTests, totalOrders] = await Promise.all([
      MotorModel.count({ where: { deletedAt: null } }),
      BenchTest.count({ where: { deletedAt: null } }),
      SupplyOrder.count({ where: { deletedAt: null } })
    ]);

    const statusDistribution = await this.getModelStatusDistribution();
    const firstPassRate = await this.getOverallFirstPassRate();
    const factoryStats = await ProductionControlService.getFactorySupplyStats();

    return {
      summary: {
        totalModels,
        totalTests,
        totalOrders,
        firstPassRate
      },
      statusDistribution,
      factorySupplyDistribution: factoryStats
    };
  }

  static async getModelStatusDistribution() {
    const models = await MotorModel.findAll({
      where: { deletedAt: null },
      attributes: ['id', 'status', 'modelCode', 'name', 'applicablePart'],
      include: [{
        model: RDRecord,
        as: 'rdRecord',
        attributes: ['currentPhase', 'progress']
      }]
    });

    const statusMap = {
      rnd: '研发中',
      testing: '测试中',
      qualified: '验证通过',
      production: '批量供货',
      obsolete: '已淘汰'
    };

    const phaseMap = {
      requirement: '需求分析',
      design: '方案设计',
      prototype: '原型制作',
      testing: '测试验证',
      completed: '研发完成'
    };

    const distribution = {};
    const phaseDistribution = {};

    for (const model of models) {
      const statusText = statusMap[model.status] || model.status;
      distribution[statusText] = distribution[statusText] || { count: 0, models: [] };
      distribution[statusText].count += 1;

      distribution[statusText].models.push({
        id: model.id,
        modelCode: model.modelCode,
        name: model.name,
        applicablePart: model.getApplicablePartText(),
        rdPhase: model.rdRecord ? phaseMap[model.rdRecord.currentPhase] : null,
        progress: model.rdRecord ? model.rdRecord.progress : 0
      });

      if (model.rdRecord) {
        const phaseText = phaseMap[model.rdRecord.currentPhase] || model.rdRecord.currentPhase;
        phaseDistribution[phaseText] = phaseDistribution[phaseText] || 0;
        phaseDistribution[phaseText]++;
      }
    }

    return {
      byStatus: distribution,
      byRDPhase: phaseDistribution
    };
  }

  static async getOverallFirstPassRate() {
    const allTests = await BenchTest.findAll({
      where: { deletedAt: null },
      attributes: ['motorModelId', 'testRound', 'overallPass'],
      order: [['motorModelId', 'ASC'], ['testRound', 'ASC']]
    });

    if (allTests.length === 0) {
      return {
        rate: '0%',
        firstPassCount: 0,
        totalModelsWithTests: 0,
        details: []
      };
    }

    const modelTestGroups = {};
    allTests.forEach(test => {
      if (!modelTestGroups[test.motorModelId]) {
        modelTestGroups[test.motorModelId] = [];
      }
      modelTestGroups[test.motorModelId].push(test);
    });

    let firstPassCount = 0;
    const details = [];

    for (const [modelId, tests] of Object.entries(modelTestGroups)) {
      const model = await MotorModel.findByPk(modelId);
      const firstTest = tests[0];
      const isFirstPass = firstTest.overallPass;

      if (isFirstPass) {
        firstPassCount++;
      }

      details.push({
        modelId: parseInt(modelId),
        modelCode: model ? model.modelCode : '未知',
        modelName: model ? model.name : '未知',
        firstTestRound: firstTest.testRound,
        firstTestPass: isFirstPass,
        totalTestRounds: tests.length,
        eventuallyPassed: tests.some(t => t.overallPass)
      });
    }

    const totalModels = Object.keys(modelTestGroups).length;
    const rate = totalModels > 0 ? ((firstPassCount / totalModels) * 100).toFixed(2) + '%' : '0%';

    return {
      rate,
      firstPassCount,
      totalModelsWithTests: totalModels,
      details
    };
  }

  static async getTestPassRateByModel(motorModelId) {
    const tests = await BenchTest.findAll({
      where: { motorModelId, deletedAt: null },
      order: [['testRound', 'ASC']]
    });

    if (tests.length === 0) {
      return {
        modelId: motorModelId,
        totalRounds: 0,
        passCount: 0,
        passRate: '0%',
        firstPass: false,
        details: []
      };
    }

    const passCount = tests.filter(t => t.overallPass).length;
    const firstPass = tests[0].overallPass;

    return {
      modelId: motorModelId,
      totalRounds: tests.length,
      passCount,
      passRate: ((passCount / tests.length) * 100).toFixed(2) + '%',
      firstPass,
      details: tests.map(t => ({
        round: t.testRound,
        testCode: t.testCode,
        testDate: t.testDate,
        overallPass: t.overallPass,
        measuredPowerDensity: t.measuredPowerDensity,
        measuredControlResponse: t.measuredControlResponse,
        measuredLifespan: t.measuredLifespan
      }))
    };
  }

  static async getFactorySupplyShare(startDate, endDate) {
    const factoryStats = await ProductionControlService.getFactorySupplyStats(startDate, endDate);
    const totalQuantity = factoryStats.reduce((sum, s) => sum + s.totalQuantity, 0);

    return {
      period: {
        startDate,
        endDate
      },
      totalSupply: totalQuantity,
      factoryCount: factoryStats.length,
      distribution: factoryStats.map(s => ({
        ...s,
        share: s.percentage
      }))
    };
  }

  static async getSupplyByModel(motorModelId) {
    const orders = await SupplyOrder.findAll({
      where: { motorModelId, deletedAt: null, status: { [Op.ne]: 'cancelled' } },
      include: [{ model: MotorModel, as: 'motorModel' }]
    });

    const factoryAggregation = {};
    let totalQuantity = 0;
    let deliveredQuantity = 0;

    orders.forEach(order => {
      totalQuantity += order.quantity;
      if (order.status === 'delivered') {
        deliveredQuantity += order.quantity;
      }

      if (!factoryAggregation[order.factoryName]) {
        factoryAggregation[order.factoryName] = {
          factoryName: order.factoryName,
          totalQuantity: 0,
          orderCount: 0,
          deliveredQuantity: 0
        };
      }

      factoryAggregation[order.factoryName].totalQuantity += order.quantity;
      factoryAggregation[order.factoryName].orderCount++;
      if (order.status === 'delivered') {
        factoryAggregation[order.factoryName].deliveredQuantity += order.quantity;
      }
    });

    const factoryList = Object.values(factoryAggregation).map(f => ({
      ...f,
      percentage: totalQuantity > 0
        ? ((f.totalQuantity / totalQuantity) * 100).toFixed(2) + '%'
        : '0%'
    })).sort((a, b) => b.totalQuantity - a.totalQuantity);

    const model = await MotorModel.findByPk(motorModelId);

    return {
      model: model ? {
        id: model.id,
        modelCode: model.modelCode,
        name: model.name,
        status: model.getStatusText()
      } : null,
      summary: {
        totalOrders: orders.length,
        totalQuantity,
        deliveredQuantity,
        pendingQuantity: totalQuantity - deliveredQuantity,
        deliveryRate: totalQuantity > 0
          ? ((deliveredQuantity / totalQuantity) * 100).toFixed(2) + '%'
          : '0%'
      },
      factoryDistribution: factoryList
    };
  }

  static async getRNDProgressReport() {
    const records = await RDRecord.findAll({
      where: { deletedAt: null },
      include: [{ model: MotorModel, as: 'motorModel' }],
      order: [['progress', 'DESC']]
    });

    const phaseMap = {
      requirement: '需求分析',
      design: '方案设计',
      prototype: '原型制作',
      testing: '测试验证',
      completed: '研发完成'
    };

    const phaseSummary = {};
    const modelProgress = [];

    records.forEach(record => {
      const phaseText = phaseMap[record.currentPhase] || record.currentPhase;

      if (!phaseSummary[phaseText]) {
        phaseSummary[phaseText] = { count: 0, avgProgress: 0, totalProgress: 0 };
      }
      phaseSummary[phaseText].count++;
      phaseSummary[phaseText].totalProgress += record.progress;

      modelProgress.push({
        modelCode: record.motorModel ? record.motorModel.modelCode : '未知',
        modelName: record.motorModel ? record.motorModel.name : '未知',
        projectCode: record.projectCode,
        projectName: record.projectName,
        currentPhase: phaseText,
        progress: record.progress,
        projectLeader: record.projectLeader,
        startDate: record.startDate,
        expectedEndDate: record.expectedEndDate,
        stuck: record.progress < 100 && record.currentPhase !== 'completed'
      });
    });

    for (const phase of Object.keys(phaseSummary)) {
      phaseSummary[phase].avgProgress =
        (phaseSummary[phase].totalProgress / phaseSummary[phase].count).toFixed(1) + '%';
    }

    return {
      totalProjects: records.length,
      phaseSummary,
      modelProgress,
      stuckProjects: modelProgress.filter(p => p.stuck)
    };
  }

  static async getCapacityUtilizationReport(productionPeriod) {
    const period = productionPeriod || ProductionControlService.getCurrentPeriod();
    const models = await MotorModel.findAll({
      where: { deletedAt: null, status: ['qualified', 'production'] }
    });

    const report = [];
    let totalCapacity = 0;
    let totalAllocated = 0;

    for (const model of models) {
      const capacity = await ProductionControlService.getPeriodCapacity(model.id, period);
      totalCapacity += capacity.capacity;
      totalAllocated += capacity.allocated;

      report.push({
        modelCode: model.modelCode,
        modelName: model.name,
        applicablePart: model.getApplicablePartText(),
        ...capacity
      });
    }

    return {
      period,
      totalCapacity,
      totalAllocated,
      totalRemaining: totalCapacity - totalAllocated,
      overallUtilization: totalCapacity > 0
        ? ((totalAllocated / totalCapacity) * 100).toFixed(2) + '%'
        : '0%',
      modelDetails: report
    };
  }
}

module.exports = StatisticsService;

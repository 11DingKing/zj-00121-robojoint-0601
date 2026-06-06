const {
  MotorModel,
  RDRecord,
  BenchTest,
  SupplyOrder,
  QualityTrace,
  Recall,
} = require("../models");
const { Op, fn, col, literal } = require("sequelize");
const ProductionControlService = require("./ProductionControlService");

class StatisticsService {
  static async getOverallStats() {
    const [totalModels, totalTests, totalOrders] = await Promise.all([
      MotorModel.count({ where: { deletedAt: null } }),
      BenchTest.count({ where: { deletedAt: null } }),
      SupplyOrder.count({ where: { deletedAt: null } }),
    ]);

    const statusDistribution = await this.getModelStatusDistribution();
    const firstPassRate = await this.getOverallFirstPassRate();
    const factoryStats = await ProductionControlService.getFactorySupplyStats();

    return {
      summary: {
        totalModels,
        totalTests,
        totalOrders,
        firstPassRate,
      },
      statusDistribution,
      factorySupplyDistribution: factoryStats,
    };
  }

  static async getModelStatusDistribution() {
    const models = await MotorModel.findAll({
      where: { deletedAt: null },
      attributes: ["id", "status", "modelCode", "name", "applicablePart"],
      include: [
        {
          model: RDRecord,
          as: "rdRecord",
          attributes: ["currentPhase", "progress"],
        },
        {
          model: Recall,
          as: "recalls",
          attributes: ["id", "status", "modelStatusAfterRecall"],
          where: { status: ["initiated", "in_progress", "completed"] },
          required: false,
        },
      ],
    });

    const statusMap = {
      rnd: "研发中",
      testing: "测试中",
      qualified: "验证通过",
      production: "批量供货",
      recall_suspended: "召回暂停",
      obsolete: "已淘汰",
    };

    const phaseMap = {
      requirement: "需求分析",
      design: "方案设计",
      prototype: "原型制作",
      testing: "测试验证",
      completed: "研发完成",
    };

    const distribution = {};
    const phaseDistribution = {};

    for (const model of models) {
      let effectiveStatus = model.status;
      const hasActiveRecall = model.recalls && model.recalls.length > 0;

      if (model.status === "recall_suspended" && hasActiveRecall) {
        const latestRecall = model.recalls[model.recalls.length - 1];
        if (
          latestRecall.status === "completed" &&
          latestRecall.modelStatusAfterRecall === "re_testing"
        ) {
          effectiveStatus = "testing";
        }
      }

      const statusText = statusMap[effectiveStatus] || effectiveStatus;
      distribution[statusText] = distribution[statusText] || {
        count: 0,
        models: [],
      };
      distribution[statusText].count += 1;

      distribution[statusText].models.push({
        id: model.id,
        modelCode: model.modelCode,
        name: model.name,
        applicablePart: model.getApplicablePartText(),
        rdPhase: model.rdRecord ? phaseMap[model.rdRecord.currentPhase] : null,
        progress: model.rdRecord ? model.rdRecord.progress : 0,
        underRecall: hasActiveRecall,
      });

      if (model.rdRecord) {
        const phaseText =
          phaseMap[model.rdRecord.currentPhase] || model.rdRecord.currentPhase;
        phaseDistribution[phaseText] = phaseDistribution[phaseText] || 0;
        phaseDistribution[phaseText]++;
      }
    }

    return {
      byStatus: distribution,
      byRDPhase: phaseDistribution,
    };
  }

  static async getOverallFirstPassRate() {
    const allTests = await BenchTest.findAll({
      where: { deletedAt: null },
      attributes: [
        "id",
        "motorModelId",
        "testRound",
        "overallPass",
        "recallId",
      ],
      order: [
        ["motorModelId", "ASC"],
        ["testRound", "ASC"],
      ],
    });

    if (allTests.length === 0) {
      return {
        rate: "0%",
        firstPassCount: 0,
        totalModelsWithTests: 0,
        details: [],
      };
    }

    const modelTestGroups = {};
    allTests.forEach((test) => {
      if (!modelTestGroups[test.motorModelId]) {
        modelTestGroups[test.motorModelId] = [];
      }
      modelTestGroups[test.motorModelId].push(test);
    });

    let firstPassCount = 0;
    const details = [];

    for (const [modelId, tests] of Object.entries(modelTestGroups)) {
      const model = await MotorModel.findByPk(modelId);
      const originalTests = tests.filter((t) => !t.recallId);
      const baselineFirstTest =
        originalTests.length > 0 ? originalTests[0] : null;
      const isFirstPass = baselineFirstTest
        ? baselineFirstTest.overallPass
        : false;
      const hasRecallRetest = tests.some((t) => t.recallId);

      if (isFirstPass) {
        firstPassCount++;
      }

      details.push({
        modelId: parseInt(modelId),
        modelCode: model ? model.modelCode : "未知",
        modelName: model ? model.name : "未知",
        baselineFirstTestRound: baselineFirstTest
          ? baselineFirstTest.testRound
          : null,
        baselineFirstTestPass: isFirstPass,
        totalOriginalTestRounds: originalTests.length,
        totalRetestRounds: tests.length - originalTests.length,
        hasRecallRetest,
        eventuallyPassed: originalTests.some((t) => t.overallPass),
      });
    }

    const totalModels = Object.keys(modelTestGroups).length;
    const rate =
      totalModels > 0
        ? ((firstPassCount / totalModels) * 100).toFixed(2) + "%"
        : "0%";

    return {
      rate,
      firstPassCount,
      totalModelsWithTests: totalModels,
      details,
    };
  }

  static async getTestPassRateByModel(motorModelId) {
    const tests = await BenchTest.findAll({
      where: { motorModelId, deletedAt: null },
      order: [["testRound", "ASC"]],
    });

    if (tests.length === 0) {
      return {
        modelId: motorModelId,
        totalRounds: 0,
        passCount: 0,
        passRate: "0%",
        firstPass: false,
        baselineFirstPass: false,
        totalRetestRounds: 0,
        details: [],
      };
    }

    const originalTests = tests.filter((t) => !t.recallId);
    const retestRounds = tests.filter((t) => t.recallId);
    const passCount = originalTests.filter((t) => t.overallPass).length;
    const firstPass = tests[0].overallPass;
    const baselineFirstPass =
      originalTests.length > 0 ? originalTests[0].overallPass : false;

    return {
      modelId: motorModelId,
      totalRounds: tests.length,
      totalOriginalRounds: originalTests.length,
      totalRetestRounds: retestRounds.length,
      passCount,
      passRate:
        originalTests.length > 0
          ? ((passCount / originalTests.length) * 100).toFixed(2) + "%"
          : "0%",
      firstPass,
      baselineFirstPass,
      details: tests.map((t) => ({
        round: t.testRound,
        testCode: t.testCode,
        testDate: t.testDate,
        overallPass: t.overallPass,
        measuredPowerDensity: t.measuredPowerDensity,
        measuredControlResponse: t.measuredControlResponse,
        measuredLifespan: t.measuredLifespan,
        isRecallRetest: !!t.recallId,
      })),
    };
  }

  static async getFactorySupplyShare(startDate, endDate) {
    const factoryStats = await ProductionControlService.getFactorySupplyStats(
      startDate,
      endDate,
    );
    const totalQuantity = factoryStats.reduce(
      (sum, s) => sum + s.totalQuantity,
      0,
    );

    return {
      period: {
        startDate,
        endDate,
      },
      totalSupply: totalQuantity,
      factoryCount: factoryStats.length,
      distribution: factoryStats.map((s) => ({
        ...s,
        share: s.percentage,
      })),
    };
  }

  static async getSupplyByModel(motorModelId) {
    const orders = await SupplyOrder.findAll({
      where: {
        motorModelId,
        deletedAt: null,
        status: { [Op.ne]: "cancelled" },
      },
      include: [{ model: MotorModel, as: "motorModel" }],
    });

    const validOrders = orders.filter((o) => o.recallStatus !== "recalled");
    const factoryAggregation = {};
    let totalQuantity = 0;
    let deliveredQuantity = 0;
    let recalledQuantity = 0;
    let recoveredQuantity = 0;

    validOrders.forEach((order) => {
      const effectiveQty =
        order.recallStatus === "recovered" ? 0 : order.quantity;

      if (order.recallStatus === "recovered") {
        recoveredQuantity += order.quantity;
      }

      totalQuantity += effectiveQty;
      if (order.status === "delivered" && order.recallStatus !== "recovered") {
        deliveredQuantity += effectiveQty;
      }

      if (!factoryAggregation[order.factoryName]) {
        factoryAggregation[order.factoryName] = {
          factoryName: order.factoryName,
          totalQuantity: 0,
          orderCount: 0,
          deliveredQuantity: 0,
          recalledQuantity: 0,
          recoveredQuantity: 0,
        };
      }

      factoryAggregation[order.factoryName].totalQuantity += effectiveQty;
      factoryAggregation[order.factoryName].orderCount++;
      if (order.recallStatus === "recovered") {
        factoryAggregation[order.factoryName].recoveredQuantity +=
          order.quantity;
      }
      if (order.status === "delivered" && order.recallStatus !== "recovered") {
        factoryAggregation[order.factoryName].deliveredQuantity += effectiveQty;
      }
    });

    orders
      .filter((o) => o.recallStatus === "recalled")
      .forEach((o) => (recalledQuantity += o.quantity));

    const factoryList = Object.values(factoryAggregation)
      .map((f) => ({
        ...f,
        percentage:
          totalQuantity > 0
            ? ((f.totalQuantity / totalQuantity) * 100).toFixed(2) + "%"
            : "0%",
      }))
      .sort((a, b) => b.totalQuantity - a.totalQuantity);

    const model = await MotorModel.findByPk(motorModelId);

    return {
      model: model
        ? {
            id: model.id,
            modelCode: model.modelCode,
            name: model.name,
            status: model.getStatusText(),
          }
        : null,
      summary: {
        totalOrders: validOrders.length,
        totalQuantity,
        deliveredQuantity,
        pendingQuantity: totalQuantity - deliveredQuantity,
        recalledQuantity,
        recoveredQuantity,
        deliveryRate:
          totalQuantity > 0
            ? ((deliveredQuantity / totalQuantity) * 100).toFixed(2) + "%"
            : "0%",
      },
      factoryDistribution: factoryList,
    };
  }

  static async getRNDProgressReport() {
    const records = await RDRecord.findAll({
      where: { deletedAt: null },
      include: [{ model: MotorModel, as: "motorModel" }],
      order: [["progress", "DESC"]],
    });

    const phaseMap = {
      requirement: "需求分析",
      design: "方案设计",
      prototype: "原型制作",
      testing: "测试验证",
      completed: "研发完成",
    };

    const phaseSummary = {};
    const modelProgress = [];

    records.forEach((record) => {
      const phaseText = phaseMap[record.currentPhase] || record.currentPhase;

      if (!phaseSummary[phaseText]) {
        phaseSummary[phaseText] = {
          count: 0,
          avgProgress: 0,
          totalProgress: 0,
        };
      }
      phaseSummary[phaseText].count++;
      phaseSummary[phaseText].totalProgress += record.progress;

      modelProgress.push({
        modelCode: record.motorModel ? record.motorModel.modelCode : "未知",
        modelName: record.motorModel ? record.motorModel.name : "未知",
        projectCode: record.projectCode,
        projectName: record.projectName,
        currentPhase: phaseText,
        progress: record.progress,
        projectLeader: record.projectLeader,
        startDate: record.startDate,
        expectedEndDate: record.expectedEndDate,
        stuck: record.progress < 100 && record.currentPhase !== "completed",
      });
    });

    for (const phase of Object.keys(phaseSummary)) {
      phaseSummary[phase].avgProgress =
        (phaseSummary[phase].totalProgress / phaseSummary[phase].count).toFixed(
          1,
        ) + "%";
    }

    return {
      totalProjects: records.length,
      phaseSummary,
      modelProgress,
      stuckProjects: modelProgress.filter((p) => p.stuck),
    };
  }

  static async getCapacityUtilizationReport(productionPeriod) {
    const period =
      productionPeriod || ProductionControlService.getCurrentPeriod();
    const models = await MotorModel.findAll({
      where: {
        deletedAt: null,
        status: ["qualified", "production", "recall_suspended"],
      },
    });

    const report = [];
    let totalCapacity = 0;
    let totalAllocated = 0;

    for (const model of models) {
      const capacity = await ProductionControlService.getPeriodCapacity(
        model.id,
        period,
      );
      totalCapacity += capacity.capacity;
      totalAllocated += capacity.allocated;

      report.push({
        modelCode: model.modelCode,
        modelName: model.name,
        applicablePart: model.getApplicablePartText(),
        status: model.status,
        statusText: model.getStatusText(),
        isAcceptingOrders: model.isAcceptingOrders,
        ...capacity,
      });
    }

    return {
      period,
      totalCapacity,
      totalAllocated,
      totalRemaining: totalCapacity - totalAllocated,
      overallUtilization:
        totalCapacity > 0
          ? ((totalAllocated / totalCapacity) * 100).toFixed(2) + "%"
          : "0%",
      modelDetails: report,
    };
  }

  static async getRecallStatistics() {
    const recalls = await Recall.findAll({
      where: { deletedAt: null },
      include: [{ model: MotorModel, as: "motorModel" }],
      order: [["initiateDate", "DESC"]],
    });

    const totalRecalls = recalls.length;
    const completedRecalls = recalls.filter(
      (r) => r.status === "completed",
    ).length;
    const inProgressRecalls = recalls.filter((r) =>
      ["initiated", "in_progress"].includes(r.status),
    ).length;
    const cancelledRecalls = recalls.filter(
      (r) => r.status === "cancelled",
    ).length;

    const totalAffectedBatches = recalls.reduce(
      (sum, r) => sum + (r.affectedBatchCount || 0),
      0,
    );
    const totalAffectedQuantity = recalls.reduce(
      (sum, r) => sum + (r.affectedQuantity || 0),
      0,
    );
    const totalRecoveredQuantity = recalls.reduce(
      (sum, r) => sum + (r.recoveredQuantity || 0),
      0,
    );

    const levelDistribution = {};
    const levelTextMap = { critical: "严重", major: "主要", minor: "次要" };
    recalls.forEach((r) => {
      const text = levelTextMap[r.level] || r.level;
      levelDistribution[text] = (levelDistribution[text] || 0) + 1;
    });

    const byModel = {};
    recalls.forEach((r) => {
      const key = r.motorModelId;
      if (!byModel[key]) {
        byModel[key] = {
          modelId: r.motorModelId,
          modelCode: r.motorModel ? r.motorModel.modelCode : "未知",
          modelName: r.motorModel ? r.motorModel.name : "未知",
          recallCount: 0,
          affectedBatches: 0,
          affectedQuantity: 0,
          recoveredQuantity: 0,
        };
      }
      byModel[key].recallCount += 1;
      byModel[key].affectedBatches += r.affectedBatchCount || 0;
      byModel[key].affectedQuantity += r.affectedQuantity || 0;
      byModel[key].recoveredQuantity += r.recoveredQuantity || 0;
    });

    return {
      summary: {
        totalRecalls,
        completedRecalls,
        inProgressRecalls,
        cancelledRecalls,
        totalAffectedBatches,
        totalAffectedQuantity,
        totalRecoveredQuantity,
        overallRecoveryRate:
          totalAffectedQuantity > 0
            ? ((totalRecoveredQuantity / totalAffectedQuantity) * 100).toFixed(
                2,
              ) + "%"
            : "0%",
      },
      levelDistribution,
      byModel: Object.values(byModel).sort(
        (a, b) => b.recallCount - a.recallCount,
      ),
      recentRecalls: recalls.slice(0, 10).map((r) => ({
        id: r.id,
        recallCode: r.recallCode,
        modelCode: r.motorModel ? r.motorModel.modelCode : "未知",
        modelName: r.motorModel ? r.motorModel.name : "未知",
        level: r.level,
        levelText: r.getLevelText(),
        scope: r.scope,
        scopeText: r.getScopeText(),
        status: r.status,
        statusText: r.getStatusText(),
        affectedBatches: r.affectedBatchCount,
        affectedQuantity: r.affectedQuantity,
        recoveredQuantity: r.recoveredQuantity,
        initiateDate: r.initiateDate,
        reason: r.reason,
      })),
    };
  }

  static async getModelFailureRate() {
    const models = await MotorModel.findAll({
      where: { deletedAt: null },
      include: [
        { model: SupplyOrder, as: "supplyOrders" },
        { model: QualityTrace, as: "qualityTraces" },
      ],
    });

    const result = [];
    for (const model of models) {
      const validOrders = model.supplyOrders.filter(
        (o) =>
          o.status !== "cancelled" &&
          !o.deletedAt &&
          o.recallStatus !== "recalled",
      );
      const totalDelivered = validOrders
        .filter(
          (o) => o.status === "delivered" && o.recallStatus !== "recovered",
        )
        .reduce((sum, o) => sum + o.quantity, 0);
      const totalShipped = validOrders
        .filter(
          (o) =>
            ["shipped", "delivered"].includes(o.status) &&
            o.recallStatus !== "recovered",
        )
        .reduce((sum, o) => sum + o.quantity, 0);

      const traces = model.qualityTraces.filter((t) => !t.deletedAt);
      const faultQuantity = traces.reduce(
        (sum, t) => sum + (t.faultQuantity || 0),
        0,
      );
      const designDefectCount = traces.filter(
        (t) => t.conclusion === "design_defect",
      ).length;
      const processIssueCount = traces.filter(
        (t) => t.conclusion === "process_issue",
      ).length;
      const usageIssueCount = traces.filter(
        (t) => t.conclusion === "usage_issue",
      ).length;

      const recalledOrderCount = validOrders.filter(
        (o) => o.recallStatus === "recalled" || o.recallStatus === "recovered",
      ).length;

      result.push({
        modelId: model.id,
        modelCode: model.modelCode,
        modelName: model.name,
        status: model.status,
        statusText: model.getStatusText(),
        applicablePartText: model.getApplicablePartText(),
        totalDelivered,
        totalShipped,
        traceCount: traces.length,
        faultQuantity,
        designDefectCount,
        processIssueCount,
        usageIssueCount,
        recalledOrderCount,
        failureRateByDelivered:
          totalDelivered > 0
            ? ((faultQuantity / totalDelivered) * 100).toFixed(2) + "%"
            : "0%",
        failureRateByShipped:
          totalShipped > 0
            ? ((faultQuantity / totalShipped) * 100).toFixed(2) + "%"
            : "0%",
      });
    }

    const allTotalDelivered = result.reduce(
      (sum, r) => sum + r.totalDelivered,
      0,
    );
    const allTotalFault = result.reduce((sum, r) => sum + r.faultQuantity, 0);

    return {
      overall: {
        totalDelivered: allTotalDelivered,
        totalFaultQuantity: allTotalFault,
        overallFailureRate:
          allTotalDelivered > 0
            ? ((allTotalFault / allTotalDelivered) * 100).toFixed(2) + "%"
            : "0%",
      },
      byModel: result.sort((a, b) => {
        const aRate = parseFloat(a.failureRateByDelivered);
        const bRate = parseFloat(b.failureRateByDelivered);
        return bRate - aRate;
      }),
    };
  }

  static async getQualityTraceResponseStats() {
    const traces = await QualityTrace.findAll({
      where: {
        deletedAt: null,
        reportDate: { [Op.ne]: null },
        investigationStartDate: { [Op.ne]: null },
      },
      include: [{ model: MotorModel, as: "motorModel" }],
      order: [["reportDate", "DESC"]],
    });

    const responseHoursList = traces
      .map((t) => {
        const hours = t.getResponseHours();
        return {
          id: t.id,
          traceCode: t.traceCode,
          modelCode: t.motorModel ? t.motorModel.modelCode : "未知",
          modelName: t.motorModel ? t.motorModel.name : "未知",
          reportDate: t.reportDate,
          investigationStartDate: t.investigationStartDate,
          responseHours: hours,
          status: t.status,
          statusText: t.getStatusText(),
          conclusion: t.conclusion,
          conclusionText: t.conclusion ? t.getConclusionText() : null,
        };
      })
      .filter((r) => r.responseHours !== null);

    if (responseHoursList.length === 0) {
      return {
        summary: {
          totalTraces: traces.length,
          tracesWithResponse: 0,
          avgResponseHours: 0,
          maxResponseHours: 0,
          minResponseHours: 0,
        },
        withinSla: {},
        details: [],
      };
    }

    const hours = responseHoursList.map((r) => r.responseHours);
    const avgHours = hours.reduce((a, b) => a + b, 0) / hours.length;
    const maxHours = Math.max(...hours);
    const minHours = Math.min(...hours);

    const slaLevels = [
      { threshold: 1, label: "1小时内" },
      { threshold: 4, label: "4小时内" },
      { threshold: 8, label: "8小时内" },
      { threshold: 24, label: "24小时内" },
      { threshold: 72, label: "72小时内" },
      { threshold: Infinity, label: "超过72小时" },
    ];

    const withinSla = {};
    slaLevels.forEach((level, idx) => {
      let count;
      if (level.threshold === Infinity) {
        count = hours.filter((h) => h > 72).length;
      } else {
        const prevThreshold = idx > 0 ? slaLevels[idx - 1].threshold : 0;
        count = hours.filter(
          (h) => h > prevThreshold && h <= level.threshold,
        ).length;
      }
      withinSla[level.label] = {
        count,
        percentage: ((count / hours.length) * 100).toFixed(2) + "%",
      };
    });

    return {
      summary: {
        totalTraces: traces.length,
        tracesWithResponse: responseHoursList.length,
        avgResponseHours: Math.round(avgHours * 10) / 10,
        maxResponseHours: Math.round(maxHours * 10) / 10,
        minResponseHours: Math.round(minHours * 10) / 10,
      },
      withinSla,
      details: responseHoursList,
    };
  }

  static async getQualityDashboard() {
    const [recallStats, failureRateStats, traceResponseStats] =
      await Promise.all([
        this.getRecallStatistics(),
        this.getModelFailureRate(),
        this.getQualityTraceResponseStats(),
      ]);

    return {
      recall: recallStats,
      failureRate: failureRateStats,
      traceResponse: traceResponseStats,
    };
  }
}

module.exports = StatisticsService;

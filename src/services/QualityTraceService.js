const { Op } = require("sequelize");
const {
  QualityTrace,
  SupplyOrder,
  MotorModel,
  RDRecord,
  BenchTest,
  Recall,
} = require("../models");
const ComplianceJudgmentService = require("./ComplianceJudgmentService");

class QualityTraceService {
  static async createQualityTrace(traceData) {
    const supplyOrder = await SupplyOrder.findByPk(traceData.supplyOrderId);
    if (!supplyOrder) {
      throw new Error("关联的供货订单不存在");
    }

    const motorModel = await MotorModel.findByPk(traceData.motorModelId);
    if (!motorModel) {
      throw new Error("关联的电机型号不存在");
    }

    const existing = await QualityTrace.findOne({
      where: { traceCode: traceData.traceCode },
    });
    if (existing) {
      throw new Error(`追溯编号 ${traceData.traceCode} 已存在`);
    }

    const trace = await QualityTrace.create({
      ...traceData,
      status: "pending",
      relatedBenchTestId: supplyOrder.benchTestId || null,
    });

    return trace;
  }

  static async getQualityTraceList(query = {}) {
    const { status, motorModelId, supplyOrderId, factoryName, conclusion } =
      query;
    const where = { deletedAt: null };

    if (status) where.status = status;
    if (motorModelId) where.motorModelId = motorModelId;
    if (supplyOrderId) where.supplyOrderId = supplyOrderId;
    if (factoryName) where.factoryName = { [Op.like]: `%${factoryName}%` };
    if (conclusion) where.conclusion = conclusion;

    const traces = await QualityTrace.findAll({
      where,
      include: [
        {
          model: SupplyOrder,
          as: "supplyOrder",
          include: [
            { model: MotorModel, as: "motorModel" },
            { model: BenchTest, as: "benchTest" },
          ],
        },
        { model: MotorModel, as: "motorModel" },
        { model: BenchTest, as: "relatedBenchTest" },
        { model: Recall, as: "relatedRecall" },
      ],
      order: [["reportDate", "DESC"]],
    });

    return traces.map((t) => ({
      ...t.toJSON(),
      statusText: t.getStatusText(),
      faultLocationText: t.getFaultLocationText(),
      conclusionText: t.conclusion ? t.getConclusionText() : null,
      responseHours: t.getResponseHours(),
    }));
  }

  static async getQualityTraceDetail(id) {
    const trace = await QualityTrace.findByPk(id, {
      include: [
        {
          model: SupplyOrder,
          as: "supplyOrder",
          include: [
            { model: MotorModel, as: "motorModel" },
            { model: BenchTest, as: "benchTest" },
          ],
        },
        {
          model: MotorModel,
          as: "motorModel",
          include: [
            { model: RDRecord, as: "rdRecord" },
            {
              model: BenchTest,
              as: "benchTests",
              order: [["testRound", "DESC"]],
            },
          ],
        },
        { model: BenchTest, as: "relatedBenchTest" },
        { model: Recall, as: "relatedRecall" },
      ],
    });

    if (!trace) {
      throw new Error("追溯记录不存在");
    }

    return {
      ...trace.toJSON(),
      statusText: trace.getStatusText(),
      faultLocationText: trace.getFaultLocationText(),
      conclusionText: trace.conclusion ? trace.getConclusionText() : null,
      responseHours: trace.getResponseHours(),
    };
  }

  static async getTraceChain(id) {
    const trace = await QualityTrace.findByPk(id);
    if (!trace) {
      throw new Error("追溯记录不存在");
    }

    const supplyOrder = await SupplyOrder.findByPk(trace.supplyOrderId, {
      include: [{ model: BenchTest, as: "benchTest" }],
    });

    const motorModel = await MotorModel.findByPk(trace.motorModelId, {
      include: [
        { model: RDRecord, as: "rdRecord" },
        { model: BenchTest, as: "benchTests", order: [["testRound", "DESC"]] },
      ],
    });

    const relatedBenchTest = trace.relatedBenchTestId
      ? await BenchTest.findByPk(trace.relatedBenchTestId)
      : supplyOrder?.benchTest || null;

    return {
      trace: {
        id: trace.id,
        traceCode: trace.traceCode,
        faultSymptom: trace.faultSymptom,
        faultQuantity: trace.faultQuantity,
        reportDate: trace.reportDate,
      },
      supplyOrder: supplyOrder
        ? {
            id: supplyOrder.id,
            orderCode: supplyOrder.orderCode,
            batchCode: supplyOrder.batchCode,
            factoryName: supplyOrder.factoryName,
            quantity: supplyOrder.quantity,
            orderDate: supplyOrder.orderDate,
            actualDeliveryDate: supplyOrder.actualDeliveryDate,
            measuredParamsSnapshot: supplyOrder.getMeasuredParamsSnapshot(),
            recallStatus: supplyOrder.recallStatus,
            recallStatusText: supplyOrder.getRecallStatusText(),
          }
        : null,
      motorModel: motorModel
        ? {
            id: motorModel.id,
            modelCode: motorModel.modelCode,
            name: motorModel.name,
            status: motorModel.status,
            statusText: motorModel.getStatusText(),
            applicablePartText: motorModel.getApplicablePartText(),
            powerDensity: motorModel.powerDensity,
            ratedTorque: motorModel.ratedTorque,
            controlPrecision: motorModel.controlPrecision,
          }
        : null,
      rdRecord: motorModel?.rdRecord
        ? {
            id: motorModel.rdRecord.id,
            projectCode: motorModel.rdRecord.projectCode,
            projectName: motorModel.rdRecord.projectName,
            projectTarget: motorModel.rdRecord.projectTarget,
            targetPowerDensity: motorModel.rdRecord.targetPowerDensity,
            targetControlResponse: motorModel.rdRecord.targetControlResponse,
            targetLifespan: motorModel.rdRecord.targetLifespan,
            projectLeader: motorModel.rdRecord.projectLeader,
            currentPhaseText: motorModel.rdRecord.getCurrentPhaseText(),
            progress: motorModel.rdRecord.progress,
          }
        : null,
      relatedBenchTest: relatedBenchTest
        ? {
            id: relatedBenchTest.id,
            testCode: relatedBenchTest.testCode,
            testRound: relatedBenchTest.testRound,
            testDate: relatedBenchTest.testDate,
            tester: relatedBenchTest.tester,
            measuredPowerDensity: relatedBenchTest.measuredPowerDensity,
            measuredControlResponse: relatedBenchTest.measuredControlResponse,
            measuredLifespan: relatedBenchTest.measuredLifespan,
            powerDensityPass: relatedBenchTest.powerDensityPass,
            controlResponsePass: relatedBenchTest.controlResponsePass,
            lifespanPass: relatedBenchTest.lifespanPass,
            overallPass: relatedBenchTest.overallPass,
            failureReason: relatedBenchTest.failureReason,
          }
        : null,
      allBenchTests: motorModel?.benchTests
        ? motorModel.benchTests.map((t) => ({
            id: t.id,
            testCode: t.testCode,
            testRound: t.testRound,
            testDate: t.testDate,
            overallPass: t.overallPass,
            isCurrentBatch: t.id === relatedBenchTest?.id,
          }))
        : [],
      analysis: this.analyzeRootCause(
        trace,
        motorModel,
        relatedBenchTest,
        supplyOrder,
      ),
    };
  }

  static analyzeRootCause(trace, motorModel, benchTest, supplyOrder) {
    const suggestions = [];
    let likelihood = {
      designDefect: 0,
      processIssue: 0,
      usageIssue: 0,
    };

    if (benchTest) {
      if (!benchTest.overallPass) {
        likelihood.designDefect += 40;
        suggestions.push("该批次绑定的台架测试当时未完全通过，存在设计隐患");
      }

      const allPass = ComplianceJudgmentService.checkAllMetricsPass(benchTest);
      if (!allPass) {
        likelihood.designDefect += 20;
        suggestions.push("台架测试存在单项指标未达标情况");
      }
    } else {
      likelihood.processIssue += 20;
      suggestions.push("该批次未绑定台架测试记录，需核查出厂流程");
    }

    if (supplyOrder?.qualityInspection) {
      suggestions.push(`质检记录：${supplyOrder.qualityInspection}`);
    } else {
      likelihood.processIssue += 15;
      suggestions.push("缺少出厂质检记录");
    }

    if (trace.faultLocation === "on_site") {
      likelihood.usageIssue += 10;
      suggestions.push("现场使用场景需排查安装、负载、环境等因素");
    }

    if (motorModel?.status === "recall_suspended") {
      likelihood.designDefect += 30;
      suggestions.push("该型号已处于召回暂停状态，存在系统性风险");
    }

    const total =
      likelihood.designDefect + likelihood.processIssue + likelihood.usageIssue;
    const normalized =
      total > 0
        ? {
            designDefect: Math.round((likelihood.designDefect / total) * 100),
            processIssue: Math.round((likelihood.processIssue / total) * 100),
            usageIssue: Math.round((likelihood.usageIssue / total) * 100),
          }
        : { designDefect: 33, processIssue: 33, usageIssue: 34 };

    const sorted = Object.entries(normalized).sort((a, b) => b[1] - a[1]);
    const mostLikely = sorted[0][0];
    const mostLikelyText = {
      designDefect: "型号设计缺陷可能性较高",
      processIssue: "单批次工艺问题可能性较高",
      usageIssue: "使用不当可能性较高",
    }[mostLikely];

    return {
      likelihood: normalized,
      mostLikely,
      mostLikelyText,
      suggestions,
    };
  }

  static async updateQualityTraceStatus(id, updateData) {
    const trace = await QualityTrace.findByPk(id);
    if (!trace) {
      throw new Error("追溯记录不存在");
    }

    const validTransitions = {
      pending: ["investigating", "closed"],
      investigating: ["concluded", "closed"],
      concluded: ["closed"],
      closed: [],
    };

    if (!validTransitions[trace.status].includes(updateData.status)) {
      throw new Error(
        `无法从"${trace.getStatusText()}"变更为"${this.getStatusText(updateData.status)}"`,
      );
    }

    if (
      updateData.status === "investigating" &&
      !trace.investigationStartDate
    ) {
      updateData.investigationStartDate =
        updateData.investigationStartDate || new Date();
    }

    if (updateData.status === "concluded" && !updateData.conclusion) {
      throw new Error("给出结论时必须指定结论类型");
    }

    if (updateData.status === "concluded" && !trace.conclusionDate) {
      updateData.conclusionDate = updateData.conclusionDate || new Date();
    }

    await trace.update(updateData);
    return trace;
  }

  static async linkRecall(traceId, recallId) {
    const trace = await QualityTrace.findByPk(traceId);
    if (!trace) {
      throw new Error("追溯记录不存在");
    }

    const recall = await Recall.findByPk(recallId);
    if (!recall) {
      throw new Error("召回记录不存在");
    }

    await trace.update({
      recallId,
      isTriggeredRecall: true,
    });

    return trace;
  }

  static getStatusText(status) {
    const statusMap = {
      pending: "待处理",
      investigating: "调查中",
      concluded: "已结论",
      closed: "已关闭",
    };
    return statusMap[status] || status;
  }
}

module.exports = QualityTraceService;

const METRIC_RULES = [
  {
    key: "powerDensity",
    label: "功率密度",
    measuredField: "measuredPowerDensity",
    targetField: "targetPowerDensity",
    passField: "powerDensityPass",
    unit: " kW/kg",
    compare: (measured, target) => parseFloat(measured) >= parseFloat(target),
    formatFailure: (measured, target) =>
      `功率密度不达标: 实测${measured} kW/kg，目标≥${target} kW/kg`,
  },
  {
    key: "controlResponse",
    label: "控制响应",
    measuredField: "measuredControlResponse",
    targetField: "targetControlResponse",
    passField: "controlResponsePass",
    unit: "ms",
    compare: (measured, target) => parseInt(measured) <= parseInt(target),
    formatFailure: (measured, target) =>
      `控制响应不达标: 实测${measured}ms，目标≤${target}ms`,
  },
  {
    key: "lifespan",
    label: "寿命",
    measuredField: "measuredLifespan",
    targetField: "targetLifespan",
    passField: "lifespanPass",
    unit: "小时",
    compare: (measured, target) => parseInt(measured) >= parseInt(target),
    formatFailure: (measured, target) =>
      `寿命不达标: 实测${measured}小时，目标≥${target}小时`,
  },
];

class ComplianceJudgmentService {
  static getMetricRules() {
    return METRIC_RULES;
  }

  static async getTargetsByModelId(motorModelId) {
    const { RDRecord } = require("../models");
    const rdRecord = await RDRecord.findOne({
      where: { motorModelId, deletedAt: null },
    });
    if (!rdRecord) {
      throw new Error("该电机型号未关联研发记录，无法获取达标指标");
    }
    return {
      powerDensity: rdRecord.targetPowerDensity,
      controlResponse: rdRecord.targetControlResponse,
      lifespan: rdRecord.targetLifespan,
      raw: rdRecord,
    };
  }

  static judgeMetrics(measuredValues, targets) {
    const perMetric = {};
    const failures = [];
    let overallPass = true;

    for (const rule of METRIC_RULES) {
      const measured = measuredValues[rule.measuredField];
      const target = targets[rule.key];
      const pass = rule.compare(measured, target);
      perMetric[rule.passField] = pass;
      if (!pass) {
        overallPass = false;
        failures.push(rule.formatFailure(measured, target));
      }
    }

    return {
      perMetric,
      overallPass,
      failureReason: failures.length > 0 ? failures.join("; ") : null,
      failedLabels: failures.length > 0
        ? METRIC_RULES.filter((r) => !perMetric[r.passField]).map((r) => r.label)
        : [],
    };
  }

  static async judgeBenchTest(benchTest) {
    const targets = await this.getTargetsByModelId(benchTest.motorModelId);
    const judgment = this.judgeMetrics(
      {
        measuredPowerDensity: benchTest.measuredPowerDensity,
        measuredControlResponse: benchTest.measuredControlResponse,
        measuredLifespan: benchTest.measuredLifespan,
      },
      targets,
    );

    for (const [field, value] of Object.entries(judgment.perMetric)) {
      benchTest[field] = value;
    }
    benchTest.overallPass = judgment.overallPass;
    if (judgment.failureReason) {
      benchTest.failureReason = judgment.failureReason;
    }

    return { benchTest, judgment, targets };
  }

  static async getLatestTestResult(motorModelId) {
    const { BenchTest } = require("../models");
    const latestTest = await BenchTest.findOne({
      where: { motorModelId, deletedAt: null },
      order: [["testRound", "DESC"]],
    });
    return latestTest || null;
  }

  static async isModelPassedLatest(motorModelId) {
    const latestTest = await this.getLatestTestResult(motorModelId);
    if (!latestTest) {
      return {
        passed: false,
        reason: "该型号没有任何台架测试记录",
        latestTest: null,
        failedLabels: [],
      };
    }
    if (latestTest.overallPass) {
      return {
        passed: true,
        reason: null,
        latestTest,
        failedLabels: [],
      };
    }
    const failedLabels = METRIC_RULES
      .filter((r) => !latestTest[r.passField])
      .map((r) => r.label);
    return {
      passed: false,
      reason: `最新第${latestTest.testRound}轮台架测试未通过（${failedLabels.join("、")}未达标），需打回继续调试`,
      latestTest,
      failedLabels,
    };
  }

  static checkAllMetricsPass(benchTest) {
    return METRIC_RULES.every((rule) => benchTest[rule.passField]);
  }
}

module.exports = ComplianceJudgmentService;

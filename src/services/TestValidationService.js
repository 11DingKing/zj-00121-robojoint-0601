const { RDRecord, BenchTest, MotorModel, SupplyOrder } = require("../models");
const { Op } = require("sequelize");

class TestValidationService {
  static async evaluateTestResult(benchTest) {
    const rdRecord = await RDRecord.findOne({
      where: { motorModelId: benchTest.motorModelId },
    });

    if (!rdRecord) {
      throw new Error("该电机型号未关联研发记录，无法进行测试评估");
    }

    const targets = {
      powerDensity: rdRecord.targetPowerDensity,
      controlResponse: rdRecord.targetControlResponse,
      lifespan: rdRecord.targetLifespan,
    };

    benchTest.evaluateTest(targets);

    if (!benchTest.overallPass) {
      const failedItems = [];
      if (!benchTest.powerDensityPass) {
        failedItems.push(
          `功率密度不达标: 实测${benchTest.measuredPowerDensity} kW/kg，目标≥${targets.powerDensity} kW/kg`,
        );
      }
      if (!benchTest.controlResponsePass) {
        failedItems.push(
          `控制响应不达标: 实测${benchTest.measuredControlResponse}ms，目标≤${targets.controlResponse}ms`,
        );
      }
      if (!benchTest.lifespanPass) {
        failedItems.push(
          `寿命不达标: 实测${benchTest.measuredLifespan}小时，目标≥${targets.lifespan}小时`,
        );
      }
      benchTest.failureReason = failedItems.join("; ");
    }

    await benchTest.save();
    await this.updateMotorModelStatus(benchTest.motorModelId);

    return benchTest;
  }

  static async updateMotorModelStatus(motorModelId) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) return;

    const allTests = await BenchTest.findAll({
      where: { motorModelId },
      order: [["testRound", "DESC"]],
    });

    if (allTests.length === 0) {
      if (motorModel.status === "testing") {
        motorModel.status = "rnd";
        await motorModel.save();
      }
      return;
    }

    if (motorModel.status === "recall_suspended") {
      return;
    }

    const latestTest = allTests[0];

    if (latestTest.overallPass) {
      if (motorModel.status !== "production") {
        motorModel.status = "qualified";
      }
    } else {
      motorModel.status = "testing";
    }

    await motorModel.save();
  }

  static async canEnterProduction(motorModelId) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const allTests = await BenchTest.findAll({
      where: { motorModelId },
      order: [["testRound", "ASC"]],
    });

    if (allTests.length === 0) {
      return {
        allowed: false,
        reason:
          "该型号没有任何台架测试记录，必须先完成至少一轮台架测试才能进入供货阶段",
      };
    }

    const latestTest = allTests[allTests.length - 1];
    if (!latestTest.overallPass) {
      const failedItems = [];
      if (!latestTest.powerDensityPass) failedItems.push("功率密度");
      if (!latestTest.controlResponsePass) failedItems.push("控制响应");
      if (!latestTest.lifespanPass) failedItems.push("寿命");
      return {
        allowed: false,
        reason: `最新第${latestTest.testRound}轮台架测试未通过（${failedItems.join("、")}未达标），需打回继续调试，不能进入小批量供货`,
      };
    }

    if (
      motorModel.status !== "qualified" &&
      motorModel.status !== "production"
    ) {
      return {
        allowed: false,
        reason: `电机当前状态为"${motorModel.getStatusText()}"，需先通过台架测试验证达到"验证通过"状态`,
      };
    }

    return { allowed: true };
  }

  static async canTransitionToStatus(motorModelId, targetStatus) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const currentStatus = motorModel.status;

    if (targetStatus === "obsolete") {
      return { allowed: true };
    }

    if (targetStatus === "recall_suspended") {
      return { allowed: true, reason: "通过召回流程设置该状态" };
    }

    if (currentStatus === "recall_suspended") {
      if (targetStatus === "testing") {
        return { allowed: true, reason: "召回后进入重新台架验证" };
      }
      if (targetStatus === "production") {
        const allTests = await BenchTest.findAll({
          where: { motorModelId },
          order: [["testRound", "ASC"]],
        });
        if (allTests.length === 0) {
          return {
            allowed: false,
            reason: "召回后必须先通过重新台架验证才能恢复供货",
          };
        }
        const latestTest = allTests[allTests.length - 1];
        if (!latestTest.overallPass) {
          return {
            allowed: false,
            reason: "召回后最新台架测试未通过，不能恢复供货",
          };
        }
        return { allowed: true };
      }
      if (targetStatus === "rnd" || targetStatus === "qualified") {
        return { allowed: true };
      }
    }

    if (targetStatus === "qualified" || targetStatus === "production") {
      const allTests = await BenchTest.findAll({
        where: { motorModelId },
        order: [["testRound", "ASC"]],
      });

      if (allTests.length === 0) {
        return {
          allowed: false,
          reason:
            '该型号没有任何台架测试记录，不能变更为"验证通过"或"批量供货"状态',
        };
      }

      const latestTest = allTests[allTests.length - 1];
      if (!latestTest.overallPass) {
        const failedItems = [];
        if (!latestTest.powerDensityPass) failedItems.push("功率密度");
        if (!latestTest.controlResponsePass) failedItems.push("控制响应");
        if (!latestTest.lifespanPass) failedItems.push("寿命");
        return {
          allowed: false,
          reason: `最新第${latestTest.testRound}轮台架测试未通过（${failedItems.join("、")}未达标），不能变更为"验证通过"或"批量供货"状态，需打回继续调试`,
        };
      }
    }

    if (targetStatus === "rnd") {
      if (
        currentStatus === "production" ||
        currentStatus === "recall_suspended"
      ) {
        const activeOrders = await SupplyOrder.count({
          where: {
            motorModelId,
            status: {
              [Op.in]: ["pending", "producing", "shipped"],
            },
          },
        });
        if (activeOrders > 0) {
          return {
            allowed: false,
            reason: `该型号存在${activeOrders}张未完成的供货订单，不能退回"研发中"状态`,
          };
        }
      }
    }

    return { allowed: true };
  }

  static async getTestTargets(motorModelId) {
    const rdRecord = await RDRecord.findOne({
      where: { motorModelId },
    });

    if (!rdRecord) {
      throw new Error("未找到该型号的研发记录");
    }

    return {
      targetPowerDensity: rdRecord.targetPowerDensity,
      targetControlResponse: rdRecord.targetControlResponse,
      targetLifespan: rdRecord.targetLifespan,
    };
  }

  static async getTestHistory(motorModelId) {
    const tests = await BenchTest.findAll({
      where: { motorModelId },
      order: [["testRound", "ASC"]],
    });

    const originalTests = tests.filter((t) => !t.recallId);
    const retestRounds = tests.filter((t) => t.recallId);

    const history = tests.map((test) => ({
      round: test.testRound,
      testCode: test.testCode,
      testDate: test.testDate,
      measuredPowerDensity: test.measuredPowerDensity,
      measuredControlResponse: test.measuredControlResponse,
      measuredLifespan: test.measuredLifespan,
      overallPass: test.overallPass,
      failureReason: test.failureReason,
      isRecallRetest: !!test.recallId,
    }));

    const passCount = originalTests.filter((t) => t.overallPass).length;
    const firstPassIndex = originalTests.findIndex((t) => t.overallPass);

    return {
      totalRounds: tests.length,
      totalOriginalRounds: originalTests.length,
      totalRetestRounds: retestRounds.length,
      passCount,
      firstPassRound: firstPassIndex >= 0 ? firstPassIndex + 1 : null,
      baselineFirstPass:
        originalTests.length > 0 ? originalTests[0].overallPass : false,
      passRate:
        originalTests.length > 0
          ? ((passCount / originalTests.length) * 100).toFixed(2) + "%"
          : "0%",
      history,
    };
  }
}

module.exports = TestValidationService;

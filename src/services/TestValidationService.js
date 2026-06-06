const ComplianceJudgmentService = require("./ComplianceJudgmentService");
const ModelStageStateMachine = require("./ModelStageStateMachine");

class TestValidationService {
  static async evaluateTestResult(benchTest) {
    const { benchTest: evaluated } =
      await ComplianceJudgmentService.judgeBenchTest(benchTest);
    await evaluated.save();
    await ModelStageStateMachine.transitionAfterTestResult(
      evaluated.motorModelId,
    );
    return evaluated;
  }

  static async updateMotorModelStatus(motorModelId) {
    await ModelStageStateMachine.transitionAfterTestResult(motorModelId);
  }

  static async canEnterProduction(motorModelId) {
    return await ModelStageStateMachine.canEnterProduction(motorModelId);
  }

  static async canTransitionToStatus(motorModelId, targetStatus) {
    return await ModelStageStateMachine.canTransition(
      motorModelId,
      targetStatus,
    );
  }

  static async getTestTargets(motorModelId) {
    const targets =
      await ComplianceJudgmentService.getTargetsByModelId(motorModelId);
    return {
      targetPowerDensity: targets.powerDensity,
      targetControlResponse: targets.controlResponse,
      targetLifespan: targets.lifespan,
    };
  }

  static async getTestHistory(motorModelId) {
    const { BenchTest } = require("../models");
    const tests = await BenchTest.findAll({
      where: { motorModelId, deletedAt: null },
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

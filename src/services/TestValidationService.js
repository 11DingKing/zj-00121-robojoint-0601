const { RDRecord, BenchTest, MotorModel } = require('../models');

class TestValidationService {
  static async evaluateTestResult(benchTest) {
    const rdRecord = await RDRecord.findOne({
      where: { motorModelId: benchTest.motorModelId }
    });

    if (!rdRecord) {
      throw new Error('该电机型号未关联研发记录，无法进行测试评估');
    }

    const targets = {
      powerDensity: rdRecord.targetPowerDensity,
      controlResponse: rdRecord.targetControlResponse,
      lifespan: rdRecord.targetLifespan
    };

    benchTest.evaluateTest(targets);

    if (!benchTest.overallPass) {
      const failedItems = [];
      if (!benchTest.powerDensityPass) {
        failedItems.push(`功率密度不达标: 实测${benchTest.measuredPowerDensity} kW/kg，目标≥${targets.powerDensity} kW/kg`);
      }
      if (!benchTest.controlResponsePass) {
        failedItems.push(`控制响应不达标: 实测${benchTest.measuredControlResponse}ms，目标≤${targets.controlResponse}ms`);
      }
      if (!benchTest.lifespanPass) {
        failedItems.push(`寿命不达标: 实测${benchTest.measuredLifespan}小时，目标≥${targets.lifespan}小时`);
      }
      benchTest.failureReason = failedItems.join('; ');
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
      order: [['testRound', 'DESC']]
    });

    if (allTests.length === 0) {
      if (motorModel.status === 'testing') {
        motorModel.status = 'rnd';
        await motorModel.save();
      }
      return;
    }

    const latestTest = allTests[0];

    if (latestTest.overallPass) {
      motorModel.status = 'qualified';
    } else {
      motorModel.status = 'testing';
    }

    await motorModel.save();
  }

  static async canEnterProduction(motorModelId) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      return { allowed: false, reason: '电机型号不存在' };
    }

    if (motorModel.status !== 'qualified') {
      return {
        allowed: false,
        reason: `电机当前状态为"${motorModel.getStatusText()}"，需先通过台架测试验证`
      };
    }

    const passedTests = await BenchTest.findAll({
      where: {
        motorModelId,
        overallPass: true
      }
    });

    if (passedTests.length === 0) {
      return {
        allowed: false,
        reason: '没有通过的台架测试记录，无法进入小批量供货阶段'
      };
    }

    return { allowed: true };
  }

  static async getTestTargets(motorModelId) {
    const rdRecord = await RDRecord.findOne({
      where: { motorModelId }
    });

    if (!rdRecord) {
      throw new Error('未找到该型号的研发记录');
    }

    return {
      targetPowerDensity: rdRecord.targetPowerDensity,
      targetControlResponse: rdRecord.targetControlResponse,
      targetLifespan: rdRecord.targetLifespan
    };
  }

  static async getTestHistory(motorModelId) {
    const tests = await BenchTest.findAll({
      where: { motorModelId },
      order: [['testRound', 'ASC']]
    });

    const history = tests.map(test => ({
      round: test.testRound,
      testCode: test.testCode,
      testDate: test.testDate,
      measuredPowerDensity: test.measuredPowerDensity,
      measuredControlResponse: test.measuredControlResponse,
      measuredLifespan: test.measuredLifespan,
      overallPass: test.overallPass,
      failureReason: test.failureReason
    }));

    const passCount = tests.filter(t => t.overallPass).length;
    const firstPassIndex = tests.findIndex(t => t.overallPass);

    return {
      totalRounds: tests.length,
      passCount,
      firstPassRound: firstPassIndex >= 0 ? firstPassIndex + 1 : null,
      passRate: tests.length > 0 ? (passCount / tests.length * 100).toFixed(2) + '%' : '0%',
      history
    };
  }
}

module.exports = TestValidationService;

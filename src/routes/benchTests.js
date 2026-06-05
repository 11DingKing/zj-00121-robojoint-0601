const express = require('express');
const router = express.Router();
const { BenchTest, MotorModel, RDRecord } = require('../models');
const { benchTestSchema, validate } = require('../validations/schemas');
const TestValidationService = require('../services/TestValidationService');

router.get('/', async (req, res) => {
  try {
    const { motorModelId, overallPass, testRound } = req.query;
    const where = { deletedAt: null };

    if (motorModelId) where.motorModelId = motorModelId;
    if (overallPass !== undefined) where.overallPass = overallPass === 'true';
    if (testRound) where.testRound = testRound;

    const tests = await BenchTest.findAll({
      where,
      include: [
        {
          model: MotorModel,
          as: 'motorModel',
          include: [{ model: RDRecord, as: 'rdRecord' }]
        }
      ],
      order: [['testDate', 'DESC'], ['testRound', 'DESC']]
    });

    res.json({ success: true, data: tests });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const test = await BenchTest.findByPk(req.params.id, {
      include: [
        {
          model: MotorModel,
          as: 'motorModel',
          include: [{ model: RDRecord, as: 'rdRecord' }]
        }
      ]
    });

    if (!test) {
      return res.status(404).json({ success: false, error: '测试记录不存在' });
    }

    res.json({ success: true, data: test });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/targets/:motorModelId', async (req, res) => {
  try {
    const targets = await TestValidationService.getTestTargets(req.params.motorModelId);
    res.json({ success: true, data: targets });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/history/:motorModelId', async (req, res) => {
  try {
    const history = await TestValidationService.getTestHistory(req.params.motorModelId);
    res.json({ success: true, data: history });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const validation = validate(benchTestSchema, req.body);
    if (!validation.valid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    const motorModel = await MotorModel.findByPk(validation.value.motorModelId);
    if (!motorModel) {
      return res.status(400).json({ success: false, error: '关联的电机型号不存在' });
    }

    const rdRecord = await RDRecord.findOne({
      where: { motorModelId: validation.value.motorModelId }
    });
    if (!rdRecord) {
      return res.status(400).json({
        success: false,
        error: '该电机型号未关联研发记录，无法进行测试'
      });
    }

    const existing = await BenchTest.findOne({
      where: { testCode: validation.value.testCode }
    });
    if (existing) {
      return res.status(400).json({
        success: false,
        error: `测试编号 ${validation.value.testCode} 已存在`
      });
    }

    const existingRound = await BenchTest.findOne({
      where: {
        motorModelId: validation.value.motorModelId,
        testRound: validation.value.testRound
      }
    });
    if (existingRound) {
      return res.status(400).json({
        success: false,
        error: `该型号第 ${validation.value.testRound} 轮测试已存在`
      });
    }

    const benchTest = BenchTest.build(validation.value);
    const evaluatedTest = await TestValidationService.evaluateTestResult(benchTest);

    res.status(201).json({
      success: true,
      data: evaluatedTest,
      message: evaluatedTest.overallPass
        ? '测试通过，型号状态已更新为"验证通过"'
        : '测试未达标，需打回继续调试'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/re-evaluate/:id', async (req, res) => {
  try {
    const test = await BenchTest.findByPk(req.params.id);
    if (!test) {
      return res.status(404).json({ success: false, error: '测试记录不存在' });
    }

    const evaluatedTest = await TestValidationService.evaluateTestResult(test);

    res.json({
      success: true,
      data: evaluatedTest,
      message: evaluatedTest.overallPass
        ? '测试通过'
        : '测试未达标'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const test = await BenchTest.findByPk(req.params.id);
    if (!test) {
      return res.status(404).json({ success: false, error: '测试记录不存在' });
    }

    const validation = validate(benchTestSchema, req.body);
    if (!validation.valid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    if (validation.value.testCode !== test.testCode) {
      const existing = await BenchTest.findOne({
        where: { testCode: validation.value.testCode }
      });
      if (existing) {
        return res.status(400).json({
          success: false,
          error: `测试编号 ${validation.value.testCode} 已存在`
        });
      }
    }

    if (validation.value.motorModelId !== test.motorModelId ||
        validation.value.testRound !== test.testRound) {
      const existingRound = await BenchTest.findOne({
        where: {
          motorModelId: validation.value.motorModelId,
          testRound: validation.value.testRound
        }
      });
      if (existingRound && existingRound.id !== test.id) {
        return res.status(400).json({
          success: false,
          error: `该型号第 ${validation.value.testRound} 轮测试已存在`
        });
      }
    }

    await test.update(validation.value);
    const evaluatedTest = await TestValidationService.evaluateTestResult(test);

    res.json({
      success: true,
      data: evaluatedTest,
      message: evaluatedTest.overallPass
        ? '测试通过'
        : '测试未达标'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const test = await BenchTest.findByPk(req.params.id);
    if (!test) {
      return res.status(404).json({ success: false, error: '测试记录不存在' });
    }

    const motorModelId = test.motorModelId;
    await test.destroy();

    await TestValidationService.updateMotorModelStatus(motorModelId);

    res.json({ success: true, message: '删除成功，型号状态已重新评估' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

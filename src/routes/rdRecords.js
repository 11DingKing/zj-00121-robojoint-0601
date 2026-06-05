const express = require('express');
const router = express.Router();
const { RDRecord, MotorModel } = require('../models');
const { rdRecordSchema, validate } = require('../validations/schemas');

router.get('/', async (req, res) => {
  try {
    const { motorModelId, currentPhase } = req.query;
    const where = { deletedAt: null };

    if (motorModelId) where.motorModelId = motorModelId;
    if (currentPhase) where.currentPhase = currentPhase;

    const records = await RDRecord.findAll({
      where,
      include: [{ model: MotorModel, as: 'motorModel' }],
      order: [['createdAt', 'DESC']]
    });

    const result = records.map(r => ({
      ...r.toJSON(),
      currentPhaseText: r.getCurrentPhaseText(),
      patentPoints: r.getPatentPointsArray()
    }));

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const record = await RDRecord.findByPk(req.params.id, {
      include: [{ model: MotorModel, as: 'motorModel' }]
    });

    if (!record) {
      return res.status(404).json({ success: false, error: '研发记录不存在' });
    }

    res.json({
      success: true,
      data: {
        ...record.toJSON(),
        currentPhaseText: record.getCurrentPhaseText(),
        patentPoints: record.getPatentPointsArray()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const validation = validate(rdRecordSchema, req.body);
    if (!validation.valid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    const motorModel = await MotorModel.findByPk(validation.value.motorModelId);
    if (!motorModel) {
      return res.status(400).json({ success: false, error: '关联的电机型号不存在' });
    }

    const existing = await RDRecord.findOne({
      where: { projectCode: validation.value.projectCode }
    });
    if (existing) {
      return res.status(400).json({
        success: false,
        error: `项目编号 ${validation.value.projectCode} 已存在`
      });
    }

    const existingForModel = await RDRecord.findOne({
      where: { motorModelId: validation.value.motorModelId }
    });
    if (existingForModel) {
      return res.status(400).json({
        success: false,
        error: '该电机型号已关联研发记录，每款型号只能绑定一条研发记录'
      });
    }

    const data = { ...validation.value };
    if (Array.isArray(data.patentPoints)) {
      data.patentPoints = JSON.stringify(data.patentPoints);
    }

    const record = await RDRecord.create(data);

    res.status(201).json({
      success: true,
      data: {
        ...record.toJSON(),
        currentPhaseText: record.getCurrentPhaseText(),
        patentPoints: record.getPatentPointsArray()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const record = await RDRecord.findByPk(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: '研发记录不存在' });
    }

    const validation = validate(rdRecordSchema, req.body);
    if (!validation.valid) {
      return res.status(400).json({ success: false, errors: validation.errors });
    }

    if (validation.value.projectCode !== record.projectCode) {
      const existing = await RDRecord.findOne({
        where: { projectCode: validation.value.projectCode }
      });
      if (existing) {
        return res.status(400).json({
          success: false,
          error: `项目编号 ${validation.value.projectCode} 已存在`
        });
      }
    }

    if (validation.value.motorModelId !== record.motorModelId) {
      const existingForModel = await RDRecord.findOne({
        where: { motorModelId: validation.value.motorModelId }
      });
      if (existingForModel) {
        return res.status(400).json({
          success: false,
          error: '目标电机型号已关联其他研发记录'
        });
      }
    }

    const data = { ...validation.value };
    if (Array.isArray(data.patentPoints)) {
      data.patentPoints = JSON.stringify(data.patentPoints);
    }

    await record.update(data);

    res.json({
      success: true,
      data: {
        ...record.toJSON(),
        currentPhaseText: record.getCurrentPhaseText(),
        patentPoints: record.getPatentPointsArray()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.patch('/:id/progress', async (req, res) => {
  try {
    const { currentPhase, progress } = req.body;
    const record = await RDRecord.findByPk(req.params.id);

    if (!record) {
      return res.status(404).json({ success: false, error: '研发记录不存在' });
    }

    const updateData = {};
    if (currentPhase) {
      const validPhases = ['requirement', 'design', 'prototype', 'testing', 'completed'];
      if (!validPhases.includes(currentPhase)) {
        return res.status(400).json({ success: false, error: '无效的阶段值' });
      }
      updateData.currentPhase = currentPhase;
    }

    if (progress !== undefined) {
      if (progress < 0 || progress > 100) {
        return res.status(400).json({ success: false, error: '进度值必须在0-100之间' });
      }
      updateData.progress = progress;
    }

    if (currentPhase === 'completed') {
      updateData.progress = 100;
      updateData.actualEndDate = new Date();
    }

    await record.update(updateData);

    res.json({
      success: true,
      data: {
        ...record.toJSON(),
        currentPhaseText: record.getCurrentPhaseText()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const record = await RDRecord.findByPk(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: '研发记录不存在' });
    }

    await record.destroy();

    res.json({ success: true, message: '删除成功' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

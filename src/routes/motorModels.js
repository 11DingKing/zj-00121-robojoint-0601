const express = require("express");
const router = express.Router();
const { MotorModel, RDRecord, BenchTest, SupplyOrder } = require("../models");
const { motorModelSchema, validate } = require("../validations/schemas");
const TestValidationService = require("../services/TestValidationService");

router.get("/", async (req, res) => {
  try {
    const { status, applicablePart, includeDeleted } = req.query;
    const where = {};

    if (status) where.status = status;
    if (applicablePart) where.applicablePart = applicablePart;
    if (includeDeleted !== "true") where.deletedAt = null;

    const models = await MotorModel.findAll({
      where,
      include: [
        { model: RDRecord, as: "rdRecord" },
        {
          model: BenchTest,
          as: "benchTests",
          limit: 5,
          order: [["testRound", "DESC"]],
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    const result = models.map((m) => ({
      ...m.toJSON(),
      applicablePartText: m.getApplicablePartText(),
      statusText: m.getStatusText(),
    }));

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const model = await MotorModel.findByPk(req.params.id, {
      include: [
        { model: RDRecord, as: "rdRecord" },
        { model: BenchTest, as: "benchTests", order: [["testRound", "ASC"]] },
        {
          model: SupplyOrder,
          as: "supplyOrders",
          order: [["orderDate", "DESC"]],
        },
      ],
    });

    if (!model) {
      return res.status(404).json({ success: false, error: "电机型号不存在" });
    }

    const testHistory = await TestValidationService.getTestHistory(
      req.params.id,
    );

    res.json({
      success: true,
      data: {
        ...model.toJSON(),
        applicablePartText: model.getApplicablePartText(),
        statusText: model.getStatusText(),
        testHistory,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const validation = validate(motorModelSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const existing = await MotorModel.findOne({
      where: { modelCode: validation.value.modelCode },
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        error: `型号编码 ${validation.value.modelCode} 已存在`,
      });
    }

    const model = await MotorModel.create(validation.value);

    res.status(201).json({
      success: true,
      data: {
        ...model.toJSON(),
        applicablePartText: model.getApplicablePartText(),
        statusText: model.getStatusText(),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const model = await MotorModel.findByPk(req.params.id);
    if (!model) {
      return res.status(404).json({ success: false, error: "电机型号不存在" });
    }

    const validation = validate(motorModelSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    if (validation.value.modelCode !== model.modelCode) {
      const existing = await MotorModel.findOne({
        where: { modelCode: validation.value.modelCode },
      });
      if (existing) {
        return res.status(400).json({
          success: false,
          error: `型号编码 ${validation.value.modelCode} 已存在`,
        });
      }
    }

    await model.update(validation.value);

    res.json({
      success: true,
      data: {
        ...model.toJSON(),
        applicablePartText: model.getApplicablePartText(),
        statusText: model.getStatusText(),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = [
      "rnd",
      "testing",
      "qualified",
      "production",
      "recall_suspended",
      "obsolete",
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `无效的状态值，必须是: ${validStatuses.join(", ")}`,
      });
    }

    const model = await MotorModel.findByPk(req.params.id);
    if (!model) {
      return res.status(404).json({ success: false, error: "电机型号不存在" });
    }

    const transitionCheck = await TestValidationService.canTransitionToStatus(
      req.params.id,
      status,
    );
    if (!transitionCheck.allowed) {
      return res.status(400).json({
        success: false,
        error: transitionCheck.reason,
      });
    }

    const updateData = { status };

    if (status === "recall_suspended") {
      updateData.isAcceptingOrders = false;
    } else if (status === "production" || status === "qualified") {
      updateData.isAcceptingOrders = true;
      updateData.recallSuspendedReason = null;
    }

    await model.update(updateData);

    res.json({
      success: true,
      data: {
        ...model.toJSON(),
        statusText: model.getStatusText(),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const model = await MotorModel.findByPk(req.params.id);
    if (!model) {
      return res.status(404).json({ success: false, error: "电机型号不存在" });
    }

    await model.destroy();

    res.json({ success: true, message: "删除成功" });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

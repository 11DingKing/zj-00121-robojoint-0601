const express = require("express");
const router = express.Router();
const { Recall } = require("../models");
const {
  recallSchema,
  recallStatusUpdateSchema,
  validate,
} = require("../validations/schemas");
const RecallService = require("../services/RecallService");

router.get("/", async (req, res) => {
  try {
    const recalls = await RecallService.getRecallList(req.query);

    res.json({ success: true, data: recalls });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const recall = await RecallService.getRecallDetail(req.params.id);

    res.json({ success: true, data: recall });
  } catch (error) {
    const status = error.message.includes("不存在") ? 404 : 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const validation = validate(recallSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const recall = await RecallService.createRecall(validation.value);

    res.status(201).json({
      success: true,
      data: {
        ...recall.toJSON(),
        statusText: recall.getStatusText(),
        levelText: recall.getLevelText(),
        scopeText: recall.getScopeText(),
        progress: recall.getProgress(),
      },
      message: "召回发起成功，该型号已暂停接单，相关批次已标记召回",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const validation = validate(recallStatusUpdateSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const recall = await RecallService.updateRecallStatus(
      req.params.id,
      validation.value,
    );

    res.json({
      success: true,
      data: {
        ...recall.toJSON(),
        statusText: recall.getStatusText(),
        levelText: recall.getLevelText(),
        scopeText: recall.getScopeText(),
        modelStatusAfterRecallText: recall.modelStatusAfterRecall
          ? recall.getModelStatusAfterRecallText()
          : null,
        progress: recall.getProgress(),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/recovered-quantity", async (req, res) => {
  try {
    const { recoveredQuantity } = req.body;
    if (recoveredQuantity === undefined || recoveredQuantity === null) {
      return res
        .status(400)
        .json({ success: false, error: "回收数量不能为空" });
    }

    const recall = await RecallService.updateRecoveredQuantity(
      req.params.id,
      parseInt(recoveredQuantity),
    );

    res.json({
      success: true,
      data: {
        ...recall.toJSON(),
        progress: recall.getProgress(),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/orders/:orderId/recovered", async (req, res) => {
  try {
    const order = await RecallService.markOrderRecovered(
      req.params.id,
      req.params.orderId,
    );

    res.json({
      success: true,
      data: {
        ...order.toJSON(),
        recallStatusText: order.getRecallStatusText(),
      },
      message: "该批次已标记为回收处理完成",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const recall = await Recall.findByPk(req.params.id);
    if (!recall) {
      return res.status(404).json({ success: false, error: "召回记录不存在" });
    }

    if (recall.status !== "initiated" && recall.status !== "cancelled") {
      return res.status(400).json({
        success: false,
        error: "只能删除已发起或已取消状态的召回记录",
      });
    }

    await recall.destroy();

    res.json({ success: true, message: "删除成功" });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

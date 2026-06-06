const express = require("express");
const router = express.Router();
const { QualityTrace } = require("../models");
const {
  qualityTraceSchema,
  qualityTraceStatusUpdateSchema,
  validate,
} = require("../validations/schemas");
const QualityTraceService = require("../services/QualityTraceService");

router.get("/", async (req, res) => {
  try {
    const traces = await QualityTraceService.getQualityTraceList(req.query);

    res.json({ success: true, data: traces });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const trace = await QualityTraceService.getQualityTraceDetail(
      req.params.id,
    );

    res.json({ success: true, data: trace });
  } catch (error) {
    res.status(404).json({ success: false, error: error.message });
  }
});

router.get("/:id/chain", async (req, res) => {
  try {
    const chain = await QualityTraceService.getTraceChain(req.params.id);

    res.json({ success: true, data: chain });
  } catch (error) {
    const status = error.message.includes("不存在") ? 404 : 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const validation = validate(qualityTraceSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const trace = await QualityTraceService.createQualityTrace(
      validation.value,
    );

    res.status(201).json({
      success: true,
      data: {
        ...trace.toJSON(),
        statusText: trace.getStatusText(),
        faultLocationText: trace.getFaultLocationText(),
      },
      message: "质量追溯登记成功",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const validation = validate(qualityTraceStatusUpdateSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const trace = await QualityTraceService.updateQualityTraceStatus(
      req.params.id,
      validation.value,
    );

    res.json({
      success: true,
      data: {
        ...trace.toJSON(),
        statusText: trace.getStatusText(),
        faultLocationText: trace.getFaultLocationText(),
        conclusionText: trace.conclusion ? trace.getConclusionText() : null,
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/link-recall", async (req, res) => {
  try {
    const { recallId } = req.body;
    if (!recallId) {
      return res.status(400).json({ success: false, error: "召回ID不能为空" });
    }

    const trace = await QualityTraceService.linkRecall(req.params.id, recallId);

    res.json({
      success: true,
      data: {
        ...trace.toJSON(),
        statusText: trace.getStatusText(),
      },
      message: "已关联召回记录",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const trace = await QualityTrace.findByPk(req.params.id);
    if (!trace) {
      return res.status(404).json({ success: false, error: "追溯记录不存在" });
    }

    await trace.destroy();

    res.json({ success: true, message: "删除成功" });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

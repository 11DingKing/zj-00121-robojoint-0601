const express = require("express");
const router = express.Router();
const StatisticsService = require("../services/StatisticsService");

router.get("/overview", async (req, res) => {
  try {
    const stats = await StatisticsService.getOverallStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/models/status", async (req, res) => {
  try {
    const distribution = await StatisticsService.getModelStatusDistribution();
    res.json({ success: true, data: distribution });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/first-pass-rate", async (req, res) => {
  try {
    const rate = await StatisticsService.getOverallFirstPassRate();
    res.json({ success: true, data: rate });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/test-pass-rate/:motorModelId", async (req, res) => {
  try {
    const rate = await StatisticsService.getTestPassRateByModel(
      req.params.motorModelId,
    );
    res.json({ success: true, data: rate });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/factory-share", async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const share = await StatisticsService.getFactorySupplyShare(
      startDate,
      endDate,
    );
    res.json({ success: true, data: share });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/supply-by-model/:motorModelId", async (req, res) => {
  try {
    const supply = await StatisticsService.getSupplyByModel(
      req.params.motorModelId,
    );
    res.json({ success: true, data: supply });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/rnd-progress", async (req, res) => {
  try {
    const report = await StatisticsService.getRNDProgressReport();
    res.json({ success: true, data: report });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/capacity-utilization/:period?", async (req, res) => {
  try {
    const { period } = req.params;
    const report = await StatisticsService.getCapacityUtilizationReport(period);
    res.json({ success: true, data: report });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/recalls", async (req, res) => {
  try {
    const stats = await StatisticsService.getRecallStatistics();
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/failure-rate", async (req, res) => {
  try {
    const stats = await StatisticsService.getModelFailureRate();
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/trace-response", async (req, res) => {
  try {
    const stats = await StatisticsService.getQualityTraceResponseStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/quality-dashboard", async (req, res) => {
  try {
    const dashboard = await StatisticsService.getQualityDashboard();
    res.json({ success: true, data: dashboard });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/dashboard", async (req, res) => {
  try {
    const [overview, firstPassRate, rndProgress, capacity, qualityDashboard] =
      await Promise.all([
        StatisticsService.getOverallStats(),
        StatisticsService.getOverallFirstPassRate(),
        StatisticsService.getRNDProgressReport(),
        StatisticsService.getCapacityUtilizationReport(),
        StatisticsService.getQualityDashboard(),
      ]);

    res.json({
      success: true,
      data: {
        overview,
        firstPassRate,
        rndProgress,
        capacity,
        quality: qualityDashboard,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

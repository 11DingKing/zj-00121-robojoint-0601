require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");

const { initDatabase } = require("./models");

const motorModelsRoutes = require("./routes/motorModels");
const rdRecordsRoutes = require("./routes/rdRecords");
const benchTestsRoutes = require("./routes/benchTests");
const supplyOrdersRoutes = require("./routes/supplyOrders");
const statisticsRoutes = require("./routes/statistics");
const qualityTracesRoutes = require("./routes/qualityTraces");
const recallsRoutes = require("./routes/recalls");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const dataDir = path.join(__dirname, "../data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

app.use("/api/motor-models", motorModelsRoutes);
app.use("/api/rd-records", rdRecordsRoutes);
app.use("/api/bench-tests", benchTestsRoutes);
app.use("/api/supply-orders", supplyOrdersRoutes);
app.use("/api/statistics", statisticsRoutes);
app.use("/api/quality-traces", qualityTracesRoutes);
app.use("/api/recalls", recallsRoutes);

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "机器人关节电机全生命周期管理系统运行正常",
    timestamp: new Date().toISOString(),
    version: "1.1.0",
  });
});

app.get("/", (req, res) => {
  res.json({
    name: "RoboJoint Lifecycle Management System",
    description:
      "机器人关节电机全生命周期管理系统 - 从研发到供货的完整追踪，含质量追溯与召回",
    version: "1.1.0",
    endpoints: {
      health: "/api/health",
      motorModels: "/api/motor-models",
      rdRecords: "/api/rd-records",
      benchTests: "/api/bench-tests",
      supplyOrders: "/api/supply-orders",
      statistics: "/api/statistics",
      qualityTraces: "/api/quality-traces",
      recalls: "/api/recalls",
      qualityDashboard: "/api/statistics/quality-dashboard",
    },
  });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: "服务器内部错误",
    message: err.message,
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "接口不存在",
    path: req.path,
  });
});

const startServer = async () => {
  try {
    await initDatabase();
    app.listen(PORT, () => {
      console.log("========================================");
      console.log("  机器人关节电机全生命周期管理系统");
      console.log("  RoboJoint Lifecycle Management System");
      console.log("========================================");
      console.log(`  服务地址: http://localhost:${PORT}`);
      console.log(`  健康检查: http://localhost:${PORT}/api/health`);
      console.log(`  API 文档: http://localhost:${PORT}/`);
      console.log("========================================");
    });
  } catch (error) {
    console.error("服务器启动失败:", error);
    process.exit(1);
  }
};

startServer();

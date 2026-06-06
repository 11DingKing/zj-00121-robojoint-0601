const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const BenchTest = sequelize.define(
  "BenchTest",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    motorModelId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "motor_models",
        key: "id",
      },
      comment: "关联电机型号ID",
    },
    testRound: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: "测试轮次",
    },
    testCode: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      comment: "测试编号",
    },
    sampleCode: {
      type: DataTypes.STRING(50),
      allowNull: false,
      comment: "样机编号",
    },
    testDate: {
      type: DataTypes.DATE,
      allowNull: false,
      comment: "测试日期",
    },
    tester: {
      type: DataTypes.STRING(50),
      comment: "测试人员",
    },
    measuredPowerDensity: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      comment: "实测功率密度 (kW/kg)",
    },
    measuredControlResponse: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: "实测控制响应时间 (ms)",
    },
    measuredLifespan: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: "实测连续运行寿命 (小时)",
    },
    powerDensityPass: {
      type: DataTypes.BOOLEAN,
      comment: "功率密度是否达标",
    },
    controlResponsePass: {
      type: DataTypes.BOOLEAN,
      comment: "控制响应是否达标",
    },
    lifespanPass: {
      type: DataTypes.BOOLEAN,
      comment: "寿命是否达标",
    },
    overallPass: {
      type: DataTypes.BOOLEAN,
      comment: "综合是否通过",
    },
    failureReason: {
      type: DataTypes.TEXT,
      comment: "失败原因",
    },
    improvementSuggestions: {
      type: DataTypes.TEXT,
      comment: "改进建议",
    },
    testReport: {
      type: DataTypes.TEXT,
      comment: "测试报告摘要",
    },
    recallId: {
      type: DataTypes.INTEGER,
      references: {
        model: "recalls",
        key: "id",
      },
      comment: "关联召回记录ID（非空表示该轮为召回后重测）",
    },
  },
  {
    tableName: "bench_tests",
    timestamps: true,
    paranoid: true,
  },
);

BenchTest.prototype.evaluateTest = function (targets) {
  const ComplianceJudgmentService = require("../services/ComplianceJudgmentService");
  const judgment = ComplianceJudgmentService.judgeMetrics(
    {
      measuredPowerDensity: this.measuredPowerDensity,
      measuredControlResponse: this.measuredControlResponse,
      measuredLifespan: this.measuredLifespan,
    },
    targets,
  );
  for (const [field, value] of Object.entries(judgment.perMetric)) {
    this[field] = value;
  }
  this.overallPass = judgment.overallPass;
  return this.overallPass;
};

module.exports = BenchTest;

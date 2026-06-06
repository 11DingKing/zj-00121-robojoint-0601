const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const MotorModel = sequelize.define(
  "MotorModel",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    modelCode: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      comment: "电机型号编码",
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: "电机名称",
    },
    powerDensity: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      comment: "功率密度 (kW/kg)",
    },
    ratedTorque: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      comment: "额定扭矩 (N·m)",
    },
    controlPrecision: {
      type: DataTypes.DECIMAL(10, 4),
      allowNull: false,
      comment: "控制精度 (°)",
    },
    applicablePart: {
      type: DataTypes.ENUM("hip", "knee", "elbow", "wrist"),
      allowNull: false,
      comment: "适配部位: hip=髋, knee=膝, elbow=肘, wrist=腕",
    },
    status: {
      type: DataTypes.ENUM(
        "rnd",
        "testing",
        "qualified",
        "production",
        "recall_suspended",
        "obsolete",
      ),
      defaultValue: "rnd",
      comment:
        "状态: rnd=研发中, testing=测试中, qualified=验证通过, production=批量供货, recall_suspended=召回暂停, obsolete=淘汰",
    },
    isAcceptingOrders: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      comment: "是否接受新订单",
    },
    recallSuspendedReason: {
      type: DataTypes.TEXT,
      comment: "召回暂停接单原因",
    },
    productionCapacity: {
      type: DataTypes.INTEGER,
      defaultValue: 100,
      comment: "当期产能上限 (台/月)",
    },
    description: {
      type: DataTypes.TEXT,
      comment: "备注说明",
    },
  },
  {
    tableName: "motor_models",
    timestamps: true,
    paranoid: true,
  },
);

MotorModel.prototype.getApplicablePartText = function () {
  const partMap = {
    hip: "髋关节",
    knee: "膝关节",
    elbow: "肘关节",
    wrist: "腕关节",
  };
  return partMap[this.applicablePart] || this.applicablePart;
};

MotorModel.prototype.getStatusText = function () {
  const statusMap = {
    rnd: "研发中",
    testing: "测试中",
    qualified: "验证通过",
    production: "批量供货",
    recall_suspended: "召回暂停",
    obsolete: "已淘汰",
  };
  return statusMap[this.status] || this.status;
};

module.exports = MotorModel;

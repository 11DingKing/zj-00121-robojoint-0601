const sequelize = require("../config/database");
const MotorModel = require("./MotorModel");
const RDRecord = require("./RDRecord");
const BenchTest = require("./BenchTest");
const SupplyOrder = require("./SupplyOrder");
const QualityTrace = require("./QualityTrace");
const Recall = require("./Recall");

MotorModel.hasOne(RDRecord, { foreignKey: "motorModelId", as: "rdRecord" });
RDRecord.belongsTo(MotorModel, {
  foreignKey: "motorModelId",
  as: "motorModel",
});

MotorModel.hasMany(BenchTest, { foreignKey: "motorModelId", as: "benchTests" });
BenchTest.belongsTo(MotorModel, {
  foreignKey: "motorModelId",
  as: "motorModel",
});

MotorModel.hasMany(SupplyOrder, {
  foreignKey: "motorModelId",
  as: "supplyOrders",
});
SupplyOrder.belongsTo(MotorModel, {
  foreignKey: "motorModelId",
  as: "motorModel",
});

BenchTest.hasMany(SupplyOrder, {
  foreignKey: "benchTestId",
  as: "supplyOrders",
});
SupplyOrder.belongsTo(BenchTest, {
  foreignKey: "benchTestId",
  as: "benchTest",
});

MotorModel.hasMany(QualityTrace, {
  foreignKey: "motorModelId",
  as: "qualityTraces",
});
QualityTrace.belongsTo(MotorModel, {
  foreignKey: "motorModelId",
  as: "motorModel",
});

SupplyOrder.hasMany(QualityTrace, {
  foreignKey: "supplyOrderId",
  as: "qualityTraces",
});
QualityTrace.belongsTo(SupplyOrder, {
  foreignKey: "supplyOrderId",
  as: "supplyOrder",
});

BenchTest.hasMany(QualityTrace, {
  foreignKey: "relatedBenchTestId",
  as: "qualityTraces",
});
QualityTrace.belongsTo(BenchTest, {
  foreignKey: "relatedBenchTestId",
  as: "relatedBenchTest",
});

MotorModel.hasMany(Recall, { foreignKey: "motorModelId", as: "recalls" });
Recall.belongsTo(MotorModel, { foreignKey: "motorModelId", as: "motorModel" });

Recall.hasMany(BenchTest, { foreignKey: "recallId", as: "retestBenchTests" });
BenchTest.belongsTo(Recall, { foreignKey: "recallId", as: "relatedRecall" });

QualityTrace.hasOne(Recall, { foreignKey: "qualityTraceId", as: "recall" });
Recall.belongsTo(QualityTrace, {
  foreignKey: "qualityTraceId",
  as: "qualityTrace",
});

Recall.hasMany(SupplyOrder, { foreignKey: "recallId", as: "recalledOrders" });
SupplyOrder.belongsTo(Recall, { foreignKey: "recallId", as: "recall" });

QualityTrace.belongsTo(Recall, { foreignKey: "recallId", as: "relatedRecall" });

const initDatabase = async (forceSync = false) => {
  try {
    await sequelize.authenticate();
    console.log("数据库连接成功");
    if (forceSync) {
      await sequelize.sync({ force: true });
      console.log("数据库表重建完成");
    } else {
      await sequelize.sync();
      console.log("数据库表同步完成");
    }
  } catch (error) {
    console.error("数据库初始化失败:", error);
    throw error;
  }
};

module.exports = {
  sequelize,
  MotorModel,
  RDRecord,
  BenchTest,
  SupplyOrder,
  QualityTrace,
  Recall,
  initDatabase,
};

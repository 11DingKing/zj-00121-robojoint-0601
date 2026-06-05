const sequelize = require('../config/database');
const MotorModel = require('./MotorModel');
const RDRecord = require('./RDRecord');
const BenchTest = require('./BenchTest');
const SupplyOrder = require('./SupplyOrder');

MotorModel.hasOne(RDRecord, { foreignKey: 'motorModelId', as: 'rdRecord' });
RDRecord.belongsTo(MotorModel, { foreignKey: 'motorModelId', as: 'motorModel' });

MotorModel.hasMany(BenchTest, { foreignKey: 'motorModelId', as: 'benchTests' });
BenchTest.belongsTo(MotorModel, { foreignKey: 'motorModelId', as: 'motorModel' });

MotorModel.hasMany(SupplyOrder, { foreignKey: 'motorModelId', as: 'supplyOrders' });
SupplyOrder.belongsTo(MotorModel, { foreignKey: 'motorModelId', as: 'motorModel' });

const initDatabase = async (forceSync = false) => {
  try {
    await sequelize.authenticate();
    console.log('数据库连接成功');
    if (forceSync) {
      await sequelize.sync({ force: true });
      console.log('数据库表重建完成');
    } else {
      await sequelize.sync();
      console.log('数据库表同步完成');
    }
  } catch (error) {
    console.error('数据库初始化失败:', error);
    throw error;
  }
};

module.exports = {
  sequelize,
  MotorModel,
  RDRecord,
  BenchTest,
  SupplyOrder,
  initDatabase
};

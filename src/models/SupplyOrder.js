const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const SupplyOrder = sequelize.define('SupplyOrder', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  motorModelId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'motor_models',
      key: 'id'
    },
    comment: '关联电机型号ID'
  },
  orderCode: {
    type: DataTypes.STRING(50),
    allowNull: false,
    unique: true,
    comment: '订单编号'
  },
  batchCode: {
    type: DataTypes.STRING(50),
    allowNull: false,
    comment: '交付批次'
  },
  factoryName: {
    type: DataTypes.STRING(100),
    allowNull: false,
    comment: '整机厂名称'
  },
  factoryContact: {
    type: DataTypes.STRING(50),
    comment: '整机厂联系人'
  },
  factoryPhone: {
    type: DataTypes.STRING(20),
    comment: '联系电话'
  },
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
    comment: '订购数量'
  },
  unitPrice: {
    type: DataTypes.DECIMAL(12, 2),
    comment: '单价 (元)'
  },
  totalAmount: {
    type: DataTypes.DECIMAL(15, 2),
    comment: '总金额 (元)'
  },
  orderDate: {
    type: DataTypes.DATE,
    allowNull: false,
    comment: '下单日期'
  },
  scheduledDeliveryDate: {
    type: DataTypes.DATE,
    comment: '预计交付日期'
  },
  actualDeliveryDate: {
    type: DataTypes.DATE,
    comment: '实际交付日期'
  },
  status: {
    type: DataTypes.ENUM('pending', 'producing', 'shipped', 'delivered', 'cancelled'),
    defaultValue: 'pending',
    comment: '订单状态: pending=待排产, producing=生产中, shipped=已发货, delivered=已到货, cancelled=已取消'
  },
  isArrived: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    comment: '是否到货'
  },
  arrivalDate: {
    type: DataTypes.DATE,
    comment: '到货日期'
  },
  productionPeriod: {
    type: DataTypes.STRING(7),
    comment: '生产期 (YYYY-MM)'
  },
  qualityInspection: {
    type: DataTypes.TEXT,
    comment: '质检记录'
  },
  remarks: {
    type: DataTypes.TEXT,
    comment: '备注'
  }
}, {
  tableName: 'supply_orders',
  timestamps: true,
  paranoid: true
});

SupplyOrder.prototype.getStatusText = function() {
  const statusMap = {
    pending: '待排产',
    producing: '生产中',
    shipped: '已发货',
    delivered: '已到货',
    cancelled: '已取消'
  };
  return statusMap[this.status] || this.status;
};

module.exports = SupplyOrder;

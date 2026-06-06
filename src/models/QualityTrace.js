const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const QualityTrace = sequelize.define('QualityTrace', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  traceCode: {
    type: DataTypes.STRING(50),
    allowNull: false,
    unique: true,
    comment: '追溯编号'
  },
  supplyOrderId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'supply_orders',
      key: 'id'
    },
    comment: '关联供货订单ID'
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
  reporter: {
    type: DataTypes.STRING(50),
    allowNull: false,
    comment: '反馈人'
  },
  reportDate: {
    type: DataTypes.DATE,
    allowNull: false,
    comment: '反馈日期'
  },
  factoryName: {
    type: DataTypes.STRING(100),
    comment: '反馈整机厂名称'
  },
  faultSymptom: {
    type: DataTypes.TEXT,
    allowNull: false,
    comment: '故障现象描述'
  },
  faultQuantity: {
    type: DataTypes.INTEGER,
    defaultValue: 1,
    comment: '故障数量'
  },
  faultLocation: {
    type: DataTypes.ENUM('on_site', 'factory', 'testing'),
    defaultValue: 'on_site',
    comment: '故障发现场景: on_site=现场, factory=整机厂, testing=测试'
  },
  status: {
    type: DataTypes.ENUM('pending', 'investigating', 'concluded', 'closed'),
    defaultValue: 'pending',
    comment: '追溯状态: pending=待处理, investigating=调查中, concluded=已结论, closed=已关闭'
  },
  investigator: {
    type: DataTypes.STRING(50),
    comment: '调查负责人'
  },
  investigationStartDate: {
    type: DataTypes.DATE,
    comment: '调查开始日期'
  },
  conclusion: {
    type: DataTypes.ENUM('design_defect', 'process_issue', 'usage_issue', 'undetermined'),
    comment: '追溯结论: design_defect=型号设计缺陷, process_issue=单批次工艺问题, usage_issue=使用不当, undetermined=待确认'
  },
  conclusionDetail: {
    type: DataTypes.TEXT,
    comment: '结论详情'
  },
  conclusionDate: {
    type: DataTypes.DATE,
    comment: '结论日期'
  },
  relatedBenchTestId: {
    type: DataTypes.INTEGER,
    references: {
      model: 'bench_tests',
      key: 'id'
    },
    comment: '关联台架测试ID（该批次绑定的测试）'
  },
  handlingMeasures: {
    type: DataTypes.TEXT,
    comment: '处置措施'
  },
  isTriggeredRecall: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    comment: '是否触发召回'
  },
  recallId: {
    type: DataTypes.INTEGER,
    references: {
      model: 'recalls',
      key: 'id'
    },
    comment: '关联召回记录ID'
  },
  remarks: {
    type: DataTypes.TEXT,
    comment: '备注'
  }
}, {
  tableName: 'quality_traces',
  timestamps: true,
  paranoid: true
});

QualityTrace.prototype.getStatusText = function() {
  const statusMap = {
    pending: '待处理',
    investigating: '调查中',
    concluded: '已结论',
    closed: '已关闭'
  };
  return statusMap[this.status] || this.status;
};

QualityTrace.prototype.getFaultLocationText = function() {
  const locationMap = {
    on_site: '现场',
    factory: '整机厂',
    testing: '测试环节'
  };
  return locationMap[this.faultLocation] || this.faultLocation;
};

QualityTrace.prototype.getConclusionText = function() {
  const conclusionMap = {
    design_defect: '型号设计缺陷',
    process_issue: '单批次工艺问题',
    usage_issue: '使用不当',
    undetermined: '待确认'
  };
  return conclusionMap[this.conclusion] || this.conclusion;
};

QualityTrace.prototype.getResponseHours = function() {
  if (!this.reportDate || !this.investigationStartDate) return null;
  const diff = new Date(this.investigationStartDate) - new Date(this.reportDate);
  return Math.round(diff / (1000 * 60 * 60) * 10) / 10;
};

module.exports = QualityTrace;

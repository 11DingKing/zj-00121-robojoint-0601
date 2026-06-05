const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const RDRecord = sequelize.define('RDRecord', {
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
  projectCode: {
    type: DataTypes.STRING(50),
    allowNull: false,
    unique: true,
    comment: '研发项目编号'
  },
  projectName: {
    type: DataTypes.STRING(200),
    allowNull: false,
    comment: '项目名称'
  },
  projectTarget: {
    type: DataTypes.TEXT,
    allowNull: false,
    comment: '立项目标'
  },
  targetPowerDensity: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    comment: '目标功率密度 (kW/kg)'
  },
  targetControlResponse: {
    type: DataTypes.INTEGER,
    allowNull: false,
    comment: '目标控制响应时间 (ms)'
  },
  targetLifespan: {
    type: DataTypes.INTEGER,
    allowNull: false,
    comment: '目标连续运行寿命 (小时)'
  },
  patentPoints: {
    type: DataTypes.TEXT,
    comment: '已申请专利点 (JSON数组格式)'
  },
  projectLeader: {
    type: DataTypes.STRING(50),
    comment: '项目负责人'
  },
  startDate: {
    type: DataTypes.DATE,
    allowNull: false,
    comment: '立项日期'
  },
  expectedEndDate: {
    type: DataTypes.DATE,
    comment: '预计完成日期'
  },
  actualEndDate: {
    type: DataTypes.DATE,
    comment: '实际完成日期'
  },
  currentPhase: {
    type: DataTypes.ENUM('requirement', 'design', 'prototype', 'testing', 'completed'),
    defaultValue: 'requirement',
    comment: '当前阶段: requirement=需求分析, design=设计, prototype=原型, testing=测试, completed=完成'
  },
  progress: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    comment: '进度百分比 (%)'
  },
  remarks: {
    type: DataTypes.TEXT,
    comment: '备注'
  }
}, {
  tableName: 'rd_records',
  timestamps: true,
  paranoid: true
});

RDRecord.prototype.getCurrentPhaseText = function() {
  const phaseMap = {
    requirement: '需求分析',
    design: '方案设计',
    prototype: '原型制作',
    testing: '测试验证',
    completed: '研发完成'
  };
  return phaseMap[this.currentPhase] || this.currentPhase;
};

RDRecord.prototype.getPatentPointsArray = function() {
  try {
    return this.patentPoints ? JSON.parse(this.patentPoints) : [];
  } catch (e) {
    return [];
  }
};

module.exports = RDRecord;

const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Recall = sequelize.define(
  "Recall",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    recallCode: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
      comment: "召回编号",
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
    qualityTraceId: {
      type: DataTypes.INTEGER,
      references: {
        model: "quality_traces",
        key: "id",
      },
      comment: "关联质量追溯ID",
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: false,
      comment: "召回原因",
    },
    initiator: {
      type: DataTypes.STRING(50),
      allowNull: false,
      comment: "召回发起人",
    },
    initiateDate: {
      type: DataTypes.DATE,
      allowNull: false,
      comment: "发起日期",
    },
    level: {
      type: DataTypes.ENUM("critical", "major", "minor"),
      defaultValue: "major",
      comment: "召回级别: critical=严重, major=主要, minor=次要",
    },
    scope: {
      type: DataTypes.ENUM("in_transit", "delivered", "all"),
      defaultValue: "all",
      comment: "召回范围: in_transit=在途, delivered=已交付, all=全部",
    },
    status: {
      type: DataTypes.ENUM(
        "initiated",
        "in_progress",
        "completed",
        "cancelled",
      ),
      defaultValue: "initiated",
      comment:
        "召回状态: initiated=已发起, in_progress=进行中, completed=已完成, cancelled=已取消",
    },
    affectedBatchCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      comment: "受影响批次数",
    },
    affectedQuantity: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      comment: "受影响台数",
    },
    recoveredQuantity: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      comment: "已回收台数",
    },
    handlingPlan: {
      type: DataTypes.TEXT,
      comment: "处置方案",
    },
    completionDate: {
      type: DataTypes.DATE,
      comment: "完成日期",
    },
    modelStatusAfterRecall: {
      type: DataTypes.ENUM("suspended", "re_testing", "resumed", "obsolete"),
      comment:
        "召回后型号状态: suspended=暂停接单, re_testing=重新台架验证, resumed=恢复供货, obsolete=淘汰",
    },
    remarks: {
      type: DataTypes.TEXT,
      comment: "备注",
    },
  },
  {
    tableName: "recalls",
    timestamps: true,
    paranoid: true,
  },
);

Recall.prototype.getStatusText = function () {
  const statusMap = {
    initiated: "已发起",
    in_progress: "进行中",
    completed: "已完成",
    cancelled: "已取消",
  };
  return statusMap[this.status] || this.status;
};

Recall.prototype.getLevelText = function () {
  const levelMap = {
    critical: "严重",
    major: "主要",
    minor: "次要",
  };
  return levelMap[this.level] || this.level;
};

Recall.prototype.getScopeText = function () {
  const scopeMap = {
    in_transit: "在途批次",
    delivered: "已交付批次",
    all: "全部批次",
  };
  return scopeMap[this.scope] || this.scope;
};

Recall.prototype.getModelStatusAfterRecallText = function () {
  const statusMap = {
    suspended: "暂停接单",
    re_testing: "重新台架验证",
    resumed: "恢复供货",
    obsolete: "淘汰",
  };
  return statusMap[this.modelStatusAfterRecall] || this.modelStatusAfterRecall;
};

Recall.prototype.getProgress = function () {
  if (this.affectedQuantity === 0) return "0%";
  return (
    ((this.recoveredQuantity / this.affectedQuantity) * 100).toFixed(2) + "%"
  );
};

module.exports = Recall;

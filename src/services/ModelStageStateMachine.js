const { Op } = require("sequelize");

const ALL_STATUSES = [
  "rnd",
  "testing",
  "qualified",
  "production",
  "recall_suspended",
  "obsolete",
];

const STATUS_TEXT = {
  rnd: "研发中",
  testing: "测试中",
  qualified: "验证通过",
  production: "批量供货",
  recall_suspended: "召回暂停",
  obsolete: "已淘汰",
};

const STATUS_SIDE_EFFECTS = {
  recall_suspended: (data) => ({
    isAcceptingOrders: false,
    recallSuspendedReason: data?.reason || null,
  }),
  production: () => ({
    isAcceptingOrders: true,
    recallSuspendedReason: null,
  }),
  qualified: () => ({
    isAcceptingOrders: true,
    recallSuspendedReason: null,
  }),
  testing: (data) => ({
    isAcceptingOrders: data?.isAcceptingOrders ?? false,
    recallSuspendedReason: data?.recallSuspendedReason || null,
  }),
  rnd: () => ({
    isAcceptingOrders: false,
    recallSuspendedReason: null,
  }),
  obsolete: () => ({
    isAcceptingOrders: false,
    recallSuspendedReason: null,
  }),
};

let _deps = null;

function getDeps() {
  if (!_deps) {
    const models = require("../models");
    _deps = {
      MotorModel: models.MotorModel,
      SupplyOrder: models.SupplyOrder,
      BenchTest: models.BenchTest,
      Recall: models.Recall,
      RDRecord: models.RDRecord,
      ComplianceJudgmentService: require("./ComplianceJudgmentService"),
    };
  }
  return _deps;
}

class ModelStageStateMachine {
  static getAllStatuses() {
    return ALL_STATUSES;
  }

  static getStatusText(status) {
    return STATUS_TEXT[status] || status;
  }

  static async findModel(motorModelId) {
    const { MotorModel } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (!model) {
      throw new Error("电机型号不存在");
    }
    return model;
  }

  static async hasActiveUndeliveredOrders(motorModelId) {
    const { SupplyOrder } = getDeps();
    const count = await SupplyOrder.count({
      where: {
        motorModelId,
        status: { [Op.in]: ["pending", "producing", "shipped"] },
        deletedAt: null,
      },
    });
    return count > 0;
  }

  static async canTransition(motorModelId, targetStatus, context = {}) {
    const { MotorModel } = getDeps();
    if (!ALL_STATUSES.includes(targetStatus)) {
      return {
        allowed: false,
        reason: `无效的状态值，必须是: ${ALL_STATUSES.join(", ")}`,
      };
    }

    const model = await MotorModel.findByPk(motorModelId);
    if (!model) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const currentStatus = model.status;

    if (targetStatus === "obsolete") {
      return { allowed: true };
    }

    if (targetStatus === "recall_suspended") {
      return { allowed: true, reason: "通过召回流程设置该状态" };
    }

    if (currentStatus === "recall_suspended") {
      return await this._canTransitionFromRecallSuspended(
        motorModelId,
        targetStatus,
      );
    }

    if (targetStatus === "qualified" || targetStatus === "production") {
      const { ComplianceJudgmentService } = getDeps();
      const passCheck =
        await ComplianceJudgmentService.isModelPassedLatest(motorModelId);
      if (!passCheck.passed) {
        return {
          allowed: false,
          reason:
            targetStatus === "production"
              ? `${passCheck.reason}，不能进入小批量供货`
              : `${passCheck.reason}，不能变更为"验证通过"或"批量供货"状态`,
        };
      }
    }

    if (targetStatus === "rnd") {
      if (
        currentStatus === "production" ||
        currentStatus === "recall_suspended"
      ) {
        const hasActive = await this.hasActiveUndeliveredOrders(motorModelId);
        if (hasActive) {
          const { SupplyOrder } = getDeps();
          const count = await SupplyOrder.count({
            where: {
              motorModelId,
              status: { [Op.in]: ["pending", "producing", "shipped"] },
              deletedAt: null,
            },
          });
          return {
            allowed: false,
            reason: `该型号存在${count}张未完成的供货订单，不能退回"研发中"状态`,
          };
        }
      }
    }

    return { allowed: true };
  }

  static async _canTransitionFromRecallSuspended(motorModelId, targetStatus) {
    if (targetStatus === "testing") {
      return { allowed: true, reason: "召回后进入重新台架验证" };
    }

    if (targetStatus === "production") {
      const { ComplianceJudgmentService } = getDeps();
      const passCheck =
        await ComplianceJudgmentService.isModelPassedLatest(motorModelId);
      if (!passCheck.passed) {
        if (!passCheck.latestTest) {
          return {
            allowed: false,
            reason: "召回后必须先通过重新台架验证才能恢复供货",
          };
        }
        return {
          allowed: false,
          reason: "召回后最新台架测试未通过，不能恢复供货",
        };
      }
      return { allowed: true };
    }

    if (targetStatus === "rnd" || targetStatus === "qualified") {
      return { allowed: true };
    }

    return { allowed: true };
  }

  static async canEnterProduction(motorModelId) {
    const { MotorModel, ComplianceJudgmentService } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (!model) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const passCheck =
      await ComplianceJudgmentService.isModelPassedLatest(motorModelId);
    if (!passCheck.passed) {
      if (!passCheck.latestTest) {
        return {
          allowed: false,
          reason:
            "该型号没有任何台架测试记录，必须先完成至少一轮台架测试才能进入供货阶段",
        };
      }
      return {
        allowed: false,
        reason:
          passCheck.reason.replace("，需打回继续调试", "") +
          "，需打回继续调试，不能进入小批量供货",
      };
    }

    if (model.status !== "qualified" && model.status !== "production") {
      return {
        allowed: false,
        reason: `电机当前状态为"${model.getStatusText()}"，需先通过台架测试验证达到"验证通过"状态`,
      };
    }

    return { allowed: true };
  }

  static buildSideEffects(targetStatus, data = {}) {
    const builder = STATUS_SIDE_EFFECTS[targetStatus];
    return builder ? builder(data) : {};
  }

  static async transition(motorModelId, targetStatus, context = {}) {
    const check = await this.canTransition(motorModelId, targetStatus, context);
    if (!check.allowed) {
      throw new Error(check.reason);
    }

    const model = await this.findModel(motorModelId);
    const sideEffects = this.buildSideEffects(targetStatus, context);

    await model.update({ status: targetStatus, ...sideEffects });
    return model;
  }

  static async transitionAfterTestResult(motorModelId) {
    const { MotorModel, BenchTest } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (!model) return null;

    const allTests = await BenchTest.findAll({
      where: { motorModelId, deletedAt: null },
      order: [["testRound", "DESC"]],
    });

    if (allTests.length === 0) {
      if (model.status === "testing") {
        await model.update({ status: "rnd", ...this.buildSideEffects("rnd") });
      }
      return model;
    }

    if (model.status === "recall_suspended") {
      return model;
    }

    const latestTest = allTests[0];
    if (latestTest.overallPass) {
      if (model.status !== "production") {
        await model.update({
          status: "qualified",
          ...this.buildSideEffects("qualified"),
        });
      }
    } else {
      await model.update({
        status: "testing",
        ...this.buildSideEffects("testing", { isAcceptingOrders: false }),
      });
    }

    return model;
  }

  static async markFirstOrderEnteredProduction(motorModelId) {
    const { MotorModel } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (model && model.status === "qualified") {
      await model.update({
        status: "production",
        ...this.buildSideEffects("production"),
      });
    }
    return model;
  }

  static async suspendForRecall(motorModelId, recall) {
    return await this.transition(motorModelId, "recall_suspended", {
      reason: `召回暂停：${recall.reason}（召回编号：${recall.recallCode}）`,
    });
  }

  static async applyPostRecallDecision(motorModelId, decision, recall) {
    const { RDRecord } = getDeps();
    switch (decision) {
      case "suspended":
        return await this.transition(motorModelId, "recall_suspended", {
          reason: `召回后持续暂停（召回编号：${recall.recallCode}）`,
        });

      case "re_testing": {
        const model = await this.transition(motorModelId, "testing", {
          isAcceptingOrders: false,
          recallSuspendedReason: `召回后重新台架验证（原召回：${recall.recallCode}）`,
        });
        const rdRecord = await RDRecord.findOne({
          where: { motorModelId, deletedAt: null },
        });
        if (rdRecord && rdRecord.currentPhase === "completed") {
          await rdRecord.update({
            currentPhase: "testing",
            progress: Math.min(rdRecord.progress, 80),
            actualEndDate: null,
          });
        }
        return model;
      }

      case "resumed":
        return await this.transition(motorModelId, "production");

      case "obsolete":
        return await this.transition(motorModelId, "obsolete");

      default:
        return null;
    }
  }

  static async cancelRecallRestore(motorModelId, cancelledRecallId) {
    const { MotorModel, Recall } = getDeps();
    const otherActive = await Recall.findOne({
      where: {
        motorModelId,
        id: { [Op.ne]: cancelledRecallId },
        status: { [Op.in]: ["initiated", "in_progress"] },
        deletedAt: null,
      },
    });

    if (otherActive) return null;

    const model = await MotorModel.findByPk(motorModelId);
    if (model && model.status === "recall_suspended") {
      await model.update({
        status: "production",
        ...this.buildSideEffects("production"),
      });
    }
    return model;
  }
}

module.exports = ModelStageStateMachine;

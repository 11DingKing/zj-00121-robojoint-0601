const {
  Recall,
  MotorModel,
  SupplyOrder,
  QualityTrace,
  BenchTest,
  Op,
} = require("../models");

class RecallService {
  static async createRecall(recallData) {
    const motorModel = await MotorModel.findByPk(recallData.motorModelId);
    if (!motorModel) {
      throw new Error("关联的电机型号不存在");
    }

    const existing = await Recall.findOne({
      where: { recallCode: recallData.recallCode },
    });
    if (existing) {
      throw new Error(`召回编号 ${recallData.recallCode} 已存在`);
    }

    const activeRecall = await Recall.findOne({
      where: {
        motorModelId: recallData.motorModelId,
        status: { [Op.in]: ["initiated", "in_progress"] },
      },
    });
    if (activeRecall) {
      throw new Error(
        `该型号已存在进行中的召回（${activeRecall.recallCode}），不能重复发起`,
      );
    }

    const recall = await Recall.create({
      ...recallData,
      status: "initiated",
    });

    await this.markAffectedOrders(recall);
    await this.suspendModelOrders(recall);

    if (recallData.qualityTraceId) {
      await QualityTrace.update(
        { recallId: recall.id, isTriggeredRecall: true },
        { where: { id: recallData.qualityTraceId } },
      );
    }

    return recall;
  }

  static async markAffectedOrders(recall) {
    let orderStatusCondition = [];

    switch (recall.scope) {
      case "in_transit":
        orderStatusCondition = ["shipped", "producing", "pending"];
        break;
      case "delivered":
        orderStatusCondition = ["delivered"];
        break;
      case "all":
      default:
        orderStatusCondition = ["pending", "producing", "shipped", "delivered"];
    }

    const affectedOrders = await SupplyOrder.findAll({
      where: {
        motorModelId: recall.motorModelId,
        status: { [Op.in]: orderStatusCondition },
        deletedAt: null,
      },
    });

    let affectedQuantity = 0;
    for (const order of affectedOrders) {
      affectedQuantity += order.quantity;
      await order.update({
        recallStatus: "recalled",
        recallId: recall.id,
      });
    }

    await recall.update({
      affectedBatchCount: affectedOrders.length,
      affectedQuantity,
    });

    return { affectedOrders, affectedQuantity };
  }

  static async suspendModelOrders(recall) {
    const motorModel = await MotorModel.findByPk(recall.motorModelId);
    if (!motorModel) return;

    await motorModel.update({
      status: "recall_suspended",
      isAcceptingOrders: false,
      recallSuspendedReason: `召回暂停：${recall.reason}（召回编号：${recall.recallCode}）`,
    });
  }

  static async getRecallList(query = {}) {
    const { status, motorModelId, level, scope } = query;
    const where = { deletedAt: null };

    if (status) where.status = status;
    if (motorModelId) where.motorModelId = motorModelId;
    if (level) where.level = level;
    if (scope) where.scope = scope;

    const recalls = await Recall.findAll({
      where,
      include: [
        { model: MotorModel, as: "motorModel" },
        { model: QualityTrace, as: "qualityTrace" },
      ],
      order: [["initiateDate", "DESC"]],
    });

    return recalls.map((r) => ({
      ...r.toJSON(),
      statusText: r.getStatusText(),
      levelText: r.getLevelText(),
      scopeText: r.getScopeText(),
      modelStatusAfterRecallText: r.modelStatusAfterRecall
        ? r.getModelStatusAfterRecallText()
        : null,
      progress: r.getProgress(),
    }));
  }

  static async getRecallDetail(id) {
    const recall = await Recall.findByPk(id, {
      include: [
        { model: MotorModel, as: "motorModel" },
        { model: QualityTrace, as: "qualityTrace" },
        {
          model: SupplyOrder,
          as: "recalledOrders",
          include: [{ model: BenchTest, as: "benchTest" }],
        },
      ],
    });

    if (!recall) {
      throw new Error("召回记录不存在");
    }

    const recalledOrders = recall.recalledOrders || [];
    const ordersByStatus = {
      pending: [],
      producing: [],
      shipped: [],
      delivered: [],
      cancelled: [],
    };
    recalledOrders.forEach((o) => {
      if (ordersByStatus[o.status]) {
        ordersByStatus[o.status].push(o);
      }
    });

    return {
      ...recall.toJSON(),
      statusText: recall.getStatusText(),
      levelText: recall.getLevelText(),
      scopeText: recall.getScopeText(),
      modelStatusAfterRecallText: recall.modelStatusAfterRecall
        ? recall.getModelStatusAfterRecallText()
        : null,
      progress: recall.getProgress(),
      ordersSummary: {
        total: recalledOrders.length,
        byStatus: Object.fromEntries(
          Object.entries(ordersByStatus).map(([k, v]) => [k, v.length]),
        ),
        inTransit:
          ordersByStatus.producing.length + ordersByStatus.shipped.length,
        delivered: ordersByStatus.delivered.length,
      },
    };
  }

  static async updateRecallStatus(id, updateData) {
    const recall = await Recall.findByPk(id);
    if (!recall) {
      throw new Error("召回记录不存在");
    }

    const validTransitions = {
      initiated: ["in_progress", "cancelled"],
      in_progress: ["completed", "cancelled"],
      completed: [],
      cancelled: [],
    };

    if (!validTransitions[recall.status].includes(updateData.status)) {
      throw new Error(
        `无法从"${recall.getStatusText()}"变更为"${this.getStatusText(updateData.status)}"`,
      );
    }

    if (updateData.status === "completed") {
      if (!recall.completionDate && !updateData.completionDate) {
        updateData.completionDate = new Date();
      }

      const modelStatusAfter =
        updateData.modelStatusAfterRecall || recall.modelStatusAfterRecall;
      if (modelStatusAfter) {
        await this.applyPostRecallModelStatus(
          recall.motorModelId,
          modelStatusAfter,
          recall,
        );
      }
    }

    if (updateData.status === "cancelled") {
      await this.cancelRecall(recall);
    }

    await recall.update(updateData);
    return recall;
  }

  static async applyPostRecallModelStatus(
    motorModelId,
    statusDecision,
    recall,
  ) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) return;

    switch (statusDecision) {
      case "suspended":
        await motorModel.update({
          status: "recall_suspended",
          isAcceptingOrders: false,
        });
        break;

      case "re_testing":
        await motorModel.update({
          status: "testing",
          isAcceptingOrders: false,
          recallSuspendedReason: `召回后重新台架验证（原召回：${recall.recallCode}）`,
        });
        const rdRecord = await RDRecord.findOne({
          where: { motorModelId: motorModel.id, deletedAt: null },
        });
        if (rdRecord && rdRecord.currentPhase === "completed") {
          await rdRecord.update({
            currentPhase: "testing",
            progress: Math.min(rdRecord.progress, 80),
            actualEndDate: null,
          });
        }
        break;

      case "resumed":
        await motorModel.update({
          status: "production",
          isAcceptingOrders: true,
          recallSuspendedReason: null,
        });
        break;

      case "obsolete":
        await motorModel.update({
          status: "obsolete",
          isAcceptingOrders: false,
        });
        break;
    }
  }

  static async cancelRecall(recall) {
    const recalledOrders = await SupplyOrder.findAll({
      where: {
        recallId: recall.id,
        recallStatus: "recalled",
      },
    });

    for (const order of recalledOrders) {
      await order.update({
        recallStatus: "normal",
        recallId: null,
      });
    }

    const motorModel = await MotorModel.findByPk(recall.motorModelId);
    if (motorModel && motorModel.status === "recall_suspended") {
      const otherActiveRecall = await Recall.findOne({
        where: {
          motorModelId: recall.motorModelId,
          id: { [Op.ne]: recall.id },
          status: { [Op.in]: ["initiated", "in_progress"] },
        },
      });

      if (!otherActiveRecall) {
        await motorModel.update({
          status: "production",
          isAcceptingOrders: true,
          recallSuspendedReason: null,
        });
      }
    }
  }

  static async updateRecoveredQuantity(recallId, recoveredQuantity) {
    const recall = await Recall.findByPk(recallId);
    if (!recall) {
      throw new Error("召回记录不存在");
    }

    if (recoveredQuantity > recall.affectedQuantity) {
      throw new Error(`回收数量不能超过受影响总数 ${recall.affectedQuantity}`);
    }

    await recall.update({ recoveredQuantity });
    return recall;
  }

  static async markOrderRecovered(recallId, orderId) {
    const order = await SupplyOrder.findOne({
      where: { id: orderId, recallId },
    });
    if (!order) {
      throw new Error("该订单不属于此次召回");
    }

    await order.update({ recallStatus: "recovered" });

    const recall = await Recall.findByPk(recallId);
    const recoveredOrders = await SupplyOrder.findAll({
      where: { recallId, recallStatus: "recovered" },
    });
    const totalRecovered = recoveredOrders.reduce(
      (sum, o) => sum + o.quantity,
      0,
    );
    await recall.update({ recoveredQuantity: totalRecovered });

    return order;
  }

  static getStatusText(status) {
    const statusMap = {
      initiated: "已发起",
      in_progress: "进行中",
      completed: "已完成",
      cancelled: "已取消",
    };
    return statusMap[status] || status;
  }
}

module.exports = RecallService;

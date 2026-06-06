const { Op } = require("sequelize");

let _deps = null;

function getDeps() {
  if (!_deps) {
    const models = require("../models");
    _deps = {
      MotorModel: models.MotorModel,
      SupplyOrder: models.SupplyOrder,
    };
  }
  return _deps;
}

class ProductionCapacityLedger {
  static getCurrentPeriod() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }

  static async getModelCapacity(motorModelId) {
    const { MotorModel } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (!model) {
      throw new Error("电机型号不存在");
    }
    return model.productionCapacity;
  }

  static async _getPeriodOrders(
    motorModelId,
    productionPeriod,
    excludeOrderId = null,
  ) {
    const { SupplyOrder } = getDeps();
    const where = {
      motorModelId,
      productionPeriod,
      status: { [Op.ne]: "cancelled" },
      deletedAt: null,
    };
    if (excludeOrderId) {
      where.id = { [Op.ne]: excludeOrderId };
    }
    return await SupplyOrder.findAll({ where });
  }

  static sumQuantity(orders) {
    return orders.reduce((sum, o) => sum + (parseInt(o.quantity) || 0), 0);
  }

  static async getAllocatedQuantity(
    motorModelId,
    productionPeriod,
    excludeOrderId = null,
  ) {
    const orders = await this._getPeriodOrders(
      motorModelId,
      productionPeriod,
      excludeOrderId,
    );
    return this.sumQuantity(orders);
  }

  static async getPeriodLedger(
    motorModelId,
    productionPeriod,
    excludeOrderId = null,
  ) {
    const { MotorModel } = getDeps();
    const model = await MotorModel.findByPk(motorModelId);
    if (!model) {
      return { found: false, reason: "电机型号不存在" };
    }

    const capacity = model.productionCapacity;
    const orders = await this._getPeriodOrders(
      motorModelId,
      productionPeriod,
      excludeOrderId,
    );
    const allocated = this.sumQuantity(orders);
    const remaining = capacity - allocated;

    return {
      found: true,
      model,
      productionPeriod,
      capacity,
      allocated,
      remaining,
      utilization:
        capacity > 0 ? ((allocated / capacity) * 100).toFixed(2) + "%" : "0%",
      orders,
    };
  }

  static async checkAvailability(
    motorModelId,
    requestedQuantity,
    productionPeriod,
    excludeOrderId = null,
  ) {
    const ledger = await this.getPeriodLedger(
      motorModelId,
      productionPeriod,
      excludeOrderId,
    );
    if (!ledger.found) {
      return { allowed: false, reason: ledger.reason };
    }

    const qty = parseInt(requestedQuantity) || 0;
    const allocation = {
      capacity: ledger.capacity,
      allocated: ledger.allocated,
      remaining: ledger.remaining,
      requested: qty,
    };

    if (qty > ledger.remaining) {
      return {
        allowed: false,
        reason: `产能不足：${productionPeriod}期产能上限为${ledger.capacity}台，已分配${ledger.allocated}台，剩余${ledger.remaining}台，请求${qty}台超出产能`,
        currentAllocation: allocation,
      };
    }

    return {
      allowed: true,
      currentAllocation: allocation,
    };
  }

  static async getPeriodDetail(motorModelId, productionPeriod) {
    const ledger = await this.getPeriodLedger(motorModelId, productionPeriod);
    if (!ledger.found) {
      throw new Error(ledger.reason);
    }

    return {
      modelCode: ledger.model.modelCode,
      modelName: ledger.model.name,
      productionPeriod,
      capacity: ledger.capacity,
      allocated: ledger.allocated,
      remaining: ledger.remaining,
      utilization: ledger.utilization,
      orders: ledger.orders.map((o) => ({
        orderCode: o.orderCode,
        factoryName: o.factoryName,
        quantity: o.quantity,
        status: o.getStatusText(),
      })),
    };
  }

  static async getCumulative(
    motorModelId,
    startPeriod = null,
    endPeriod = null,
  ) {
    const { SupplyOrder } = getDeps();
    const where = {
      motorModelId,
      status: { [Op.ne]: "cancelled" },
      deletedAt: null,
    };

    if (startPeriod || endPeriod) {
      where.productionPeriod = {};
      if (startPeriod) where.productionPeriod[Op.gte] = startPeriod;
      if (endPeriod) where.productionPeriod[Op.lte] = endPeriod;
    }

    const orders = await SupplyOrder.findAll({ where });
    const totalQuantity = this.sumQuantity(orders);
    const deliveredQuantity = this.sumQuantity(
      orders.filter((o) => o.status === "delivered"),
    );

    return {
      totalQuantity,
      deliveredQuantity,
      pendingQuantity: totalQuantity - deliveredQuantity,
      orderCount: orders.length,
      orders: orders.map((o) => ({
        orderCode: o.orderCode,
        factoryName: o.factoryName,
        quantity: o.quantity,
        productionPeriod: o.productionPeriod,
        status: o.getStatusText(),
        isArrived: o.isArrived,
      })),
    };
  }

  static async getSupplyByModel(motorModelId) {
    const { MotorModel, SupplyOrder } = getDeps();
    const orders = await SupplyOrder.findAll({
      where: {
        motorModelId,
        deletedAt: null,
        status: { [Op.ne]: "cancelled" },
      },
      include: [{ model: MotorModel, as: "motorModel" }],
    });

    const validOrders = orders.filter((o) => o.recallStatus !== "recalled");
    const factoryAgg = {};
    let totalQuantity = 0;
    let deliveredQuantity = 0;
    let recalledQuantity = 0;
    let recoveredQuantity = 0;

    for (const order of validOrders) {
      const effectiveQty =
        order.recallStatus === "recovered" ? 0 : order.quantity;

      if (order.recallStatus === "recovered") {
        recoveredQuantity += order.quantity;
      }

      totalQuantity += effectiveQty;
      if (order.status === "delivered" && order.recallStatus !== "recovered") {
        deliveredQuantity += effectiveQty;
      }

      if (!factoryAgg[order.factoryName]) {
        factoryAgg[order.factoryName] = {
          factoryName: order.factoryName,
          totalQuantity: 0,
          orderCount: 0,
          deliveredQuantity: 0,
          recalledQuantity: 0,
          recoveredQuantity: 0,
        };
      }
      factoryAgg[order.factoryName].totalQuantity += effectiveQty;
      factoryAgg[order.factoryName].orderCount += 1;
      if (order.recallStatus === "recovered") {
        factoryAgg[order.factoryName].recoveredQuantity += order.quantity;
      }
      if (order.status === "delivered" && order.recallStatus !== "recovered") {
        factoryAgg[order.factoryName].deliveredQuantity += effectiveQty;
      }
    }

    orders
      .filter((o) => o.recallStatus === "recalled")
      .forEach((o) => (recalledQuantity += o.quantity));

    const model = await MotorModel.findByPk(motorModelId);

    return {
      model: model
        ? {
            id: model.id,
            modelCode: model.modelCode,
            name: model.name,
            status: model.getStatusText(),
          }
        : null,
      summary: {
        totalOrders: validOrders.length,
        totalQuantity,
        deliveredQuantity,
        pendingQuantity: totalQuantity - deliveredQuantity,
        recalledQuantity,
        recoveredQuantity,
        deliveryRate:
          totalQuantity > 0
            ? ((deliveredQuantity / totalQuantity) * 100).toFixed(2) + "%"
            : "0%",
      },
      factoryDistribution: Object.values(factoryAgg)
        .map((f) => ({
          ...f,
          percentage:
            totalQuantity > 0
              ? ((f.totalQuantity / totalQuantity) * 100).toFixed(2) + "%"
              : "0%",
        }))
        .sort((a, b) => b.totalQuantity - a.totalQuantity),
    };
  }

  static async getFailureRateQuantities(motorModel) {
    const validOrders = (motorModel.supplyOrders || []).filter(
      (o) =>
        o.status !== "cancelled" &&
        !o.deletedAt &&
        o.recallStatus !== "recalled",
    );
    const totalDelivered = this.sumQuantity(
      validOrders.filter(
        (o) => o.status === "delivered" && o.recallStatus !== "recovered",
      ),
    );
    const totalShipped = this.sumQuantity(
      validOrders.filter(
        (o) =>
          ["shipped", "delivered"].includes(o.status) &&
          o.recallStatus !== "recovered",
      ),
    );
    return { totalDelivered, totalShipped };
  }

  static async getFactorySupplyStats(startDate = null, endDate = null) {
    const { SupplyOrder } = getDeps();
    const where = {
      status: { [Op.ne]: "cancelled" },
      recallStatus: { [Op.ne]: "recalled" },
      deletedAt: null,
    };

    if (startDate || endDate) {
      where.orderDate = {};
      if (startDate) where.orderDate[Op.gte] = startDate;
      if (endDate) where.orderDate[Op.lte] = endDate;
    }

    const allOrders = await SupplyOrder.findAll({
      where,
      attributes: ["factoryName", "quantity", "id", "recallStatus"],
    });

    const factoryAgg = {};
    let totalAll = 0;

    for (const order of allOrders) {
      const effectiveQty =
        order.recallStatus === "recovered" ? 0 : order.quantity;
      if (effectiveQty <= 0) continue;

      if (!factoryAgg[order.factoryName]) {
        factoryAgg[order.factoryName] = {
          factoryName: order.factoryName,
          totalQuantity: 0,
          orderCount: 0,
        };
      }
      factoryAgg[order.factoryName].totalQuantity += effectiveQty;
      factoryAgg[order.factoryName].orderCount += 1;
      totalAll += effectiveQty;
    }

    return Object.values(factoryAgg)
      .map((s) => ({
        ...s,
        percentage:
          totalAll > 0
            ? ((s.totalQuantity / totalAll) * 100).toFixed(2) + "%"
            : "0%",
      }))
      .sort((a, b) => b.totalQuantity - a.totalQuantity);
  }
}

module.exports = ProductionCapacityLedger;

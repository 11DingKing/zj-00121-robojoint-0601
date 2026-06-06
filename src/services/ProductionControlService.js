const { SupplyOrder, MotorModel, BenchTest } = require("../models");
const TestValidationService = require("./TestValidationService");
const { Op, fn, col } = require("sequelize");

class ProductionControlService {
  static async createSupplyOrder(orderData) {
    const motorModel = await MotorModel.findByPk(orderData.motorModelId);
    if (!motorModel) {
      throw new Error("电机型号不存在");
    }

    if (!motorModel.isAcceptingOrders) {
      throw new Error(
        `该型号当前暂停接受新订单${motorModel.recallSuspendedReason ? "：" + motorModel.recallSuspendedReason : ""}`,
      );
    }

    if (motorModel.status === "recall_suspended") {
      throw new Error(
        `该型号处于召回暂停状态，不能接单${motorModel.recallSuspendedReason ? "：" + motorModel.recallSuspendedReason : ""}`,
      );
    }

    const validation = await TestValidationService.canEnterProduction(
      orderData.motorModelId,
    );
    if (!validation.allowed) {
      throw new Error(validation.reason);
    }

    const productionPeriod =
      orderData.productionPeriod || this.getCurrentPeriod();
    const capacityCheck = await this.checkCapacity(
      orderData.motorModelId,
      orderData.quantity,
      productionPeriod,
    );

    if (!capacityCheck.allowed) {
      throw new Error(capacityCheck.reason);
    }

    let benchTestId = orderData.benchTestId;
    let measuredParamsSnapshot = orderData.measuredParamsSnapshot;
    if (!benchTestId) {
      const latestPassedTest = await BenchTest.findOne({
        where: {
          motorModelId: orderData.motorModelId,
          overallPass: true,
        },
        order: [["testRound", "DESC"]],
      });
      if (latestPassedTest) {
        benchTestId = latestPassedTest.id;
        measuredParamsSnapshot = JSON.stringify({
          testRound: latestPassedTest.testRound,
          testCode: latestPassedTest.testCode,
          testDate: latestPassedTest.testDate,
          measuredPowerDensity: latestPassedTest.measuredPowerDensity,
          measuredControlResponse: latestPassedTest.measuredControlResponse,
          measuredLifespan: latestPassedTest.measuredLifespan,
        });
      }
    }

    const data = { ...orderData };
    if (data.unitPrice && data.quantity) {
      data.totalAmount = parseFloat(data.unitPrice) * parseInt(data.quantity);
    }
    if (benchTestId) data.benchTestId = benchTestId;
    if (measuredParamsSnapshot) {
      data.measuredParamsSnapshot =
        typeof measuredParamsSnapshot === "object"
          ? JSON.stringify(measuredParamsSnapshot)
          : measuredParamsSnapshot;
    }

    const order = await SupplyOrder.create({
      ...data,
      productionPeriod,
      status: "pending",
    });

    if (motorModel.status === "qualified") {
      motorModel.status = "production";
      await motorModel.save();
    }

    return order;
  }

  static async checkCapacity(
    motorModelId,
    requestedQuantity,
    productionPeriod,
  ) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const capacity = motorModel.productionCapacity;

    const existingOrders = await SupplyOrder.findAll({
      where: {
        motorModelId,
        productionPeriod,
        status: { [Op.ne]: "cancelled" },
      },
    });

    const allocatedQuantity = existingOrders.reduce(
      (sum, order) => sum + order.quantity,
      0,
    );
    const remainingCapacity = capacity - allocatedQuantity;

    if (requestedQuantity > remainingCapacity) {
      return {
        allowed: false,
        reason: `产能不足：${productionPeriod}期产能上限为${capacity}台，已分配${allocatedQuantity}台，剩余${remainingCapacity}台，请求${requestedQuantity}台超出产能`,
        currentAllocation: {
          capacity,
          allocated: allocatedQuantity,
          remaining: remainingCapacity,
          requested: requestedQuantity,
        },
      };
    }

    return {
      allowed: true,
      currentAllocation: {
        capacity,
        allocated: allocatedQuantity,
        remaining: remainingCapacity,
        requested: requestedQuantity,
      },
    };
  }

  static async getPeriodCapacity(motorModelId, productionPeriod) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      throw new Error("电机型号不存在");
    }

    const existingOrders = await SupplyOrder.findAll({
      where: {
        motorModelId,
        productionPeriod,
        status: { [Op.ne]: "cancelled" },
      },
    });

    const allocatedQuantity = existingOrders.reduce(
      (sum, order) => sum + order.quantity,
      0,
    );

    return {
      modelCode: motorModel.modelCode,
      modelName: motorModel.name,
      productionPeriod,
      capacity: motorModel.productionCapacity,
      allocated: allocatedQuantity,
      remaining: motorModel.productionCapacity - allocatedQuantity,
      utilization:
        ((allocatedQuantity / motorModel.productionCapacity) * 100).toFixed(2) +
        "%",
      orders: existingOrders.map((o) => ({
        orderCode: o.orderCode,
        factoryName: o.factoryName,
        quantity: o.quantity,
        status: o.getStatusText(),
      })),
    };
  }

  static async getCumulativeSupply(motorModelId, startPeriod, endPeriod) {
    const where = {
      motorModelId,
      status: { [Op.ne]: "cancelled" },
    };

    if (startPeriod) {
      where.productionPeriod = where.productionPeriod || {};
      where.productionPeriod[Op.gte] = startPeriod;
    }

    if (endPeriod) {
      where.productionPeriod = where.productionPeriod || {};
      where.productionPeriod[Op.lte] = endPeriod;
    }

    const orders = await SupplyOrder.findAll({ where });

    const totalQuantity = orders.reduce((sum, o) => sum + o.quantity, 0);
    const deliveredQuantity = orders
      .filter((o) => o.status === "delivered")
      .reduce((sum, o) => sum + o.quantity, 0);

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

  static async updateSupplyOrder(orderId, orderData) {
    const order = await SupplyOrder.findByPk(orderId);
    if (!order) {
      throw new Error("订单不存在");
    }

    if (order.status !== "pending") {
      throw new Error("只有待排产状态的订单可以修改");
    }

    const newMotorModelId =
      orderData.motorModelId !== undefined
        ? orderData.motorModelId
        : order.motorModelId;
    const newProductionPeriod =
      orderData.productionPeriod ||
      order.productionPeriod ||
      this.getCurrentPeriod();
    const newQuantity =
      orderData.quantity !== undefined ? orderData.quantity : order.quantity;

    if (newMotorModelId !== order.motorModelId) {
      const newMotorModel = await MotorModel.findByPk(newMotorModelId);
      if (!newMotorModel) {
        throw new Error("目标电机型号不存在");
      }
      if (
        !newMotorModel.isAcceptingOrders ||
        newMotorModel.status === "recall_suspended"
      ) {
        throw new Error(
          `目标型号当前暂停接受订单${newMotorModel.recallSuspendedReason ? "：" + newMotorModel.recallSuspendedReason : ""}`,
        );
      }
    }

    const motorModelChanged = newMotorModelId !== order.motorModelId;
    const periodChanged = newProductionPeriod !== order.productionPeriod;
    const quantityChanged = newQuantity !== order.quantity;

    if (motorModelChanged || periodChanged || quantityChanged) {
      if (motorModelChanged) {
        const validation =
          await TestValidationService.canEnterProduction(newMotorModelId);
        if (!validation.allowed) {
          throw new Error(validation.reason);
        }
      }

      const capacityCheck = await this.checkCapacityWithExclusion(
        newMotorModelId,
        newQuantity,
        newProductionPeriod,
        orderId,
      );

      if (!capacityCheck.allowed) {
        throw new Error(capacityCheck.reason);
      }
    }

    const data = { ...orderData };
    if (data.unitPrice !== undefined && newQuantity !== undefined) {
      data.totalAmount = parseFloat(data.unitPrice) * parseInt(newQuantity);
    } else if (
      data.unitPrice === undefined &&
      newQuantity !== undefined &&
      order.unitPrice
    ) {
      data.totalAmount = parseFloat(order.unitPrice) * parseInt(newQuantity);
    } else if (data.unitPrice !== undefined && order.quantity) {
      data.totalAmount = parseFloat(data.unitPrice) * parseInt(order.quantity);
    }

    if (!data.productionPeriod) {
      data.productionPeriod = newProductionPeriod;
    }

    await order.update(data);

    if (motorModelChanged) {
      const motorModel = await MotorModel.findByPk(newMotorModelId);
      if (motorModel && motorModel.status === "qualified") {
        motorModel.status = "production";
        await motorModel.save();
      }
    }

    return order;
  }

  static async checkCapacityWithExclusion(
    motorModelId,
    requestedQuantity,
    productionPeriod,
    excludeOrderId,
  ) {
    const motorModel = await MotorModel.findByPk(motorModelId);
    if (!motorModel) {
      return { allowed: false, reason: "电机型号不存在" };
    }

    const capacity = motorModel.productionCapacity;

    const where = {
      motorModelId,
      productionPeriod,
      status: { [Op.ne]: "cancelled" },
    };

    if (excludeOrderId) {
      where.id = { [Op.ne]: excludeOrderId };
    }

    const existingOrders = await SupplyOrder.findAll({ where });

    const allocatedQuantity = existingOrders.reduce(
      (sum, o) => sum + o.quantity,
      0,
    );
    const remainingCapacity = capacity - allocatedQuantity;

    if (requestedQuantity > remainingCapacity) {
      return {
        allowed: false,
        reason: `产能不足：${productionPeriod}期产能上限为${capacity}台，已分配${allocatedQuantity}台，剩余${remainingCapacity}台，请求${requestedQuantity}台超出产能`,
        currentAllocation: {
          capacity,
          allocated: allocatedQuantity,
          remaining: remainingCapacity,
          requested: requestedQuantity,
        },
      };
    }

    return {
      allowed: true,
      currentAllocation: {
        capacity,
        allocated: allocatedQuantity,
        remaining: remainingCapacity,
        requested: requestedQuantity,
      },
    };
  }

  static async updateOrderStatus(orderId, newStatus, arrivalInfo = {}) {
    const order = await SupplyOrder.findByPk(orderId);
    if (!order) {
      throw new Error("订单不存在");
    }

    const validTransitions = {
      pending: ["producing", "cancelled"],
      producing: ["shipped", "cancelled"],
      shipped: ["delivered", "cancelled"],
      delivered: [],
      cancelled: [],
    };

    if (!validTransitions[order.status].includes(newStatus)) {
      throw new Error(
        `无法从"${order.getStatusText()}"变更为"${this.getStatusText(newStatus)}"`,
      );
    }

    order.status = newStatus;

    if (newStatus === "delivered") {
      order.isArrived = true;
      order.arrivalDate = arrivalInfo.arrivalDate || new Date();
      order.actualDeliveryDate = order.arrivalDate;
    }

    if (newStatus === "shipped") {
      order.actualDeliveryDate = arrivalInfo.shipDate || new Date();
    }

    await order.save();
    return order;
  }

  static async getFactorySupplyStats(startDate, endDate) {
    const where = {
      status: { [Op.ne]: "cancelled" },
      recallStatus: { [Op.ne]: "recalled" },
    };

    if (startDate) {
      where.orderDate = where.orderDate || {};
      where.orderDate[Op.gte] = startDate;
    }

    if (endDate) {
      where.orderDate = where.orderDate || {};
      where.orderDate[Op.lte] = endDate;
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

  static getCurrentPeriod() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }

  static getStatusText(status) {
    const statusMap = {
      pending: "待排产",
      producing: "生产中",
      shipped: "已发货",
      delivered: "已到货",
      cancelled: "已取消",
    };
    return statusMap[status] || status;
  }
}

module.exports = ProductionControlService;

const { SupplyOrder, MotorModel, BenchTest } = require("../models");
const TestValidationService = require("./TestValidationService");
const ProductionCapacityLedger = require("./ProductionCapacityLedger");
const ModelStageStateMachine = require("./ModelStageStateMachine");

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
      orderData.productionPeriod || ProductionCapacityLedger.getCurrentPeriod();

    const capacityCheck = await ProductionCapacityLedger.checkAvailability(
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
          deletedAt: null,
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

    await ModelStageStateMachine.markFirstOrderEnteredProduction(
      orderData.motorModelId,
    );

    return order;
  }

  static async checkCapacity(
    motorModelId,
    requestedQuantity,
    productionPeriod,
  ) {
    return await ProductionCapacityLedger.checkAvailability(
      motorModelId,
      requestedQuantity,
      productionPeriod,
    );
  }

  static async getPeriodCapacity(motorModelId, productionPeriod) {
    return await ProductionCapacityLedger.getPeriodDetail(
      motorModelId,
      productionPeriod,
    );
  }

  static async getCumulativeSupply(motorModelId, startPeriod, endPeriod) {
    return await ProductionCapacityLedger.getCumulative(
      motorModelId,
      startPeriod,
      endPeriod,
    );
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
      ProductionCapacityLedger.getCurrentPeriod();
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

      const capacityCheck = await ProductionCapacityLedger.checkAvailability(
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
      await ModelStageStateMachine.markFirstOrderEnteredProduction(
        newMotorModelId,
      );
    }

    return order;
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
    return await ProductionCapacityLedger.getFactorySupplyStats(
      startDate,
      endDate,
    );
  }

  static getCurrentPeriod() {
    return ProductionCapacityLedger.getCurrentPeriod();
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

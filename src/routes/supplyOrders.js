const express = require("express");
const router = express.Router();
const { SupplyOrder, MotorModel } = require("../models");
const {
  supplyOrderSchema,
  orderStatusUpdateSchema,
  validate,
} = require("../validations/schemas");
const ProductionControlService = require("../services/ProductionControlService");

router.get("/", async (req, res) => {
  try {
    const { motorModelId, status, factoryName, productionPeriod } = req.query;
    const where = { deletedAt: null };

    if (motorModelId) where.motorModelId = motorModelId;
    if (status) where.status = status;
    if (factoryName) where.factoryName = factoryName;
    if (productionPeriod) where.productionPeriod = productionPeriod;

    const orders = await SupplyOrder.findAll({
      where,
      include: [{ model: MotorModel, as: "motorModel" }],
      order: [["orderDate", "DESC"]],
    });

    const result = orders.map((o) => ({
      ...o.toJSON(),
      statusText: o.getStatusText(),
    }));

    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const order = await SupplyOrder.findByPk(req.params.id, {
      include: [{ model: MotorModel, as: "motorModel" }],
    });

    if (!order) {
      return res.status(404).json({ success: false, error: "订单不存在" });
    }

    res.json({
      success: true,
      data: {
        ...order.toJSON(),
        statusText: order.getStatusText(),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/capacity/:motorModelId/:period?", async (req, res) => {
  try {
    const { motorModelId, period } = req.params;
    const productionPeriod =
      period || ProductionControlService.getCurrentPeriod();

    const capacity = await ProductionControlService.getPeriodCapacity(
      motorModelId,
      productionPeriod,
    );

    res.json({ success: true, data: capacity });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/cumulative/:motorModelId", async (req, res) => {
  try {
    const { motorModelId } = req.params;
    const { startPeriod, endPeriod } = req.query;

    const cumulative = await ProductionControlService.getCumulativeSupply(
      motorModelId,
      startPeriod,
      endPeriod,
    );

    res.json({ success: true, data: cumulative });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get(
  "/check-capacity/:motorModelId/:quantity/:period?",
  async (req, res) => {
    try {
      const { motorModelId, quantity, period } = req.params;
      const productionPeriod =
        period || ProductionControlService.getCurrentPeriod();

      const check = await ProductionControlService.checkCapacity(
        motorModelId,
        parseInt(quantity),
        productionPeriod,
      );

      res.json({ success: true, data: check });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  },
);

router.post("/", async (req, res) => {
  try {
    const validation = validate(supplyOrderSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const existing = await SupplyOrder.findOne({
      where: { orderCode: validation.value.orderCode },
    });
    if (existing) {
      return res.status(400).json({
        success: false,
        error: `订单编号 ${validation.value.orderCode} 已存在`,
      });
    }

    const data = { ...validation.value };
    if (data.unitPrice && data.quantity) {
      data.totalAmount = parseFloat(data.unitPrice) * parseInt(data.quantity);
    }

    const order = await ProductionControlService.createSupplyOrder(data);

    res.status(201).json({
      success: true,
      data: {
        ...order.toJSON(),
        statusText: order.getStatusText(),
      },
      message: "订单创建成功，已进入待排产状态",
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const validation = validate(orderStatusUpdateSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    const order = await ProductionControlService.updateOrderStatus(
      req.params.id,
      validation.value.status,
      {
        arrivalDate: validation.value.arrivalDate,
        shipDate: validation.value.shipDate,
      },
    );

    res.json({
      success: true,
      data: {
        ...order.toJSON(),
        statusText: order.getStatusText(),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const order = await SupplyOrder.findByPk(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, error: "订单不存在" });
    }

    if (order.status !== "pending") {
      return res.status(400).json({
        success: false,
        error: "只有待排产状态的订单可以修改",
      });
    }

    const validation = validate(supplyOrderSchema, req.body);
    if (!validation.valid) {
      return res
        .status(400)
        .json({ success: false, errors: validation.errors });
    }

    if (validation.value.orderCode !== order.orderCode) {
      const existing = await SupplyOrder.findOne({
        where: { orderCode: validation.value.orderCode },
      });
      if (existing) {
        return res.status(400).json({
          success: false,
          error: `订单编号 ${validation.value.orderCode} 已存在`,
        });
      }
    }

    const updatedOrder = await ProductionControlService.updateSupplyOrder(
      req.params.id,
      validation.value,
    );

    res.json({
      success: true,
      data: {
        ...updatedOrder.toJSON(),
        statusText: updatedOrder.getStatusText(),
      },
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const order = await SupplyOrder.findByPk(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, error: "订单不存在" });
    }

    if (order.status !== "pending" && order.status !== "cancelled") {
      return res.status(400).json({
        success: false,
        error: "只能删除待排产或已取消的订单",
      });
    }

    await order.destroy();

    res.json({ success: true, message: "删除成功" });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;

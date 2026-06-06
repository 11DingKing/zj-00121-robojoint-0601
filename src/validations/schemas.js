const Joi = require("joi");

const motorModelSchema = Joi.object({
  modelCode: Joi.string().max(50).required(),
  name: Joi.string().max(100).required(),
  powerDensity: Joi.number().positive().required(),
  ratedTorque: Joi.number().positive().required(),
  controlPrecision: Joi.number().positive().required(),
  applicablePart: Joi.string()
    .valid("hip", "knee", "elbow", "wrist")
    .required(),
  productionCapacity: Joi.number().integer().positive().default(100),
  description: Joi.string().allow(""),
});

const rdRecordSchema = Joi.object({
  motorModelId: Joi.number().integer().required(),
  projectCode: Joi.string().max(50).required(),
  projectName: Joi.string().max(200).required(),
  projectTarget: Joi.string().required(),
  targetPowerDensity: Joi.number().positive().required(),
  targetControlResponse: Joi.number().integer().positive().required(),
  targetLifespan: Joi.number().integer().positive().required(),
  patentPoints: Joi.alternatives().try(
    Joi.array().items(Joi.string()),
    Joi.string().allow(""),
  ),
  projectLeader: Joi.string().max(50).allow(""),
  startDate: Joi.date().required(),
  expectedEndDate: Joi.date().allow(null),
  currentPhase: Joi.string()
    .valid("requirement", "design", "prototype", "testing", "completed")
    .default("requirement"),
  progress: Joi.number().integer().min(0).max(100).default(0),
  remarks: Joi.string().allow(""),
});

const benchTestSchema = Joi.object({
  motorModelId: Joi.number().integer().required(),
  testRound: Joi.number().integer().positive().required(),
  testCode: Joi.string().max(50).required(),
  sampleCode: Joi.string().max(50).required(),
  testDate: Joi.date().required(),
  tester: Joi.string().max(50).allow(""),
  measuredPowerDensity: Joi.number().positive().required(),
  measuredControlResponse: Joi.number().integer().positive().required(),
  measuredLifespan: Joi.number().integer().positive().required(),
  improvementSuggestions: Joi.string().allow(""),
  testReport: Joi.string().allow(""),
  recallId: Joi.number().integer().allow(null),
});

const supplyOrderSchema = Joi.object({
  motorModelId: Joi.number().integer().required(),
  orderCode: Joi.string().max(50).required(),
  batchCode: Joi.string().max(50).required(),
  factoryName: Joi.string().max(100).required(),
  factoryContact: Joi.string().max(50).allow(""),
  factoryPhone: Joi.string().max(20).allow(""),
  quantity: Joi.number().integer().positive().required(),
  unitPrice: Joi.number().positive().allow(null),
  orderDate: Joi.date().required(),
  scheduledDeliveryDate: Joi.date().allow(null),
  productionPeriod: Joi.string()
    .pattern(/^\d{4}-\d{2}$/)
    .allow(""),
  benchTestId: Joi.number().integer().allow(null),
  measuredParamsSnapshot: Joi.alternatives().try(
    Joi.object(),
    Joi.string().allow(""),
  ),
  qualityInspection: Joi.string().allow(""),
  remarks: Joi.string().allow(""),
});

const orderStatusUpdateSchema = Joi.object({
  status: Joi.string()
    .valid("pending", "producing", "shipped", "delivered", "cancelled")
    .required(),
  arrivalDate: Joi.date().allow(null),
  shipDate: Joi.date().allow(null),
});

const qualityTraceSchema = Joi.object({
  traceCode: Joi.string().max(50).required(),
  supplyOrderId: Joi.number().integer().required(),
  motorModelId: Joi.number().integer().required(),
  reporter: Joi.string().max(50).required(),
  reportDate: Joi.date().required(),
  factoryName: Joi.string().max(100).allow(""),
  faultSymptom: Joi.string().required(),
  faultQuantity: Joi.number().integer().positive().default(1),
  faultLocation: Joi.string()
    .valid("on_site", "factory", "testing")
    .default("on_site"),
  remarks: Joi.string().allow(""),
});

const qualityTraceStatusUpdateSchema = Joi.object({
  status: Joi.string()
    .valid("pending", "investigating", "concluded", "closed")
    .required(),
  investigator: Joi.string().max(50).allow(""),
  investigationStartDate: Joi.date().allow(null),
  conclusion: Joi.string()
    .valid("design_defect", "process_issue", "usage_issue", "undetermined")
    .allow(null),
  conclusionDetail: Joi.string().allow(""),
  conclusionDate: Joi.date().allow(null),
  handlingMeasures: Joi.string().allow(""),
  isTriggeredRecall: Joi.boolean().default(false),
});

const recallSchema = Joi.object({
  recallCode: Joi.string().max(50).required(),
  motorModelId: Joi.number().integer().required(),
  qualityTraceId: Joi.number().integer().allow(null),
  reason: Joi.string().required(),
  initiator: Joi.string().max(50).required(),
  initiateDate: Joi.date().required(),
  level: Joi.string().valid("critical", "major", "minor").default("major"),
  scope: Joi.string().valid("in_transit", "delivered", "all").default("all"),
  handlingPlan: Joi.string().allow(""),
  modelStatusAfterRecall: Joi.string()
    .valid("suspended", "re_testing", "resumed", "obsolete")
    .allow(null),
  remarks: Joi.string().allow(""),
});

const recallStatusUpdateSchema = Joi.object({
  status: Joi.string()
    .valid("initiated", "in_progress", "completed", "cancelled")
    .required(),
  recoveredQuantity: Joi.number().integer().min(0).allow(null),
  completionDate: Joi.date().allow(null),
  handlingPlan: Joi.string().allow(""),
  remarks: Joi.string().allow(""),
});

const validate = (schema, data) => {
  const { error, value } = schema.validate(data, { abortEarly: false });
  if (error) {
    const errors = error.details.map((detail) => ({
      field: detail.path.join("."),
      message: detail.message,
    }));
    return { valid: false, errors };
  }
  return { valid: true, value };
};

module.exports = {
  motorModelSchema,
  rdRecordSchema,
  benchTestSchema,
  supplyOrderSchema,
  orderStatusUpdateSchema,
  qualityTraceSchema,
  qualityTraceStatusUpdateSchema,
  recallSchema,
  recallStatusUpdateSchema,
  validate,
};

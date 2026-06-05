const Joi = require('joi');

const motorModelSchema = Joi.object({
  modelCode: Joi.string().max(50).required(),
  name: Joi.string().max(100).required(),
  powerDensity: Joi.number().positive().required(),
  ratedTorque: Joi.number().positive().required(),
  controlPrecision: Joi.number().positive().required(),
  applicablePart: Joi.string().valid('hip', 'knee', 'elbow', 'wrist').required(),
  productionCapacity: Joi.number().integer().positive().default(100),
  description: Joi.string().allow('')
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
    Joi.string().allow('')
  ),
  projectLeader: Joi.string().max(50).allow(''),
  startDate: Joi.date().required(),
  expectedEndDate: Joi.date().allow(null),
  currentPhase: Joi.string()
    .valid('requirement', 'design', 'prototype', 'testing', 'completed')
    .default('requirement'),
  progress: Joi.number().integer().min(0).max(100).default(0),
  remarks: Joi.string().allow('')
});

const benchTestSchema = Joi.object({
  motorModelId: Joi.number().integer().required(),
  testRound: Joi.number().integer().positive().required(),
  testCode: Joi.string().max(50).required(),
  sampleCode: Joi.string().max(50).required(),
  testDate: Joi.date().required(),
  tester: Joi.string().max(50).allow(''),
  measuredPowerDensity: Joi.number().positive().required(),
  measuredControlResponse: Joi.number().integer().positive().required(),
  measuredLifespan: Joi.number().integer().positive().required(),
  improvementSuggestions: Joi.string().allow(''),
  testReport: Joi.string().allow('')
});

const supplyOrderSchema = Joi.object({
  motorModelId: Joi.number().integer().required(),
  orderCode: Joi.string().max(50).required(),
  batchCode: Joi.string().max(50).required(),
  factoryName: Joi.string().max(100).required(),
  factoryContact: Joi.string().max(50).allow(''),
  factoryPhone: Joi.string().max(20).allow(''),
  quantity: Joi.number().integer().positive().required(),
  unitPrice: Joi.number().positive().allow(null),
  orderDate: Joi.date().required(),
  scheduledDeliveryDate: Joi.date().allow(null),
  productionPeriod: Joi.string().pattern(/^\d{4}-\d{2}$/).allow(''),
  qualityInspection: Joi.string().allow(''),
  remarks: Joi.string().allow('')
});

const orderStatusUpdateSchema = Joi.object({
  status: Joi.string().valid('pending', 'producing', 'shipped', 'delivered', 'cancelled').required(),
  arrivalDate: Joi.date().allow(null),
  shipDate: Joi.date().allow(null)
});

const validate = (schema, data) => {
  const { error, value } = schema.validate(data, { abortEarly: false });
  if (error) {
    const errors = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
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
  validate
};

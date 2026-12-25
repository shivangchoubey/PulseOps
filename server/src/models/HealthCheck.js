import mongoose from 'mongoose';

const healthCheckSchema = new mongoose.Schema(
  {
    monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    checkedAt: { type: Date, required: true, default: Date.now },
    outcome: { type: String, enum: ['success', 'failure'], required: true },
    status: { type: String, enum: ['UP', 'DEGRADED', 'DOWN'], required: true },
    responseTimeMs: { type: Number, min: 0, default: null },
    statusCode: { type: Number, min: 100, max: 599, default: null },
    errorCategory: {
      type: String,
      enum: ['timeout', 'dns_failure', 'connection_failure', 'unsafe_destination', 'unexpected_status', 'request_failure'],
      default: null,
    },
    errorMessage: { type: String, maxlength: 160, default: null },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

healthCheckSchema.index({ monitorId: 1, checkedAt: -1 });
healthCheckSchema.index({ userId: 1, checkedAt: -1 });
healthCheckSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const HealthCheck = mongoose.models.HealthCheck
  || mongoose.model('HealthCheck', healthCheckSchema);

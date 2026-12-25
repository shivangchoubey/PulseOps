import mongoose from 'mongoose';

const monitorSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    url: { type: String, required: true, maxlength: 2048 },
    type: { type: String, enum: ['website', 'api'], required: true },
    provider: { type: String, enum: ['render', 'vercel', 'railway', 'other'], required: true },
    tier: { type: String, enum: ['free', 'paid'], required: true },
    method: { type: String, enum: ['GET'], default: 'GET', immutable: true },
    expectedStatusCodes: {
      type: [{ type: Number, min: 100, max: 599 }],
      default: [200],
      validate: [(codes) => codes.length >= 1 && codes.length <= 20, 'Provide between 1 and 20 expected status codes.'],
    },
    policy: {
      intervalSeconds: { type: Number, required: true },
      timeoutMs: { type: Number, required: true },
      degradedThresholdMs: { type: Number, required: true },
      policyVersion: { type: String, required: true },
    },
    status: { type: String, enum: ['UNKNOWN', 'UP', 'DOWN', 'DEGRADED', 'PAUSED'], default: 'UNKNOWN' },
    isActive: { type: Boolean, default: true },
    failureCount: { type: Number, min: 0, default: 0 },
    successCount: { type: Number, min: 0, default: 0 },
    lastCheckedAt: { type: Date, default: null },
    nextCheckAt: { type: Date, default: Date.now },
    lastStatusCode: { type: Number, min: 100, max: 599, default: null },
    lastResponseTimeMs: { type: Number, min: 0, default: null },
    checkLeaseToken: { type: String, default: null, select: false },
    leaseExpiresAt: { type: Date, default: null, select: false },
  },
  { timestamps: true, versionKey: false, toJSON: { virtuals: true } },
);

monitorSchema.index({ userId: 1, createdAt: -1 });
monitorSchema.index({ isActive: 1, nextCheckAt: 1, leaseExpiresAt: 1 });

export const Monitor = mongoose.models.Monitor || mongoose.model('Monitor', monitorSchema);

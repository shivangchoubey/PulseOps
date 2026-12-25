import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema(
  {
    monitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    status: { type: String, enum: ['OPEN', 'RESOLVED'], required: true, default: 'OPEN' },
    severity: { type: String, enum: ['critical', 'high', 'medium', 'low'], default: 'high' },
    failureCategory: { type: String, maxlength: 40, default: null },
    failureReason: { type: String, maxlength: 160, default: null },
    openedAt: { type: Date, required: true, default: Date.now },
    resolvedAt: { type: Date, default: null },
    lastFailureAt: { type: Date, default: null },
    recoveryAt: { type: Date, default: null },
    recoveryStatus: { type: String, enum: ['UP', 'DEGRADED', null], default: null },
  },
  { timestamps: true, versionKey: false },
);

incidentSchema.index({ userId: 1, status: 1, openedAt: -1 });
incidentSchema.index({ monitorId: 1, openedAt: -1 });
incidentSchema.index({ monitorId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'OPEN' } });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);

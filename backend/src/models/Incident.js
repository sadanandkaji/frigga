import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
  status: { type: String, enum: ['open', 'resolved'], default: 'open', required: true },
  startedAt: { type: Date, default: Date.now },
  reason: { type: String, trim: true },
  resolvedAt: { type: Date },
  durationMs: { type: Number },
}, { timestamps: true });

// Partial unique index: only one open incident per monitor
incidentSchema.index(
  { monitor: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } }
);
incidentSchema.index({ user: 1, status: 1, startedAt: -1 });

export const Incident = mongoose.model('Incident', incidentSchema);
export default Incident;

import mongoose from 'mongoose';

const checkSchema = new mongoose.Schema({
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
  timestamp: { type: Date, default: Date.now },
  isUp: { type: Boolean, required: true },
  statusCode: { type: Number },
  responseTimeMs: { type: Number, required: true },
  error: { type: String, trim: true },
}, {
  timestamps: false,
});

// 30-day TTL index on timestamp so checks expire automatically
checkSchema.index({ timestamp: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
checkSchema.index({ monitor: 1, timestamp: -1 });

export const Check = mongoose.model('Check', checkSchema);
export default Check;

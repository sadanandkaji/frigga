import mongoose from 'mongoose';

const monitorSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  url: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  interval: { type: Number, required: true, min: 60, max: 86400 },
  isActive: { type: Boolean, default: true },
  lastCheckedAt: { type: Date },
  lastStatus: { type: String, enum: ['up', 'down', 'pending'], default: 'pending' },
}, { timestamps: true });

monitorSchema.index({ user: 1, createdAt: -1 });
monitorSchema.index({ isActive: 1, lastCheckedAt: 1 });

export const Monitor = mongoose.model('Monitor', monitorSchema);
export default Monitor;

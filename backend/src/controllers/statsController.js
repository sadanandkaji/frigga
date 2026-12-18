import mongoose from 'mongoose';
import Monitor from '../models/Monitor.js';
import Check from '../models/Check.js';
import Incident from '../models/Incident.js';
import AppError from '../utils/AppError.js';

export const loadMonitor = async (req, res, next) => {
  const monitor = await Monitor.findOne({ _id: req.params.id, user: req.user.id });
  if (!monitor) {
    throw new AppError('Monitor not found', 404);
  }
  req.monitor = monitor;
  next();
};

export const getChecks = async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const checks = await Check.find({ monitor: req.monitor._id })
    .sort({ timestamp: -1 })
    .limit(limit)
    .select('timestamp isUp statusCode responseTimeMs error');
  res.status(200).json({ checks });
};

export const getIncidents = async (req, res) => {
  const incidents = await Incident.find({ monitor: req.monitor._id, user: req.user.id })
    .sort({ startedAt: -1 })
    .limit(50);
  res.status(200).json({ incidents });
};

export const getStats = async (req, res) => {
  const { id } = req.params;
  const monitorId = new mongoose.Types.ObjectId(id);
  const now = new Date();
  const day24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const day7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [checks24h, checks7d, openIncident] = await Promise.all([
    Check.aggregate([
      { $match: { monitor: monitorId, timestamp: { $gte: day24h } } },
      { $group: { _id: null, up: { $sum: { $cond: ['$isUp', 1, 0] } }, total: { $sum: 1 }, avgResponseTime: { $avg: '$responseTimeMs' } } },
    ]),
    Check.aggregate([
      { $match: { monitor: monitorId, timestamp: { $gte: day7d } } },
      { $group: { _id: null, up: { $sum: { $cond: ['$isUp', 1, 0] } }, total: { $sum: 1 } } },
    ]),
    Incident.findOne({ monitor: monitorId, user: req.user.id, status: 'open' }).lean(),
  ]);

  const uptime24h = checks24h[0] ? Math.round((checks24h[0].up / checks24h[0].total) * 10000) / 100 : null;
  const uptime7d = checks7d[0] ? Math.round((checks7d[0].up / checks7d[0].total) * 10000) / 100 : null;
  const avgResponseTime24h = checks24h[0] && checks24h[0].avgResponseTime !== null ? Math.round(checks24h[0].avgResponseTime) : null;
  const checks24hCount = checks24h[0] ? checks24h[0].total : 0;

  res.status(200).json({
    uptime24h,
    uptime7d,
    avgResponseTime24h,
    checks24h: checks24hCount,
    openIncident: openIncident || null,
  });
};

export const getDashboard = async (req, res) => {
  const monitors = await Monitor.find({ user: req.user.id }).sort({ createdAt: -1 }).lean();

  const monitorIds = monitors.map((m) => m._id);
  const day24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const uptimeAggregation = await Check.aggregate([
    { $match: { monitor: { $in: monitorIds }, timestamp: { $gte: day24h } } },
    { $group: { _id: '$monitor', up: { $sum: { $cond: ['$isUp', 1, 0] } }, total: { $sum: 1 } } },
  ]);

  const uptimeMap = new Map();
  for (const doc of uptimeAggregation) {
    uptimeMap.set(doc._id.toString(), Math.round((doc.up / doc.total) * 10000) / 100);
  }

  const monitorsWithUptime = monitors.map((m) => ({
    ...m,
    uptime24h: uptimeMap.get(m._id.toString()) ?? null,
  }));

  const activeMonitors = monitors.filter((m) => m.isActive);
  const summary = {
    total: monitors.length,
    up: activeMonitors.filter((m) => m.lastStatus === 'up').length,
    down: activeMonitors.filter((m) => m.lastStatus === 'down').length,
    paused: monitors.filter((m) => !m.isActive).length,
    pending: activeMonitors.filter((m) => m.lastStatus === 'pending').length,
  };

  res.status(200).json({ summary, monitors: monitorsWithUptime });
};

export default { loadMonitor, getChecks, getIncidents, getStats, getDashboard };
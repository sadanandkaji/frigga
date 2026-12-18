import Check from '../models/Check.js';
import Incident from '../models/Incident.js';
import Monitor from '../models/Monitor.js';

export async function recordResult(monitor, result) {
  // Save the check
  await Check.create({
    monitor: monitor._id,
    isUp: result.isUp,
    statusCode: result.statusCode,
    responseTimeMs: result.responseTimeMs,
    error: result.error,
  });

  if (!result.isUp) {
    // Monitor is down - create an incident
    const reason = result.error || `HTTP ${result.statusCode}`;
    try {
      await Incident.create({
        monitor: monitor._id,
        user: monitor.user,
        reason,
      });
    } catch (err) {
      // Ignore duplicate key error (11000) - open incident already exists
      if (err.code !== 11000) {
        throw err;
      }
    }
  } else {
    // Monitor is up - find and resolve open incident
    const openIncident = await Incident.findOne({
      monitor: monitor._id,
      status: 'open',
    });
    if (openIncident) {
      const resolvedAt = new Date();
      const durationMs = resolvedAt - openIncident.startedAt;
      await Incident.updateOne(
        { _id: openIncident._id },
        {
          status: 'resolved',
          resolvedAt,
          durationMs,
        }
      );
    }
  }

  // Update monitor's lastCheckedAt and lastStatus
  await Monitor.updateOne(
    { _id: monitor._id },
    {
      lastCheckedAt: new Date(),
      lastStatus: result.isUp ? 'up' : 'down',
    }
  );
}

export function isDue(monitor, now = new Date()) {
  if (!monitor.lastCheckedAt) {
    return true;
  }
  const intervalMs = monitor.interval * 1000;
  return now - monitor.lastCheckedAt >= intervalMs - 5000;
}
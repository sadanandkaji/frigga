import { checkUrl } from '../services/checker.js';
import { recordResult, isDue } from '../services/incidentService.js';
import Monitor from '../models/Monitor.js';
import cron from 'node-cron';

let isRunning = false;

export async function runDueChecks(now = new Date()) {
  if (isRunning) {
    return;
  }
  isRunning = true;

  try {
    // Load active monitors
    const monitors = await Monitor.find({ isActive: true });

    // Keep only the ones that are due
    const dueMonitors = monitors.filter((m) => isDue(m, now));

    // Check them in batches of 10 using Promise.allSettled
    const batchSize = 10;
    for (let i = 0; i < dueMonitors.length; i += batchSize) {
      const batch = dueMonitors.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map((monitor) =>
          checkUrl(monitor.url)
            .then((result) => recordResult(monitor, result))
            .catch((err) => {
              console.error(
                `Monitor ${monitor._id} failed:`,
                err.message
              );
            })
        )
      );
    }
  } finally {
    isRunning = false;
  }
}

let task = null;

export function startScheduler() {
  if (process.env.NODE_ENV === 'test' || task) return;
  runDueChecks().catch((err) => console.error('Scheduler run failed:', err.message));
  task = cron.schedule('* * * * *', () => {
    runDueChecks().catch((err) => console.error('Scheduler run failed:', err.message));
  });
}

export function stopScheduler() {
  if (task) {
    task.stop();
    task = null;
  }
}
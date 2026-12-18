// Tests the checker, incident logic and scheduler against a small fake website.
// MongoDB must be running. The API server does NOT need to be running.
// Run: node scripts/testChecker.js
import 'dotenv/config';
import http from 'node:http';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import Check from '../src/models/Check.js';
import Incident from '../src/models/Incident.js';
import { checkUrl } from '../src/services/checker.js';
import { recordResult, isDue } from '../src/services/incidentService.js';
import { runDueChecks } from '../src/jobs/scheduler.js';

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` (${detail})` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Fake website: /ok, /fail, /slow, /redirect and /flaky (switchable)
let flakyUp = false;
const server = http.createServer((req, res) => {
  if (req.url === '/ok') return res.end('ok');
  if (req.url === '/fail') {
    res.statusCode = 500;
    return res.end('error');
  }
  if (req.url === '/slow') return setTimeout(() => res.end('late'), 2000);
  if (req.url === '/redirect') {
    res.statusCode = 301;
    res.setHeader('Location', '/ok');
    return res.end();
  }
  if (req.url === '/flaky') {
    res.statusCode = flakyUp ? 200 : 503;
    return res.end();
  }
  res.statusCode = 404;
  res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// A port with nothing listening on it
const closed = http.createServer();
await new Promise((r) => closed.listen(0, '127.0.0.1', r));
const closedPort = closed.address().port;
await new Promise((r) => closed.close(r));

await mongoose.connect(process.env.MONGO_URI);
const stamp = Date.now();
let user;

try {
  console.log('--- checkUrl');
  const ok = await checkUrl(`${base}/ok`);
  check('200 site → up', ok.isUp === true && ok.statusCode === 200 && ok.error === null, JSON.stringify(ok));
  check('responseTimeMs is a number', Number.isFinite(ok.responseTimeMs) && ok.responseTimeMs >= 0);

  const fail = await checkUrl(`${base}/fail`);
  check('500 site → down with status 500', fail.isUp === false && fail.statusCode === 500, JSON.stringify(fail));

  const redirect = await checkUrl(`${base}/redirect`);
  check('Redirect is followed → up', redirect.isUp === true && redirect.statusCode === 200, JSON.stringify(redirect));

  const slow = await checkUrl(`${base}/slow`, { timeoutMs: 300 });
  check('Slow site → "Timeout"', slow.isUp === false && slow.statusCode === null && slow.error === 'Timeout', JSON.stringify(slow));
  check('Timeout responseTimeMs is about the timeout', slow.responseTimeMs >= 250 && slow.responseTimeMs < 1500, `${slow.responseTimeMs} ms`);

  const dns = await checkUrl('http://pulsewatch-does-not-exist.invalid');
  check('Unknown domain → "DNS lookup failed"', dns.error === 'DNS lookup failed', JSON.stringify(dns));

  const refused = await checkUrl(`http://127.0.0.1:${closedPort}`);
  check('Closed port → "Connection refused"', refused.error === 'Connection refused', JSON.stringify(refused));

  console.log('--- recordResult (incident lifecycle)');
  user = await User.create({ username: `checker${stamp}`, email: `checker${stamp}@example.com`, password: 'secret123' });
  const monitor = await Monitor.create({ user: user._id, name: 'Flaky', url: `${base}/flaky`, interval: 60 });

  flakyUp = false;
  await recordResult(monitor, await checkUrl(monitor.url));
  await recordResult(monitor, await checkUrl(monitor.url));
  await recordResult(monitor, await checkUrl(monitor.url));
  const checksDown = await Check.countDocuments({ monitor: monitor._id });
  const openIncidents = await Incident.find({ monitor: monitor._id, status: 'open' });
  let m = await Monitor.findById(monitor._id);
  check('3 failed checks → 3 Check records', checksDown === 3, `got ${checksDown}`);
  check('3 failed checks → exactly 1 open incident', openIncidents.length === 1, `got ${openIncidents.length}`);
  check('Incident reason is "HTTP 503"', openIncidents[0]?.reason === 'HTTP 503', `got ${openIncidents[0]?.reason}`);
  check('Monitor marked down with lastCheckedAt set', m.lastStatus === 'down' && m.lastCheckedAt instanceof Date);

  await sleep(50);
  flakyUp = true;
  await recordResult(monitor, await checkUrl(monitor.url));
  const resolved = await Incident.findById(openIncidents[0]?._id);
  m = await Monitor.findById(monitor._id);
  check('Recovery → incident resolved', resolved?.status === 'resolved' && resolved?.resolvedAt instanceof Date);
  check('Resolved incident has a duration', resolved?.durationMs > 0, `${resolved?.durationMs} ms`);
  check('Monitor marked up', m.lastStatus === 'up');

  await recordResult(monitor, await checkUrl(monitor.url));
  check('Staying up opens no new incident', (await Incident.countDocuments({ monitor: monitor._id })) === 1);

  flakyUp = false;
  await recordResult(monitor, await checkUrl(monitor.url));
  const total = await Incident.countDocuments({ monitor: monitor._id });
  const open = await Incident.countDocuments({ monitor: monitor._id, status: 'open' });
  check('Going down again opens a second incident', total === 2 && open === 1, `total ${total}, open ${open}`);

  console.log('--- isDue');
  const now = new Date();
  check('Never checked → due', isDue({ interval: 60, lastCheckedAt: null }, now) === true);
  check('Checked 10 s ago, 60 s interval → not due', isDue({ interval: 60, lastCheckedAt: new Date(now - 10_000) }, now) === false);
  check('Checked 61 s ago, 60 s interval → due', isDue({ interval: 60, lastCheckedAt: new Date(now - 61_000) }, now) === true);
  check('Checked 10 min ago, 300 s interval → due', isDue({ interval: 300, lastCheckedAt: new Date(now - 600_000) }, now) === true);
  // Realistic timing: the cron tick fires every 60 s, but lastCheckedAt is saved
  // when the check FINISHES (about 1 s after the tick). On the next tick only
  // ~59 s have passed, so a 60 s monitor must still count as due, otherwise it
  // is only checked every 2 minutes.
  check(
    '60 s monitor finished 59 s ago → due on the next minute tick',
    isDue({ interval: 60, lastCheckedAt: new Date(now - 59_000) }, now) === true
  );

  console.log('--- runDueChecks');
  const due = await Monitor.create({ user: user._id, name: 'Due', url: `${base}/ok`, interval: 60 });
  const paused = await Monitor.create({ user: user._id, name: 'Paused', url: `${base}/ok`, interval: 60, isActive: false });
  const notDue = await Monitor.create({ user: user._id, name: 'NotDue', url: `${base}/ok`, interval: 3600, lastCheckedAt: new Date() });
  await runDueChecks(new Date());
  const dueChecks = await Check.countDocuments({ monitor: due._id });
  const pausedChecks = await Check.countDocuments({ monitor: paused._id });
  const notDueChecks = await Check.countDocuments({ monitor: notDue._id });
  check('Due active monitor gets checked', dueChecks === 1, `got ${dueChecks}`);
  check('Paused monitor is skipped', pausedChecks === 0, `got ${pausedChecks}`);
  check('Recently checked monitor is skipped', notDueChecks === 0, `got ${notDueChecks}`);
} catch (err) {
  failures++;
  console.error('❌ Test run stopped:', err);
} finally {
  if (user) {
    const ids = (await Monitor.find({ user: user._id }, '_id')).map((x) => x._id);
    await Check.deleteMany({ monitor: { $in: ids } });
    await Incident.deleteMany({ user: user._id });
    await Monitor.deleteMany({ user: user._id });
    await User.deleteOne({ _id: user._id });
  }
  await mongoose.disconnect();
  server.close();
}

console.log(failures === 0 ? '\nAll checker checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

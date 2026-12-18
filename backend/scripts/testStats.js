// Tests the stats, history and dashboard endpoints with known data,
// so every expected number is exact.
// Start the server first (npm run dev), then run: node scripts/testStats.js
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import Check from '../src/models/Check.js';
import Incident from '../src/models/Incident.js';

const API = process.env.API_BASE || `http://localhost:${process.env.PORT || 5000}/api`;
const stamp = Date.now();
let failures = 0;

async function call(path, token) {
  const res = await fetch(API + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // no JSON body
  }
  return { status: res.status, data };
}

function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` (${detail})` : ''}`);
}

async function register(tag) {
  const res = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: `${tag}${stamp}`, email: `${tag}${stamp}@example.com`, password: 'secret123' }),
  });
  const data = await res.json();
  if (res.status !== 201) throw new Error(`Could not register ${tag}: ${res.status}`);
  return { id: data.user.id, token: data.token };
}

const ago = (ms) => new Date(Date.now() - ms);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

await mongoose.connect(process.env.MONGO_URI);
const users = [];

try {
  const alice = await register('statsalice');
  const bob = await register('statsbob');
  users.push(alice, bob);

  // A: active, up. Last 24h: 3 up + 1 down (response 100/200/300/400 → avg 250).
  //    3 days ago: 2 down. So uptime24h = 75, uptime7d = 3/6 = 50.
  const a = await Monitor.create({ user: alice.id, name: 'A', url: 'https://a.example.com', interval: 60, lastStatus: 'up', lastCheckedAt: new Date() });
  await Check.insertMany([
    { monitor: a._id, timestamp: ago(1 * HOUR), isUp: true, statusCode: 200, responseTimeMs: 100 },
    { monitor: a._id, timestamp: ago(2 * HOUR), isUp: true, statusCode: 200, responseTimeMs: 200 },
    { monitor: a._id, timestamp: ago(3 * HOUR), isUp: false, statusCode: 500, responseTimeMs: 300 },
    { monitor: a._id, timestamp: ago(4 * HOUR), isUp: true, statusCode: 200, responseTimeMs: 400 },
    { monitor: a._id, timestamp: ago(3 * DAY), isUp: false, statusCode: null, responseTimeMs: 10000, error: 'Timeout' },
    { monitor: a._id, timestamp: ago(3 * DAY + HOUR), isUp: false, statusCode: null, responseTimeMs: 10000, error: 'Timeout' },
  ]);
  await Incident.create({ monitor: a._id, user: alice.id, status: 'resolved', startedAt: ago(3 * DAY + HOUR), resolvedAt: ago(3 * DAY - HOUR), durationMs: 2 * HOUR, reason: 'Timeout' });
  await Incident.create({ monitor: a._id, user: alice.id, status: 'open', startedAt: ago(10 * 60 * 1000), reason: 'HTTP 500' });

  // B: active, down. Last 24h: 2 down → uptime24h must be 0 (not null).
  const b = await Monitor.create({ user: alice.id, name: 'B', url: 'https://b.example.com', interval: 60, lastStatus: 'down', lastCheckedAt: new Date() });
  await Check.insertMany([
    { monitor: b._id, timestamp: ago(HOUR), isUp: false, statusCode: 503, responseTimeMs: 50 },
    { monitor: b._id, timestamp: ago(2 * HOUR), isUp: false, statusCode: 503, responseTimeMs: 50 },
  ]);

  // C: paused, no checks. D: active, pending, no checks.
  const c = await Monitor.create({ user: alice.id, name: 'C', url: 'https://c.example.com', interval: 60, isActive: false });
  const d = await Monitor.create({ user: alice.id, name: 'D', url: 'https://d.example.com', interval: 60 });

  console.log('--- /stats');
  const sa = await call(`/monitors/${a._id}/stats`, alice.token);
  check('Stats → 200', sa.status === 200, `got ${sa.status}`);
  check('uptime24h = 75 (3 of 4 up)', sa.data?.uptime24h === 75, `got ${sa.data?.uptime24h}`);
  check('uptime7d = 50 (3 of 6 up)', sa.data?.uptime7d === 50, `got ${sa.data?.uptime7d}`);
  check('avgResponseTime24h = 250', sa.data?.avgResponseTime24h === 250, `got ${sa.data?.avgResponseTime24h}`);
  check('checks24h = 4', sa.data?.checks24h === 4, `got ${sa.data?.checks24h}`);
  check('openIncident is the open one', sa.data?.openIncident?.status === 'open' && sa.data?.openIncident?.reason === 'HTTP 500');

  const sb = await call(`/monitors/${b._id}/stats`, alice.token);
  check('All-down monitor → uptime24h = 0', sb.data?.uptime24h === 0, `got ${sb.data?.uptime24h}`);

  const sd = await call(`/monitors/${d._id}/stats`, alice.token);
  check(
    'No checks → nulls and 0',
    sd.data?.uptime24h === null && sd.data?.uptime7d === null && sd.data?.avgResponseTime24h === null && sd.data?.checks24h === 0 && sd.data?.openIncident === null,
    JSON.stringify(sd.data)
  );

  console.log('--- /checks');
  const ca = await call(`/monitors/${a._id}/checks`, alice.token);
  const times = (ca.data?.checks || []).map((x) => new Date(x.timestamp).getTime());
  check('All 6 checks returned', ca.status === 200 && times.length === 6, `got ${times.length}`);
  check('Newest first', times.every((t, i) => i === 0 || times[i - 1] >= t));
  check('Only the requested fields (no monitor field)', ca.data?.checks?.[0] && !('monitor' in ca.data.checks[0]) && 'responseTimeMs' in ca.data.checks[0]);
  const lim = await call(`/monitors/${a._id}/checks?limit=2`, alice.token);
  check('?limit=2 → 2 checks', lim.data?.checks?.length === 2, `got ${lim.data?.checks?.length}`);
  for (const bad of ['0', '501', 'abc']) {
    const r = await call(`/monitors/${a._id}/checks?limit=${bad}`, alice.token);
    check(`?limit=${bad} → 400`, r.status === 400, `got ${r.status}`);
  }

  console.log('--- /incidents');
  const ia = await call(`/monitors/${a._id}/incidents`, alice.token);
  check('2 incidents, newest first', ia.data?.incidents?.length === 2 && ia.data.incidents[0].status === 'open', `got ${ia.data?.incidents?.map((x) => x.status)}`);

  console.log('--- ownership');
  for (const path of ['stats', 'checks', 'incidents']) {
    const r = await call(`/monitors/${a._id}/${path}`, bob.token);
    check(`Bob GET Alice’s /${path} → 404`, r.status === 404, `got ${r.status}`);
  }
  const badId = await call('/monitors/not-an-id/stats', alice.token);
  check('Invalid id → 404', badId.status === 404, `got ${badId.status}`);
  const noToken = await call('/dashboard');
  check('Dashboard without token → 401', noToken.status === 401, `got ${noToken.status}`);

  console.log('--- /dashboard');
  const dash = await call('/dashboard', alice.token);
  const s = dash.data?.summary;
  check('Dashboard → 200', dash.status === 200, `got ${dash.status}`);
  check(
    'Summary: total 4, up 1, down 1, paused 1, pending 1',
    s?.total === 4 && s?.up === 1 && s?.down === 1 && s?.paused === 1 && s?.pending === 1,
    JSON.stringify(s)
  );
  const byName = Object.fromEntries((dash.data?.monitors || []).map((m) => [m.name, m]));
  check('Monitors newest first', dash.data?.monitors?.map((m) => m.name).join('') === 'DCBA', `got ${dash.data?.monitors?.map((m) => m.name).join('')}`);
  check('A uptime24h = 75', byName.A?.uptime24h === 75, `got ${byName.A?.uptime24h}`);
  check('B (all down) uptime24h = 0, not null', byName.B?.uptime24h === 0, `got ${byName.B?.uptime24h}`);
  check('C and D (no checks) uptime24h = null', byName.C?.uptime24h === null && byName.D?.uptime24h === null);
  const bobDash = await call('/dashboard', bob.token);
  check('Bob’s dashboard is empty', bobDash.data?.summary?.total === 0 && bobDash.data?.monitors?.length === 0);

  void c;
} catch (err) {
  failures++;
  console.error('❌ Test run stopped:', err.message);
} finally {
  for (const u of users) {
    const ids = (await Monitor.find({ user: u.id }, '_id')).map((x) => x._id);
    await Check.deleteMany({ monitor: { $in: ids } });
    await Incident.deleteMany({ user: u.id });
    await Monitor.deleteMany({ user: u.id });
    await User.deleteOne({ _id: u.id });
  }
  await mongoose.disconnect();
}

console.log(failures === 0 ? '\nAll stats checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

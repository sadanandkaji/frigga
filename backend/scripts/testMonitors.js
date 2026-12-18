// End-to-end check of the monitor API, including ownership and cascade delete.
// Start the server first (npm run dev), then run: node scripts/testMonitors.js
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import Check from '../src/models/Check.js';
import Incident from '../src/models/Incident.js';

const API = process.env.API_BASE || `http://localhost:${process.env.PORT || 5000}/api`;
const stamp = Date.now();
let failures = 0;

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // 204 or non-JSON
  }
  return { status: res.status, data };
}

function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` (${detail})` : ''}`);
}

function hasField(res, field) {
  return res.data?.details?.some((d) => d.field === field);
}

async function registerUser(tag) {
  const res = await call('POST', '/auth/register', {
    username: `${tag}${stamp}`,
    email: `${tag}${stamp}@example.com`,
    password: 'secret123',
  });
  if (res.status !== 201) throw new Error(`Could not register ${tag}: ${res.status}`);
  return { id: String(res.data.user.id), token: res.data.token };
}

await mongoose.connect(process.env.MONGO_URI);

try {
  const alice = await registerUser('alice');
  const bob = await registerUser('bob');

  // --- Auth required
  const noAuth = await call('GET', '/monitors');
  check('List without token → 401', noAuth.status === 401, `got ${noAuth.status}`);

  // --- Create + mass assignment protection
  const created = await call(
    'POST',
    '/monitors',
    {
      name: 'Example',
      url: 'https://example.com',
      interval: 60,
      user: bob.id, // must be ignored
      lastStatus: 'up', // must be ignored
      isActive: false, // must be ignored
    },
    alice.token
  );
  const m = created.data?.monitor;
  check('Create valid monitor → 201', created.status === 201, `got ${created.status}`);
  check('Owner comes from the token, not the body', String(m?.user) === alice.id);
  check('lastStatus from body ignored (pending)', m?.lastStatus === 'pending', `got ${m?.lastStatus}`);
  check('isActive from body ignored (true)', m?.isActive === true, `got ${m?.isActive}`);
  const id = m?._id;

  // --- Validation on create
  const badUrl = await call('POST', '/monitors', { name: 'x', url: 'ftp://example.com', interval: 60 }, alice.token);
  check('ftp:// URL → 400 on url', badUrl.status === 400 && hasField(badUrl, 'url'), `got ${badUrl.status}`);
  const noProto = await call('POST', '/monitors', { name: 'x', url: 'example.com', interval: 60 }, alice.token);
  check('URL without http(s):// → 400', noProto.status === 400 && hasField(noProto, 'url'), `got ${noProto.status}`);
  const shortInt = await call('POST', '/monitors', { name: 'x', url: 'https://example.com', interval: 10 }, alice.token);
  check('Interval 10 → 400 on interval', shortInt.status === 400 && hasField(shortInt, 'interval'), `got ${shortInt.status}`);
  const noName = await call('POST', '/monitors', { name: '   ', url: 'https://example.com', interval: 60 }, alice.token);
  check('Blank name → 400 on name', noName.status === 400 && hasField(noName, 'name'), `got ${noName.status}`);

  // --- Listing is per user
  const aliceList = await call('GET', '/monitors', undefined, alice.token);
  check('Alice sees her monitor', aliceList.data?.monitors?.some((x) => x._id === id));
  const bobList = await call('GET', '/monitors', undefined, bob.token);
  check('Bob sees none of Alice’s monitors', bobList.status === 200 && bobList.data?.monitors?.length === 0, `got ${bobList.data?.monitors?.length}`);

  // --- Ownership: Bob can't touch Alice's monitor
  const bobGet = await call('GET', `/monitors/${id}`, undefined, bob.token);
  check('Bob GET Alice’s monitor → 404', bobGet.status === 404, `got ${bobGet.status}`);
  const bobPut = await call('PUT', `/monitors/${id}`, { name: 'hacked' }, bob.token);
  check('Bob PUT Alice’s monitor → 404', bobPut.status === 404, `got ${bobPut.status}`);
  const bobPatch = await call('PATCH', `/monitors/${id}/active`, { isActive: false }, bob.token);
  check('Bob PATCH Alice’s monitor → 404', bobPatch.status === 404, `got ${bobPatch.status}`);
  const bobDel = await call('DELETE', `/monitors/${id}`, undefined, bob.token);
  check('Bob DELETE Alice’s monitor → 404', bobDel.status === 404, `got ${bobDel.status}`);
  const stillThere = await Monitor.findById(id);
  check('Alice’s monitor is unchanged after Bob’s attempts', stillThere?.name === 'Example' && stillThere?.isActive === true);

  // --- Get one / bad id
  const getOwn = await call('GET', `/monitors/${id}`, undefined, alice.token);
  check('Alice GET own monitor → 200', getOwn.status === 200, `got ${getOwn.status}`);
  const badId = await call('GET', '/monitors/not-an-id', undefined, alice.token);
  check('Invalid id → 404', badId.status === 404, `got ${badId.status}`);

  // --- Update
  const emptyUpd = await call('PUT', `/monitors/${id}`, {}, alice.token);
  check('PUT with no fields → 400', emptyUpd.status === 400, `got ${emptyUpd.status}`);
  const emptyName = await call('PUT', `/monitors/${id}`, { name: '' }, alice.token);
  check(
    'PUT with empty name → 400 from the route rule',
    emptyName.status === 400 && emptyName.data?.details?.[0]?.message === 'Name must be between 1 and 100 characters',
    `got ${emptyName.status}: "${emptyName.data?.details?.[0]?.message}"`
  );
  const zeroInt = await call('PUT', `/monitors/${id}`, { interval: 0 }, alice.token);
  check(
    'PUT with interval 0 → 400 from the route rule',
    zeroInt.status === 400 && zeroInt.data?.details?.[0]?.message === 'Interval must be an integer between 60 and 86400 seconds',
    `got ${zeroInt.status}: "${zeroInt.data?.details?.[0]?.message}"`
  );
  const rename = await call('PUT', `/monitors/${id}`, { name: 'Renamed' }, alice.token);
  check('PUT name → 200 with new name', rename.status === 200 && rename.data?.monitor?.name === 'Renamed', `got ${rename.status}`);

  await Monitor.updateOne({ _id: id }, { lastStatus: 'up', lastCheckedAt: new Date() });
  const newUrl = await call('PUT', `/monitors/${id}`, { url: 'https://example.org' }, alice.token);
  check(
    'Changing URL resets status to pending',
    newUrl.status === 200 && newUrl.data?.monitor?.lastStatus === 'pending' && !newUrl.data?.monitor?.lastCheckedAt,
    `got ${newUrl.data?.monitor?.lastStatus}`
  );

  // --- Pause / resume
  const pause = await call('PATCH', `/monitors/${id}/active`, { isActive: false }, alice.token);
  check('Pause → isActive false', pause.status === 200 && pause.data?.monitor?.isActive === false, `got ${pause.status}`);
  const resume = await call('PATCH', `/monitors/${id}/active`, { isActive: true }, alice.token);
  check('Resume → isActive true', resume.status === 200 && resume.data?.monitor?.isActive === true, `got ${resume.status}`);
  const badBool = await call('PATCH', `/monitors/${id}/active`, { isActive: 'maybe' }, alice.token);
  check('isActive "maybe" → 400', badBool.status === 400, `got ${badBool.status}`);

  // --- Delete cascades to checks and incidents
  await Check.create({ monitor: id, isUp: false, statusCode: 500, responseTimeMs: 120 });
  await Incident.create({ monitor: id, user: alice.id, reason: 'test' });
  const del = await call('DELETE', `/monitors/${id}`, undefined, alice.token);
  check('Delete own monitor → 204', del.status === 204, `got ${del.status}`);
  const afterGet = await call('GET', `/monitors/${id}`, undefined, alice.token);
  check('Deleted monitor → 404', afterGet.status === 404, `got ${afterGet.status}`);
  const leftChecks = await Check.countDocuments({ monitor: id });
  const leftIncidents = await Incident.countDocuments({ monitor: id });
  check('Its checks and incidents were deleted too', leftChecks === 0 && leftIncidents === 0, `checks ${leftChecks}, incidents ${leftIncidents}`);

  // --- Clean up test users and anything they own
  for (const u of [alice, bob]) {
    await Incident.deleteMany({ user: u.id });
    const ids = (await Monitor.find({ user: u.id }, '_id')).map((x) => x._id);
    await Check.deleteMany({ monitor: { $in: ids } });
    await Monitor.deleteMany({ user: u.id });
    await User.deleteOne({ _id: u.id });
  }
} catch (err) {
  failures++;
  console.error('❌ Test run stopped:', err.message);
} finally {
  await mongoose.disconnect();
}

console.log(failures === 0 ? '\nAll monitor checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);

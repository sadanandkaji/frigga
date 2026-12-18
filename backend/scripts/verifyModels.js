import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Monitor from '../src/models/Monitor.js';
import Check from '../src/models/Check.js';
import Incident from '../src/models/Incident.js';

await mongoose.connect(process.env.MONGO_URI);

// Build indexes from the schemas and list them
for (const Model of [User, Monitor, Check, Incident]) {
  await Model.syncIndexes();
  const indexes = await Model.listIndexes();
  console.log(`${Model.modelName} indexes:`, indexes.map((i) => i.name).join(', '));
}

// Clean up from earlier runs
const old = await User.findOne({ email: 'test@example.com' });
if (old) {
  await Incident.deleteMany({ user: old._id });
  await Monitor.deleteMany({ user: old._id });
  await old.deleteOne();
}

// 1. Password hashed + hidden, email lowercased
const user = await User.create({ email: '  Test@Example.com ', username: 'tester', password: 'secret123' });
console.log(user.password.startsWith('$2') ? '✅ password is hashed' : '❌ password NOT hashed');
const json = JSON.parse(JSON.stringify(user));
console.log(json.password === undefined ? '✅ password hidden in JSON' : '❌ password visible in JSON');
console.log(json.email === 'test@example.com' ? '✅ email lowercased + trimmed' : '❌ email not normalised');

// 2. Interval validation
try {
  await Monitor.create({ user: user._id, name: 'Bad', url: 'https://example.com', interval: 10 });
  console.log('❌ interval 10 was accepted');
} catch {
  console.log('✅ interval below 60 rejected');
}

// 3. Only one open incident per monitor
const monitor = await Monitor.create({ user: user._id, name: 'Example', url: 'https://example.com', interval: 60 });
await Incident.create({ user: user._id, monitor: monitor._id, reason: 'test' });
try {
  await Incident.create({ user: user._id, monitor: monitor._id, reason: 'duplicate' });
  console.log('❌ second open incident was allowed');
} catch (err) {
  console.log(err.code === 11000 ? '✅ second open incident blocked' : `❌ unexpected error: ${err.message}`);
}

// Clean up
await Incident.deleteMany({ user: user._id });
await Monitor.deleteMany({ user: user._id });
await user.deleteOne();
await mongoose.disconnect();
console.log('Done');
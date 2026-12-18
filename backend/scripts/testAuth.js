// Manual end-to-end check of the auth API.
// Start the server first (npm run dev), then run: node scripts/testAuth.js
const BASE = process.env.API_URL || 'http://localhost:3000/api/auth';

const stamp = Date.now();
const user = {
  username: `tester${stamp}`,
  email: `Tester${stamp}@Example.com`, // mixed case on purpose
  password: 'secret123',
};

let failures = 0;

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // no JSON body
  }
  return { status: res.status, data };
}

function check(name, actual, expected, extraOk = true, note = '') {
  const ok = actual === expected && extraOk;
  if (!ok) failures++;
  console.log(`${ok ? '✅' : '❌'} ${name}: got ${actual}, expected ${expected}${note ? ` (${note})` : ''}`);
}

// 1. Register
const reg = await call('POST', '/register', user);
check(
  'Register new user',
  reg.status,
  201,
  Boolean(reg.data?.token) && reg.data?.user?.password === undefined,
  'needs a token and no password in user'
);

// 2. Register the same user again
const dup = await call('POST', '/register', user);
check('Register duplicate', dup.status, 409);

// 3. Weak password
const weak = await call('POST', '/register', {
  username: `weak${stamp}`,
  email: `weak${stamp}@example.com`,
  password: '123',
});
check(
  'Register with weak password',
  weak.status,
  400,
  weak.data?.details?.some((d) => d.field === 'password'),
  'details should name the password field'
);

// 4. Login with the same password (email typed in lowercase)
const login = await call('POST', '/login', {
  email: user.email.toLowerCase(),
  password: user.password,
});
check('Login with correct password', login.status, 200, Boolean(login.data?.token));

// 5. Wrong password
const wrong = await call('POST', '/login', { email: user.email, password: 'wrongpass1' });
check('Login with wrong password', wrong.status, 401);

// 6. Unknown email must give the same message
const unknown = await call('POST', '/login', {
  email: `nobody${stamp}@example.com`,
  password: 'whatever1',
});
check(
  'Login with unknown email',
  unknown.status,
  401,
  unknown.data?.error === wrong.data?.error,
  'same message as wrong password'
);

// 7. /me with a token
const me = await call('GET', '/me', null, login.data?.token);
check(
  'GET /me with token',
  me.status,
  200,
  me.data?.user?.password === undefined,
  'no password in response'
);

// 8. /me without a token
const noToken = await call('GET', '/me');
check('GET /me without token', noToken.status, 401);

// 9. /me with a fake token
const fake = await call('GET', '/me', null, 'not.a.real.token');
check('GET /me with invalid token', fake.status, 401);

console.log(failures === 0 ? '\nAll auth checks passed.' : `\n${failures} check(s) failed.`);
console.log(`(Test users left in the database: ${user.email.toLowerCase()})`);
process.exit(failures === 0 ? 0 : 1);

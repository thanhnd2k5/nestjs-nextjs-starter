// Run only against two disposable instances sharing a test database and Redis.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const [, , a, b] = process.argv;
assert.ok(a && b && a !== b, 'Pass two distinct test API origins');
for (const origin of [a, b]) {
  for (let retry = 0; retry < 30; retry++) {
    const response = await fetch(origin + '/health/ready', {
      signal: AbortSignal.timeout(2000),
    }).catch(() => null);
    await response?.body?.cancel();
    if (response?.ok) break;
    assert.ok(retry < 29, origin + ' did not become ready');
    await sleep(500);
  }
}

async function post(origin, endpoint, payload, expected = 201) {
  const response = await fetch(origin + '/auth/' + endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, expected, endpoint + ' on ' + origin + ' returned ' + response.status);
  return (await response.json()).data;
}

const account = await post(a, 'register', {
  email: randomUUID() + '@example.com',
  password: randomUUID(),
});
assert.ok(account.refreshToken);
const request = { refreshToken: account.refreshToken };
const [left, right] = await Promise.all([post(a, 'refresh', request), post(b, 'refresh', request)]);
assert.ok(left.refreshToken && left.refreshToken !== account.refreshToken);
assert.ok(left.refreshToken === right.refreshToken, 'Replicas returned different successors');
await post(b, 'logout', request);
await post(a, 'refresh', { refreshToken: right.refreshToken }, 401);
console.log('Cross-replica readiness, concurrent refresh and logout passed.');

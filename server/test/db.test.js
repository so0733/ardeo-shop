const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectDB } = require('../src/config/db');
const app = require('../src/app');

test('initial DNS failures back off, then stop retrying after success', async t => {
    const waits = [];
    const connect = t.mock.method(mongoose, 'connect', async () => {
        if (waits.length < 6) throw Object.assign(new Error(), { code: 'ENOTFOUND' });
    });
    await connectDB('mock', async ms => waits.push(ms));
    assert.deepEqual(waits, [2000, 4000, 8000, 16000, 30000, 30000]);
    assert.equal(connect.mock.callCount(), 7);
});

test('missing settings do not initiate database connections', async t => {
    const connect = t.mock.method(mongoose, 'connect', async () => {});
    await connectDB('');
    assert.equal(connect.mock.callCount(), 0);
});

test('server stays live during outage and resumes serving after recovery', async t => {
    const server = app.listen(0, '127.0.0.1');
    await require('node:events').once(server, 'listening');
    t.after(() => server.close());
    const get = path => fetch('http://127.0.0.1:' + server.address().port + path, { signal: AbortSignal.timeout(3000) });
    assert.equal((await get('/health/live')).status, 200);
    assert.equal((await get('/health/ready')).status, 503);
    const response = await get('/api/products/UNI01ASTRS001');
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), '5');
    assert.equal((await response.json()).code, 'DATABASE_UNAVAILABLE');
    Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, value: 1 });
    t.after(() => { delete mongoose.connection.readyState; });
    assert.equal((await get('/health/ready')).status, 200);
});

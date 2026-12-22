import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createServer, lanAddress } from '../server.js';

const ip = address => [{ family: 'IPv4', internal: false, address }];

test('the Wi-Fi address wins over virtual adapters', () => {
  assert.equal(lanAddress({ lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] }), null);
  assert.equal(lanAddress({ 'VirtualBox Host-Only Network': ip('192.168.56.1'), 'Wi-Fi': ip('10.0.0.7') }), '10.0.0.7');
  assert.equal(lanAddress({ 'vEthernet (WSL)': ip('172.20.0.1'), Ethernet: ip('169.254.3.4'), 'Wi-Fi': ip('192.168.1.20') }), '192.168.1.20');
  assert.equal(lanAddress({ docker0: ip('172.17.0.1') }), '172.17.0.1');
});

test('only this computer is told the Wi-Fi address, and files stay inside public', async t => {
  const server = createServer({ clientId: 'abc' });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const { port } = server.address();
  const get = (path, host) => new Promise((done, fail) => http.get({ host: '127.0.0.1', port, path, headers: { host }, agent: false }, res => {
    let body = ''; res.on('data', d => { body += d; }).on('end', () => done({ status: res.statusCode, body }));
  }).on('error', fail));
  const lan = lanAddress();
  assert.deepEqual(JSON.parse((await get('/config.json', `127.0.0.1:${port}`)).body), { clientId: 'abc', joinOrigin: lan && `http://${lan}:${port}` });
  assert.deepEqual(JSON.parse((await get('/config.json', 'game.example.com')).body), { clientId: 'abc', joinOrigin: null });
  assert.equal((await get('/', 'x')).status, 200);
  for (const path of ['/..%2fserver.js', '/../package.json', '/.env', '/%E0%A4%A']) assert.equal((await get(path, 'x')).status, 404);
});

// One phone: say() sends, hears() waits for the next message of a type.
function phone(port, t, origin) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin }), heard = [], waiting = [];
  ws.on('message', raw => { const m = JSON.parse(raw), i = waiting.findIndex(w => w.type === m.t); if (i >= 0) waiting.splice(i, 1)[0].done(m); else heard.push(m); });
  t.after(() => ws.terminate());
  return {
    ws, open: new Promise((done, fail) => ws.on('open', done).on('error', fail)),
    say: m => ws.send(JSON.stringify(m)),
    hears: type => { const i = heard.findIndex(m => m.t === type); return i >= 0 ? Promise.resolve(heard.splice(i, 1)[0]) : new Promise(done => waiting.push({ type, done })); },
  };
}
async function relay(t, options) {
  const server = createServer({ clientId: '', ...options });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address();
  return { port, async join(first, origin) { const p = phone(port, t, origin); await p.open; p.say(first); return p; } };
}

test('a guest who leaves can come back, and a lost guest can be replaced', async t => {
  const { join } = await relay(t), host = await join({ t: 'create' }), { room } = await host.hears('seated');
  const enter = async (extra) => { const p = await join({ t: 'join', room, ...extra }); return [p, await Promise.race([p.hears('seated'), p.hears('error')])]; };
  const [guest, seat] = await enter(); assert.equal(seat.seat, 1);
  assert.equal((await enter())[1].why, 'taken');
  await host.hears('peer');
  guest.say({ t: 'leave' }); assert.equal((await host.hears('peer')).on, false);
  const [again, seat2] = await enter(); assert.equal(seat2.t, 'seated'); await host.hears('peer');

  host.say({ t: 'free' });                                              // ignored while the guest is there
  assert.equal((await enter())[1].why, 'taken');
  again.ws.close(); await host.hears('peer');
  assert.equal((await enter())[1].why, 'taken', 'a lost connection keeps the seat');
  const [back, seat3] = await enter({ key: seat2.key }); assert.equal(seat3.key, seat2.key); await host.hears('peer');
  back.ws.close(); await host.hears('peer');
  host.say({ t: 'free' }); host.say({ t: 'ping' }); await host.hears('pong');
  assert.equal((await enter())[1].t, 'seated');
});

test('abandoned rooms make way for new ones, and other websites are kept out', async t => {
  const { port, join } = await relay(t, { maxRooms: 2 });
  const one = await join({ t: 'create' }), { room } = await one.hears('seated'), two = await join({ t: 'create' }); await two.hears('seated');
  assert.equal((await (await join({ t: 'create' })).hears('error')).why, 'full');
  one.ws.close(); await new Promise(done => one.ws.on('close', done)); await new Promise(done => setTimeout(done, 50));
  assert.ok((await (await join({ t: 'create' })).hears('seated')).room);
  assert.equal((await (await join({ t: 'join', room })).hears('error')).why, 'missing');
  await assert.rejects(join({ t: 'create' }, 'https://evil.example'), /401/);
  await join({ t: 'create' }, `http://127.0.0.1:${port}`);
});

// Real-time tests: start a real server on a random port and connect two socket clients,
// so we can check that one client's action reaches the other.
const http = require('http');
const { Server } = require('socket.io');
const Client = require('socket.io-client');
const request = require('supertest');
const { expect } = require('chai');

const app = require('../app');
const alertService = require('../services/alertService');
const { registerAlertSocket } = require('../sockets/alertSocket');

const once = (socket, event) => new Promise(resolve => socket.once(event, resolve));
const emit = (socket, event, data) => new Promise(resolve => socket.emit(event, data, resolve));

describe('Live Alert Board', function () {
  this.timeout(5000);
  let server, io, url, alice, bob;

  before(done => {
    server = http.createServer(app);
    io = new Server(server);
    app.set('io', io);
    registerAlertSocket(io);
    server.listen(0, () => { url = `http://localhost:${server.address().port}`; done(); });
  });

  after(() => { io.close(); server.close(); });

  beforeEach(async () => {
    alertService.reset();
    alice = Client(url, { forceNew: true });
    bob = Client(url, { forceNew: true });
    await Promise.all([once(alice, 'alerts:init'), once(bob, 'alerts:init')]);
    await emit(alice, 'user:join', 'Alice');
    await emit(bob, 'user:join', 'Bob');
  });

  afterEach(() => { alice.close(); bob.close(); });

  const valid = { title: 'Phishing email to finance', category: 'Phishing', severity: 'High' };

  it('rejects a join name shorter than 2 characters', async () => {
    const c = Client(url, { forceNew: true });
    const res = await emit(c, 'user:join', 'A');
    expect(res.ok).to.equal(false);
    c.close();
  });

  it('broadcasts presence so everyone sees who is online', async () => {
    const carol = Client(url, { forceNew: true });
    const update = once(alice, 'presence:update');
    await emit(carol, 'user:join', 'Carol');
    expect(await update).to.include.members(['Alice', 'Bob', 'Carol']);
    carol.close();
  });

  it('sends a new alert from one client to every other client', async () => {
    const received = once(bob, 'alert:created');
    const res = await emit(alice, 'alert:new', valid);
    expect(res.ok).to.equal(true);
    const alert = await received;
    expect(alert).to.include({ title: valid.title, reporter: 'Alice', status: 'OPEN', severity: 'High' });
  });

  it('returns validation errors only to the sender and broadcasts nothing', async () => {
    let bobGotOne = false;
    bob.on('alert:created', () => { bobGotOne = true; });
    const res = await emit(alice, 'alert:new', { title: 'Hi', category: 'Nope', severity: 'Extreme' });
    expect(res.ok).to.equal(false);
    expect(res.errors).to.have.length(3);
    await new Promise(r => setTimeout(r, 200));
    expect(bobGotOne).to.equal(false);
  });

  it('acknowledges then resolves, and both clients see each change', async () => {
    const { alert } = await emit(alice, 'alert:new', valid);
    const ackSeen = once(alice, 'alert:updated');
    const ack = await emit(bob, 'alert:ack', alert.id);
    expect(ack.ok).to.equal(true);
    expect(await ackSeen).to.include({ status: 'ACKNOWLEDGED', acknowledgedBy: 'Bob' });

    const resolved = await emit(alice, 'alert:resolve', alert.id);
    expect(resolved.alert).to.include({ status: 'RESOLVED', resolvedBy: 'Alice' });
  });

  it('refuses to acknowledge an alert that is already resolved', async () => {
    const { alert } = await emit(alice, 'alert:new', valid);
    await emit(alice, 'alert:resolve', alert.id);
    const res = await emit(bob, 'alert:ack', alert.id);
    expect(res).to.deep.equal({ ok: false, error: 'Only OPEN alerts can be acknowledged.' });
  });

  it('sends the typing indicator to others but not back to the typer', async () => {
    let aliceGotOwn = false;
    alice.on('user:typing', () => { aliceGotOwn = true; });
    const seen = once(bob, 'user:typing');
    alice.emit('user:typing', true);
    expect(await seen).to.deep.equal({ name: 'Alice', isTyping: true });
    await new Promise(r => setTimeout(r, 150));
    expect(aliceGotOwn).to.equal(false);
  });

  it('pushes updated stats after a new alert', async () => {
    const stats = once(bob, 'stats:update');
    await emit(alice, 'alert:new', { ...valid, severity: 'Critical' });
    const s = await stats;
    expect(s.open).to.equal(1);
    expect(s.bySeverity.Critical).to.equal(1);
  });

  it('POST /api/alerts creates an alert and broadcasts it to sockets', async () => {
    const received = once(bob, 'alert:created');
    const res = await request(app).post('/api/alerts').send({ ...valid, reporter: 'Postman' });
    expect(res.status).to.equal(201);
    expect((await received).reporter).to.equal('Postman');
  });

  it('POST /api/alerts returns 400 with errors for bad data', async () => {
    const res = await request(app).post('/api/alerts').send({});
    expect(res.status).to.equal(400);
    expect(res.body.errors).to.have.length(4);
  });

  it('calculates the threat level from unresolved alerts', () => {
    alertService.createAlert({ ...valid, severity: 'Critical', reporter: 'Alice' });
    alertService.createAlert({ ...valid, severity: 'Critical', reporter: 'Alice' });
    expect(alertService.getThreatLevel()).to.include({ score: 10, level: 'ELEVATED' });
    alertService.createAlert({ ...valid, severity: 'Critical', reporter: 'Alice' });
    expect(alertService.getThreatLevel().level).to.equal('SEVERE');
  });
});

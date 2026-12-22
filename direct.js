// The line between two phones without a server of our own, for hosts that only serve files, such as GitHub Pages.
// The phones find each other through PeerJS's free public broker, then talk to each other directly and encrypted.
// The broker only learns the room code. Same events and methods as Room in net.js, and one more event:
// looking (the room does not answer yet: its phone may be in another app, so the guest keeps trying).
const PING_MS = 4000, SILENT_MS = 13_000, OPEN_MS = 12_000, LOOK_MS = 90_000;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', HOST = 'host-';
const random = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => LETTERS[x % LETTERS.length]).join('');
const idOf = code => `needle-drop-${code}`;

let loading = null;
const library = () => loading ??= new Promise((done, fail) => {
  const el = document.createElement('script');
  el.src = 'peerjs-1.5.5.min.js'; el.onload = () => done(globalThis.Peer);
  el.onerror = () => { loading = null; el.remove(); fail(new Error('PeerJS did not load')); };
  document.head.append(el);
});

export class DirectRoom {
  #on; #broker; #peer = null; #line = null; #host = false; #fresh = false; #closed = false; #run = 0; #tries = 0; #retry = 0; #beat = 0; #limit = 0;
  #heardAt = 0; #since = 0; #seated = false; #told = false; #guestKey = null;
  code = ''; key = ''; seat = -1; online = false;

  constructor(on, broker) {
    this.#on = on; this.#broker = broker ?? {};
    this.wake = () => { if (document.visibilityState !== 'hidden' && !this.#closed && this.code) this.#check(); };
    addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }

  create() { this.#host = this.#fresh = true; this.seat = 0; this.code = random(4); this.key = HOST + random(12); this.#open(); }
  join(code, key) {
    this.code = String(code).toUpperCase(); this.#host = !!key?.startsWith(HOST); this.seat = this.#host ? 0 : 1;
    this.key = key || random(16); this.#seated = !!key; this.#since = Date.now();
    this.#open();
  }
  send(d) {
    if (!this.online || !this.#line?.open) return false;
    this.#line.send({ t: 'msg', d });
    return true;
  }
  leave() { if (!this.#host && this.#line?.open) this.#line.send({ t: 'leave' }); this.close(); }
  freeSeat() { this.#guestKey = null; }
  close() {
    this.#closed = true; this.online = false; this.#run++;
    clearTimeout(this.#retry); clearTimeout(this.#limit); clearInterval(this.#beat);
    removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
    const peer = this.#peer; this.#peer = this.#line = null;
    setTimeout(() => peer?.destroy(), 400);            // the goodbye still has to get out
  }

  async #open() {
    const run = ++this.#run, mine = fn => (...a) => { if (run === this.#run && !this.#closed) fn(...a); };
    clearTimeout(this.#retry); clearTimeout(this.#limit); this.#peer?.destroy(); this.#peer = this.#line = null;
    this.#limit = setTimeout(mine(() => this.#lost()), OPEN_MS);       // covers everything that never answers
    let Peer;
    try { Peer = await library(); } catch { return mine(() => this.#lost())(); }
    if (run !== this.#run || this.#closed) return;
    const options = { ...this.#broker, debug: 0 }, peer = this.#peer = this.#host ? new Peer(idOf(this.code), options) : new Peer(options);
    peer.on('open', mine(() => {
      if (!this.#host) return this.#take(peer.connect(idOf(this.code), { reliable: true, metadata: { key: this.key } }), run);
      clearTimeout(this.#limit); this.#tries = 0; this.#fresh = false; this.#told = false;
      this.online = true;
      this.#on('seated', { code: this.code, seat: 0, peer: !!this.#line });
    }));
    if (this.#host) peer.on('connection', mine(line => this.#knock(line, run)));
    // Without the broker nobody new can join, but two phones that are already connected do not need it.
    peer.on('disconnected', mine(() => { if (this.#line?.open) this.#retry = setTimeout(mine(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }), 5000); else this.#lost(); }));
    peer.on('error', mine(e => {
      if (e.type === 'unavailable-id' && this.#fresh) { this.code = random(4); return this.#open(); }
      if (e.type === 'peer-unavailable') return this.#missing();
      if (!this.#line?.open) this.#lost();
    }));
  }

  // The host: somebody opened the room. One seat, kept for the phone that had it.
  #knock(line, run) {
    const key = String(line.metadata?.key ?? '').slice(0, 40);
    line.on('open', () => {
      if (run !== this.#run || this.#closed) return line.close();
      if (!key || (this.#guestKey && this.#guestKey !== key)) { line.send({ t: 'error', why: 'taken' }); return setTimeout(() => line.close(), 500); }
      const old = this.#line;
      this.#guestKey = key; this.#hold(line, run);
      if (old && old !== line) { if (old.open) old.send({ t: 'error', why: 'elsewhere' }); setTimeout(() => old.close(), 500); }
      line.send({ t: 'seated' });
      this.#on('peer', true);
    });
  }
  // The guest: the way to the host is open once it says "seated".
  #take(line, run) { line.on('open', () => { if (run === this.#run && !this.#closed) this.#hold(line, run); }); line.on('error', () => {}); }

  #hold(line, run) {
    this.#line = line; this.#heardAt = Date.now();
    const mine = fn => (...a) => { if (run === this.#run && line === this.#line && !this.#closed) fn(...a); };
    line.on('data', mine(m => { this.#heardAt = Date.now(); this.#read(m); }));
    line.on('close', mine(() => this.#gone()));
    line.on('error', () => {});
    clearInterval(this.#beat);
    this.#beat = setInterval(mine(() => {
      if (Date.now() - this.#heardAt > SILENT_MS) return this.#gone();
      if (line.open) line.send({ t: 'ping' });
    }), PING_MS);
  }
  #read(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'msg') return this.#on('msg', m.d);
    if (this.#host) { if (m.t === 'leave') { this.#guestKey = null; this.#gone(); } return; }
    if (m.t === 'seated') {
      clearTimeout(this.#limit); this.#tries = 0; this.#seated = this.online = true; this.#told = false;
      return this.#on('seated', { code: this.code, seat: 1, peer: true });
    }
    if (m.t === 'error') this.#fail(m.why);
  }
  // The other phone is gone. The host waits for it, the guest goes looking for it.
  #gone() {
    clearInterval(this.#beat);
    const line = this.#line; this.#line = null; line?.close();
    this.#on('peer', false);
    if (this.#host) { if (!this.#peer || this.#peer.disconnected || this.#peer.destroyed) this.#lost(); return; }
    this.online = false; this.#since = Date.now(); this.#again(300);
  }
  #missing() {
    if (!this.#seated && Date.now() - this.#since > LOOK_MS) return this.#fail('missing');
    if (!this.#seated) this.#on('looking');
    this.#again(1500);
  }
  #lost() {
    this.online = false; this.#line = null; clearInterval(this.#beat);
    if (!this.#told) { this.#told = true; this.#on('offline'); }
    this.#again(Math.min(8000, 500 * 2 ** this.#tries++));
  }
  #again(ms) {
    clearTimeout(this.#limit); clearTimeout(this.#retry);
    this.#run++; this.#peer?.destroy(); this.#peer = null;
    this.#retry = setTimeout(() => { if (!this.#closed) this.#open(); }, ms * (.8 + Math.random() * .4));
  }
  // After the phone slept: a line that looks open may be dead.
  #check() {
    if (this.#line?.open) {
      const line = this.#line, since = Date.now();
      line.send({ t: 'ping' });
      setTimeout(() => { if (this.#line === line && !this.#closed && this.#heardAt < since) this.#gone(); }, PING_MS + 1500);
      if (this.#host && this.#peer?.disconnected && !this.#peer.destroyed) this.#peer.reconnect();
    } else if (!this.#host || !this.#peer || this.#peer.disconnected || this.#peer.destroyed) this.#again(0);
  }
  #fail(why) {
    this.online = false; this.#run++;
    clearTimeout(this.#retry); clearTimeout(this.#limit); clearInterval(this.#beat);
    this.#peer?.destroy(); this.#peer = this.#line = null; this.code = '';
    this.#on('fail', why);
  }
}

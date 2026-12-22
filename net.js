// The line between two phones, through the relay in server.js.
// Events: seated {code, seat, peer}, peer (on), msg (data), offline, fail (why: missing | taken | full | elsewhere).
const PING_MS = 25_000, PONG_MS = 10_000;

export class Room {
  #on; #ws = null; #hello = null; #tries = 0; #retry = 0; #ping = 0; #pong = 0; #closed = false;
  code = ''; key = ''; seat = -1; online = false;

  constructor(on) {
    this.#on = on;
    this.wake = () => {
      if (document.visibilityState === 'hidden' || this.#closed || !this.#hello) return;
      if (this.online) this.#check(); else this.#open();   // a phone that slept may hold a dead connection
    };
    addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }

  create() { this.#hello = () => ({ t: 'create' }); this.#open(); }
  join(code, key) {
    this.code = String(code).toUpperCase(); this.key = key ?? '';
    this.#hello = () => ({ t: 'join', room: this.code, ...(this.key && { key: this.key }) });
    this.#open();
  }
  // Returns false when the message could not go out. The host resends the whole state after a reconnect.
  send(d) {
    if (!this.online || this.#ws?.readyState !== 1) return false;
    this.#ws.send(JSON.stringify({ t: 'msg', d }));
    return true;
  }
  // The guest gives the seat back, so the code works again.
  leave() { if (this.online) this.#ws.send('{"t":"leave"}'); this.close(); }
  // The host opens a seat whose player is gone.
  freeSeat() { if (this.online) this.#ws.send('{"t":"free"}'); }
  close() {
    this.#closed = true; this.online = false;
    removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
    this.#drop();
  }

  #drop() {
    clearTimeout(this.#retry); clearInterval(this.#ping); clearTimeout(this.#pong);
    const ws = this.#ws; this.#ws = null;
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
  }
  #open() {
    this.#drop();
    const url = new URL('ws', location.href.split(/[?#]/)[0]);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws;
    try { ws = new WebSocket(url); } catch { return this.#lost(); }
    this.#ws = ws;
    ws.onopen = () => ws.send(JSON.stringify(this.#hello()));
    ws.onclose = e => {
      // The server closes our seat without a code when the same seat is opened in another tab.
      if (this.online && e.code === 1005) return this.#fail('elsewhere');
      this.#lost();
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.#read(m); };
    this.#pong = setTimeout(() => this.#lost(), PONG_MS);   // also covers a connection that never opens
  }
  #check() {
    if (this.#ws?.readyState !== 1) return this.#lost();
    this.#ws.send('{"t":"ping"}');
    clearTimeout(this.#pong);
    this.#pong = setTimeout(() => this.#lost(), PONG_MS);
  }
  #read(m) {
    if (m.t === 'pong') return clearTimeout(this.#pong);
    if (m.t === 'seated') {
      clearTimeout(this.#pong);
      this.online = true; this.#tries = 0;
      this.code = m.room; this.key = m.key; this.seat = m.seat;
      this.#hello = () => ({ t: 'join', room: this.code, key: this.key });
      this.#ping = setInterval(() => this.#check(), PING_MS);
      return this.#on('seated', { code: m.room, seat: m.seat, peer: m.peer });
    }
    if (m.t === 'peer') return this.#on('peer', !!m.on);
    if (m.t === 'msg') return this.#on('msg', m.d);
    if (m.t === 'error') this.#fail(m.why);
  }
  #lost() {
    const was = this.online;
    this.online = false; this.#drop();
    if (this.#closed) return;
    this.#retry = setTimeout(() => this.#open(), Math.min(8000, 400 * 2 ** this.#tries++) * (0.7 + Math.random() * 0.6));
    if (was || this.#tries === 1) this.#on('offline');
  }
  #fail(why) {
    this.online = false; this.#hello = null; this.#drop();
    this.#on('fail', why);
  }
}

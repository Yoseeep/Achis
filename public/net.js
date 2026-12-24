// Conexión con el servidor: se rehace sola y recuerda en qué partida estabas.
const KEY = 'achis.partida';
const HEARTBEAT = 25_000; // dice al servidor que este móvil sigue ahí
const PATIENCE = 4000; // al volver a la app, lo que se espera una señal antes de reconectar
const read = (store) => {
  try {
    return JSON.parse(store.getItem(KEY));
  } catch {
    return null;
  }
};

export class Net {
  constructor(handlers) {
    this.on = handlers; // state, error, offline(bool), ended(motivo)
    this.session = read(sessionStorage); // esta pestaña
    this.retry = 0;
    document.addEventListener('visibilitychange', () => !document.hidden && this.check());
    window.addEventListener('online', () => this.check());
    setInterval(() => this.ping(), HEARTBEAT);
  }

  get open() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  ping() {
    if (this.open) this.ws.send('ping');
  }

  /** Tras bloquear el móvil la conexión puede estar muerta sin saberlo: se comprueba. */
  check() {
    if (!this.session) return;
    if (!this.open) return this.connect();
    const { ws } = this;
    this.ping();
    clearTimeout(this.checkTimer);
    this.checkTimer = setTimeout(() => {
      if (this.ws === ws) this.dropped(ws);
    }, PATIENCE);
  }

  /** Partida abierta antes en este móvil, por si se cerró la pestaña. */
  get previous() {
    return read(localStorage);
  }

  remember(session) {
    this.session = session;
    for (const store of [sessionStorage, localStorage]) {
      try {
        if (session) store.setItem(KEY, JSON.stringify(session));
        else store.removeItem(KEY);
      } catch { /* navegación privada */ }
    }
  }

  /** first: mensaje con el que se entra. Sin él, se vuelve a la partida recordada. */
  connect(first = { type: 'resume', token: this.session.token }, code = this.session?.code) {
    if (this.ws?.readyState === WebSocket.CONNECTING) return;
    clearTimeout(this.retryTimer);
    const query = code ? `?sala=${code}` : '';
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${query}`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify(first));
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return;
      clearTimeout(this.checkTimer);
      if (data === 'pong') return;
      const message = JSON.parse(data);
      if (message.type === 'joined') {
        this.retry = 0;
        this.remember({ code: message.code, token: message.token });
      } else if (message.type === 'state') {
        this.on.offline(false);
        this.on.state(message.state);
      } else if (message.type === 'error') {
        if (message.about === 'resume') {
          this.remember(null);
          this.on.ended(message.message);
        } else this.on.error(message.message);
      }
    };
    ws.onclose = ({ code: reason }) => {
      if (this.ws !== ws) return;
      if (reason === 4001) {
        this.ws = this.session = null;
        this.on.ended('La partida se ha abierto en otra pestaña');
      } else if (reason === 4000) {
        const { leaving } = this;
        this.ws = null;
        this.leaving = false;
        this.remember(null);
        this.on.ended(leaving ? '' : 'Te han quitado de la sala');
      } else if (reason === 4010) {
        this.ws = null; // el motivo ya ha llegado como error
      } else this.dropped(ws);
    };
  }

  /** Conexión perdida: se reintenta si había partida. */
  dropped(ws) {
    this.ws = null;
    ws.close();
    if (!this.session) return this.on.error('No hay conexión con el servidor. Inténtalo otra vez');
    this.on.offline(true);
    this.retryTimer = setTimeout(() => this.connect(), Math.min(5000, 400 * 2 ** this.retry++));
  }

  create(name) {
    this.connect({ type: 'create', name }, null);
  }

  join(code, name) {
    this.connect({ type: 'join', name }, code);
  }

  resume(session) {
    this.session = session;
    this.connect();
  }

  send(type, data) {
    if (!this.open) return false;
    this.ws.send(JSON.stringify({ type, ...data }));
    return true;
  }

  leave() {
    this.leaving = true;
    if (this.send('leave')) return;
    this.leaving = false;
    clearTimeout(this.retryTimer);
    this.remember(null);
    this.on.ended('');
  }
}

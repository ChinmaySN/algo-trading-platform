import WebSocket from 'ws';
import EventEmitter from 'events';

export type OrderUpdate = any; // kept generic; parse/normalize as needed by listeners

export class OrderWebsocketClient extends EventEmitter {
  private ws?: WebSocket;
  private readonly url: string;
  private readonly token: string;
  private readonly clientCode?: string;
  private pingIntervalMs = 10000; // server expects ping every 10s
  private reconnectDelay = 1000;
  private pingTimer?: NodeJS.Timeout;
  private closedByUser = false;

  constructor(opts: { token: string; clientCode?: string; url?: string }) {
    super();
    this.token = opts.token;
    this.clientCode = opts.clientCode;
    this.url = opts.url || 'wss://tns.angelone.in/smart-order-update';
  }

  connect() {
    this.closedByUser = false;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
    };
    if (this.clientCode) headers['x-client-code'] = this.clientCode;

    this.ws = new WebSocket(this.url, { headers });

    this.ws.on('open', () => {
      this.emit('connected');
      this.startHeartbeat();
    });

    this.ws.on('message', (data) => {
      try {
        // Messages are JSON text per spec for order updates
        if (typeof data === 'string' || data instanceof String) {
          const text = data.toString();
          if (text === 'pong') {
            this.emit('pong');
            return;
          }

          let parsed: any = null;
          try {
            parsed = JSON.parse(text);
          } catch (e) {
            // Not JSON - ignore
            this.emit('raw', text);
            return;
          }

          // Emit parsed order update
          this.emit('order', parsed);
          return;
        }

        // If Buffer, try to parse as utf8
        if (Buffer.isBuffer(data)) {
          const txt = data.toString('utf8');
          try {
            const parsed = JSON.parse(txt);
            this.emit('order', parsed);
          } catch (e) {
            this.emit('raw', txt);
          }
        }
      } catch (err) {
        this.emit('error', err);
      }
    });

    this.ws.on('close', (code, reason) => {
      this.stopHeartbeat();
      this.emit('disconnected', { code, reason: reason?.toString() });
      if (!this.closedByUser) {
        setTimeout(() => this.reconnect(), this.reconnectDelay);
        this.reconnectDelay = Math.min(30000, this.reconnectDelay * 1.5);
      }
    });

    this.ws.on('error', (err) => {
      this.emit('error', err);
    });
  }

  private reconnect() {
    this.emit('reconnecting');
    try {
      this.connect();
    } catch (err) {
      this.emit('error', err);
      setTimeout(() => this.reconnect(), this.reconnectDelay);
    }
  }

  sendPing() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send('ping');
      this.emit('ping');
    } catch (err) {
      this.emit('error', err);
    }
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => this.sendPing(), this.pingIntervalMs);
  }

  private stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
  }

  close() {
    this.closedByUser = true;
    this.stopHeartbeat();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.ws.close();
    }
  }
}

/**
 * Simple manager to keep one client per clientCode
 */
const clients = new Map<string, OrderWebsocketClient>();

export function startOrderWebsocket(clientCode: string, token: string) {
  let c = clients.get(clientCode);
  if (c) {
    // If existing and connected, return it
    return c;
  }
  c = new OrderWebsocketClient({ clientCode, token });
  clients.set(clientCode, c);
  c.connect();
  return c;
}

export function stopOrderWebsocket(clientCode: string) {
  const c = clients.get(clientCode);
  if (!c) return;
  c.close();
  clients.delete(clientCode);
}

export function getOrderWebsocket(clientCode: string) {
  return clients.get(clientCode);
}

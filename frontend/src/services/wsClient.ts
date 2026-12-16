export type WsConnectionState = 'live' | 'connecting' | 'offline';

export interface WsEnvelope {
  event: string;
  payload: Record<string, unknown>;
  timestamp?: string;
}

const DEFAULT_WS_BASE =
  (import.meta.env.VITE_WS_BASE_URL as string | undefined) || 'ws://127.0.0.1:8000';

function buildWsUrl(token: string | null): string {
  const cleanBase = DEFAULT_WS_BASE.replace(/\/+$/, '');
  const path = cleanBase.endsWith('/ws') ? `${cleanBase}/live` : `${cleanBase}/ws/live`;
  if (!token) return path;
  return `${path}?token=${encodeURIComponent(token)}`;
}

export class ParkMindWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private stopped = false;
  private token: string | null = null;

  private onEvent: (msg: WsEnvelope) => void;
  private onStateChange: (state: WsConnectionState) => void;

  constructor(
    onEvent: (msg: WsEnvelope) => void,
    onStateChange: (state: WsConnectionState) => void,
  ) {
    this.onEvent = onEvent;
    this.onStateChange = onStateChange;
  }

  connect(token: string | null): void {
    this.token = token;
    this.stopped = false;
    this.openSocket();
  }

  disconnect(): void {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onStateChange('offline');
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private openSocket(): void {
    if (this.stopped) return;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) {
      this.ws.close();
    }

    this.onStateChange('connecting');
    try {
      const socket = new WebSocket(buildWsUrl(this.token));
      this.ws = socket;

      socket.onopen = () => {
        this.onStateChange('live');
        this.heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as WsEnvelope;
          if (parsed?.event && parsed.event !== 'pong') {
            this.onEvent(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onerror = () => {
        this.onStateChange('offline');
      };

      socket.onclose = () => {
        this.clearTimers();
        this.onStateChange('offline');
        if (!this.stopped) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 4000);
        }
      };
    } catch {
      this.onStateChange('offline');
    }
  }
}

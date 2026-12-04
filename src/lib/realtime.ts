import "server-only";
import { EventEmitter } from "node:events";
import { Client } from "pg";

export type CanteenEvent = {
  table: "orders" | "menu_item" | "canteen_settings";
  op: string;
  order_id?: number;
  item_id?: number;
  status?: string;
  payment_status?: string;
  is_accepting_orders?: boolean;
};

type BusState = {
  emitter: EventEmitter;
  client: Client | null;
  connecting: Promise<void> | null;
};

const g = globalThis as unknown as { __canteenRealtime?: BusState };

function getBus(): BusState {
  if (!g.__canteenRealtime) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    g.__canteenRealtime = { emitter, client: null, connecting: null };
  }
  return g.__canteenRealtime;
}

function connectionString() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  const url = new URL(raw);
  url.searchParams.delete("sslmode");
  return url.toString();
}

export async function ensureRealtimeListener(): Promise<EventEmitter> {
  const bus = getBus();
  if (bus.client) return bus.emitter;
  if (bus.connecting) {
    await bus.connecting;
    return bus.emitter;
  }

  const cs = connectionString();
  if (!cs) return bus.emitter;

  bus.connecting = (async () => {
    const client = new Client({
      connectionString: cs,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "") ? false : { rejectUnauthorized: false },
      keepAlive: true,
    });

    client.on("notification", (msg) => {
      if (msg.channel !== "canteen_events" || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as CanteenEvent;
        bus.emitter.emit("event", parsed);
      } catch {}
    });

    const reset = () => {
      if (bus.client === client) bus.client = null;
      client.end().catch(() => {});
    };
    client.on("error", reset);
    client.on("end", reset);

    try {
      await client.connect();
      await client.query("LISTEN canteen_events");
      bus.client = client;
    } catch (e) {
      console.error("Realtime LISTEN error:", e);
      client.end().catch(() => {});
      bus.client = null;
    } finally {
      bus.connecting = null;
    }
  })();

  await bus.connecting;
  return bus.emitter;
}

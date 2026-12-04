import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { ensureRealtimeListener, type CanteenEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const isPublicDisplay = url.searchParams.get("public") === "1";
  const session = await getSession();

  if (!session && !isPublicDisplay) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tablesParam = url.searchParams.get("tables");
  // Unauthenticated public Counter TV display may only subscribe to sanitized order status pings
  const filterTables = !session
    ? new Set(["orders"])
    : tablesParam
      ? new Set(tablesParam.split(",").map((s) => s.trim()))
      : null;
  const orderIdParam = url.searchParams.get("orderId");
  const filterOrderId = session && orderIdParam ? Number(orderIdParam) : null;

  const emitter = await ensureRealtimeListener();
  const encoder = new TextEncoder();

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {}
      };

      send("connected", { ok: true });

      const onEvent = (ev: CanteenEvent) => {
        if (filterTables && !filterTables.has(ev.table)) return;
        if (filterOrderId && ev.table === "orders" && ev.order_id !== filterOrderId) return;
        const payload = session ? ev : { table: ev.table, op: ev.op, status: ev.status };
        send("db", payload);
      };

      emitter.on("event", onEvent);
      const ping = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {}
      }, 20_000);

      cleanup = () => {
        clearInterval(ping);
        emitter.off("event", onEvent);
        try {
          controller.close();
        } catch {}
      };

      req.signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

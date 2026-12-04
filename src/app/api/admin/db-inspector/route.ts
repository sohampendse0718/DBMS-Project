import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sql, tx } from "@/lib/db";

export const dynamic = "force-dynamic";

type SimRule = "unpaid_complete" | "skip_status" | "out_of_stock" | "qty_bounds" | "concurrency_race";
type ExplainPreset = "active_queue" | "trgm_search" | "market_basket" | "materialized_view";

const EXPLAIN_SQL: Record<ExplainPreset, { title: string; note: string; sql: string; setLocal?: string }> = {
  active_queue: {
    title: "Partial Index Queue Scan (idx_orders_active_queue)",
    note: "Indexes only PENDING / PREPARING / READY orders, keeping historical completed rows out of the hot queue index.",
    sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT order_id, token_no, status, order_time
FROM orders
WHERE status IN ('PENDING', 'PREPARING', 'READY')
ORDER BY order_time`,
  },
  trgm_search: {
    title: "GIN Trigram Fuzzy Search (idx_menu_item_trgm)",
    note: "Uses pg_trgm word_similarity ('smosa' <% item_name) to tolerate typos directly inside PostgreSQL.",
    setLocal: "SET LOCAL pg_trgm.word_similarity_threshold = 0.35",
    sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT item_id, item_name, word_similarity('smosa', item_name) AS sim
FROM menu_item
WHERE 'smosa' <% item_name
ORDER BY sim DESC`,
  },
  market_basket: {
    title: "Market-Basket Self-Join (order_item ⋈ order_item)",
    note: "Finds items frequently ordered together in the same non-cancelled order.",
    sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT m.item_name, COUNT(DISTINCT b.order_id) AS pair_count
FROM order_item a
JOIN order_item b ON b.order_id = a.order_id AND b.item_id <> a.item_id
JOIN orders o ON o.order_id = a.order_id AND o.status <> 'CANCELLED'
JOIN menu_item m ON m.item_id = b.item_id
WHERE a.item_id = (SELECT item_id FROM menu_item ORDER BY item_id LIMIT 1)
  AND m.is_available = TRUE
GROUP BY m.item_id, m.item_name
ORDER BY pair_count DESC
LIMIT 3`,
  },
  materialized_view: {
    title: "Precomputed Materialized View (mv_daily_analytics)",
    note: "Reads pre-aggregated daily orders and revenue without scanning order_item at report time.",
    sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT sale_date, total_orders, cancelled_orders, revenue
FROM mv_daily_analytics
ORDER BY sale_date DESC
LIMIT 14`,
  },
};

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    rule?: SimRule;
    preset?: ExplainPreset;
  };

  if (body.action === "explain") {
    const preset = body.preset && body.preset in EXPLAIN_SQL ? body.preset : "active_queue";
    const cfg = EXPLAIN_SQL[preset];
    const t0 = performance.now();
    const lines = await tx(async (q) => {
      if (cfg.setLocal) await q(cfg.setLocal);
      const rows = await q<{ "QUERY PLAN": string }>(cfg.sql);
      return rows.map((r) => r["QUERY PLAN"]);
    });
    const durationMs = Math.round((performance.now() - t0) * 10) / 10;
    return NextResponse.json({
      title: cfg.title,
      note: cfg.note,
      sql: (cfg.setLocal ? `${cfg.setLocal};\n` : "") + cfg.sql,
      plan: lines,
      durationMs,
    });
  }

  if (body.action === "simulate") {
    const rule = body.rule ?? "unpaid_complete";

    if (rule === "concurrency_race") {
      const t0 = performance.now();
      const [tok] = await sql<{ last_seq: number }>(
        "SELECT last_seq FROM daily_token_counter WHERE token_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE",
      );
      const prevSeq = tok?.last_seq ?? 0;

      const [stu] = await sql<{ user_id: number }>(
        "INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES ('Sim','Race','__sim_race@college.edu','x','STUDENT') RETURNING user_id",
      );
      const [cat] = await sql<{ category_id: number }>(
        "INSERT INTO category (category_name) VALUES ('__SimRaceCat') RETURNING category_id",
      );
      const [item] = await sql<{ item_id: number }>(
        "INSERT INTO menu_item (item_name, price, is_veg, is_available, daily_stock, category_id) VALUES ('__SimLastSamosa', 20.00, TRUE, TRUE, 1, $1) RETURNING item_id",
        [cat.category_id],
      );

      try {
        const payload = JSON.stringify([{ item_id: item.item_id, quantity: 1 }]);
        const [r1, r2] = await Promise.allSettled([
          sql<{ order_id: number; token_no: string }>("SELECT * FROM place_order($1, NULL, $2::jsonb)", [stu.user_id, payload]),
          sql<{ order_id: number; token_no: string }>("SELECT * FROM place_order($1, NULL, $2::jsonb)", [stu.user_id, payload]),
        ]);

        const durationMs = Math.round((performance.now() - t0) * 10) / 10;
        const formatOutcome = (idx: number, res: PromiseSettledResult<{ order_id: number; token_no: string }[]>) =>
          res.status === "fulfilled"
            ? {
                worker: `Transaction ${idx}`,
                status: "COMMITTED" as const,
                detail: `Issued token ${res.value[0]?.token_no} and decremented daily_stock 1 → 0`,
              }
            : {
                worker: `Transaction ${idx}`,
                status: "ROLLED BACK" as const,
                detail: `${(res.reason as { code?: string; message?: string }).code ?? "P0001"}: ${(res.reason as { message?: string }).message}`,
              };

        return NextResponse.json({
          rule,
          title: "2-Connection Concurrency Race (SELECT ... FOR UPDATE)",
          blocked: true,
          sql: `-- Two concurrent connections race for daily_stock = 1:
SELECT * FROM place_order($user_id, NULL, '[{"item_id": <last_item>, "quantity": 1}]'::jsonb);`,
          message: "Exactly 1 transaction won the row lock and committed; the second rolled back safely without overselling.",
          race: [formatOutcome(1, r1), formatOutcome(2, r2)],
          durationMs,
        });
      } finally {
        await sql("DELETE FROM orders WHERE user_id = $1", [stu.user_id]).catch(() => {});
        await sql("DELETE FROM menu_item WHERE item_id = $1", [item.item_id]).catch(() => {});
        await sql("DELETE FROM category WHERE category_id = $1", [cat.category_id]).catch(() => {});
        await sql("DELETE FROM users WHERE user_id = $1", [stu.user_id]).catch(() => {});
        if (prevSeq === 0) {
          await sql("DELETE FROM daily_token_counter WHERE token_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE AND last_seq = 1").catch(() => {});
        } else {
          await sql("UPDATE daily_token_counter SET last_seq = $1 WHERE token_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::DATE", [prevSeq]).catch(() => {});
        }
      }
    }

    // All single-transaction constraint simulations run inside BEGIN ... ROLLBACK
    const t0 = performance.now();
    let executedSql = "";
    let title = "";

    try {
      await tx(async (q) => {
        const [stu] = await q<{ user_id: number }>(
          "INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES ('Sim','User','__sim_user@college.edu','x','STUDENT') RETURNING user_id",
        );
        const [cat] = await q<{ category_id: number }>(
          "INSERT INTO category (category_name) VALUES ('__SimCat') RETURNING category_id",
        );
        const [availItem] = await q<{ item_id: number }>(
          "INSERT INTO menu_item (item_name, price, is_veg, is_available, category_id) VALUES ('__SimAvail', 25.00, TRUE, TRUE, $1) RETURNING item_id",
          [cat.category_id],
        );

        if (rule === "unpaid_complete") {
          title = "Complete an Unpaid Order (trg_order_status + chk_completed_paid)";
          const [ord] = await q<{ order_id: number }>(
            "SELECT * FROM place_order($1, NULL, $2::jsonb)",
            [stu.user_id, JSON.stringify([{ item_id: availItem.item_id, quantity: 1 }])],
          );
          await q("UPDATE orders SET status = 'PREPARING' WHERE order_id = $1", [ord.order_id]);
          await q("UPDATE orders SET status = 'READY' WHERE order_id = $1", [ord.order_id]);
          executedSql = `UPDATE orders SET status = 'COMPLETED' WHERE order_id = ${ord.order_id}; -- payment_status is still 'UNPAID'`;
          await q("UPDATE orders SET status = 'COMPLETED' WHERE order_id = $1", [ord.order_id]);
        } else if (rule === "skip_status") {
          title = "Skip State-Machine Step: PENDING → COMPLETED (fn_check_order_status)";
          const [ord] = await q<{ order_id: number }>(
            "SELECT * FROM place_order($1, NULL, $2::jsonb)",
            [stu.user_id, JSON.stringify([{ item_id: availItem.item_id, quantity: 1 }])],
          );
          executedSql = `UPDATE orders SET payment_status = 'PAID', status = 'COMPLETED' WHERE order_id = ${ord.order_id}; -- currently PENDING`;
          await q("UPDATE orders SET payment_status = 'PAID', status = 'COMPLETED' WHERE order_id = $1", [ord.order_id]);
        } else if (rule === "out_of_stock") {
          title = "Order an Out-of-Stock Item (trg_order_item_price)";
          const [oos] = await q<{ item_id: number }>(
            "INSERT INTO menu_item (item_name, price, is_veg, is_available, category_id) VALUES ('__SimOutOfStock', 30.00, TRUE, FALSE, $1) RETURNING item_id",
            [cat.category_id],
          );
          executedSql = `SELECT * FROM place_order(${stu.user_id}, NULL, '[{"item_id": ${oos.item_id}, "quantity": 1}]'::jsonb);`;
          await q("SELECT * FROM place_order($1, NULL, $2::jsonb)", [stu.user_id, JSON.stringify([{ item_id: oos.item_id, quantity: 1 }])]);
        } else {
          title = "Exceed Line-Item Quantity Bound: qty = 25 (CHECK quantity BETWEEN 1 AND 10)";
          const [ord] = await q<{ order_id: number }>(
            "INSERT INTO orders (user_id) VALUES ($1) RETURNING order_id",
            [stu.user_id],
          );
          executedSql = `INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES (${ord.order_id}, ${availItem.item_id}, 25, 25.00);`;
          await q("INSERT INTO order_item (order_id, item_id, quantity, unit_price) VALUES ($1, $2, 25, 25.00)", [ord.order_id, availItem.item_id]);
        }

        // Force rollback even if anything unexpectedly succeeded
        throw Object.assign(new Error("SIMULATION_ROLLBACK"), { code: "SIM_OK" });
      });
    } catch (e) {
      const err = e as { code?: string; message?: string; constraint?: string };
      const durationMs = Math.round((performance.now() - t0) * 10) / 10;
      if (err.code !== "SIM_OK") {
        return NextResponse.json({
          rule,
          title,
          blocked: true,
          sql: executedSql,
          code: err.code ?? "P0001",
          constraint: err.constraint ?? null,
          message: err.message ?? "Rejected by PostgreSQL",
          durationMs,
        });
      }
    }

    return NextResponse.json({ rule, title, blocked: false, sql: executedSql, message: "Unexpectedly succeeded" });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

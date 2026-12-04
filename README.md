# Campus Canteen Pre-Order System

Database-first web application for college canteen pre-ordering, built on **PostgreSQL (Supabase)** and **Next.js 15 (App Router, Server Actions)** with **Tailwind CSS 4**. Students pre-order from class, reserve break pickup slots, receive a daily **Order Token** (`A-001`…), track kitchen progress in real time, and pay at the counter.

---

## 1. Database Architecture & Files (`database/`)

Run `database/00_full_setup.sql` in **Supabase → SQL Editor → New query** for a complete fresh setup (or run `01`, `02`, `03` sequentially), followed by `05_supabase_auth.sql`. On an existing database, `06`, `07`, and `08` are idempotent upgrades.

| File | Contents |
|---|---|
| `00_full_setup.sql` | Combined `01_schema.sql` + `02_functions_triggers.sql` + `03_seed.sql` |
| `01_schema.sql` | 9 RLS-protected tables (`users`, `canteen_settings`, `pickup_slot`, `category`, `menu_item`, `daily_token_counter`, `orders`, `order_item`, `order_status_history`), constraints, B-Tree / GIN / Partial / Functional indexes, and `order_summary` view |
| `02_functions_triggers.sql` | Triggers (`trg_order_token`, `trg_order_status`, `trg_menu_item_stock_sync`, `trg_order_item_price`, `trg_order_status_audit`, `trg_menu_item_notify`, `trg_canteen_settings_notify`), atomic `place_order()`, `daily_sales` & `popular_items` views, and `mv_daily_analytics` materialized view |
| `03_seed.sql` | Sample users, 6 categories, 7 pickup slots, 13 menu items with prep times/stock quotas, and multi-day sample orders with status history |
| `04_sample_queries.sql` | 14 viva demo queries mapped to functional requirements |
| `05_supabase_auth.sql` | Bridges `auth.users` → `public.users` (`on_auth_user_created` always assigns `STUDENT`), `SECURITY DEFINER` admin/password helpers with `REVOKE ALL` |
| `06_phase1_hardening.sql` | Idempotent migration for `canteen_settings`, `pickup_slot`, `daily_token_counter`, `order_status_history`, stock locking, `pg_trgm` GIN & partial indexes, and `mv_daily_analytics` |
| `07_phase2_notify.sql` | PostgreSQL `LISTEN/NOTIFY` (`pg_notify('canteen_events', ...)`) triggers for real-time SSE updates |
| `08_phase4_rich_seed.sql` | Non-destructive multi-day historical & active-queue enrichment |

---

## 2. Database-Enforced Business Rules & PostgreSQL Features

| Concept / Rule | Where Enforced |
|---|---|
| **Finite State Machine** (`PENDING → PREPARING → READY → COMPLETED`, or `PENDING → CANCELLED`) | `trg_order_status` (`fn_check_order_status()`) |
| **Paid before Completed** + **Terminal State Immutability** | `CHECK chk_completed_paid` + `trg_order_status` |
| **Daily-Resetting Tokens** (`A-001`… per day) | `daily_token_counter` + `trg_order_token` + functional unique index `uq_orders_daily_token` on `((order_time::DATE), token_no)` |
| **Deadlock-Safe Stock Locking** (`SELECT ... FOR UPDATE`) | `place_order()` locks `menu_item` rows sorted by `item_id ASC`; `trg_order_item_price` decrements `daily_stock` & auto-flips `is_available = FALSE` at `0` |
| **Auto Stock Restoration on Cancel** | `trg_order_status_audit` restores `daily_stock` when a pending order transitions to `CANCELLED` |
| **Temporal Price Snapshotting (BCNF / 2NF)** | `trg_order_item_price` copies `menu_item.price` into `order_item.unit_price`; `total_amount` is derived in `order_summary` |
| **Immutable Audit Trail & SLA Window Functions** | `order_status_history` logged on every status transition; `LAG()` + `PERCENTILE_CONT(0.5)` compute wait/prep SLA & live queue ETA |
| **Break-Slot Capacity & Spam Guard** | `pickup_slot` locked `FOR UPDATE` inside `place_order()`; `canteen_settings` singleton (`id = 1`) enforces open/closed state & `max_active_orders_per_student` |
| **Fuzzy Search & Partial Queue Index** | `pg_trgm` `GIN` index (`idx_menu_item_trgm`) for typo-tolerant search; partial index `idx_orders_active_queue` on active statuses |
| **Market-Basket & Materialized Analytics** | Self-join on `order_item` (*Frequently Ordered Together*) + `mv_daily_analytics` (`REFRESH MATERIALIZED VIEW CONCURRENTLY`) |
| **Real-Time DB Push** | PostgreSQL `LISTEN/NOTIFY` (`canteen_events`) streamed via authenticated SSE (`/api/events`) |
| **Zero-Trust RLS & Auth Hardening** | RLS enabled with **0 public policies** on all 9 tables; views use `WITH (security_invoker = true)`; `SECURITY DEFINER` auth helpers locked down via `REVOKE ALL` |

---

## 3. Setup & Running Locally

Requires **Node.js 20+**.

```bash
npm install
```

Copy `.env.example` to `.env.local` and configure:
- `DATABASE_URL`: Supabase → **Connect** → **Session pooler** (`port 5432`, required for `LISTEN/NOTIFY`)
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SESSION_SECRET`: random secret (32+ characters)

```bash
npm run dev
```

Open `http://localhost:3000`.

### Sample Logins (`03_seed.sql`)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@college.edu` | `Admin@123` |
| Staff | `ramesh.k@canteen.edu` | `Staff@123` |

*(Students can register directly at `/register`.)*

---

## 4. Screens & Routes

| Role / Area | Routes |
|---|---|
| **Public & Auth** | `/` (responsive landing page) · `/display` (Counter TV Token Board) · `/login` · `/register` · `/forgot-password` · `/reset-password` |
| **Student** | `/menu` · `/menu/[id]` · `/search` (`pg_trgm` fuzzy search) · `/cart` · `/checkout` · `/orders` · `/orders/[id]` (live ETA) · `/orders/[id]/placed` (SVG QR pass) · `/orders/[id]/details` (1-tap reorder / cancel) · `/profile` |
| **Staff** | `/staff/queue` (Kanban + token search + new-order bell) · `/staff/orders/[id]` · `/staff/menu` · `/staff/menu/new` · `/staff/menu/[id]/edit` · `/staff/completed` · `/staff/profile` |
| **Admin** | `/admin` · `/admin/users` · `/admin/categories` · `/admin/reports` (Daily, Items, Categories, Peak Hours, Staff Workload, Cancelled + CSV & Print) · `/admin/db-inspector` (Live Telemetry, Break-the-Rules Simulator, `EXPLAIN ANALYZE`) · `/admin/settings` (`canteen_settings` & `pickup_slot` capacity) |

---

## 5. Schema Summit Live Demo Script

1. **Constraint & Concurrency Proofs (`/admin/db-inspector`):** Run *"Complete Unpaid Order"*, *"Skip PENDING → COMPLETED"*, and **"2-Tab Race for Last Item"** (`SELECT ... FOR UPDATE`) to show PostgreSQL enforcing invariants and preventing overselling.
2. **3-Screen Real-Time Flow (`/menu` + `/staff/queue` + `/display`):** Place a student order with a kitchen note and pickup slot, advance it on Staff Kanban, and watch both the Counter TV Board (`/display`) and Student Tracker update instantaneously via PostgreSQL `LISTEN/NOTIFY`.
3. **Indexing & Analytics (`/search` + `/admin/db-inspector` + `/admin/reports`):** Run a typo query (`smosa`), inspect the `EXPLAIN (ANALYZE, BUFFERS)` plan, and view SLA prep-time metrics, Peak Hours, Staff Workload, and Materialized View refresh.

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BACKEND_DIR / "kalasetu.db"


def get_db_path() -> Path:
    """Resolve SQLite database path, allowing KALASETU_DB_PATH override for tests/evals."""
    override = os.getenv("KALASETU_DB_PATH")
    return Path(override) if override else DEFAULT_DB_PATH


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_db() -> None:
    """Create and migrate users, products, sessions, and orders tables."""
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('seller', 'buyer')),
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                craft_form TEXT NOT NULL,
                retail_price_inr REAL NOT NULL,
                min_walkaway_price_inr REAL NOT NULL,
                wholesale_price_inr REAL NOT NULL,
                min_bulk_qty INTEGER NOT NULL,
                seller_id TEXT,
                seller_username TEXT,
                quality_grade TEXT,
                strengths_json TEXT,
                listing_mode TEXT,
                data_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        _ensure_column(conn, "products", "seller_id", "TEXT")
        _ensure_column(conn, "products", "seller_username", "TEXT")
        _ensure_column(conn, "products", "quality_grade", "TEXT")
        _ensure_column(conn, "products", "strengths_json", "TEXT")
        _ensure_column(conn, "products", "listing_mode", "TEXT")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                product_id TEXT NOT NULL,
                buyer_id TEXT,
                state_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )
            """
        )
        _ensure_column(conn, "sessions", "buyer_id", "TEXT")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                order_id TEXT PRIMARY KEY,
                buyer_id TEXT NOT NULL,
                buyer_username TEXT NOT NULL,
                seller_id TEXT,
                seller_username TEXT,
                product_id TEXT NOT NULL,
                unit_price_inr REAL NOT NULL,
                quantity INTEGER NOT NULL,
                total_price_inr REAL NOT NULL,
                purchase_type TEXT NOT NULL,
                negotiation_session_id TEXT,
                item_snapshot_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )


def create_user(username: str, password_hash: str, role: str) -> dict:
    """Register a new role-locked user account in SQLite."""
    cleaned_username = username.strip()
    prefix = "SLR" if role == "seller" else "BYR"
    user_id = f"{prefix}-{uuid.uuid4().hex[:6].upper()}"
    now = _utc_now()

    with _connect() as conn:
        try:
            conn.execute(
                """
                INSERT INTO users (user_id, username, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (user_id, cleaned_username, password_hash, role, now),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Username '{cleaned_username}' is already registered.") from exc

    return {
        "user_id": user_id,
        "username": cleaned_username,
        "role": role,
        "created_at": now,
    }


def get_user_by_username(username: str) -> dict | None:
    """Fetch full user row (including password_hash) by username."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT user_id, username, password_hash, role, created_at FROM users WHERE username = ? COLLATE NOCASE",
            (username.strip(),),
        ).fetchone()
    return dict(row) if row else None


def get_user_by_id(user_id: str) -> dict | None:
    """Fetch public user profile by user_id."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT user_id, username, role, created_at FROM users WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    return dict(row) if row else None


def save_product(product_dict: dict) -> dict:
    """Insert or update an artisan Craft Listing in SQLite."""
    now = _utc_now()
    payload = dict(product_dict)
    payload.setdefault("created_at", now)
    payload["updated_at"] = now
    strengths = payload.get("strengths") or payload.get("bullet_highlights") or []
    payload.setdefault("strengths", strengths)
    payload.setdefault("quality_grade", "Verified Handcrafted Quality")
    payload.setdefault("listing_mode", "quick")
    serialized = json.dumps(payload, ensure_ascii=False)

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO products (
                id, title, craft_form, retail_price_inr, min_walkaway_price_inr,
                wholesale_price_inr, min_bulk_qty, seller_id, seller_username,
                quality_grade, strengths_json, listing_mode, data_json, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                craft_form = excluded.craft_form,
                retail_price_inr = excluded.retail_price_inr,
                min_walkaway_price_inr = excluded.min_walkaway_price_inr,
                wholesale_price_inr = excluded.wholesale_price_inr,
                min_bulk_qty = excluded.min_bulk_qty,
                seller_id = COALESCE(excluded.seller_id, products.seller_id),
                seller_username = COALESCE(excluded.seller_username, products.seller_username),
                quality_grade = excluded.quality_grade,
                strengths_json = excluded.strengths_json,
                listing_mode = excluded.listing_mode,
                data_json = excluded.data_json,
                updated_at = excluded.updated_at
            """,
            (
                payload["id"],
                payload["title"],
                payload.get("craft_form", ""),
                float(payload["retail_price_inr"]),
                float(payload["min_walkaway_price_inr"]),
                float(payload["wholesale_price_inr"]),
                int(payload.get("min_bulk_qty", 5)),
                payload.get("seller_id"),
                payload.get("seller_username"),
                payload.get("quality_grade"),
                json.dumps(strengths, ensure_ascii=False),
                payload.get("listing_mode"),
                serialized,
                payload["created_at"],
                now,
            ),
        )
    return payload


def get_product(product_id: str) -> dict | None:
    """Fetch a single product listing by ID."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT data_json FROM products WHERE id = ?",
            (product_id,),
        ).fetchone()
    return json.loads(row["data_json"]) if row else None


def list_products(seller_id: str | None = None) -> list[dict]:
    """Return product listings ordered newest first, optionally filtered by seller_id."""
    with _connect() as conn:
        if seller_id is not None:
            rows = conn.execute(
                "SELECT data_json FROM products WHERE seller_id = ? ORDER BY created_at DESC",
                (seller_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT data_json FROM products ORDER BY created_at DESC"
            ).fetchall()
    return [json.loads(r["data_json"]) for r in rows]


def get_products_by_ids(product_ids: list[str]) -> list[dict]:
    """Return matching products preserving the given ID ranking order."""
    if not product_ids:
        return []
    placeholders = ",".join("?" for _ in product_ids)
    with _connect() as conn:
        rows = conn.execute(
            f"SELECT id, data_json FROM products WHERE id IN ({placeholders})",
            tuple(product_ids),
        ).fetchall()
    by_id = {row["id"]: json.loads(row["data_json"]) for row in rows}
    return [by_id[pid] for pid in product_ids if pid in by_id]


def update_product_prices(
    product_id: str,
    retail_price_inr: float,
    min_walkaway_price_inr: float,
    wholesale_price_inr: float,
) -> dict | None:
    """Update artisan pricing tiers for an existing listing."""
    existing = get_product(product_id)
    if not existing:
        return None
    existing["retail_price_inr"] = float(retail_price_inr)
    existing["min_walkaway_price_inr"] = float(min_walkaway_price_inr)
    existing["wholesale_price_inr"] = float(wholesale_price_inr)
    return save_product(existing)


def get_session(session_id: str) -> dict | None:
    """Load persisted LangGraph negotiation session state."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT state_json FROM sessions WHERE session_id = ?",
            (session_id,),
        ).fetchone()
    return json.loads(row["state_json"]) if row else None


def save_session(
    session_id: str,
    product_id: str,
    state: dict,
    buyer_id: str | None = None,
) -> None:
    """Persist negotiation session state in SQLite."""
    now = _utc_now()
    serialized = json.dumps(state, ensure_ascii=False)
    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO sessions (session_id, product_id, buyer_id, state_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(session_id) DO UPDATE SET
                product_id = excluded.product_id,
                buyer_id = COALESCE(excluded.buyer_id, sessions.buyer_id),
                state_json = excluded.state_json,
                updated_at = excluded.updated_at
            """,
            (session_id, product_id, buyer_id, serialized, now, now),
        )


def create_order(order_dict: dict) -> dict:
    """Persist an immutable Order snapshot for a completed purchase."""
    now = _utc_now()
    payload = dict(order_dict)
    payload.setdefault("created_at", now)
    snapshot_json = json.dumps(payload["item_details"], ensure_ascii=False)

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                order_id, buyer_id, buyer_username, seller_id, seller_username,
                product_id, unit_price_inr, quantity, total_price_inr,
                purchase_type, negotiation_session_id, item_snapshot_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload["order_id"],
                payload["buyer_id"],
                payload["buyer_username"],
                payload.get("seller_id"),
                payload.get("seller_username"),
                payload["product_id"],
                float(payload["unit_price_inr"]),
                int(payload["quantity"]),
                float(payload["total_price_inr"]),
                payload["purchase_type"],
                payload.get("negotiation_session_id"),
                snapshot_json,
                payload["created_at"],
            ),
        )
    return payload


def has_order_for_session(negotiation_session_id: str) -> bool:
    """Return True if an accepted negotiation session has already been checked out."""
    with _connect() as conn:
        row = conn.execute(
            "SELECT 1 FROM orders WHERE negotiation_session_id = ? LIMIT 1",
            (negotiation_session_id,),
        ).fetchone()
    return row is not None


def list_orders_for_buyer(buyer_id: str) -> list[dict]:
    """Return full purchase history (newest first) for a given buyer."""
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT order_id, buyer_id, buyer_username, seller_id, seller_username,
                   product_id, unit_price_inr, quantity, total_price_inr,
                   purchase_type, negotiation_session_id, item_snapshot_json, created_at
            FROM orders
            WHERE buyer_id = ?
            ORDER BY created_at DESC
            """,
            (buyer_id,),
        ).fetchall()

    orders: list[dict] = []
    for row in rows:
        item = dict(row)
        item["item_details"] = json.loads(item.pop("item_snapshot_json"))
        orders.append(item)
    return orders

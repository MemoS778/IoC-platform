"""Yerel analiz arşivi, kaynak önbelleği ve istek zamanlayıcıları."""

from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import sqlite3
import time
import unicodedata
import uuid

DEFAULT_PATH = Path(__file__).resolve().parents[1] / "data" / "workspace.db"
STATES = ("Yeni", "İnceleniyor", "Tamamlandı")


def search_text(value):
    """Aramada I/İ/ı/i eşdeğerdir; özgün veriler değiştirilmez."""
    return unicodedata.normalize("NFC", value).translate(str.maketrans({"I": "i", "İ": "i", "ı": "i"})).casefold()


class Database:
    def __init__(self, path=DEFAULT_PATH):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS analyses (
                    id TEXT PRIMARY KEY, indicator TEXT NOT NULL,
                    kind TEXT NOT NULL, created_at TEXT NOT NULL,
                    report TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'Yeni',
                    notes TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT ''
                );
                CREATE INDEX IF NOT EXISTS analysis_time ON analyses(created_at DESC);
                CREATE TABLE IF NOT EXISTS cache (
                    cache_key TEXT PRIMARY KEY, result TEXT NOT NULL, expires REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS rate_limits (
                    identity TEXT PRIMARY KEY, next_at REAL NOT NULL,
                    day TEXT NOT NULL, used INTEGER NOT NULL
                );
            """)

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.create_function("search_text", 1, search_text, deterministic=True)
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def save(self, report):
        analysis_id = uuid.uuid4().hex
        with self.connect() as connection:
            connection.execute(
                "INSERT INTO analyses(id, indicator, kind, created_at, report) VALUES (?, ?, ?, ?, ?)",
                (analysis_id, report["indicator"]["value"], report["indicator"]["type"],
                 report["created_at"], json.dumps(report, ensure_ascii=False)),
            )
        return analysis_id

    def _filters(self, query, kind, state, result_status="Tümü", date_from=None, date_to=None, exact_indicator=None):
        clauses, parameters = [], []
        if query:
            clauses.append("(instr(search_text(indicator), search_text(?)) > 0 OR instr(search_text(tags), search_text(?)) > 0)")
            parameters.extend([query, query])
        if kind != "Tümü":
            clauses.append("kind = ?")
            parameters.append(kind)
        if state != "Tümü":
            clauses.append("state = ?")
            parameters.append(state)
        if result_status != "Tümü":
            clauses.append("json_extract(report, '$.status') = ?")
            parameters.append(result_status)
        if date_from:
            clauses.append("julianday(created_at) >= julianday(?)")
            parameters.append(date_from.isoformat())
        if date_to:
            clauses.append("julianday(created_at) < julianday(?)")
            parameters.append((date_to + timedelta(days=1)).isoformat())
        if exact_indicator is not None:
            clauses.append("indicator = ?")
            parameters.append(exact_indicator)
        where = " WHERE " + " AND ".join(clauses) if clauses else ""
        return where, parameters

    def count(self, query="", kind="Tümü", state="Tümü", **filters):
        where, parameters = self._filters(query, kind, state, **filters)
        with self.connect() as connection:
            return connection.execute("SELECT COUNT(*) FROM analyses" + where, parameters).fetchone()[0]

    def list(self, query="", kind="Tümü", state="Tümü", limit=200, offset=0, sort="newest", **filters):
        if limit < 1 or offset < 0:
            raise ValueError("Geçersiz sayfalama")
        where, parameters = self._filters(query, kind, state, **filters)
        ordering = {"newest": "created_at DESC, id DESC", "oldest": "created_at ASC, id ASC", "indicator": "indicator ASC, created_at DESC, id DESC"}
        if sort not in ordering:
            raise ValueError("Geçersiz sıralama")
        with self.connect() as connection:
            return [dict(row) for row in connection.execute(
                "SELECT id, indicator, kind, created_at, state, tags, json_extract(report, '$.status') AS result_status FROM analyses" + where
                + " ORDER BY " + ordering[sort] + " LIMIT ? OFFSET ?", [*parameters, limit, offset],
            )]

    def get(self, analysis_id):
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
        if row is None:
            return None
        item = dict(row)
        item["report"] = json.loads(item["report"])
        return item

    def update(self, analysis_id, state, notes, tags):
        if state not in STATES:
            raise ValueError("Geçersiz inceleme durumu")
        with self.connect() as connection:
            connection.execute("UPDATE analyses SET state=?, notes=?, tags=? WHERE id=?",
                               (state, notes, tags, analysis_id))

    def delete(self, analysis_id):
        with self.connect() as connection:
            connection.execute("DELETE FROM analyses WHERE id=?", (analysis_id,))

    def stats(self):
        with self.connect() as connection:
            return dict(connection.execute("""
                SELECT COUNT(*) AS total, COUNT(DISTINCT kind || ':' || indicator) AS indicators,
                COALESCE(SUM(state != 'Tamamlandı'), 0) AS pending,
                COALESCE(SUM(state = 'Tamamlandı'), 0) AS completed FROM analyses
            """).fetchone())

    def cached(self, cache_key):
        with self.connect() as connection:
            row = connection.execute("SELECT result FROM cache WHERE cache_key=? AND expires>?",
                                     (cache_key, time.time())).fetchone()
        return json.loads(row["result"]) if row else None

    def cache(self, cache_key, result, ttl):
        with self.connect() as connection:
            connection.execute("DELETE FROM cache WHERE expires <= ?", (time.time(),))
            connection.execute("INSERT OR REPLACE INTO cache VALUES (?, ?, ?)",
                               (cache_key, json.dumps(result), time.time() + ttl))

    def reserve(self, identity, interval, daily_limit):
        """Atomik yerel kota kontrolü; bekleme gerekiyorsa açıklama döndürür."""
        block = self.reserve_details(identity, interval, daily_limit)
        return block["message"] if block else None

    def reserve_details(self, identity, interval, daily_limit):
        now = time.time()
        today = datetime.fromtimestamp(now, timezone.utc)
        day = today.date().isoformat()
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute("SELECT * FROM rate_limits WHERE identity=?", (identity,)).fetchone()
            used = row["used"] if row and row["day"] == day else 0
            if row and row["next_at"] > now:
                return {"message": f"Tekrar sorgulamak için yaklaşık {int(row['next_at'] - now) + 1} saniye bekleyin.", "retry_at": datetime.fromtimestamp(row["next_at"], timezone.utc).isoformat(), "reason": "interval"}
            if used >= daily_limit:
                return {"message": "Bu uygulamadaki günlük istek sınırına ulaşıldı.", "retry_at": (today.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).isoformat(), "reason": "daily"}
            connection.execute("INSERT OR REPLACE INTO rate_limits VALUES (?, ?, ?, ?)",
                               (identity, now + interval, day, used + 1))
        return None

    def defer(self, identity, seconds):
        with self.connect() as connection:
            connection.execute("UPDATE rate_limits SET next_at = MAX(next_at, ?) WHERE identity=?",
                               (time.time() + seconds, identity))

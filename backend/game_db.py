"""Database operations for sessions and gamification."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Optional


class GameDB:
    def __init__(self, db_path: str):
        self.db_path = db_path
        self._ensure_schema()

    def _ensure_schema(self):
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS daily_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_date TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    completed_at TEXT,
                    rep_count INTEGER NOT NULL DEFAULT 0,
                    xp_total INTEGER NOT NULL DEFAULT 0,
                    stars_total INTEGER NOT NULL DEFAULT 0
                )
            """
            )
            cursor.execute("PRAGMA table_info(daily_drills)")
            cols = {row[1] for row in cursor.fetchall()}
            for col, typedef in (
                ("session_id", "INTEGER"),
                ("stars", "INTEGER"),
                ("xp", "INTEGER"),
            ):
                if col not in cols:
                    cursor.execute(
                        f"ALTER TABLE daily_drills ADD COLUMN {col} {typedef}"
                    )
            conn.commit()

    def create_session(self, session_date: str) -> int:
        now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO daily_sessions (session_date, started_at)
                VALUES (?, ?)
            """,
                (session_date, now),
            )
            conn.commit()
            return int(cursor.lastrowid)

    def get_session(self, session_id: int) -> Optional[dict]:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM daily_sessions WHERE id = ?", (session_id,))
            row = cursor.fetchone()
            return dict(row) if row else None

    def get_today_session(self, session_date: str) -> Optional[dict]:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT * FROM daily_sessions
                WHERE session_date = ?
                ORDER BY id DESC LIMIT 1
            """,
                (session_date,),
            )
            row = cursor.fetchone()
            return dict(row) if row else None

    def add_session_rep(self, session_id: int, stars: int, xp: int) -> None:
        now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                UPDATE daily_sessions
                SET rep_count = rep_count + 1,
                    stars_total = stars_total + ?,
                    xp_total = xp_total + ?
                WHERE id = ?
            """,
                (stars, xp, session_id),
            )
            conn.commit()

    def complete_session(self, session_id: int, bonus_xp: int = 0) -> None:
        now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                UPDATE daily_sessions
                SET completed_at = ?,
                    xp_total = xp_total + ?
                WHERE id = ?
            """,
                (now, bonus_xp, session_id),
            )
            conn.commit()

    def list_sessions(self, limit: int = 120) -> list[dict]:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT * FROM daily_sessions
                ORDER BY id DESC LIMIT ?
            """,
                (limit,),
            )
            return [dict(row) for row in cursor.fetchall()]
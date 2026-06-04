import io
import sqlite3
from dataclasses import asdict
from datetime import date, timedelta
from typing import Dict, Literal, Optional, Tuple

import numpy as np
import parselmouth
import soundfile as sf
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pydub import AudioSegment

from game_db import GameDB
from gamification import (
    MIN_REPS_FOR_STREAK,
    SESSION_BONUS_XP,
    SESSION_TARGET_REPS,
    build_session_plan,
    calendar_days,
    compute_mastery,
    compute_streak,
    stars_from_score,
    xp_from_rep,
)
from vowels import ENGLISH_VOWELS


# --- Models ---
class AnchorFormants(BaseModel):
    f1: float
    f2: float


class CalibrationResponse(BaseModel):
    mu_f1: float
    sigma_f1: float
    mu_f2: float
    sigma_f2: float
    anchors: Dict[str, AnchorFormants]


class VowelTarget(BaseModel):
    vowel: str
    ipa: str
    hint: str
    target_f1_hz: float
    target_f2_hz: float
    norm_f1: float
    norm_f2: float


class AnalyzeResponse(BaseModel):
    euclidean_score: float
    raw_f1: float
    raw_f2: float
    norm_f1: float
    norm_f2: float
    target_norm_f1: float
    target_norm_f2: float
    proximity: Literal["on_target", "close", "far"]
    stable: bool
    peak_intensity_db: float
    quality: Literal["good", "weak", "noisy"]


class DrillResponse(BaseModel):
    euclidean_score: float
    raw_f1: float
    raw_f2: float
    norm_f1: float
    norm_f2: float
    target_norm_f1: float
    target_norm_f2: float
    target_f1_hz: float
    target_f2_hz: float
    stars: int
    xp: int


def proximity_from_score(score: float) -> Literal["on_target", "close", "far"]:
    if score < 0.35:
        return "on_target"
    if score < 0.65:
        return "close"
    return "far"


class MasteryStatus(BaseModel):
    vowel: str
    ipa: str
    tier: Literal["new", "warming", "sharp", "locked"]
    reps_7d: int
    best_7d: Optional[float] = None
    avg_7d: Optional[float] = None


class CalendarDay(BaseModel):
    date: str
    completed: bool
    reps: int


class TodayStats(BaseModel):
    reps: int
    xp: int
    stars: int
    session_completed: bool
    vowels_touched: int


class DashboardResponse(BaseModel):
    streak: int
    total_xp: int
    today: TodayStats
    mastery: list[MasteryStatus]
    calendar: list[CalendarDay]
    boss_vowel: str
    boss_ipa: str


class SessionStepModel(BaseModel):
    vowel: str
    ipa: str
    hint: str
    kind: Literal["warmup", "quest", "boss"]
    label: str


class SessionPlanResponse(BaseModel):
    steps: list[SessionStepModel]
    target_reps: int
    estimated_minutes: int
    boss_vowel: str
    boss_ipa: str


class SessionStartResponse(BaseModel):
    session_id: int
    plan: SessionPlanResponse
    resumed: bool


class SessionCompleteRequest(BaseModel):
    session_id: int


class SessionCompleteResponse(BaseModel):
    streak: int
    xp_earned: int
    reps: int
    stars: int
    message: str


class HistoryEntry(BaseModel):
    id: int
    target_vowel: str
    raw_f1: float
    raw_f2: float
    norm_f1: float
    norm_f2: float
    euclidean_score: float
    timestamp: str


# --- Core Logic ---
class AudioProcessor:
    def __init__(
        self,
        time_step: float = 0.01,
        max_formant: float = 5000.0,
        num_formants: int = 5,
    ):
        self.time_step = time_step
        self.max_formant = max_formant
        self.num_formants = num_formants

    def extract_formants(
        self, data: np.ndarray, samplerate: int
    ) -> tuple[float, float]:
        snd = parselmouth.Sound(data, samplerate)

        intensity = snd.to_intensity()
        intensity_array = intensity.values[0]
        max_index = np.argmax(intensity_array)
        max_time = intensity.xs()[max_index]

        formants = snd.to_formant_burg(
            time_step=self.time_step,
            max_number_of_formants=self.num_formants,
            maximum_formant=self.max_formant,
        )

        f1 = formants.get_value_at_time(1, max_time)
        f2 = formants.get_value_at_time(2, max_time)

        if np.isnan(f1) or np.isnan(f2):
            raise ValueError(
                "Could not extract formants. Audio may be silent or too noisy."
            )

        return float(f1), float(f2)

    def extract_formants_for_live(
        self, data: np.ndarray, samplerate: int
    ) -> tuple[float, float, float, bool]:
        """Median formants over loud frames — ignores fading breath tail in the buffer."""
        snd = parselmouth.Sound(data, sampling_frequency=samplerate)
        intensity = snd.to_intensity()
        times = np.array(intensity.xs())
        levels = intensity.values[0]
        valid = ~np.isnan(levels)
        if not np.any(valid):
            raise ValueError("No detectable voicing — speak a bit louder.")

        peak_db = float(np.nanmax(levels))
        loud_cutoff = float(np.nanpercentile(levels[valid], 72))
        loud_times = times[valid & (levels >= loud_cutoff)]

        formants = snd.to_formant_burg(
            time_step=self.time_step,
            max_number_of_formants=self.num_formants,
            maximum_formant=self.max_formant,
        )

        f1_vals, f2_vals = [], []
        for t in loud_times:
            f1 = formants.get_value_at_time(1, t)
            f2 = formants.get_value_at_time(2, t)
            if not np.isnan(f1) and not np.isnan(f2):
                f1_vals.append(f1)
                f2_vals.append(f2)

        if len(f1_vals) < 2:
            max_index = int(np.argmax(levels))
            max_time = times[max_index]
            f1 = formants.get_value_at_time(1, max_time)
            f2 = formants.get_value_at_time(2, max_time)
            if np.isnan(f1) or np.isnan(f2):
                raise ValueError(
                    "Could not extract formants. Audio may be silent or too noisy."
                )
            f1_vals, f2_vals = [float(f1)], [float(f2)]

        # Reject dying sustains: quiet peak or formants wildly scattered
        f1_spread = float(np.std(f1_vals))
        f2_spread = float(np.std(f2_vals))
        stable = (
            peak_db >= 58.0
            and len(f1_vals) >= 3
            and f1_spread < 120.0
            and f2_spread < 350.0
        )

        return float(np.median(f1_vals)), float(np.median(f2_vals)), peak_db, stable


def convert_to_wav(file_bytes: bytes) -> bytes:
    """Converts browser webm/mp4 payloads to standard PCM wav in-memory."""
    audio = AudioSegment.from_file(io.BytesIO(file_bytes))
    wav_io = io.BytesIO()
    audio.export(wav_io, format="wav")
    return wav_io.getvalue()


def normalize_formants(
    f1: float, f2: float, mu_f1: float, sigma_f1: float, mu_f2: float, sigma_f2: float
) -> tuple[float, float]:
    return (f1 - mu_f1) / sigma_f1, (f2 - mu_f2) / sigma_f2


class VowelTrackerDB:
    def __init__(self, db_path: str = "vowel_tracker.db"):
        self.db_path = db_path
        self._initialize_schema()

    def _initialize_schema(self):
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS calibration (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    anchor_i_f1 REAL,
                    anchor_i_f2 REAL,
                    anchor_u_f1 REAL,
                    anchor_u_f2 REAL,
                    anchor_a_f1 REAL,
                    anchor_a_f2 REAL,
                    mu_f1 REAL NOT NULL,
                    sigma_f1 REAL NOT NULL,
                    mu_f2 REAL NOT NULL,
                    sigma_f2 REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            """
            )
            self._migrate_calibration_columns(cursor)
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS daily_drills (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    target_vowel TEXT NOT NULL,
                    raw_f1 REAL NOT NULL,
                    raw_f2 REAL NOT NULL,
                    norm_f1 REAL NOT NULL,
                    norm_f2 REAL NOT NULL,
                    euclidean_score REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            """
            )
            conn.commit()

    def _migrate_calibration_columns(self, cursor: sqlite3.Cursor):
        cursor.execute("PRAGMA table_info(calibration)")
        existing = {row[1] for row in cursor.fetchall()}
        for column in (
            "anchor_i_f1",
            "anchor_i_f2",
            "anchor_u_f1",
            "anchor_u_f2",
            "anchor_a_f1",
            "anchor_a_f2",
        ):
            if column not in existing:
                cursor.execute(f"ALTER TABLE calibration ADD COLUMN {column} REAL")

    def save_calibration(
        self,
        anchors: Dict[str, Tuple[float, float]],
        mu_f1: float,
        sigma_f1: float,
        mu_f2: float,
        sigma_f2: float,
    ):
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO calibration (
                    anchor_i_f1, anchor_i_f2,
                    anchor_u_f1, anchor_u_f2,
                    anchor_a_f1, anchor_a_f2,
                    mu_f1, sigma_f1, mu_f2, sigma_f2
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
                (
                    anchors["i"][0],
                    anchors["i"][1],
                    anchors["u"][0],
                    anchors["u"][1],
                    anchors["a"][0],
                    anchors["a"][1],
                    mu_f1,
                    sigma_f1,
                    mu_f2,
                    sigma_f2,
                ),
            )
            conn.commit()

    def get_latest_calibration(self) -> Optional[dict]:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT *
                FROM calibration
                ORDER BY timestamp DESC LIMIT 1
            """
            )
            row = cursor.fetchone()
            return dict(row) if row else None

    def log_drill(
        self,
        vowel: str,
        r_f1: float,
        r_f2: float,
        n_f1: float,
        n_f2: float,
        score: float,
        session_id: Optional[int] = None,
        stars: int = 0,
        xp: int = 0,
    ) -> int:
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO daily_drills (
                    target_vowel, raw_f1, raw_f2, norm_f1, norm_f2,
                    euclidean_score, session_id, stars, xp
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
                (vowel, r_f1, r_f2, n_f1, n_f2, score, session_id, stars, xp),
            )
            conn.commit()
            return int(cursor.lastrowid)

    def get_history(self) -> list:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM daily_drills ORDER BY timestamp DESC")
            return [dict(row) for row in cursor.fetchall()]


def local_today(tz_offset_minutes: int) -> date:
    from datetime import datetime, timezone

    utc_now = datetime.now(timezone.utc)
    local = utc_now + timedelta(minutes=tz_offset_minutes)
    return local.date()


class VowelEngine:
    def __init__(self, db_path: str = "vowel_tracker.db"):
        self.processor = AudioProcessor()
        self.db = VowelTrackerDB(db_path)
        self.game_db = GameDB(db_path)

    def parse_audio_bytes(self, file_bytes: bytes) -> Tuple[np.ndarray, int]:
        data, samplerate = sf.read(io.BytesIO(file_bytes))
        if data.ndim > 1:
            data = data.mean(axis=1)
        return data, samplerate

    def _calibration_stats(
        self, anchor_files: Dict[str, bytes]
    ) -> Tuple[Dict[str, Tuple[float, float]], float, float, float, float]:
        anchors: Dict[str, Tuple[float, float]] = {}
        f1_values, f2_values = [], []

        for vowel, file_bytes in anchor_files.items():
            data, sr = self.parse_audio_bytes(file_bytes)
            f1, f2 = self.processor.extract_formants(data, sr)
            anchors[vowel] = (f1, f2)
            f1_values.append(f1)
            f2_values.append(f2)

        mu_f1, sigma_f1 = float(np.mean(f1_values)), float(np.std(f1_values, ddof=1))
        mu_f2, sigma_f2 = float(np.mean(f2_values)), float(np.std(f2_values, ddof=1))

        if sigma_f1 == 0 or sigma_f2 == 0:
            raise ValueError(
                "Variance is zero; calibration anchors lack sufficient acoustic contrast."
            )

        return anchors, mu_f1, sigma_f1, mu_f2, sigma_f2

    def run_calibration(
        self, anchor_files: Dict[str, bytes]
    ) -> CalibrationResponse:
        anchors, mu_f1, sigma_f1, mu_f2, sigma_f2 = self._calibration_stats(
            anchor_files
        )
        self.db.save_calibration(anchors, mu_f1, sigma_f1, mu_f2, sigma_f2)
        return CalibrationResponse(
            mu_f1=mu_f1,
            sigma_f1=sigma_f1,
            mu_f2=mu_f2,
            sigma_f2=sigma_f2,
            anchors={
                key: AnchorFormants(f1=pair[0], f2=pair[1])
                for key, pair in anchors.items()
            },
        )

    def _require_calibration(self) -> dict:
        calib = self.db.get_latest_calibration()
        if not calib:
            raise ValueError("No calibration profile found. Run /calibrate first.")
        return calib

    def compute_vowel_targets(self) -> list[VowelTarget]:
        calib = self._require_calibration()
        mu_f1, sigma_f1 = calib["mu_f1"], calib["sigma_f1"]
        mu_f2, sigma_f2 = calib["mu_f2"], calib["sigma_f2"]

        targets: list[VowelTarget] = []
        for vowel_id, spec in ENGLISH_VOWELS.items():
            f1_hz, f2_hz = spec["f1_hz"], spec["f2_hz"]
            norm_f1, norm_f2 = normalize_formants(
                f1_hz, f2_hz, mu_f1, sigma_f1, mu_f2, sigma_f2
            )
            targets.append(
                VowelTarget(
                    vowel=vowel_id,
                    ipa=spec["ipa"],
                    hint=spec["hint"],
                    target_f1_hz=f1_hz,
                    target_f2_hz=f2_hz,
                    norm_f1=norm_f1,
                    norm_f2=norm_f2,
                )
            )
        return targets

    def _all_drills(self) -> list[dict]:
        return self.db.get_history()

    def build_dashboard(self, tz_offset_minutes: int) -> DashboardResponse:
        today = local_today(tz_offset_minutes)
        drills = self._all_drills()
        sessions = self.game_db.list_sessions()

        mastery_list: list[MasteryStatus] = []
        for vowel_id, spec in ENGLISH_VOWELS.items():
            m = compute_mastery(drills, vowel_id, today, tz_offset_minutes)
            mastery_list.append(
                MasteryStatus(
                    vowel=vowel_id,
                    ipa=spec["ipa"],
                    tier=m["tier"],
                    reps_7d=m["reps_7d"],
                    best_7d=m["best_7d"],
                    avg_7d=m["avg_7d"],
                )
            )

        from gamification import pick_boss_vowel

        boss = pick_boss_vowel(drills, today, tz_offset_minutes)
        today_str = today.isoformat()
        today_session = self.game_db.get_today_session(today_str)

        from gamification import _drill_local_date

        today_reps = 0
        today_xp = 0
        today_stars = 0
        vowels_today: set[str] = set()
        for row in drills:
            if _drill_local_date(row["timestamp"], tz_offset_minutes) == today:
                today_reps += 1
                today_xp += row.get("xp") or 0
                today_stars += row.get("stars") or 0
                vowels_today.add(row["target_vowel"])

        completed_count = sum(1 for s in sessions if s.get("completed_at"))
        total_xp = sum(row.get("xp") or 0 for row in drills) + (
            completed_count * SESSION_BONUS_XP
        )

        return DashboardResponse(
            streak=compute_streak(sessions, today, tz_offset_minutes),
            total_xp=total_xp,
            today=TodayStats(
                reps=today_reps,
                xp=today_xp,
                stars=today_stars,
                session_completed=bool(
                    today_session and today_session.get("completed_at")
                ),
                vowels_touched=len(vowels_today),
            ),
            mastery=mastery_list,
            calendar=[
                CalendarDay(**d)
                for d in calendar_days(sessions, drills, today, tz_offset_minutes)
            ],
            boss_vowel=boss,
            boss_ipa=ENGLISH_VOWELS[boss]["ipa"],
        )

    def get_session_plan(self, tz_offset_minutes: int) -> SessionPlanResponse:
        today = local_today(tz_offset_minutes)
        drills = self._all_drills()
        mastery = [
            compute_mastery(drills, vid, today, tz_offset_minutes)
            for vid in ENGLISH_VOWELS
        ]
        steps = build_session_plan(drills, mastery, today, tz_offset_minutes)
        boss = steps[-1].vowel if steps else "i"
        return SessionPlanResponse(
            steps=[SessionStepModel(**asdict(s)) for s in steps],
            target_reps=SESSION_TARGET_REPS,
            estimated_minutes=10,
            boss_vowel=boss,
            boss_ipa=ENGLISH_VOWELS[boss]["ipa"],
        )

    def start_session(self, tz_offset_minutes: int) -> SessionStartResponse:
        today = local_today(tz_offset_minutes)
        today_str = today.isoformat()
        existing = self.game_db.get_today_session(today_str)
        plan = self.get_session_plan(tz_offset_minutes)

        if existing and not existing.get("completed_at"):
            return SessionStartResponse(
                session_id=existing["id"],
                plan=plan,
                resumed=True,
            )

        session_id = self.game_db.create_session(today_str)
        return SessionStartResponse(
            session_id=session_id,
            plan=plan,
            resumed=False,
        )

    def complete_session(
        self, session_id: int, tz_offset_minutes: int
    ) -> SessionCompleteResponse:
        session = self.game_db.get_session(session_id)
        if not session:
            raise ValueError("Session not found.")
        if session.get("completed_at"):
            raise ValueError("Session already completed.")

        rep_count = session.get("rep_count") or 0
        if rep_count < MIN_REPS_FOR_STREAK:
            raise ValueError(
                f"Finish at least {MIN_REPS_FOR_STREAK} reps before completing the session."
            )

        self.game_db.complete_session(session_id, SESSION_BONUS_XP)
        today = local_today(tz_offset_minutes)
        streak = compute_streak(
            self.game_db.list_sessions(), today, tz_offset_minutes
        )
        updated = self.game_db.get_session(session_id)
        return SessionCompleteResponse(
            streak=streak,
            xp_earned=(updated.get("xp_total") or 0) if updated else 0,
            reps=rep_count,
            stars=updated.get("stars_total") or 0 if updated else 0,
            message="Session complete — streak updated!",
        )

    def _analyze_audio(
        self, file_bytes: bytes, target_vowel: str
    ) -> tuple[float, float, float, float, float, float, float]:
        if target_vowel not in ENGLISH_VOWELS:
            raise ValueError(f"Unknown vowel '{target_vowel}'.")

        calib = self._require_calibration()
        mu_f1, sigma_f1 = calib["mu_f1"], calib["sigma_f1"]
        mu_f2, sigma_f2 = calib["mu_f2"], calib["sigma_f2"]

        spec = ENGLISH_VOWELS[target_vowel]
        target_f1_hz, target_f2_hz = spec["f1_hz"], spec["f2_hz"]
        target_norm_f1, target_norm_f2 = normalize_formants(
            target_f1_hz,
            target_f2_hz,
            mu_f1,
            sigma_f1,
            mu_f2,
            sigma_f2,
        )

        data, sr = self.parse_audio_bytes(file_bytes)
        if len(data) / sr < 0.12:
            raise ValueError("Audio too short — hold the vowel a bit longer.")

        raw_f1, raw_f2 = self.processor.extract_formants(data, sr)
        norm_f1, norm_f2 = normalize_formants(
            raw_f1, raw_f2, mu_f1, sigma_f1, mu_f2, sigma_f2
        )
        euclidean_score = float(
            np.linalg.norm([norm_f1 - target_norm_f1, norm_f2 - target_norm_f2])
        )
        return (
            euclidean_score,
            raw_f1,
            raw_f2,
            norm_f1,
            norm_f2,
            target_norm_f1,
            target_norm_f2,
        )

    def analyze_live(self, file_bytes: bytes, target_vowel: str) -> AnalyzeResponse:
        if target_vowel not in ENGLISH_VOWELS:
            raise ValueError(f"Unknown vowel '{target_vowel}'.")

        calib = self._require_calibration()
        mu_f1, sigma_f1 = calib["mu_f1"], calib["sigma_f1"]
        mu_f2, sigma_f2 = calib["mu_f2"], calib["sigma_f2"]

        spec = ENGLISH_VOWELS[target_vowel]
        target_f1_hz, target_f2_hz = spec["f1_hz"], spec["f2_hz"]
        target_norm_f1, target_norm_f2 = normalize_formants(
            target_f1_hz,
            target_f2_hz,
            mu_f1,
            sigma_f1,
            mu_f2,
            sigma_f2,
        )

        data, sr = self.parse_audio_bytes(file_bytes)
        if len(data) / sr < 0.12:
            raise ValueError("Audio too short — hold the vowel a bit longer.")

        raw_f1, raw_f2, peak_db, stable = self.processor.extract_formants_for_live(
            data, sr
        )
        norm_f1, norm_f2 = normalize_formants(
            raw_f1, raw_f2, mu_f1, sigma_f1, mu_f2, sigma_f2
        )
        euclidean_score = float(
            np.linalg.norm([norm_f1 - target_norm_f1, norm_f2 - target_norm_f2])
        )

        if not stable:
            quality: Literal["good", "weak", "noisy"] = (
                "weak" if peak_db < 58.0 else "noisy"
            )
        else:
            quality = "good"

        return AnalyzeResponse(
            euclidean_score=euclidean_score,
            raw_f1=raw_f1,
            raw_f2=raw_f2,
            norm_f1=norm_f1,
            norm_f2=norm_f2,
            target_norm_f1=target_norm_f1,
            target_norm_f2=target_norm_f2,
            proximity=proximity_from_score(euclidean_score),
            stable=stable,
            peak_intensity_db=peak_db,
            quality=quality,
        )

    def process_drill(
        self,
        file_bytes: bytes,
        target_vowel: str,
        session_id: Optional[int] = None,
    ) -> DrillResponse:
        spec = ENGLISH_VOWELS[target_vowel]
        target_f1_hz, target_f2_hz = spec["f1_hz"], spec["f2_hz"]
        (
            euclidean_score,
            raw_f1,
            raw_f2,
            norm_f1,
            norm_f2,
            target_norm_f1,
            target_norm_f2,
        ) = self._analyze_audio(file_bytes, target_vowel)

        stars = stars_from_score(euclidean_score)
        xp = xp_from_rep(euclidean_score, stars)

        self.db.log_drill(
            target_vowel,
            float(raw_f1),
            float(raw_f2),
            float(norm_f1),
            float(norm_f2),
            euclidean_score,
            session_id=session_id,
            stars=stars,
            xp=xp,
        )

        if session_id is not None:
            session = self.game_db.get_session(session_id)
            if session and not session.get("completed_at"):
                self.game_db.add_session_rep(session_id, stars, xp)

        return DrillResponse(
            euclidean_score=euclidean_score,
            raw_f1=raw_f1,
            raw_f2=raw_f2,
            norm_f1=norm_f1,
            norm_f2=norm_f2,
            target_norm_f1=target_norm_f1,
            target_norm_f2=target_norm_f2,
            target_f1_hz=target_f1_hz,
            target_f2_hz=target_f2_hz,
            stars=stars,
            xp=xp,
        )


# --- FastAPI Application ---
app = FastAPI(title="Phonetic Vowel Tracker API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

engine = VowelEngine()


@app.post("/calibrate", response_model=CalibrationResponse)
async def api_calibrate(
    file_i: UploadFile = File(...),
    file_u: UploadFile = File(...),
    file_a: UploadFile = File(...),
):
    try:
        anchors = {
            "i": convert_to_wav(await file_i.read()),
            "u": convert_to_wav(await file_u.read()),
            "a": convert_to_wav(await file_a.read()),
        }
        return engine.run_calibration(anchors)
    except Exception as e:
        print(f"Calibration Error: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/calibration", response_model=CalibrationResponse)
async def api_get_calibration():
    row = engine.db.get_latest_calibration()
    if not row:
        raise HTTPException(status_code=404, detail="No calibration on file.")
    anchors: Dict[str, AnchorFormants] = {}
    for key in ("i", "u", "a"):
        f1 = row.get(f"anchor_{key}_f1")
        f2 = row.get(f"anchor_{key}_f2")
        if f1 is not None and f2 is not None:
            anchors[key] = AnchorFormants(f1=f1, f2=f2)
    return CalibrationResponse(
        mu_f1=row["mu_f1"],
        sigma_f1=row["sigma_f1"],
        mu_f2=row["mu_f2"],
        sigma_f2=row["sigma_f2"],
        anchors=anchors,
    )


@app.get("/targets", response_model=list[VowelTarget])
async def api_targets():
    try:
        return engine.compute_vowel_targets()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/dashboard", response_model=DashboardResponse)
async def api_dashboard(
    tz_offset: int = Query(
        0,
        description="Minutes offset from UTC for local date (e.g. -180 for BRT)",
    ),
):
    try:
        return engine.build_dashboard(tz_offset)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/session/plan", response_model=SessionPlanResponse)
async def api_session_plan(tz_offset: int = Query(0)):
    try:
        return engine.get_session_plan(tz_offset)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/session/start", response_model=SessionStartResponse)
async def api_session_start(tz_offset: int = Query(0)):
    try:
        return engine.start_session(tz_offset)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/session/complete", response_model=SessionCompleteResponse)
async def api_session_complete(
    body: SessionCompleteRequest,
    tz_offset: int = Query(0),
):
    try:
        return engine.complete_session(body.session_id, tz_offset)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/analyze", response_model=AnalyzeResponse)
async def api_analyze(
    audio: UploadFile = File(...),
    target_vowel: str = Form(...),
):
    """Live feedback — analyzes audio without logging a drill rep."""
    try:
        file_bytes = convert_to_wav(await audio.read())
        return engine.analyze_live(file_bytes, target_vowel)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/drill", response_model=DrillResponse)
async def api_drill(
    audio: UploadFile = File(...),
    target_vowel: str = Form(...),
    session_id: Optional[int] = Form(None),
):
    try:
        file_bytes = convert_to_wav(await audio.read())
        return engine.process_drill(file_bytes, target_vowel, session_id=session_id)
    except Exception as e:
        print(f"Drill Error: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/history", response_model=list[HistoryEntry])
async def api_history():
    try:
        return engine.db.get_history()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
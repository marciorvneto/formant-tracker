"""Streak, mastery, XP, and daily session planning."""

from __future__ import annotations

import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

from vowels import ENGLISH_VOWELS

MasteryTier = Literal["new", "warming", "sharp", "locked"]
StepKind = Literal["warmup", "quest", "boss"]

SESSION_TARGET_REPS = 12
MIN_REPS_FOR_STREAK = 8
SESSION_BONUS_XP = 25

STAR_THRESHOLDS = (0.35, 0.55, 0.85)


def stars_from_score(score: float) -> int:
    if score < STAR_THRESHOLDS[0]:
        return 3
    if score < STAR_THRESHOLDS[1]:
        return 2
    if score < STAR_THRESHOLDS[2]:
        return 1
    return 0


def xp_from_rep(score: float, stars: int) -> int:
    return 10 + stars * 5 + (5 if score < 0.3 else 0)


@dataclass
class SessionStep:
    vowel: str
    ipa: str
    hint: str
    kind: StepKind
    label: str


def _parse_ts(ts: str) -> datetime:
    normalized = ts.replace(" ", "T")
    try:
        return datetime.fromisoformat(normalized)
    except ValueError:
        return datetime.strptime(ts, "%Y-%m-%d %H:%M:%S")


def _drill_local_date(ts: str, tz_offset_minutes: int) -> date:
    dt = _parse_ts(ts) + timedelta(minutes=tz_offset_minutes)
    return dt.date()


def compute_mastery(
    drills: list[dict], vowel_id: str, today: date, tz_offset_minutes: int
) -> dict:
    cutoff = today - timedelta(days=7)
    reps_7d = 0
    scores_7d: list[float] = []

    for row in drills:
        if row["target_vowel"] != vowel_id:
            continue
        d = _drill_local_date(row["timestamp"], tz_offset_minutes)
        if d >= cutoff:
            reps_7d += 1
            scores_7d.append(row["euclidean_score"])

    best_7d = min(scores_7d) if scores_7d else None
    avg_7d = sum(scores_7d) / len(scores_7d) if scores_7d else None

    if reps_7d >= 5 and best_7d is not None and best_7d < 0.35:
        tier: MasteryTier = "locked"
    elif reps_7d >= 3 and best_7d is not None and best_7d < 0.55:
        tier = "sharp"
    elif reps_7d >= 1:
        tier = "warming"
    else:
        tier = "new"

    return {
        "vowel": vowel_id,
        "tier": tier,
        "reps_7d": reps_7d,
        "best_7d": best_7d,
        "avg_7d": avg_7d,
    }


def pick_boss_vowel(
    drills: list[dict], today: date, tz_offset_minutes: int
) -> str:
    cutoff = today - timedelta(days=7)
    by_vowel: dict[str, list[float]] = defaultdict(list)

    for row in drills:
        d = _drill_local_date(row["timestamp"], tz_offset_minutes)
        if d >= cutoff:
            by_vowel[row["target_vowel"]].append(row["euclidean_score"])

    if not by_vowel:
        return random.choice(list(ENGLISH_VOWELS.keys()))

    def avg_score(v: str) -> float:
        return sum(by_vowel[v]) / len(by_vowel[v])

    return max(by_vowel.keys(), key=avg_score)


def build_session_plan(
    drills: list[dict],
    mastery: list[dict],
    today: date,
    tz_offset_minutes: int,
) -> list[SessionStep]:
    boss = pick_boss_vowel(drills, today, tz_offset_minutes)
    all_ids = list(ENGLISH_VOWELS.keys())

    locked = [m["vowel"] for m in mastery if m["tier"] == "locked"]
    warming = [
        m["vowel"]
        for m in mastery
        if m["tier"] in ("warming", "sharp") and m["vowel"] != boss
    ]
    unseen = [m["vowel"] for m in mastery if m["tier"] == "new" and m["vowel"] != boss]

    warmup_vowel = (
        random.choice(locked)
        if locked
        else min(
            mastery,
            key=lambda m: m["best_7d"] if m["best_7d"] is not None else 999,
        )["vowel"]
    )

    quest_pool: list[str] = []
    for bucket in (unseen, warming, [v for v in all_ids if v not in {boss, warmup_vowel}]):
        for v in bucket:
            if v not in quest_pool and v != boss and v != warmup_vowel:
                quest_pool.append(v)
        if len(quest_pool) >= 4:
            break
    random.shuffle(quest_pool)
    quest_vowels = quest_pool[:4]
    if boss not in quest_vowels and len(quest_vowels) < 4:
        quest_vowels.append(boss)

    steps: list[SessionStep] = []

    def add_step(vowel_id: str, kind: StepKind, label: str) -> None:
        spec = ENGLISH_VOWELS[vowel_id]
        steps.append(
            SessionStep(
                vowel=vowel_id,
                ipa=spec["ipa"],
                hint=spec["hint"],
                kind=kind,
                label=label,
            )
        )

    add_step(warmup_vowel, "warmup", "Warm-up — easy win")
    for v in quest_vowels:
        add_step(v, "quest", "Daily quest")
        add_step(v, "quest", "Daily quest")
    for _ in range(3):
        add_step(boss, "boss", "Boss vowel — focus here")

    return steps[:SESSION_TARGET_REPS]


def compute_streak(
    sessions: list[dict], today: date, tz_offset_minutes: int
) -> int:
    completed_days: set[date] = set()
    for s in sessions:
        if not s.get("completed_at"):
            continue
        d = _drill_local_date(s["completed_at"], tz_offset_minutes)
        completed_days.add(d)

    streak = 0
    day = today
    while day in completed_days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def calendar_days(
    sessions: list[dict],
    drills: list[dict],
    today: date,
    tz_offset_minutes: int,
    span: int = 35,
) -> list[dict]:
    completed: set[date] = set()
    for s in sessions:
        if s.get("completed_at"):
            completed.add(_drill_local_date(s["completed_at"], tz_offset_minutes))

    reps_by_day: dict[date, int] = defaultdict(int)
    for row in drills:
        d = _drill_local_date(row["timestamp"], tz_offset_minutes)
        reps_by_day[d] += 1

    out = []
    for i in range(span - 1, -1, -1):
        d = today - timedelta(days=i)
        out.append(
            {
                "date": d.isoformat(),
                "completed": d in completed,
                "reps": reps_by_day.get(d, 0),
            }
        )
    return out
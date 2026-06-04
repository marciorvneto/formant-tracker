import io
import sqlite3
from typing import Tuple, Dict, Optional
import numpy as np
import pandas as pd
import parselmouth
import soundfile as sf
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pydub import AudioSegment


# --- Models ---
class CalibrationResponse(BaseModel):
    mu_f1: float
    sigma_f1: float
    mu_f2: float
    sigma_f2: float


class DrillResponse(BaseModel):
    euclidean_score: float
    raw_f1: float
    raw_f2: float
    norm_f1: float
    norm_f2: float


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
        self, data: np.ndarray, samplerate: int, *args, **kwargs
    ) -> tuple[float, float]:
        # 1. Load the numpy array and samplerate into Parselmouth
        # Parselmouth accepts (data, sampling_frequency)
        snd = parselmouth.Sound(data, samplerate)

        # 2. Extract Intensity to find the vowel nucleus
        intensity = snd.to_intensity()
        intensity_array = intensity.values[0]
        max_index = np.argmax(intensity_array)
        max_time = intensity.xs()[max_index]

        # 3. Extract Formants
        formants = snd.to_formant_burg(
            time_step=self.time_step,
            max_number_of_formants=self.num_formants,
            maximum_formant=self.max_formant,
        )

        # 4. Sample F1 and F2
        f1 = formants.get_value_at_time(1, max_time)
        f2 = formants.get_value_at_time(2, max_time)

        if np.isnan(f1) or np.isnan(f2):
            raise ValueError(
                "Could not extract formants. Audio may be silent or too noisy."
            )

        return float(f1), float(f2)

    def _get_formant_trajectory(self, formant_obj, formant_number: int) -> np.ndarray:
        times = formant_obj.t_grid()
        values = np.array(
            [formant_obj.get_value_at_time(formant_number, t) for t in times]
        )
        return values[~np.isnan(values)]


def convert_to_wav(file_bytes: bytes) -> bytes:
    """Converts browser webm/mp4 payloads to standard PCM wav in-memory."""
    # Load the compressed audio bytes
    audio = AudioSegment.from_file(io.BytesIO(file_bytes))

    # Export as raw wav bytes
    wav_io = io.BytesIO()
    audio.export(wav_io, format="wav")
    return wav_io.getvalue()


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
                    mu_f1 REAL NOT NULL,
                    sigma_f1 REAL NOT NULL,
                    mu_f2 REAL NOT NULL,
                    sigma_f2 REAL NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            """
            )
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

    def save_calibration(
        self, mu_f1: float, sigma_f1: float, mu_f2: float, sigma_f2: float
    ):
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO calibration (mu_f1, sigma_f1, mu_f2, sigma_f2)
                VALUES (?, ?, ?, ?)
            """,
                (mu_f1, sigma_f1, mu_f2, sigma_f2),
            )
            conn.commit()

    def get_latest_calibration(self) -> Optional[Tuple[float, float, float, float]]:
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT mu_f1, sigma_f1, mu_f2, sigma_f2 
                FROM calibration 
                ORDER BY timestamp DESC LIMIT 1
            """
            )
            return cursor.fetchone()

    def log_drill(
        self,
        vowel: str,
        r_f1: float,
        r_f2: float,
        n_f1: float,
        n_f2: float,
        score: float,
    ):
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO daily_drills (target_vowel, raw_f1, raw_f2, norm_f1, norm_f2, euclidean_score)
                VALUES (?, ?, ?, ?, ?, ?)
            """,
                (vowel, r_f1, r_f2, n_f1, n_f2, score),
            )
            conn.commit()

    def get_history(self) -> list:
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM daily_drills ORDER BY timestamp DESC")
            return [dict(row) for row in cursor.fetchall()]


class VowelEngine:
    def __init__(self, db_path: str = "vowel_tracker.db"):
        self.processor = AudioProcessor()
        self.db = VowelTrackerDB(db_path)

    def parse_audio_bytes(self, file_bytes: bytes) -> Tuple[np.ndarray, int]:
        """Converts raw uploaded bytes to numpy array via soundfile."""
        data, samplerate = sf.read(io.BytesIO(file_bytes))
        # soundfile returns (frames, channels); Parselmouth wants mono 1D
        if data.ndim > 1:
            data = data.mean(axis=1)
        return data, samplerate

    def run_calibration(
        self, anchor_files: Dict[str, bytes]
    ) -> Optional[CalibrationResponse]:
        f1_values, f2_values = [], []

        for vowel, file_bytes in anchor_files.items():
            data, sr = self.parse_audio_bytes(file_bytes)
            f1, f2 = self.processor.extract_formants(data, sr)
            if f1 is None or f2 is None:
                raise ValueError(f"Failed to extract formants for anchor {vowel}.")
            f1_values.append(f1)
            f2_values.append(f2)

        mu_f1, sigma_f1 = np.mean(f1_values), np.std(f1_values, ddof=1)
        mu_f2, sigma_f2 = np.mean(f2_values), np.std(f2_values, ddof=1)

        if sigma_f1 == 0 or sigma_f2 == 0:
            raise ValueError(
                "Variance is zero; calibration anchors lack sufficient acoustic contrast."
            )

        self.db.save_calibration(mu_f1, sigma_f1, mu_f2, sigma_f2)
        return CalibrationResponse(
            mu_f1=mu_f1, sigma_f1=sigma_f1, mu_f2=mu_f2, sigma_f2=sigma_f2
        )

    def process_drill(
        self, file_bytes: bytes, target_vowel: str, target_centroid: Tuple[float, float]
    ) -> DrillResponse:
        calib_params = self.db.get_latest_calibration()
        if not calib_params:
            raise ValueError("No calibration profile found. Run /calibrate first.")

        mu_f1, sigma_f1, mu_f2, sigma_f2 = calib_params

        data, sr = self.parse_audio_bytes(file_bytes)
        raw_f1, raw_f2 = self.processor.extract_formants(data, sr)

        if raw_f1 is None or raw_f2 is None:
            raise ValueError(
                "Failed to isolate nucleus or extract formants from drill audio."
            )

        norm_f1 = (raw_f1 - mu_f1) / sigma_f1
        norm_f2 = (raw_f2 - mu_f2) / sigma_f2

        target_n_f1, target_n_f2 = target_centroid
        euclidean_score = np.linalg.norm([norm_f1 - target_n_f1, norm_f2 - target_n_f2])

        self.db.log_drill(
            target_vowel,
            float(raw_f1),
            float(raw_f2),
            float(norm_f1),
            float(norm_f2),
            float(euclidean_score),
        )

        return DrillResponse(
            euclidean_score=euclidean_score,
            raw_f1=raw_f1,
            raw_f2=raw_f2,
            norm_f1=norm_f1,
            norm_f2=norm_f2,
        )


# --- FastAPI Application ---
app = FastAPI(title="Phonetic Vowel Tracker API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # Vite's default local port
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
        # Convert incoming browser blobs to .wav before passing to the engine
        anchors = {
            "i": convert_to_wav(await file_i.read()),
            "u": convert_to_wav(await file_u.read()),
            "a": convert_to_wav(await file_a.read()),
        }
        result = engine.run_calibration(anchors)
        return result
    except Exception as e:
        print(
            f"Calibration Error: {e}"
        )  # Add this to see the exact trace in your terminal
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/drill", response_model=DrillResponse)
async def api_drill(
    audio: UploadFile = File(...),
    target_vowel: str = Form(...),
    target_f1: float = Form(...),
    target_f2: float = Form(...),
):
    try:
        # Convert incoming browser blob to .wav
        file_bytes = convert_to_wav(await audio.read())
        result = engine.process_drill(file_bytes, target_vowel, (target_f1, target_f2))
        return result
    except Exception as e:
        print(f"Drill Error: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/history")
async def api_history():
    try:
        return JSONResponse(content=engine.db.get_history())
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

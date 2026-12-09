"""Standalone importer for the 5 global TOEIC Listening Directions clips + Part 1 sample image.

Trims the 5 shared Directions segments (LISTENING_INTRO, PART_1, PART_2, PART_3, PART_4)
from user-supplied TOEIC Part 1-4 audio tracks, encodes clean normalized 64kbps mono MP3s,
optionally crops/imports the Part 1 sample photo, uploads content-addressed objects to R2/local
storage, and updates toeic_shared_direction in PostgreSQL.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import uuid
from typing import Any

import import_toeic_full_audio as full_audio

ACTOR = "importer:toeic-directions"
AUDIO_EXTENSIONS = (".mp3", ".mpga", ".m4a", ".wav")
PART_FILENAME_RE = re.compile(r"part[\s_-]*([1-4])\b", re.IGNORECASE)


@dataclass(frozen=True)
class TrimSpec:
    code: str
    part_source: int
    start_sec: float
    end_sec: float


DEFAULT_TRIMS: dict[str, TrimSpec] = {
    "LISTENING_INTRO": TrimSpec("LISTENING_INTRO", 1, 0.5, 25.1),
    "PART_1": TrimSpec("PART_1", 1, 25.5, 88.7),
    "PART_2": TrimSpec("PART_2", 2, 0.5, 23.6),
    "PART_3": TrimSpec("PART_3", 3, 0.5, 30.6),
    "PART_4": TrimSpec("PART_4", 4, 0.5, 29.4),
}


def parse_trim_override(raw: str) -> TrimSpec:
    """Parse CODE=START:END override using existing part source mapping."""
    if "=" not in raw or ":" not in raw:
        raise ValueError(f"Expected CODE=START:END, got {raw!r}")
    code_part, window = raw.split("=", 1)
    code = code_part.strip().upper()
    if code not in DEFAULT_TRIMS:
        raise ValueError(f"Unknown direction code: {code!r}")
    start_s, end_s = window.split(":", 1)
    start_sec = float(start_s)
    end_sec = float(end_s)
    if start_sec < 0 or end_sec <= start_sec:
        raise ValueError(f"Invalid trim window for {code}: {start_sec}..{end_sec}")
    return TrimSpec(code, DEFAULT_TRIMS[code].part_source, start_sec, end_sec)


def find_part_audio_files(source_dir: Path) -> dict[int, Path]:
    """Locate Part 1..4 audio files inside source_dir."""
    root = source_dir.expanduser().resolve(strict=True)
    found: dict[int, Path] = {}
    for candidate in sorted(root.iterdir()):
        if not candidate.is_file() or candidate.suffix.lower() not in AUDIO_EXTENSIONS:
            continue
        match = PART_FILENAME_RE.search(candidate.stem)
        if not match:
            continue
        part = int(match.group(1))
        found.setdefault(part, candidate)
    missing = [p for p in (1, 2, 3, 4) if p not in found]
    if missing:
        raise FileNotFoundError(f"Missing Part audio file(s) {missing} in {root}")
    return found


def trim_direction_audio(source_path: Path, output_mp3: Path, spec: TrimSpec) -> tuple[int, int]:
    """Trim, strip album art, loudness-normalize, and encode as clean 64kbps mono MP3."""
    output_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-nostdin",
            "-v",
            "error",
            "-ss",
            f"{spec.start_sec:.3f}",
            "-to",
            f"{spec.end_sec:.3f}",
            "-i",
            str(source_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(full_audio.DEFAULT_SAMPLE_RATE),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a",
            "libmp3lame",
            "-b:a",
            full_audio.DEFAULT_BITRATE,
            "-id3v2_version",
            "3",
            str(output_mp3),
        ],
        check=True,
        capture_output=True,
    )
    probed = full_audio.probe_audio_file(output_mp3)
    size_bytes = output_mp3.stat().st_size
    if size_bytes <= 0:
        raise ValueError(f"Empty output MP3 for {spec.code}")
    return size_bytes, max(1, round(probed["duration_seconds"]))


def detect_photo_crop_box(image_path: Path) -> tuple[int, int, int, int]:
    """Detect the central grayscale photograph rectangle inside a Part 1 directions card."""
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            str(image_path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    stream = json.loads(probe.stdout)["streams"][0]
    w, h = int(stream["width"]), int(stream["height"])
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(image_path),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
        ]
    )
    # Find contiguous vertical band where >45% of horizontal pixels across the interior are non-white.
    threshold_cols = int(w * 0.45)
    bands: list[tuple[int, int]] = []
    run_start: int | None = None
    margin_x = max(10, int(w * 0.08))
    for y in range(h):
        nonwhite = 0
        row_offset = y * w * 3
        for x in range(margin_x, w - margin_x):
            idx = row_offset + x * 3
            if raw[idx] < 245 or raw[idx + 1] < 245 or raw[idx + 2] < 245:
                nonwhite += 1
        if nonwhite >= threshold_cols:
            if run_start is None:
                run_start = y
        else:
            if run_start is not None:
                bands.append((run_start, y - 1))
                run_start = None
    if run_start is not None:
        bands.append((run_start, h - 1))

    tallest = max((b for b in bands if b[1] - b[0] >= int(h * 0.2)), key=lambda b: b[1] - b[0], default=None)
    if tallest is None:
        raise ValueError(f"Could not detect photograph bounds in {image_path}")
    y0, y1 = tallest

    # Determine tight left/right columns across the middle 60% of the detected photo height.
    sample_ys = list(range(y0 + (y1 - y0) // 5, y1 - (y1 - y0) // 5, 4))
    min_hits = max(4, len(sample_ys) // 3)
    cols = [
        x
        for x in range(4, w - 4)
        if sum(1 for y in sample_ys if raw[(y * w + x) * 3] < 245) >= min_hits
    ]
    if not cols:
        raise ValueError(f"Could not detect horizontal photograph bounds in {image_path}")
    x0, x1 = min(cols), max(cols)
    # Inset by 1px to avoid JPEG edge ringing against the white card.
    crop_w = max(16, (x1 - x0) - 1)
    crop_h = max(16, (y1 - y0) - 1)
    return x0 + 1, y0 + 1, crop_w, crop_h


def prepare_sample_image(source_path: Path, output_jpg: Path, *, crop_card: bool) -> int:
    """Crop (if card) and convert Part 1 sample photo into a clean JPEG."""
    output_jpg.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-nostdin", "-v", "error", "-i", str(source_path)]
    if crop_card:
        x, y, cw, ch = detect_photo_crop_box(source_path)
        cmd.extend(["-vf", f"crop={cw}:{ch}:{x}:{y}"])
    cmd.extend(["-q:v", "2", str(output_jpg)])
    subprocess.run(cmd, check=True, capture_output=True)
    size_bytes = output_jpg.stat().st_size
    if size_bytes <= 0:
        raise ValueError(f"Empty sample image output: {output_jpg}")
    return size_bytes


def direction_audio_key(sha256: str) -> str:
    return f"toeic-directions/sha256/{sha256[:2]}/{sha256}.mp3"


def direction_image_key(sha256: str) -> str:
    return f"toeic-directions/sha256/{sha256[:2]}/{sha256}.jpg"


def direction_asset_uuid(kind: str, sha256: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"lyreo:toeic-direction:{kind}:{sha256}")


def upsert_direction_media(
    conn,
    *,
    code: str,
    audio_asset_id: uuid.UUID,
    audio_sha256: str,
    audio_key: str,
    audio_size: int,
    duration_seconds: int,
    sample_image: dict[str, Any] | None = None,
) -> None:
    audio_filename = f"toeic-direction-{code.lower()}.mp3"
    conn.execute(
        """
        INSERT INTO content_asset(id, sha256, storage_key, mime_type, size_bytes, filename, synthetic, created_by)
        VALUES (%s, %s, %s, 'audio/mpeg', %s, %s, false, %s)
        ON CONFLICT (id) DO NOTHING
        """,
        (audio_asset_id, audio_sha256, audio_key, audio_size, audio_filename, ACTOR),
    )

    sample_image_id = None
    if sample_image is not None:
        sample_image_id = sample_image["asset_id"]
        conn.execute(
            """
            INSERT INTO content_asset(id, sha256, storage_key, mime_type, size_bytes, filename, synthetic, created_by)
            VALUES (%s, %s, %s, 'image/jpeg', %s, 'toeic-direction-part1-sample.jpg', false, %s)
            ON CONFLICT (id) DO NOTHING
            """,
            (
                sample_image["asset_id"],
                sample_image["sha256"],
                sample_image["storage_key"],
                sample_image["size_bytes"],
                ACTOR,
            ),
        )

    cur = conn.execute(
        """
        UPDATE toeic_shared_direction
        SET audio_asset_id = %s,
            duration_seconds = %s,
            sample_image_asset_id = COALESCE(%s, sample_image_asset_id),
            updated_at = now()
        WHERE code = %s
        """,
        (audio_asset_id, duration_seconds, sample_image_id, code),
    )
    if cur.rowcount != 1:
        raise RuntimeError(f"Expected 1 toeic_shared_direction row for {code}, updated {cur.rowcount}")


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Cut and import the 5 global TOEIC Directions clips.")
    parser.add_argument("--source-dir", type=Path, required=True, help="Directory with Part 1-4 audio tracks")
    parser.add_argument("--part1-sample-image", type=Path, default=None, help="Optional Part 1 sample photo or card image")
    parser.add_argument("--crop-sample-card", action="store_true", help="Auto-crop the central photo from a card screenshot")
    parser.add_argument("--trim", action="append", default=[], help="Optional CODE=START:END override (repeatable)")
    parser.add_argument("--preview-dir", type=Path, default=None, help="Optional local folder to save preview MP3/JPG files")
    parser.add_argument("--apply", action="store_true", help="Upload assets to storage and update PostgreSQL")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    full_audio.load_env_defaults()

    trims = dict(DEFAULT_TRIMS)
    for raw in args.trim:
        spec = parse_trim_override(raw)
        trims[spec.code] = spec

    part_files = find_part_audio_files(args.source_dir)
    storage = full_audio.ObjectStorageBackend.from_env() if args.apply else None
    connect_kwargs: dict[str, Any] | None = None
    expected_codes = ("LISTENING_INTRO", "PART_1", "PART_2", "PART_3", "PART_4")
    if args.apply:
        import psycopg

        connect_kwargs = full_audio.parse_database_connect_kwargs()
        with psycopg.connect(**connect_kwargs) as conn:
            rows = conn.execute(
                "SELECT code FROM toeic_shared_direction WHERE code = ANY(%s)",
                (list(expected_codes),),
            ).fetchall()
            present = {row[0] for row in rows}
            missing = [code for code in expected_codes if code not in present]
            if missing:
                raise RuntimeError(f"Missing toeic_shared_direction row(s): {', '.join(missing)}")

    with tempfile.TemporaryDirectory(prefix="lyreo-toeic-dirs-") as tmp:
        work = Path(tmp)
        sample_info: dict[str, Any] | None = None
        if args.part1_sample_image is not None:
            sample_path = args.part1_sample_image.expanduser().resolve(strict=True)
            out_jpg = work / "toeic-direction-part1-sample.jpg"
            img_size = prepare_sample_image(sample_path, out_jpg, crop_card=args.crop_sample_card)
            img_sha = full_audio.sha256_file(out_jpg)
            img_key = direction_image_key(img_sha)
            img_id = direction_asset_uuid("image", img_sha)
            if args.preview_dir:
                args.preview_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(out_jpg, args.preview_dir / out_jpg.name)
            if args.apply and storage is not None:
                storage.upload_file_if_absent(out_jpg, img_key, "image/jpeg")
            sample_info = {
                "asset_id": img_id,
                "sha256": img_sha,
                "storage_key": img_key,
                "size_bytes": img_size,
            }
            print(f"[sample-image] {img_size} bytes -> {img_key}")

        prepared: list[dict[str, Any]] = []
        for code in ("LISTENING_INTRO", "PART_1", "PART_2", "PART_3", "PART_4"):
            spec = trims[code]
            out_mp3 = work / f"toeic-direction-{code.lower()}.mp3"
            size_bytes, duration_s = trim_direction_audio(part_files[spec.part_source], out_mp3, spec)
            sha = full_audio.sha256_file(out_mp3)
            key = direction_audio_key(sha)
            asset_id = direction_asset_uuid("audio", sha)
            if args.preview_dir:
                args.preview_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(out_mp3, args.preview_dir / out_mp3.name)
            uploaded = False
            if args.apply and storage is not None:
                uploaded = storage.upload_file_if_absent(out_mp3, key, "audio/mpeg")
            prepared.append(
                {
                    "code": code,
                    "audio_asset_id": asset_id,
                    "sha256": sha,
                    "storage_key": key,
                    "size_bytes": size_bytes,
                    "duration_seconds": duration_s,
                    "sample_image": sample_info if code == "PART_1" else None,
                }
            )
            print(
                f"[{code}] {spec.start_sec:.1f}s->{spec.end_sec:.1f}s | {duration_s}s | "
                f"{size_bytes / 1024:.1f} KiB | uploaded={uploaded}"
            )

    if args.apply:
        import psycopg

        connect_kwargs = full_audio.parse_database_connect_kwargs()
        with psycopg.connect(**connect_kwargs) as conn:
            with conn.transaction():
                for item in prepared:
                    upsert_direction_media(
                        conn,
                        code=item["code"],
                        audio_asset_id=item["audio_asset_id"],
                        audio_sha256=item["sha256"],
                        audio_key=item["storage_key"],
                        audio_size=item["size_bytes"],
                        duration_seconds=item["duration_seconds"],
                        sample_image=item["sample_image"],
                    )
        print("Updated toeic_shared_direction rows in PostgreSQL (5/5).")
    else:
        print("Dry-run complete. Pass --apply to upload and update PostgreSQL.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

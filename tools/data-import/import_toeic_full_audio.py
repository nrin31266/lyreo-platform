"""Standalone additive TOEIC full-listening audio importer (R2 / local storage + PostgreSQL).

Does NOT touch the frozen dataset release lock or existing clean importers.
By default (STITCHED), assembles each test's exact 54 Listening audio clips (Parts 1-4)
from storage into one continuous mono MP3 (~45 min, <= 30 MiB) with exact cue_sheet JSONB.
Also supports importing external official full-test MP3s via --source-dir.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import urllib.parse
import uuid
from typing import Any

from common import s3_client

DEFAULT_SAMPLE_RATE = 44100
DEFAULT_BITRATE = "64k"
FALLBACK_BITRATES = ("56k", "48k")
DEFAULT_MAX_BYTES = 30 * 1024 * 1024  # Matches Core AssetStore upload limit (30 MiB)
REPO_ROOT = Path(__file__).resolve().parents[2]
INTER_CLIP_PAUSE_MS = 600
INTER_PART_PAUSE_MS = {1: 0, 2: 2000, 3: 3000, 4: 3000}
IMPORTER_ACTOR = "importer:toeic-full-audio"
EXTERNAL_FILENAME_RE = re.compile(
    r"(?<!\d)(20\d{2})\D+(?:test|t|de|ets)?\D*(\d{1,2})(?!\d)",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ClipSource:
    part: int
    first_question: int
    last_question: int
    asset_id: str
    storage_key: str
    mime_type: str


@dataclass(frozen=True)
class ToeicTestTarget:
    catalog_id: uuid.UUID
    version_id: uuid.UUID
    year: int
    test_number: int
    name: str
    existing_asset_id: uuid.UUID | None
    existing_storage_key: str | None


def load_env_defaults(repo_root: Path | None = None) -> None:
    """Populate unset environment variables from standard project .env files."""
    root = repo_root or Path(__file__).resolve().parents[2]
    candidates = [
        root / "tools" / "data-import" / ".env",
        root / "apps" / "core-service" / ".env",
        root / ".env",
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key:
                os.environ.setdefault(key, val)


def parse_database_connect_kwargs(db_url: str | None = None, env: dict[str, str] | None = None) -> dict[str, Any]:
    """Build psycopg.connect kwargs from either standard postgresql:// or JDBC URLs."""
    source_env = os.environ if env is None else env
    raw_url = (db_url or source_env.get("DATABASE_URL") or "").strip()
    if not raw_url:
        raise SystemExit("DATABASE_URL is required (set in environment or tools/data-import/.env)")
    cleaned = raw_url.removeprefix("jdbc:")
    parsed = urllib.parse.urlparse(cleaned)
    dbname = parsed.path.lstrip("/")
    if not parsed.hostname or not dbname:
        raise ValueError(f"Unsupported DATABASE_URL format: {raw_url!r}")
    kwargs: dict[str, Any] = {
        "host": parsed.hostname,
        "port": parsed.port or 5432,
        "dbname": dbname,
    }
    user = source_env.get("DATABASE_USERNAME") or source_env.get("DB_USERNAME") or parsed.username
    password = source_env.get("DATABASE_PASSWORD") or source_env.get("DB_PASSWORD") or parsed.password
    if user:
        kwargs["user"] = user
    if password is not None:
        kwargs["password"] = password
    return kwargs


def parse_external_filename(filename: str) -> tuple[int, int] | None:
    """Extract (year, test_number) from an external MP3 filename such as ETS_2024_Test_1.mp3."""
    stem = Path(filename).stem
    match = EXTERNAL_FILENAME_RE.search(stem)
    if not match:
        return None
    year = int(match.group(1))
    test_number = int(match.group(2))
    if not (2000 <= year <= 2100 and 1 <= test_number <= 99):
        return None
    return year, test_number


def full_audio_object_key(sha256: str) -> str:
    return f"toeic-full-audio/sha256/{sha256[:2]}/{sha256}.mp3"


def full_audio_asset_uuid(sha256: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"lyreo:toeic-full-audio:{sha256}")


def compute_cue_sheet(
    clip_durations_ms: list[tuple[ClipSource, int]],
    *,
    inter_clip_pause_ms: int = INTER_CLIP_PAUSE_MS,
    inter_part_pause_ms: dict[int, int] | None = None,
) -> tuple[list[dict[str, int]], list[int]]:
    """Compute exact startMs/endMs cue entries and preceding silence ms before each clip."""
    part_pauses = INTER_PART_PAUSE_MS if inter_part_pause_ms is None else inter_part_pause_ms
    cues: list[dict[str, int]] = []
    gaps_before_ms: list[int] = []
    cursor_ms = 0
    previous_part: int | None = None

    for index, (clip, duration_ms) in enumerate(clip_durations_ms):
        if index == 0:
            pause_ms = 0
        elif previous_part is not None and clip.part != previous_part:
            pause_ms = part_pauses.get(clip.part, inter_clip_pause_ms)
        else:
            pause_ms = inter_clip_pause_ms
        gaps_before_ms.append(pause_ms)
        cursor_ms += pause_ms
        start_ms = cursor_ms
        end_ms = start_ms + duration_ms
        cues.append(
            {
                "part": clip.part,
                "firstQuestion": clip.first_question,
                "lastQuestion": clip.last_question,
                "startMs": start_ms,
                "endMs": end_ms,
            }
        )
        cursor_ms = end_ms
        previous_part = clip.part

    return cues, gaps_before_ms


class ObjectStorageBackend:
    """Thin R2 / local storage abstraction compatible with Core ObjectStoragePort keys."""

    def __init__(self, *, mode: str, s3=None, bucket: str | None = None, local_root: Path | None = None):
        self.mode = mode
        self._s3 = s3
        self._bucket = bucket
        self._local_root = local_root

    @classmethod
    def from_env(cls) -> "ObjectStorageBackend":
        mode = (os.getenv("STORAGE_MODE") or "local").strip().lower()
        if mode == "r2":
            client = s3_client(max_pool_connections=16)
            bucket = os.getenv("R2_BUCKET")
            if client is None or not bucket:
                raise SystemExit("STORAGE_MODE=r2 requires R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY")
            return cls(mode="r2", s3=client, bucket=bucket)
        raw_root = Path(os.getenv("LOCAL_STORAGE_ROOT") or ".lyreo-storage").expanduser()
        local_root = raw_root.resolve() if raw_root.is_absolute() else (REPO_ROOT / raw_root).resolve()
        return cls(mode="local", local_root=local_root)

    def _resolve_local_path(self, key: str) -> Path:
        if self._local_root is None:
            raise RuntimeError("Local storage root is not configured")
        root = self._local_root.resolve()
        candidate = (root / key).resolve()
        if not candidate.is_relative_to(root):
            raise ValueError(f"Storage key escapes local storage root: {key}")
        return candidate

    def exists(self, key: str) -> bool:
        if self.mode == "r2":
            from botocore.exceptions import ClientError

            try:
                self._s3.head_object(Bucket=self._bucket, Key=key)
                return True
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code")
                status = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
                if status == 404 or code in ("404", "NoSuchKey", "NotFound"):
                    return False
                raise
        return self._resolve_local_path(key).is_file()

    def download_to_file(self, key: str, dest: Path) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        if self.mode == "r2":
            self._s3.download_file(self._bucket, key, str(dest))
            return
        source = self._resolve_local_path(key)
        if not source.is_file():
            raise FileNotFoundError(f"Missing local object: {key}")
        dest.write_bytes(source.read_bytes())

    def upload_file_if_absent(self, path: Path, key: str, content_type: str = "audio/mpeg") -> bool:
        if self.exists(key):
            return False
        if self.mode == "r2":
            self._s3.upload_file(
                str(path),
                self._bucket,
                key,
                ExtraArgs={"ContentType": content_type},
            )
            return True
        dest = self._resolve_local_path(key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(path.read_bytes())
        return True


def probe_audio_file(path: Path) -> dict[str, Any]:
    """Run ffprobe on a media file and verify it has an audio stream without video streams."""
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,codec_name,sample_rate,channels:format=duration,size",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    info = json.loads(result.stdout)
    streams = info.get("streams") or []
    audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
    video_streams = [s for s in streams if s.get("codec_type") == "video"]
    if not audio_streams:
        raise ValueError(f"No audio stream found in {path}")
    if video_streams:
        raise ValueError(f"Unexpected video stream(s) still present in {path}")
    duration_raw = (info.get("format") or {}).get("duration")
    duration_seconds = float(duration_raw)
    if duration_seconds <= 0:
        raise ValueError(f"Non-positive audio duration for {path}: {duration_seconds}")
    return {
        "duration_seconds": duration_seconds,
        "codec": audio_streams[0].get("codec_name"),
    }


def decode_clip_to_s16le(source_path: Path, sample_rate: int) -> bytes:
    """Decode an audio clip (stripping embedded artwork/video) into mono s16le PCM bytes."""
    result = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(source_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-f",
            "s16le",
            "pipe:1",
        ],
        check=True,
        capture_output=True,
    )
    pcm = result.stdout
    if len(pcm) < 2:
        raise ValueError(f"Decoded empty PCM from {source_path}")
    return pcm


def stitch_clips_to_mp3(
    clips: list[tuple[ClipSource, Path]],
    output_mp3: Path,
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    bitrate: str = DEFAULT_BITRATE,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> tuple[int, list[dict[str, int]], int]:
    """Stitch ordered MP3 clips into a single clean CBR mono MP3 within max_bytes.

    Returns (size_bytes, cue_sheet, duration_seconds).
    """
    bytes_per_second = sample_rate * 2
    durations_ms: list[tuple[ClipSource, int]] = []
    pcm_file = output_mp3.with_suffix(".pcm")
    try:
        previous_part: int | None = None
        with pcm_file.open("wb") as stream:
            for index, (clip, clip_path) in enumerate(clips):
                pcm = decode_clip_to_s16le(clip_path, sample_rate)
                duration_ms = max(1, round(len(pcm) * 1000 / bytes_per_second))
                if index == 0:
                    gap_ms = 0
                elif previous_part is not None and clip.part != previous_part:
                    gap_ms = INTER_PART_PAUSE_MS.get(clip.part, INTER_CLIP_PAUSE_MS)
                else:
                    gap_ms = INTER_CLIP_PAUSE_MS
                if gap_ms > 0:
                    silence_samples = (sample_rate * gap_ms) // 1000
                    stream.write(b"\x00\x00" * silence_samples)
                stream.write(pcm)
                durations_ms.append((clip, duration_ms))
                previous_part = clip.part

        cues, _ = compute_cue_sheet(durations_ms)

        candidate_bitrates = [bitrate]
        for fallback in FALLBACK_BITRATES:
            if fallback not in candidate_bitrates:
                candidate_bitrates.append(fallback)

        for candidate in candidate_bitrates:
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-nostdin",
                    "-v",
                    "error",
                    "-f",
                    "s16le",
                    "-ar",
                    str(sample_rate),
                    "-ac",
                    "1",
                    "-i",
                    str(pcm_file),
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    candidate,
                    "-id3v2_version",
                    "3",
                    str(output_mp3),
                ],
                check=True,
                capture_output=True,
            )
            size_bytes = output_mp3.stat().st_size
            if size_bytes <= max_bytes:
                probed = probe_audio_file(output_mp3)
                return size_bytes, cues, max(1, round(probed["duration_seconds"]))
        raise ValueError(
            f"Stitched MP3 exceeded max_bytes ({max_bytes}) even at {candidate_bitrates[-1]}: {output_mp3.stat().st_size} bytes"
        )
    finally:
        pcm_file.unlink(missing_ok=True)


def sanitize_external_mp3(
    source_path: Path,
    output_mp3: Path,
    *,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> tuple[int, int]:
    """Validate and strip any embedded artwork/video from an external full-test MP3."""
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-nostdin",
            "-v",
            "error",
            "-i",
            str(source_path),
            "-vn",
            "-map",
            "0:a:0",
            "-c:a",
            "copy",
            str(output_mp3),
        ],
        check=True,
        capture_output=True,
    )
    size_bytes = output_mp3.stat().st_size
    if size_bytes <= 0 or size_bytes > max_bytes:
        raise ValueError(f"External MP3 size out of range (1..{max_bytes}): {size_bytes} bytes ({source_path})")
    probed = probe_audio_file(output_mp3)
    if probed.get("codec") != "mp3":
        raise ValueError(f"Expected MP3 audio codec for {source_path}, got {probed.get('codec')!r}")
    return size_bytes, max(1, round(probed["duration_seconds"]))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def fetch_test_targets(
    conn,
    *,
    year: int | None = None,
    test_number: int | None = None,
    limit: int | None = None,
) -> list[ToeicTestTarget]:
    sql = """
        SELECT tv.catalog_id,
               tv.id AS version_id,
               tv.year,
               tv.test_number,
               tv.name,
               fa.asset_id AS existing_asset_id,
               ca.storage_key AS existing_storage_key
        FROM toeic_test_version tv
        JOIN toeic_test_catalog c ON c.id = tv.catalog_id
        JOIN dataset_active_release a ON a.release_id = tv.release_id
        LEFT JOIN toeic_full_listening_audio fa ON fa.catalog_id = tv.catalog_id
        LEFT JOIN content_asset ca ON ca.id = fa.asset_id
        WHERE a.domain = 'grammar-toeic'
          AND c.publication_status = 'PUBLISHED'
    """
    params: list[Any] = []
    if year is not None:
        sql += " AND tv.year = %s"
        params.append(year)
    if test_number is not None:
        sql += " AND tv.test_number = %s"
        params.append(test_number)
    sql += " ORDER BY tv.year DESC, tv.test_number ASC"
    if limit is not None:
        sql += " LIMIT %s"
        params.append(limit)
    rows = conn.execute(sql, params).fetchall()
    return [
        ToeicTestTarget(
            catalog_id=row[0],
            version_id=row[1],
            year=int(row[2]),
            test_number=int(row[3]),
            name=str(row[4]),
            existing_asset_id=row[5],
            existing_storage_key=row[6],
        )
        for row in rows
    ]


def fetch_listening_clips(conn, version_id: uuid.UUID) -> list[ClipSource]:
    rows = conn.execute(
        """
        SELECT p.part,
               MIN(p.question_number) AS first_q,
               MAX(p.question_number) AS last_q,
               rma.id AS asset_id,
               COALESCE(ca.storage_key, mb.storage_object_key) AS storage_key,
               COALESCE(ca.mime_type, mb.mime_type) AS mime_type
        FROM toeic_test_version tv
        JOIN toeic_placement p ON p.test_version_id = tv.id
        JOIN media_asset_use u ON u.release_id = tv.release_id
            AND ((u.group_id IS NOT NULL AND u.group_id = p.group_id)
              OR (u.item_id IS NOT NULL AND u.item_id = p.item_id))
        JOIN release_media_asset rma ON rma.release_id = tv.release_id AND rma.package_asset_id = u.asset_id
        LEFT JOIN content_asset ca ON ca.id = rma.id
        LEFT JOIN media_blob mb ON mb.sha256 = rma.blob_sha256
        WHERE tv.id = %s
          AND p.part BETWEEN 1 AND 4
          AND u.role = 'audio'
        GROUP BY p.part, rma.id, ca.storage_key, mb.storage_object_key, ca.mime_type, mb.mime_type
        ORDER BY p.part ASC, first_q ASC
        """,
        (version_id,),
    ).fetchall()
    clips: list[ClipSource] = []
    for row in rows:
        if not row[4]:
            raise ValueError(f"Clip asset {row[3]} in version {version_id} has no storage key")
        clips.append(
            ClipSource(
                part=int(row[0]),
                first_question=int(row[1]),
                last_question=int(row[2]),
                asset_id=str(row[3]),
                storage_key=str(row[4]),
                mime_type=str(row[5] or "audio/mpeg"),
            )
        )
    return clips


def index_external_mp3s(source_dir: Path) -> dict[tuple[int, int], Path]:
    if not source_dir.exists() or not source_dir.is_dir():
        raise FileNotFoundError(f"Missing external MP3 directory: {source_dir}")
    mapping: dict[tuple[int, int], Path] = {}
    for path in sorted(source_dir.rglob("*.mp3")):
        if not path.is_file():
            continue
        parsed = parse_external_filename(path.name)
        if parsed is None:
            continue
        if parsed in mapping:
            raise ValueError(f"Duplicate external MP3 for {parsed}: {mapping[parsed]} and {path}")
        mapping[parsed] = path
    return mapping


def upsert_full_listening_audio(
    conn,
    *,
    target: ToeicTestTarget,
    asset_id: uuid.UUID,
    sha256: str,
    storage_key: str,
    size_bytes: int,
    duration_seconds: int,
    source_kind: str,
    cue_sheet: list[dict[str, int]],
) -> None:
    filename = f"toeic-{target.year}-test-{target.test_number:02d}-full-listening.mp3"
    conn.execute(
        """
        INSERT INTO content_asset(id, sha256, storage_key, mime_type, size_bytes, filename, synthetic, created_by)
        VALUES (%s, %s, %s, 'audio/mpeg', %s, %s, false, %s)
        ON CONFLICT (id) DO NOTHING
        """,
        (asset_id, sha256, storage_key, size_bytes, filename, IMPORTER_ACTOR),
    )
    conn.execute(
        """
        INSERT INTO toeic_full_listening_audio(catalog_id, asset_id, duration_seconds, source_kind, cue_sheet)
        VALUES (%s, %s, %s, %s, %s::jsonb)
        ON CONFLICT (catalog_id) DO UPDATE
            SET asset_id = EXCLUDED.asset_id,
                duration_seconds = EXCLUDED.duration_seconds,
                source_kind = EXCLUDED.source_kind,
                cue_sheet = EXCLUDED.cue_sheet,
                updated_at = now()
        """,
        (target.catalog_id, asset_id, duration_seconds, source_kind, json.dumps(cue_sheet)),
    )


def process_target(
    target: ToeicTestTarget,
    clips: list[ClipSource],
    storage: ObjectStorageBackend,
    *,
    apply: bool,
    force: bool,
    source_dir_map: dict[tuple[int, int], Path] | None,
    sample_rate: int,
    bitrate: str,
    max_bytes: int,
) -> dict[str, Any]:
    if not force and target.existing_asset_id and target.existing_storage_key and storage.exists(target.existing_storage_key):
        return {
            "status": "skipped",
            "catalog_id": target.catalog_id,
            "name": target.name,
            "year": target.year,
            "test_number": target.test_number,
        }

    external_path = source_dir_map.get((target.year, target.test_number)) if source_dir_map else None
    source_kind = "EXTERNAL_MP3" if external_path is not None else "STITCHED"

    if not apply:
        return {
            "status": "dry-run",
            "catalog_id": target.catalog_id,
            "name": target.name,
            "year": target.year,
            "test_number": target.test_number,
            "source_kind": source_kind,
            "clip_count": len(clips),
        }

    if source_kind == "STITCHED" and not clips:
        raise ValueError(f"No listening audio clips found for {target.name} ({target.catalog_id})")

    with tempfile.TemporaryDirectory(prefix="lyreo-toeic-full-audio-") as tmp:
        work_dir = Path(tmp)
        output_mp3 = work_dir / f"{target.year}-t{target.test_number:02d}.mp3"
        if external_path is not None:
            size_bytes, duration_seconds = sanitize_external_mp3(
                external_path,
                output_mp3,
                max_bytes=max_bytes,
            )
            cue_sheet: list[dict[str, int]] = []
        else:
            clip_paths: list[tuple[ClipSource, Path]] = []
            with ThreadPoolExecutor(max_workers=6) as dl_pool:
                futures = {}
                for idx, clip in enumerate(clips):
                    dest = work_dir / f"clip_{idx:03d}.mp3"
                    clip_paths.append((clip, dest))
                    futures[dl_pool.submit(storage.download_to_file, clip.storage_key, dest)] = clip.storage_key
                for future in as_completed(futures):
                    future.result()

            size_bytes, cue_sheet, duration_seconds = stitch_clips_to_mp3(
                clip_paths,
                output_mp3,
                sample_rate=sample_rate,
                bitrate=bitrate,
                max_bytes=max_bytes,
            )

        sha256 = sha256_file(output_mp3)
        storage_key = full_audio_object_key(sha256)
        asset_id = full_audio_asset_uuid(sha256)
        uploaded = storage.upload_file_if_absent(output_mp3, storage_key, "audio/mpeg")
        return {
            "status": "imported",
            "catalog_id": target.catalog_id,
            "name": target.name,
            "year": target.year,
            "test_number": target.test_number,
            "source_kind": source_kind,
            "asset_id": asset_id,
            "sha256": sha256,
            "storage_key": storage_key,
            "size_bytes": size_bytes,
            "duration_seconds": duration_seconds,
            "cue_sheet": cue_sheet,
            "uploaded": uploaded,
        }


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Additive TOEIC full-listening audio importer (R2/local + PostgreSQL)."
    )
    parser.add_argument("--apply", action="store_true", help="Upload MP3s and persist database mappings (default: dry-run)")
    parser.add_argument("--year", type=int, default=None, help="Filter TOEIC tests by year")
    parser.add_argument("--test-number", type=int, default=None, help="Filter TOEIC tests by test number")
    parser.add_argument("--limit", type=int, default=None, help="Maximum number of TOEIC tests to process")
    parser.add_argument("--force", action="store_true", help="Rebuild and overwrite existing toeic_full_listening_audio mappings")
    parser.add_argument("--workers", type=int, default=1, help="Parallel worker count for stitching/uploading")
    parser.add_argument("--source-dir", type=Path, default=None, help="Optional directory of official full-test MP3 files")
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE, help=f"MP3 bitrate (default: {DEFAULT_BITRATE})")
    parser.add_argument("--sample-rate", type=int, default=DEFAULT_SAMPLE_RATE, help=f"Audio sample rate Hz (default: {DEFAULT_SAMPLE_RATE})")
    parser.add_argument("--max-bytes", type=int, default=DEFAULT_MAX_BYTES, help=f"Maximum MP3 size in bytes (default: {DEFAULT_MAX_BYTES})")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    load_env_defaults()

    import psycopg

    source_dir_map = index_external_mp3s(args.source_dir) if args.source_dir else None
    connect_kwargs = parse_database_connect_kwargs()
    storage = ObjectStorageBackend.from_env()

    with psycopg.connect(**connect_kwargs) as conn:
        targets = fetch_test_targets(
            conn,
            year=args.year,
            test_number=args.test_number,
            limit=args.limit,
        )
        if not targets:
            print("No matching published TOEIC tests found.")
            return 0

        clips_by_test = {
            target.catalog_id: fetch_listening_clips(conn, target.version_id)
            for target in targets
        }

    print(f"Found {len(targets)} TOEIC test(s); mode={'APPLY' if args.apply else 'DRY-RUN'}, storage={storage.mode}")

    results: list[dict[str, Any]] = []
    target_by_id = {target.catalog_id: target for target in targets}

    def persist_if_imported(res: dict[str, Any], write_conn: Any) -> None:
        if args.apply and res["status"] == "imported" and write_conn is not None:
            with write_conn.transaction():
                upsert_full_listening_audio(
                    write_conn,
                    target=target_by_id[res["catalog_id"]],
                    asset_id=res["asset_id"],
                    sha256=res["sha256"],
                    storage_key=res["storage_key"],
                    size_bytes=res["size_bytes"],
                    duration_seconds=res["duration_seconds"],
                    source_kind=res["source_kind"],
                    cue_sheet=res["cue_sheet"],
                )

    write_conn = psycopg.connect(**connect_kwargs) if args.apply else None
    try:
        if args.workers <= 1:
            for target in targets:
                res = process_target(
                    target,
                    clips_by_test[target.catalog_id],
                    storage,
                    apply=args.apply,
                    force=args.force,
                    source_dir_map=source_dir_map,
                    sample_rate=args.sample_rate,
                    bitrate=args.bitrate,
                    max_bytes=args.max_bytes,
                )
                persist_if_imported(res, write_conn)
                results.append(res)
                print(f"[{res['status']}] {res['year']} T{res['test_number']:02d} - {res['name']}")
        else:
            with ThreadPoolExecutor(max_workers=args.workers) as pool:
                future_map = {
                    pool.submit(
                        process_target,
                        target,
                        clips_by_test[target.catalog_id],
                        storage,
                        apply=args.apply,
                        force=args.force,
                        source_dir_map=source_dir_map,
                        sample_rate=args.sample_rate,
                        bitrate=args.bitrate,
                        max_bytes=args.max_bytes,
                    ): target
                    for target in targets
                }
                for future in as_completed(future_map):
                    res = future.result()
                    persist_if_imported(res, write_conn)
                    results.append(res)
                    print(
                        f"[{res['status']}] {res['year']} T{res['test_number']:02d} - {res['name']}"
                        + (
                            f" ({res['size_bytes'] / (1024 * 1024):.2f} MiB, {res['duration_seconds']}s, cues={len(res['cue_sheet'])}, uploaded={res['uploaded']})"
                            if res["status"] == "imported"
                            else ""
                        )
                    )
    finally:
        if write_conn is not None:
            write_conn.close()

    if args.apply:
        imported_count = sum(1 for res in results if res["status"] == "imported")
        skipped_count = sum(1 for res in results if res["status"] == "skipped")
        print(f"Summary: {imported_count} imported, {skipped_count} skipped.")
    else:
        print(f"Dry-run complete: {len(results)} test(s) inspected. Pass --apply to build & upload.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

from __future__ import annotations

from pathlib import Path
import shutil
import subprocess
import sys
import uuid

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import import_toeic_full_audio as mod


def test_parse_database_connect_kwargs_supports_jdbc_and_standard_urls():
    jdbc = mod.parse_database_connect_kwargs(
        "jdbc:postgresql://db.internal:5433/lyreo_dev",
        {"DATABASE_USERNAME": "lyreo", "DATABASE_PASSWORD": "pw"},
    )
    assert jdbc == {
        "host": "db.internal",
        "port": 5433,
        "dbname": "lyreo_dev",
        "user": "lyreo",
        "password": "pw",
    }

    standard = mod.parse_database_connect_kwargs(
        "postgresql://alice:secret@localhost:5432/appdb",
        {},
    )
    assert standard == {
        "host": "localhost",
        "port": 5432,
        "dbname": "appdb",
        "user": "alice",
        "password": "secret",
    }


def test_parse_external_filename():
    assert mod.parse_external_filename("ETS_2024_Test_1.mp3") == (2024, 1)
    assert mod.parse_external_filename("ets-2025-t10-listening.mp3") == (2025, 10)
    assert mod.parse_external_filename("2023 Test 07.mp3") == (2023, 7)
    assert mod.parse_external_filename("random_audio.mp3") is None


def test_compute_cue_sheet_applies_intra_and_inter_part_pauses():
    clips = [
        (mod.ClipSource(1, 1, 1, "a1", "k1", "audio/mpeg"), 1000),
        (mod.ClipSource(1, 2, 2, "a2", "k2", "audio/mpeg"), 1200),
        (mod.ClipSource(2, 7, 7, "a3", "k3", "audio/mpeg"), 800),
        (mod.ClipSource(3, 32, 34, "a4", "k4", "audio/mpeg"), 1500),
    ]
    cues, gaps = mod.compute_cue_sheet(clips)
    assert gaps == [0, 600, 2000, 3000]
    assert cues == [
        {"part": 1, "firstQuestion": 1, "lastQuestion": 1, "startMs": 0, "endMs": 1000},
        {"part": 1, "firstQuestion": 2, "lastQuestion": 2, "startMs": 1600, "endMs": 2800},
        {"part": 2, "firstQuestion": 7, "lastQuestion": 7, "startMs": 4800, "endMs": 5600},
        {"part": 3, "firstQuestion": 32, "lastQuestion": 34, "startMs": 8600, "endMs": 10100},
    ]


@pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg and ffprobe required",
)
def test_stitch_clips_strips_mjpeg_art_and_produces_valid_mono_mp3(tmp_path: Path):
    clip1 = tmp_path / "c1.mp3"
    clip2 = tmp_path / "c2.mp3"
    # Include a synthetic attached image stream on clip1 to verify -vn strips embedded cover art.
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=0.4",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=32x32:d=0.4",
            "-map",
            "0:a",
            "-map",
            "1:v",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "96k",
            "-c:v",
            "mjpeg",
            "-disposition:v:0",
            "attached_pic",
            str(clip1),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=660:duration=0.5",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "96k",
            str(clip2),
        ],
        check=True,
    )

    out_mp3 = tmp_path / "full.mp3"
    size_bytes, cues, duration_s = mod.stitch_clips_to_mp3(
        [
            (mod.ClipSource(1, 1, 1, "a1", "k1", "audio/mpeg"), clip1),
            (mod.ClipSource(2, 7, 7, "a2", "k2", "audio/mpeg"), clip2),
        ],
        out_mp3,
    )

    assert size_bytes > 0
    assert duration_s == 3  # ~0.4s + 2.0s pause + 0.5s ≈ 2.9s
    assert len(cues) == 2
    assert cues[0]["startMs"] == 0
    assert cues[1]["startMs"] >= 2300
    probed = mod.probe_audio_file(out_mp3)
    assert probed["codec"] == "mp3"


def test_process_target_skips_when_already_stored(tmp_path: Path):
    storage_root = tmp_path / "storage"
    existing_key = mod.full_audio_object_key("a" * 64)
    (storage_root / existing_key).parent.mkdir(parents=True, exist_ok=True)
    (storage_root / existing_key).write_bytes(b"mp3data")

    storage = mod.ObjectStorageBackend(mode="local", local_root=storage_root)
    target = mod.ToeicTestTarget(
        catalog_id=uuid.uuid4(),
        version_id=uuid.uuid4(),
        year=2024,
        test_number=1,
        name="ETS 2024 Test 1",
        existing_asset_id=uuid.uuid4(),
        existing_storage_key=existing_key,
    )

    res = mod.process_target(
        target,
        [],
        storage,
        apply=True,
        force=False,
        source_dir_map=None,
        sample_rate=mod.DEFAULT_SAMPLE_RATE,
        bitrate=mod.DEFAULT_BITRATE,
        max_bytes=mod.DEFAULT_MAX_BYTES,
    )
    assert res["status"] == "skipped"


def test_index_external_mp3s_requires_existing_directory(tmp_path: Path):
    with pytest.raises(FileNotFoundError):
        mod.index_external_mp3s(tmp_path / "does-not-exist")


def test_local_storage_rejects_path_traversal_and_resolves_relative_root(tmp_path: Path, monkeypatch):
    storage = mod.ObjectStorageBackend(mode="local", local_root=tmp_path)
    with pytest.raises(ValueError, match="escapes local storage root"):
        storage.exists("../outside.mp3")
    with pytest.raises(ValueError, match="escapes local storage root"):
        storage.upload_file_if_absent(tmp_path / "src.mp3", "../../evil.mp3")

    monkeypatch.setenv("STORAGE_MODE", "local")
    monkeypatch.setenv("LOCAL_STORAGE_ROOT", ".lyreo-custom")
    backend = mod.ObjectStorageBackend.from_env()
    assert backend._local_root == (mod.REPO_ROOT / ".lyreo-custom").resolve()


def test_sanitize_external_mp3_rejects_non_mp3_codec(tmp_path: Path, monkeypatch):
    src = tmp_path / "fake.mp3"
    src.write_bytes(b"data")
    out = tmp_path / "out.mp3"

    def fake_run(cmd, **_kwargs):
        out.write_bytes(b"audio-bytes")
        return subprocess.CompletedProcess(cmd, 0)

    monkeypatch.setattr(mod.subprocess, "run", fake_run)
    monkeypatch.setattr(mod, "probe_audio_file", lambda _p: {"duration_seconds": 12.0, "codec": "aac"})
    with pytest.raises(ValueError, match="Expected MP3 audio codec"):
        mod.sanitize_external_mp3(src, out)

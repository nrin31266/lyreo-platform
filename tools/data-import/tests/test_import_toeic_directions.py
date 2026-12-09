from __future__ import annotations

from pathlib import Path
import shutil
import subprocess
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import import_toeic_directions as mod


def test_parse_trim_override_accepts_valid_spec():
    spec = mod.parse_trim_override("PART_1=25.5:88.7")
    assert spec == mod.TrimSpec("PART_1", 1, 25.5, 88.7)
    with pytest.raises(ValueError):
        mod.parse_trim_override("UNKNOWN=0:10")
    with pytest.raises(ValueError):
        mod.parse_trim_override("PART_2=20:10")


def test_find_part_audio_files_supports_mp3_and_mpga(tmp_path: Path):
    (tmp_path / "TOEIC_Practice_Test_Part1.mp3").write_bytes(b"p1")
    (tmp_path / "TOEIC_Practice_Test_Part2.mpga").write_bytes(b"p2")
    (tmp_path / "TOEIC_Practice_Test_Part3.mp3").write_bytes(b"p3")
    (tmp_path / "TOEIC_Practice_Test_Part4.mp3").write_bytes(b"p4")
    found = mod.find_part_audio_files(tmp_path)
    assert set(found.keys()) == {1, 2, 3, 4}


@pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg and ffprobe required",
)
def test_trim_and_crop_sample_card(tmp_path: Path):
    src_mp3 = tmp_path / "part1.mp3"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=4.0", "-c:a", "libmp3lame", str(src_mp3)],
        check=True,
    )
    out_mp3 = tmp_path / "trimmed.mp3"
    size_bytes, dur_s = mod.trim_direction_audio(src_mp3, out_mp3, mod.TrimSpec("PART_1", 1, 0.5, 2.5))
    assert size_bytes > 0
    assert dur_s == 2

    # Build a synthetic white card (200x200) containing a centered dark rectangle (x=30..170, y=50..150).
    card = tmp_path / "card.jpg"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=white:s=200x200:d=1",
            "-vf",
            "drawbox=x=30:y=50:w=140:h=100:color=gray:t=fill",
            "-frames:v",
            "1",
            str(card),
        ],
        check=True,
    )
    x, y, cw, ch = mod.detect_photo_crop_box(card)
    assert 28 <= x <= 33
    assert 48 <= y <= 53
    assert 135 <= cw <= 142
    assert 95 <= ch <= 102
    cropped = tmp_path / "cropped.jpg"
    assert mod.prepare_sample_image(card, cropped, crop_card=True) > 0


def test_upsert_direction_media_raises_when_row_missing():
    class FakeCursor:
        rowcount = 0

    class FakeConn:
        def execute(self, sql, params):
            return FakeCursor()

    with pytest.raises(RuntimeError, match="Expected 1 toeic_shared_direction row"):
        mod.upsert_direction_media(
            FakeConn(),
            code="PART_1",
            audio_asset_id=mod.direction_asset_uuid("audio", "a" * 64),
            audio_sha256="a" * 64,
            audio_key="toeic-directions/sha256/aa/test.mp3",
            audio_size=1234,
            duration_seconds=10,
        )


def test_main_apply_checks_db_rows_before_uploading_assets(tmp_path: Path, monkeypatch):
    for p in range(1, 5):
        (tmp_path / f"Part{p}.mp3").write_bytes(b"mp3")

    uploaded_keys: list[str] = []

    class FakeStorage:
        def upload_file_if_absent(self, _path, key, _ctype):
            uploaded_keys.append(key)
            return True

    class FakeResult:
        def fetchall(self):
            return [("LISTENING_INTRO",)]

    class FakeConn:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def execute(self, *_args):
            return FakeResult()

    monkeypatch.setattr(mod.full_audio, "load_env_defaults", lambda: None)
    monkeypatch.setattr(mod.full_audio.ObjectStorageBackend, "from_env", classmethod(lambda cls: FakeStorage()))
    monkeypatch.setattr(mod.full_audio, "parse_database_connect_kwargs", lambda: {"dbname": "fake"})

    import types
    fake_psycopg = types.SimpleNamespace(connect=lambda **_kw: FakeConn())
    monkeypatch.setitem(sys.modules, "psycopg", fake_psycopg)

    with pytest.raises(RuntimeError, match="Missing toeic_shared_direction row"):
        mod.main(["--source-dir", str(tmp_path), "--apply"])
    assert uploaded_keys == []

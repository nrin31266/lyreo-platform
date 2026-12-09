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

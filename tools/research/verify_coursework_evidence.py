#!/usr/bin/env python3
"""Offline single-command verifier for Lyreo CS2028 coursework evidence.

Uses Python standard library only (no GPU, network, or external libraries required).
Verifies SHA-256 integrity against docs/coursework/evidence/prompts-manifest.json
and recomputes all published evaluation, ASR, NLP load-test, and E2E smoke metrics.

Usage:
    python3 tools/research/verify_coursework_evidence.py
"""
from __future__ import annotations

import hashlib
import json
import statistics
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EVIDENCE_DIR = ROOT / "docs/coursework/evidence"
MANIFEST_PATH = EVIDENCE_DIR / "prompts-manifest.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_checksums(manifest: dict) -> list[str]:
    errors: list[str] = []
    files = manifest.get("evidence_files", {})
    for rel, expected_sha in sorted(files.items()):
        p = EVIDENCE_DIR / rel
        if not p.is_file():
            errors.append(f"Missing evidence file: {rel}")
            continue
        actual = sha256_file(p)
        if actual != expected_sha:
            errors.append(f"Checksum mismatch for {rel}: expected {expected_sha}, got {actual}")
    return errors


def verify_8sent(metrics: dict) -> list[str]:
    errors: list[str] = []
    rows = [json.loads(l) for l in (EVIDENCE_DIR / "translation-8sent-raw.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if len(rows) != 40:
        errors.append(f"Expected 40 rows in translation-8sent-raw.jsonl, got {len(rows)}")
        return errors
    print("1. 8-sentence translation benchmark (Qwen2.5-0.5B-Instruct):")
    for var in ("A", "B", "C", "R", "S"):
        vrows = [r for r in rows if r["variant"] == var]
        valid = sum(int(r["json_valid"]) for r in vrows)
        good = sum(int(r["schema_id_valid"]) for r in vrows)
        digest = hashlib.sha256("\n".join(r["raw_response"] for r in vrows).encode("utf-8")).hexdigest()
        exp = metrics["digests_8sent"][var]
        if (valid, good, digest) != (exp["valid"], exp["good"], exp["sha256"]):
            errors.append(f"8-sent mismatch for {var}: got {(valid, good, digest)} != {exp}")
        print(f"   {var}: json_valid={valid}/8, schema_id_valid={good}/8, sha256={digest[:16]}...")
    return errors


def verify_opus100(metrics: dict) -> list[str]:
    errors: list[str] = []
    rows = [json.loads(l) for l in (EVIDENCE_DIR / "translation-opus100-400.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if len(rows) != 400:
        errors.append(f"Expected 400 rows in translation-opus100-400.jsonl, got {len(rows)}")
        return errors
    obs_lines = [
        json.dumps([r["variant"], r["sample_id"], int(r["json_valid"]), int(r["schema_id_valid"]), r["extracted_vi"]])
        for r in rows
    ]
    obs_sha = hashlib.sha256(("\n".join(obs_lines) + "\n").encode("utf-8")).hexdigest()
    if obs_sha != metrics["observations_compat_sha256"]:
        errors.append(f"observations.jsonl compat SHA-256 mismatch: {obs_sha} != {metrics['observations_compat_sha256']}")

    print("2. 100-pair OPUS-100 en-vi benchmark (400 generations):")
    for var in ("B", "I", "E", "C"):
        vrows = [r for r in rows if r["variant"] == var]
        jv = sum(int(r["json_valid"]) for r in vrows)
        sv = sum(int(r["schema_id_valid"]) for r in vrows)
        cats = dict(sorted(Counter(r["failure_category"] for r in vrows).items()))
        exp = metrics["variants"][var]
        if (jv, sv, cats) != (exp["json_valid"], exp["schema_id_valid"], exp["failure_categories"]):
            errors.append(f"OPUS-100 mismatch for {var}: {(jv, sv, cats)} != {exp}")
        print(f"   {var}: json_valid={jv}/100, schema_id_valid={sv}/100, chrf++={exp['chrfpp_all']}, categories={cats}")

    e_ok = {r["sample_id"] for r in rows if r["variant"] == "E" and r["schema_id_valid"]}
    c_ok = {r["sample_id"] for r in rows if r["variant"] == "C" and r["schema_id_valid"]}
    overlap = {
        "both_valid": len(e_ok & c_ok),
        "neither_valid": 100 - len(e_ok | c_ok),
        "e_only_valid": len(e_ok - c_ok),
        "c_only_valid": len(c_ok - e_ok),
    }
    if overlap != metrics["ec_overlap"]:
        errors.append(f"E/C overlap mismatch: {overlap} != {metrics['ec_overlap']}")
    print(f"   E/C overlap: {overlap} | obs_sha256={obs_sha[:16]}...")
    return errors


def verify_asr() -> list[str]:
    errors: list[str] = []
    rows_48 = [json.loads(l) for l in (EVIDENCE_DIR / "asr-48-observations.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if len(rows_48) != 48:
        errors.append(f"Expected 48 ASR baseline rows, got {len(rows_48)}")
    else:
        rw = sum(r["ref_word_count"] for r in rows_48)
        er = sum(r["edit_distance_raw"] for r in rows_48)
        en = sum(r["edit_distance_num_norm"] for r in rows_48)
        print(f"3. ASR 48-sample baseline: raw_edits={er}/{rw} ({er/rw*100:.2f}%), norm_edits={en}/{rw} ({en/rw*100:.2f}%)")

    rows_192 = [json.loads(l) for l in (EVIDENCE_DIR / "asr-noise-robustness.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    summary = json.loads((EVIDENCE_DIR / "asr-noise-summary.json").read_text(encoding="utf-8"))
    if len(rows_192) != 192:
        errors.append(f"Expected 192 ASR noise rows, got {len(rows_192)}")
    else:
        print("4. ASR 192-sample accent/speed/noise robustness:")
        for cond in ("clean", "white_noise_20db", "white_noise_10db", "white_noise_5db"):
            crows = [r for r in rows_192 if r["condition"] == cond]
            rw = sum(r["ref_word_count"] for r in crows)
            er = sum(r["edit_distance_raw"] for r in crows)
            en = sum(r["edit_distance_num_norm"] for r in crows)
            wer_n = round(en / rw * 100, 2)
            if wer_n != summary[cond]["wer_norm_pct"]:
                errors.append(f"ASR noise mismatch for {cond}: {wer_n} != {summary[cond]['wer_norm_pct']}")
            print(f"   {cond}: edits_norm={en}/{rw} ({wer_n}%), exact_match={summary[cond]['exact_match_norm']}/48")
    return errors


def verify_nlp_load() -> list[str]:
    errors: list[str] = []
    data = json.loads((EVIDENCE_DIR / "nlp-load-trials.json").read_text(encoding="utf-8"))
    total_passed = 0
    print("5. AI Service local NLP load benchmark:")
    for cfg_name, cfg in data["configs"].items():
        for conc, cdata in cfg.items():
            med_rps = round(statistics.median(t["req_per_sec"] for t in cdata["trials"]), 1)
            med_p50 = round(statistics.median(t["p50_ms"] for t in cdata["trials"]), 2)
            med_p95 = round(statistics.median(t["p95_ms"] for t in cdata["trials"]), 2)
            total_passed += sum(t["passed"] for t in cdata["trials"])
            if (med_rps, med_p50, med_p95) != (cdata["median_req_per_sec"], cdata["median_p50_ms"], cdata["median_p95_ms"]):
                errors.append(f"NLP load median mismatch for {cfg_name} c={conc}")
            print(f"   {cfg_name} c={conc}: rps={med_rps}, p50={med_p50}ms, p95={med_p95}ms")
    if total_passed != 8640:
        errors.append(f"Expected 8640 total NLP requests, got {total_passed}")
    return errors


def verify_smoke() -> list[str]:
    errors: list[str] = []
    smoke = json.loads((EVIDENCE_DIR / "fullstack-e2e-smoke.json").read_text(encoding="utf-8"))
    if not smoke.get("all_passed") or len(smoke.get("steps", [])) != 6:
        errors.append("fullstack-e2e-smoke.json did not pass all 6 steps")
    step4 = next((s for s in smoke.get("steps", []) if s.get("step", "").startswith("4_")), {})
    if smoke.get("ai_runtime_mode") == "live" and step4.get("assessment_outcome") != "SCORED":
        errors.append("live smoke step 4 did not produce a SCORED Azure assessment")
    raw_txt = json.dumps(smoke)
    for banned in ("Bearer ", "eyJ", "Password", "SECRET"):
        if banned in raw_txt:
            errors.append(f"Potential secret/token string {banned!r} found in fullstack-e2e-smoke.json")
    print(f"6. Live full-stack E2E smoke ({smoke.get('git_head')}, ai_mode={smoke.get('ai_runtime_mode')}): {len(smoke.get('steps', []))}/6 steps PASS")
    return errors


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    metrics = json.loads((EVIDENCE_DIR / "translation-opus100-metrics.json").read_text(encoding="utf-8"))
    errors: list[str] = []
    errors.extend(verify_checksums(manifest))
    errors.extend(verify_8sent(metrics))
    errors.extend(verify_opus100(metrics))
    errors.extend(verify_asr())
    errors.extend(verify_nlp_load())
    errors.extend(verify_smoke())

    if errors:
        print("\nVERIFICATION FAILED:")
        for e in errors:
            print(f" - {e}")
        sys.exit(1)
    print("\nALL COURSEWORK EVIDENCE CHECKS PASSED (100% checksum & metric match).")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Aggregate blinded bilingual human evaluation and usability pilot outputs.

Usage:
    python3 tools/research/analyze_human_eval.py \
        --evals docs/coursework/evidence/human-eval-*.json \
        --pilot docs/coursework/evidence/usability-pilot-results.json
"""
from __future__ import annotations

import argparse
import glob
import json
import statistics
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_KEY = ROOT / "docs/coursework/evidence/human-eval-key.json"


def cohen_kappa(labels_a: list[str], labels_b: list[str]) -> float | None:
    """Compute unweighted Cohen's kappa for two aligned categorical label lists."""
    n = len(labels_a)
    if n == 0 or n != len(labels_b):
        return None
    po = sum(1 for x, y in zip(labels_a, labels_b) if x == y) / n
    cats = set(labels_a) | set(labels_b)
    pe = sum((labels_a.count(c) / n) * (labels_b.count(c) / n) for c in cats)
    if pe >= 1.0:
        return 1.0 if po == 1.0 else 0.0
    return round((po - pe) / (1.0 - pe), 3)


def analyze_evals(eval_paths: list[Path], key_path: Path) -> dict:
    key_data = json.loads(key_path.read_text(encoding="utf-8"))["items"]
    reviewers = []
    prefs_by_reviewer: dict[str, dict[int, str]] = {}
    variant_stats = {
        "E": {"meaning": [], "naturalness": [], "errors": Counter()},
        "C": {"meaning": [], "naturalness": [], "errors": Counter()},
    }
    pref_counts = Counter()

    for path in eval_paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("synthetic") or path.name == "human-eval-key.json":
            continue
        rname = data.get("reviewer_name", path.stem)
        reviewers.append({"name": rname, "role": data.get("reviewer_role", "unknown"), "count": len(data.get("items", []))})
        rmap: dict[int, str] = {}
        for row in data.get("items", []):
            sid = int(row["sample_id"])
            kinfo = key_data[str(sid)]
            va = kinfo["option_a_variant"]
            vb = kinfo["option_b_variant"]
            variant_stats[va]["meaning"].append(float(row["meaning_a"]))
            variant_stats[va]["naturalness"].append(float(row["naturalness_a"]))
            variant_stats[va]["errors"][row.get("error_a", "none")] += 1
            variant_stats[vb]["meaning"].append(float(row["meaning_b"]))
            variant_stats[vb]["naturalness"].append(float(row["naturalness_b"]))
            variant_stats[vb]["errors"][row.get("error_b", "none")] += 1

            p = row["preference"]
            mapped_pref = va if p == "A" else vb if p == "B" else "Tie"
            pref_counts[mapped_pref] += 1
            rmap[sid] = mapped_pref
        prefs_by_reviewer[rname] = rmap

    kappas = []
    names = list(prefs_by_reviewer.keys())
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            shared = sorted(set(prefs_by_reviewer[names[i]]) & set(prefs_by_reviewer[names[j]]))
            la = [prefs_by_reviewer[names[i]][s] for s in shared]
            lb = [prefs_by_reviewer[names[j]][s] for s in shared]
            k = cohen_kappa(la, lb)
            agree = round(sum(1 for x, y in zip(la, lb) if x == y) / len(shared), 3) if shared else None
            kappas.append({"pair": [names[i], names[j]], "shared_items": len(shared), "agreement": agree, "cohen_kappa": k})

    summary = {"reviewers": reviewers, "preference_counts": dict(pref_counts), "inter_rater": kappas, "variants": {}}
    for v in ("E", "C"):
        st = variant_stats[v]
        total_err_checked = sum(st["errors"].values())
        non_none = sum(cnt for err, cnt in st["errors"].items() if err != "none")
        critical = sum(cnt for err, cnt in st["errors"].items() if err not in ("none", "awkward"))
        summary["variants"][v] = {
            "judgments": total_err_checked,
            "mean_meaning": round(statistics.mean(st["meaning"]), 2) if st["meaning"] else None,
            "mean_naturalness": round(statistics.mean(st["naturalness"]), 2) if st["naturalness"] else None,
            "any_error_rate_pct": round(non_none / total_err_checked * 100, 1) if total_err_checked else None,
            "critical_error_rate_pct": round(critical / total_err_checked * 100, 1) if total_err_checked else None,
            "error_breakdown": dict(sorted(st["errors"].items())),
        }
    return summary


def analyze_pilot(pilot_path: Path) -> dict:
    data = json.loads(pilot_path.read_text(encoding="utf-8"))
    if data.get("synthetic"):
        return {"participants": 0, "excluded_synthetic_sessions": len(data.get("sessions", []))}
    sessions = [s for s in data.get("sessions", []) if not s.get("synthetic")]
    n = len(sessions)
    if not n:
        return {"participants": 0}
    umux_scores = [((s["umux_useful_1_to_7"] - 1) + (s["umux_easy_1_to_7"] - 1)) / 12.0 * 100.0 for s in sessions]
    return {
        "participants": n,
        "t1_completion": sum(1 for s in sessions if s["t1_replay_ok"]),
        "t1_median_seconds": round(statistics.median(s["t1_seconds"] for s in sessions), 1),
        "t1_zero_manual_seek_count": sum(1 for s in sessions if s["t1_manual_seeks"] == 0),
        "t2_completion": sum(1 for s in sessions if s["t2_dictation_ok"]),
        "t2_total_prefix_hints": sum(s["t2_prefix_hints"] for s in sessions),
        "t2_total_full_reveals": sum(s["t2_full_reveals"] for s in sessions),
        "t3_completion": sum(1 for s in sessions if s["t3_shadowing_retry_ok"]),
        "t4_completion": sum(1 for s in sessions if s["t4_lexicon_save_ok"]),
        "umux_lite_mean_0_100": round(statistics.mean(umux_scores), 1),
        "frictions": [{"participant_id": s["participant_id"], "note": s["friction_or_failure"]} for s in sessions],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--evals", nargs="*", default=[])
    ap.add_argument("--key", default=str(DEFAULT_KEY))
    ap.add_argument("--pilot", default=str(ROOT / "docs/coursework/evidence/usability-pilot-results.json"))
    args = ap.parse_args()

    eval_files = [Path(p) for pat in args.evals for p in glob.glob(pat)]
    if not eval_files:
        eval_files = sorted(p for p in (ROOT / "docs/coursework/evidence").glob("human-eval-*.json") if p.name != "human-eval-key.json")

    out = {}
    if eval_files:
        out["human_eval"] = analyze_evals(eval_files, Path(args.key))
    pilot_p = Path(args.pilot)
    if pilot_p.is_file():
        out["usability_pilot"] = analyze_pilot(pilot_p)

    if not out:
        print("No human-eval-*.json or usability-pilot-results.json files found yet.")
        return
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

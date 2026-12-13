#!/usr/bin/env python3
"""Live full-stack E2E smoke test against running Core, PostgreSQL, Keycloak, and AI Service.

Zero mocks on Core or PostgreSQL. Requires local dev stack running on ports 8080/8081/8000.
Never prints or writes access tokens, refresh tokens, passwords, or secrets.

Usage:
    python3 tools/research/smoke_fullstack_e2e.py \
        --out docs/coursework/evidence/fullstack-e2e-smoke.json
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path


def http_json(method: str, url: str, payload: dict | None = None, token: str | None = None,
              headers: dict[str, str] | None = None, timeout: float = 15.0) -> tuple[int, dict, float]:
    hdrs = {"Accept": "application/json, application/problem+json"}
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    if headers:
        hdrs.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8")
            ms = round((time.perf_counter() - t0) * 1000, 1)
            return resp.status, (json.loads(body) if body else {}), ms
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="ignore")
        ms = round((time.perf_counter() - t0) * 1000, 1)
        try:
            parsed = json.loads(body) if body else {}
        except ValueError:
            parsed = {"raw": body[:200]}
        return err.code, parsed, ms


def http_range(url: str, token: str, byte_range: str = "bytes=0-1023") -> tuple[int, int, str, float]:
    req = urllib.request.Request(
        url,
        headers={"Authorization": f"Bearer {token}", "Range": byte_range},
        method="GET",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=15.0) as resp:
        raw = resp.read()
        ms = round((time.perf_counter() - t0) * 1000, 1)
        return resp.status, len(raw), resp.headers.get("Content-Range", ""), ms


def multipart_shadowing(url: str, token: str, idemp_key: str, wav_bytes: bytes) -> tuple[int, dict, float]:
    boundary = f"----lyreoSmoke{uuid.uuid4().hex}"
    part = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="audio"; filename="smoke.wav"\r\n'
        f"Content-Type: audio/wav\r\n\r\n"
    ).encode("utf-8") + wav_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")
    req = urllib.request.Request(
        url,
        data=part,
        headers={
            "Authorization": f"Bearer {token}",
            "Idempotency-Key": idemp_key,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Accept": "application/json, application/problem+json",
        },
        method="POST",
    )
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=20.0) as resp:
            body = resp.read().decode("utf-8")
            ms = round((time.perf_counter() - t0) * 1000, 1)
            return resp.status, (json.loads(body) if body else {}), ms
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="ignore")
        ms = round((time.perf_counter() - t0) * 1000, 1)
        return err.code, (json.loads(body) if body.startswith("{") else {"raw": body[:200]}), ms


def git_head() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "unknown"


def shadowing_result_checks(mode: str, owner_status: int | None, view: dict) -> tuple[bool, dict]:
    result = view.get("result")
    result = result if isinstance(result, dict) else {}
    scores = result.get("scores")
    score = scores.get("overall") if isinstance(scores, dict) else None
    words = result.get("words")
    word_count = len(words) if isinstance(words, list) else 0
    live_scored = (
        view.get("status") == "SUCCEEDED"
        and result.get("outcome") == "SCORED"
        and type(score) in (int, float)
        and 0 <= score <= 100
        and math.isfinite(score)
        and word_count > 0
        and all(isinstance(word, dict) and word for word in words)
    )
    owner_visible = owner_status == 200 and bool(view)
    no_provider_raw = owner_visible and '"providerRaw":' not in json.dumps(view)
    return (
        no_provider_raw and (mode != "live" or live_scored),
        {
            "owner_view_status": owner_status,
            "polled_job_status": view.get("status"),
            "assessment_outcome": result.get("outcome"),
            "assessment_overall_score": score,
            "assessment_scored_words": word_count,
            "attempt_top_level_keys": sorted(view),
            "provider_raw_absent": no_provider_raw if owner_visible else None,
        },
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--core-url", default="http://127.0.0.1:8080")
    ap.add_argument("--ai-url", default="http://127.0.0.1:8000")
    ap.add_argument("--learner1", default=os.getenv("LYREO_SMOKE_USER1", "learner"))
    ap.add_argument("--learner2", default=os.getenv("LYREO_SMOKE_USER2", "demo-learner-minh-anh"))
    ap.add_argument("--password", default=os.getenv("LYREO_SMOKE_PASSWORD", "Password123!"))
    ap.add_argument("--out", default="")
    args = ap.parse_args()

    core = args.core_url.rstrip("/")
    steps: list[dict] = []

    def record(name: str, passed: bool, details: dict) -> None:
        steps.append({"step": name, "passed": passed, **details})
        status = "PASS" if passed else "FAIL"
        print(f"[{status}] {name}: {json.dumps(details, ensure_ascii=False)}")
        if not passed:
            raise SystemExit(f"Smoke test failed at step: {name}")

    # 0. Health checks
    s_core, _, ms_core = http_json("GET", f"{core}/actuator/health")
    s_ai, ai_health, ms_ai = http_json("GET", f"{args.ai_url.rstrip('/')}/health")
    ai_mode = ai_health.get("runtime_mode", "unknown")
    record("0_service_health", s_core == 200 and s_ai == 200, {
        "core_health_status": s_core, "core_ms": ms_core,
        "ai_health_status": s_ai, "ai_runtime_mode": ai_mode, "ai_ms": ms_ai,
    })

    # 1. Real auth login (learner 1 + learner 2, registering learner 2 if demo account unavailable) via Core -> Keycloak
    st1, tok1_body, ms1 = http_json("POST", f"{core}/api/v1/auth/login", {"identifier": args.learner1, "password": args.password})
    st2, tok2_body, ms2 = http_json("POST", f"{core}/api/v1/auth/login", {"identifier": args.learner2, "password": args.password})
    learner2_mode = "login"
    if st2 != 200:
        reg_email = f"smoke-peer-{uuid.uuid4().hex[:8]}@example.test"
        st2, tok2_body, ms2 = http_json(
            "POST",
            f"{core}/api/v1/auth/register",
            {"email": reg_email, "password": args.password, "displayName": "Smoke Peer"},
        )
        learner2_mode = "register"
    token1 = tok1_body.get("accessToken", "")
    token2 = tok2_body.get("accessToken", "")
    record("1_core_keycloak_auth", st1 == 200 and st2 in (200, 201) and bool(token1) and bool(token2), {
        "learner1_login_status": st1, "learner1_ms": ms1,
        "learner2_auth_mode": learner2_mode, "learner2_status": st2, "learner2_ms": ms2,
        "token_type": tok1_body.get("tokenType"),
    })

    # 2. Catalog lookup + audio Byte-Range (206 Partial Content)
    st_cat, cat, ms_cat = http_json("GET", f"{core}/api/v1/lessons?size=20", token=token1)
    assert st_cat == 200, f"catalog failed {st_cat}"
    candidates = [it for it in cat.get("items", []) if not it.get("locked")]
    picked = None
    picked_detail = None
    for it in candidates:
        st_d, detail, _ = http_json("GET", f"{core}/api/v1/lessons/{it['id']}", token=token1)
        if st_d != 200:
            continue
        acts = {a["activityType"]: a for a in detail.get("activities", []) if a.get("enabled")}
        if {"WATCH", "DICTATION", "SHADOWING"}.issubset(acts.keys()) and detail.get("audioReady"):
            picked = it
            picked_detail = detail
            break
    if not picked:
        # fallback to any unlocked lesson with WATCH + DICTATION + SHADOWING
        for it in candidates:
            st_d, detail, _ = http_json("GET", f"{core}/api/v1/lessons/{it['id']}", token=token1)
            if st_d != 200:
                continue
            acts = {a["activityType"]: a for a in detail.get("activities", []) if a.get("enabled")}
            if {"WATCH", "DICTATION", "SHADOWING"}.issubset(acts.keys()):
                picked = it
                picked_detail = detail
                break
    assert picked and picked_detail, "No unlocked lesson with WATCH+DICTATION+SHADOWING found"
    lesson_id = picked_detail["id"]
    revision = picked_detail["revision"]
    acts = {a["activityType"]: a for a in picked_detail["activities"] if a.get("enabled")}

    audio_check = {}
    if picked_detail.get("audioReady"):
        st_rng, nbytes, crange, ms_rng = http_range(f"{core}/api/v1/lessons/{lesson_id}/audio", token1, "bytes=0-1023")
        audio_ok = st_rng == 206 and nbytes == 1024 and crange.startswith("bytes 0-1023/")
        audio_check = {"audio_range_status": st_rng, "bytes_received": nbytes, "content_range": crange, "ms": ms_rng}
    else:
        audio_ok = True
        audio_check = {"audio_range_status": "skipped_youtube_or_no_audio"}
    record("2_lesson_catalog_and_range_audio", audio_ok, {
        "lesson_id": lesson_id, "revision": revision, "source_type": picked_detail.get("sourceType"), **audio_check,
    })

    # 3. Dictation progressive check: missing word vs trailing extra word vs exact
    _, watch_view, _ = http_json("GET", f"{core}/api/v1/lessons/{lesson_id}/activities/{acts['WATCH']['id']}", token=token1)
    watch_by_id = {s["id"]: s for s in watch_view.get("sentences", [])}
    detail_sents = picked_detail.get("sentences", [])
    dict_summary = next(
        (s for s in detail_sents if s.get("dictationSelected") and len((watch_by_id.get(s["id"], {}).get("text") or "").split()) >= 3),
        detail_sents[0],
    )
    dict_sent = watch_by_id[dict_summary["id"]]
    target_text = dict_sent["text"]
    words = target_text.split()
    missing_input = " ".join(words[:-1])
    extra_input = f"{target_text} extra"

    dict_url = f"{core}/api/v1/lessons/{lesson_id}/activities/{acts['DICTATION']['id']}/dictation/check-progress"
    st_m, res_m, ms_m = http_json("POST", dict_url, {"sentenceId": dict_sent["id"], "answer": missing_input, "revealFull": False}, token=token1)
    st_e, res_e, ms_e = http_json("POST", dict_url, {"sentenceId": dict_sent["id"], "answer": extra_input, "revealFull": False}, token=token1)
    st_ok, res_ok, ms_ok = http_json("POST", dict_url, {"sentenceId": dict_sent["id"], "answer": target_text, "revealFull": False}, token=token1)
    dict_passed = (
        st_m == 200 and not res_m.get("matched") and bool(res_m.get("nextHintWord"))
        and st_e == 200 and not res_e.get("matched") and res_e.get("firstWrongWordIndex") is not None
        and st_ok == 200 and res_ok.get("matched") is True
    )
    record("3_dictation_progressive_check", dict_passed, {
        "sentence_words": len(words),
        "missing_matched": res_m.get("matched"), "missing_hint_present": bool(res_m.get("nextHintWord")),
        "extra_matched": res_e.get("matched"), "extra_first_wrong_idx": res_e.get("firstWrongWordIndex"),
        "exact_matched": res_ok.get("matched"),
        "latencies_ms": [ms_m, ms_e, ms_ok],
    })

    # 4. Shadowing idempotency, sanitized owner result, and cross-learner isolation
    shad_summary = next((s for s in detail_sents if s.get("shadowingSelected")), detail_sents[0])
    shad_sent = watch_by_id[shad_summary["id"]]
    raw_espeak = subprocess.check_output(["espeak-ng", "--stdout", "-v", "en-us", "-s", "150", shad_sent.get("text") or "Hello world."])
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        p_in = Path(td) / "in.wav"
        p_out = Path(td) / "clean.wav"
        p_in.write_bytes(raw_espeak)
        subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", str(p_in), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(p_out)])
        wav_bytes = p_out.read_bytes()
    idemp_key = str(uuid.uuid4())
    shad_submit_url = (
        f"{core}/api/v1/lessons/{lesson_id}/activities/{acts['SHADOWING']['id']}"
        f"/shadowing/sentences/{shad_sent['id']}/attempts?revision={revision}"
    )
    st_s1, s1_body, ms_s1 = multipart_shadowing(shad_submit_url, token1, idemp_key, wav_bytes)
    st_s2, s2_body, ms_s2 = multipart_shadowing(shad_submit_url, token1, idemp_key, wav_bytes)
    attempt_id = s1_body.get("attemptId")
    same_attempt = (st_s1 == 202 and st_s2 == 202 and attempt_id is not None and attempt_id == s2_body.get("attemptId"))

    # Poll for a bounded number of attempts while the worker processes the recording.
    owner_status = None
    view_body = {}
    st_other, ms_other = None, None
    if same_attempt:
        attempt_url = f"{core}/api/v1/shadowing-attempts/{attempt_id}"
        for _ in range(40):
            owner_status, body, _ = http_json("GET", attempt_url, token=token1)
            view_body = body if owner_status == 200 and isinstance(body, dict) else {}
            if view_body.get("status") in ("SUCCEEDED", "FAILED", "CANCELLED"):
                break
            time.sleep(0.5)
        st_other, _, ms_other = http_json("GET", attempt_url, token=token2)

    result_ok, result_details = shadowing_result_checks(ai_mode, owner_status, view_body)
    record("4_shadowing_idempotency_sanitization_isolation", same_attempt and result_ok and st_other in (403, 404), {
        "first_submit_status": st_s1, "replay_submit_status": st_s2,
        "first_error_detail": s1_body.get("detail") or s1_body.get("title") if st_s1 != 202 else None,
        "idempotent_same_attempt_id": same_attempt,
        **result_details,
        "cross_learner_access_status": st_other,
        "latencies_ms": [ms_s1, ms_s2, ms_other],
    })

    # 5. Lexicon lookup + save specific sense to Vocabulary + verify status
    st_lex, lex, ms_lex = http_json("GET", f"{core}/api/v1/lexicon/search?q=meeting&limit=5", token=token1)
    hits = lex.get("results", [])
    assert st_lex == 200 and hits, f"Lexicon search returned no hits ({st_lex})"
    entry_id = hits[0]["entryId"]
    st_ed, edetail, _ = http_json("GET", f"{core}/api/v1/lexicon/{entry_id}", token=token1)
    senses = edetail.get("senses", [])
    assert st_ed == 200 and senses, "Lexicon entry had no senses"
    first_sense = senses[0]
    save_payload = {
        "headwordId": edetail["headwordId"],
        "term": edetail["canonicalForm"],
        "partOfSpeech": first_sense.get("partOfSpeech") or "n.",
        "meaningVi": first_sense.get("translationVi") or "",
        "definitionEn": first_sense.get("definitionEn") or "",
        "sourceContextType": "LEXICON",
        "lexiconSenseId": first_sense["id"],
    }
    st_save, save_res, ms_save = http_json("POST", f"{core}/api/v1/vocabulary/saved-items", save_payload, token=token1)
    card_obj = save_res.get("card") or save_res
    card_id = card_obj.get("id") or save_res.get("cardId")
    st_stat, stat_res, _ = http_json(
        "POST",
        f"{core}/api/v1/vocabulary/saved-items/status",
        {"targets": [{"type": "LEXICON_SENSE", "lexiconSenseId": first_sense["id"]}]},
        token=token1,
    )
    saved_flag = st_stat == 200 and bool(stat_res.get("statuses")) and stat_res["statuses"][0].get("saved") is True
    # Clean up test card if newly created so demo state stays clean
    if card_id and save_res.get("created") is True:
        http_json("DELETE", f"{core}/api/v1/vocabulary/cards/{card_id}", token=token1)
    record("5_lexicon_and_vocabulary_save", st_save == 200 and saved_flag, {
        "lexicon_search_status": st_lex, "lexicon_hits": len(hits),
        "save_item_status": st_save, "status_check_http": st_stat, "saved_verified": saved_flag,
        "cleaned_up_created_card": bool(card_id and save_res.get("created") is True),
        "latencies_ms": [ms_lex, ms_save],
    })

    report = {
        "executed_at_utc": datetime.now(timezone.utc).isoformat(),
        "git_head": git_head(),
        "environment": f"local-live-stack (Core + PostgreSQL + Keycloak + FastAPI AI Service runtime_mode={ai_mode})",
        "ai_runtime_mode": ai_mode,
        "all_passed": all(s["passed"] for s in steps),
        "steps": steps,
    }
    if args.out:
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {out_p}")


if __name__ == "__main__":
    main()

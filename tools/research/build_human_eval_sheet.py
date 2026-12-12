#!/usr/bin/env python3
"""Build a blinded A/B bilingual evaluation sheet from shared E/C valid OPUS-100 rows.

Usage:
    python3 tools/research/build_human_eval_sheet.py

Outputs:
    docs/coursework/evidence/human-eval-blind-sheet.csv
    docs/coursework/evidence/human-eval-key.json
    tools/research/human_eval_app.html
"""
from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TRANS_PATH = ROOT / "docs/coursework/evidence/translation-opus100-400.jsonl"
CSV_OUT = ROOT / "docs/coursework/evidence/human-eval-blind-sheet.csv"
KEY_OUT = ROOT / "docs/coursework/evidence/human-eval-key.json"
HTML_OUT = ROOT / "tools/research/human_eval_app.html"


def select_stratified_ids(rows_by_id: dict[int, dict[str, dict]], count: int = 30) -> list[int]:
    """Select *count* stratified sentences across short/medium/long lengths deterministically."""
    items = sorted(
        rows_by_id.items(),
        key=lambda kv: (len(kv[1]["C"]["source_en"]), hashlib.sha256(f"strat-{kv[0]}".encode()).hexdigest()),
    )
    if len(items) <= count:
        return [sid for sid, _ in items]
    step = len(items) / count
    picked = [items[int(i * step)][0] for i in range(count)]
    return picked


def main() -> None:
    records = [json.loads(line) for line in TRANS_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    by_id: dict[int, dict[str, dict]] = {}
    for rec in records:
        if rec["variant"] in ("E", "C") and rec["schema_id_valid"]:
            by_id.setdefault(rec["sample_id"], {})[rec["variant"]] = rec
    shared = {sid: pair for sid, pair in by_id.items() if "E" in pair and "C" in pair}
    selected_ids = select_stratified_ids(shared, count=30)

    blind_items = []
    key_rows = {}
    for item_no, sid in enumerate(selected_ids, 1):
        pair = shared[sid]
        swap = int(hashlib.sha256(f"blind-swap-{sid}".encode()).hexdigest(), 16) % 2 == 1
        opt_a_var, opt_b_var = ("C", "E") if swap else ("E", "C")
        blind_items.append({
            "item_no": item_no,
            "sample_id": sid,
            "source_en": pair["C"]["source_en"],
            "reference_vi": pair["C"]["reference_vi"],
            "option_a": pair[opt_a_var]["extracted_vi"],
            "option_b": pair[opt_b_var]["extracted_vi"],
        })
        key_rows[str(sid)] = {
            "item_no": item_no,
            "sample_id": sid,
            "option_a_variant": opt_a_var,
            "option_b_variant": opt_b_var,
        }

    CSV_OUT.parent.mkdir(parents=True, exist_ok=True)
    with CSV_OUT.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow([
            "item_no", "sample_id", "source_en", "reference_vi", "option_a", "option_b",
            "reviewer_name", "meaning_a_1_to_5", "naturalness_a_1_to_5", "error_a",
            "meaning_b_1_to_5", "naturalness_b_1_to_5", "error_b", "preference_A_B_Tie", "notes",
        ])
        for row in blind_items:
            writer.writerow([
                row["item_no"], row["sample_id"], row["source_en"], row["reference_vi"],
                row["option_a"], row["option_b"], "", "", "", "", "", "", "", "", "",
            ])

    KEY_OUT.write_text(json.dumps({
        "description": "Unblinding key for human-eval-blind-sheet.csv and human_eval_app.html. Do not open while grading.",
        "seed_rule": "sha256('blind-swap-' + sample_id) % 2",
        "items": key_rows,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    items_json = json.dumps(blind_items, ensure_ascii=False)
    html = f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Lyreo CS2028 · Chấm mù bản dịch song ngữ (30 câu)</title>
<style>
  :root {{ --bg:#f8fafc; --card:#ffffff; --border:#e2e8f0; --text:#0f172a; --muted:#475569; --accent:#4338ca; --accent-soft:#eef2ff; --ok:#047857; }}
  body {{ font-family: system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--text); margin:0; padding:24px; line-height:1.5; }}
  code {{ overflow-wrap:anywhere; }}
  ol {{ padding-left:22px; }}
  li + li {{ margin-top:6px; }}
  select, input {{ max-width:100%; box-sizing:border-box; }}
  .wrap {{ max-width:960px; margin:0 auto; }}
  .card {{ background:var(--card); border:1px solid var(--border); border-radius:12px; padding:18px 20px; margin-bottom:16px; }}
  h1 {{ margin:0 0 8px; font-size:22px; }}
  .muted {{ color:var(--muted); font-size:14px; }}
  .row {{ display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-top:12px; }}
  @media (max-width:760px) {{
    body {{ padding:8px; }}
    .row {{ grid-template-columns:minmax(0,1fr); }}
    .bar > div {{ width:100%; }}
  }}
  .opt {{ border:1px solid var(--border); border-radius:10px; padding:12px; background:#fcfcfd; }}
  .opt h4 {{ margin:0 0 6px; font-size:14px; color:var(--accent); }}
  .src {{ font-size:16px; font-weight:600; background:var(--accent-soft); padding:10px 12px; border-radius:8px; }}
  .ref {{ font-size:13px; color:var(--muted); margin-top:6px; }}
  label {{ font-size:13px; display:inline-flex; align-items:center; gap:5px; margin-right:10px; }}
  select, input[type=text] {{ padding:6px 9px; border:1px solid #cbd5e1; border-radius:6px; font-size:14px; }}
  .bar {{ position:sticky; top:0; z-index:20; background:#ffffffef; backdrop-filter:blur(6px); border:1px solid var(--border); border-radius:12px; padding:12px 16px; margin-bottom:16px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }}
  button {{ background:var(--accent); color:#fff; border:none; border-radius:8px; padding:9px 14px; font-weight:600; cursor:pointer; }}
  button.secondary {{ background:#e2e8f0; color:var(--text); }}
  .pref {{ margin-top:12px; padding-top:10px; border-top:1px dashed var(--border); display:flex; flex-wrap:wrap; gap:14px; align-items:center; }}
  .done {{ color:var(--ok); font-weight:600; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Chấm mù bản dịch Anh–Việt · 30 câu</h1>
    <ol>
      <li>Nhập hoặc chọn <b>họ tên thật</b> của bạn và chọn <b>vai trò</b>.</li>
      <li>Với mỗi câu, chấm cả A và B từ <b>1 (thấp nhất) đến 5 (cao nhất)</b> cho từng tiêu chí.
        <b>Nghĩa</b> xét chủ thể, phủ định, số lượng và ngữ cảnh. <b>Tự nhiên</b> xét cách diễn đạt tiếng Việt.
        Chọn loại lỗi nếu có, rồi chọn <b>A / B / Hòa</b>.</li>
      <li>Chấm đủ 30 câu, bấm <b>Tải JSON kết quả</b> rồi lưu tệp vào
        <code>docs/coursework/evidence/human-eval-&lt;tên&gt;.json</code>.</li>
    </ol>
    <p class="muted"><b>Chấm độc lập.</b> Nên nhờ Hồ Văn Sơn, Huỳnh Tuấn Tú hoặc một bạn khác chấm riêng cùng 30 câu
      để tính Cohen’s κ cho lựa chọn A / B / Hòa giữa hai người. Không xem kết quả của nhau hoặc mở
      <code>human-eval-key.json</code> trước khi chấm xong. Nếu dùng chung máy, hãy lưu tệp rồi bấm
      <b>Xoá nháp</b> trước khi chuyển máy.</p>
    <div class="muted"><b>Danh sách đề xuất</b> · <span id="suggested"></span></div>
    <div class="muted"><b>Tên minh họa</b> · <span id="examples"></span></div>
  </div>

  <div class="bar">
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
      <input id="revName" type="text" list="names" aria-label="Họ tên thật" placeholder="Chọn hoặc nhập họ tên thật" />
      <datalist id="names"></datalist>
      <select id="revRole" aria-label="Vai trò">
        <option value="">Chọn vai trò</option>
        <option value="project_member">Thành viên nhóm</option>
        <option value="external_peer">Người chấm độc lập (ngoài nhóm)</option>
      </select>
      <span id="progress" class="muted">0/30 câu</span>
    </div>
    <div style="display:flex;gap:8px;">
      <button class="secondary" onclick="resetForm()">Xoá nháp</button>
      <button onclick="exportJson()">Tải JSON kết quả</button>
    </div>
  </div>

  <div id="items"></div>
</div>
<script>
const ITEMS = {items_json};
const STORAGE_KEY = "lyreo_cs2028_human_eval_v1";
const ERROR_TYPES = [
  ["none", "Không lỗi nghiêm trọng"],
  ["wrong_entity", "Sai chủ thể / đối tượng"],
  ["wrong_negation", "Sai phủ định / thì / số lượng"],
  ["untranslated", "Sót từ tiếng Anh / lẫn chữ lạ"],
  ["hallucinated", "Thêm/bịa ý không có trong câu gốc"],
  ["awkward", "Đúng đại ý nhưng diễn đạt gượng"]
];

const suggested = ["Nguyễn Văn Rin", "Hồ Văn Sơn", "Huỳnh Tuấn Tú", "Hồ Châu Sỹ", "Nguyễn Tân Tiến", "Trần Thị Bích Vân"];
const examples = ["Nguyễn Minh Anh", "Trần Quốc Huy", "Lê Thị Thu Hà", "Phạm Gia Bảo"];
document.getElementById("suggested").textContent = suggested.join(", ");
document.getElementById("examples").textContent = examples.join(", ");
for (const name of [...suggested, ...examples]) {{
  document.getElementById("names").append(new Option(examples.includes(name) ? "Tên minh họa" : "", name));
}}

let state = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{{}}");
if (!state.answers) state.answers = {{}};

function save() {{
  state.reviewer_name = document.getElementById("revName").value.trim();
  state.reviewer_role = document.getElementById("revRole").value;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  updateProgress();
}}

function updateProgress() {{
  let done = 0;
  for (const it of ITEMS) {{
    const a = state.answers[it.sample_id] || {{}};
    if (a.meaning_a && a.naturalness_a && a.meaning_b && a.naturalness_b && a.preference) done++;
  }}
  const el = document.getElementById("progress");
  el.textContent = `${{done}}/${{ITEMS.length}} câu đã đủ mục`;
  el.className = done === ITEMS.length ? "done" : "muted";
}}

function setVal(sid, field, val) {{
  state.answers[sid] = state.answers[sid] || {{ error_a: "none", error_b: "none" }};
  state.answers[sid][field] = val;
  save();
}}

function scoreSelect(sid, field, cur) {{
  return `<select onchange="setVal(${{sid}}, '${{field}}', Number(this.value))">
    <option value="">--</option>
    ${{[1,2,3,4,5].map(n => `<option value="${{n}}" ${{cur===n?"selected":""}}>${{n}}</option>`).join("")}}
  </select>`;
}}

function errSelect(sid, field, cur) {{
  const val = cur || "none";
  return `<select onchange="setVal(${{sid}}, '${{field}}', this.value)">
    ${{ERROR_TYPES.map(([k,v]) => `<option value="${{k}}" ${{val===k?"selected":""}}>${{v}}</option>`).join("")}}
  </select>`;
}}

function render() {{
  document.getElementById("revName").value = state.reviewer_name || "";
  document.getElementById("revRole").value = state.reviewer_role || "";
  document.getElementById("revName").oninput = save;
  document.getElementById("revRole").onchange = save;
  const host = document.getElementById("items");
  host.innerHTML = ITEMS.map(it => {{
    const a = state.answers[it.sample_id] || {{}};
    return `<div class="card">
      <div class="muted" style="margin-bottom:6px">Câu #${{it.item_no}} · sample_id=${{it.sample_id}}</div>
      <div class="src">${{escapeHtml(it.source_en)}}</div>
      <div class="ref"><b>Tham chiếu OPUS-100:</b> ${{escapeHtml(it.reference_vi)}}</div>
      <div class="row">
        <div class="opt">
          <h4>Phương án A</h4>
          <p>${{escapeHtml(it.option_a)}}</p>
          <div>Nghĩa: ${{scoreSelect(it.sample_id, "meaning_a", a.meaning_a)}} &nbsp; Tự nhiên: ${{scoreSelect(it.sample_id, "naturalness_a", a.naturalness_a)}}</div>
          <div style="margin-top:8px">Lỗi: ${{errSelect(it.sample_id, "error_a", a.error_a)}}</div>
        </div>
        <div class="opt">
          <h4>Phương án B</h4>
          <p>${{escapeHtml(it.option_b)}}</p>
          <div>Nghĩa: ${{scoreSelect(it.sample_id, "meaning_b", a.meaning_b)}} &nbsp; Tự nhiên: ${{scoreSelect(it.sample_id, "naturalness_b", a.naturalness_b)}}</div>
          <div style="margin-top:8px">Lỗi: ${{errSelect(it.sample_id, "error_b", a.error_b)}}</div>
        </div>
      </div>
      <div class="pref">
        <b>Chọn tốt hơn:</b>
        ${{["A","B","Tie"].map(p => `<label><input type="radio" name="pref_${{it.sample_id}}" ${{a.preference===p?"checked":""}} onchange="setVal(${{it.sample_id}},'preference','${{p}}')"> ${{p==="Tie"?"Hòa (Tie)":p}}</label>`).join("")}}
        <input type="text" placeholder="Ghi chú nhanh (nếu có)" value="${{escapeHtml(a.notes||"")}}" oninput="setVal(${{it.sample_id}},'notes',this.value)" style="flex:1;min-width:200px" />
      </div>
    </div>`;
  }}).join("");
  updateProgress();
}}

function escapeHtml(s) {{
  return String(s).replace(/[&<>"]/g, c => ({{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}}[c]));
}}

function resetForm() {{
  if (!confirm("Xoá toàn bộ lựa chọn đã lưu trên trình duyệt?")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = {{ answers: {{}} }};
  render();
}}

function exportJson() {{
  save();
  if (!state.reviewer_name) {{ alert("Vui lòng nhập họ tên người chấm trước khi xuất."); return; }}
  if (!state.reviewer_role) {{ alert("Vui lòng chọn vai trò trước khi xuất."); return; }}
  const missing = ITEMS.filter(it => {{
    const a = state.answers[it.sample_id] || {{}};
    return !(a.meaning_a && a.naturalness_a && a.meaning_b && a.naturalness_b && a.preference);
  }});
  if (missing.length) {{
    alert(`Còn ${{missing.length}} câu chưa chấm đủ (ví dụ câu #${{missing[0].item_no}}).`);
    return;
  }}
  const payload = {{
    reviewer_name: state.reviewer_name,
    reviewer_role: state.reviewer_role,
    submitted_at: new Date().toISOString(),
    items: ITEMS.map(it => ({{
      item_no: it.item_no,
      sample_id: it.sample_id,
      meaning_a: state.answers[it.sample_id].meaning_a,
      naturalness_a: state.answers[it.sample_id].naturalness_a,
      error_a: state.answers[it.sample_id].error_a || "none",
      meaning_b: state.answers[it.sample_id].meaning_b,
      naturalness_b: state.answers[it.sample_id].naturalness_b,
      error_b: state.answers[it.sample_id].error_b || "none",
      preference: state.answers[it.sample_id].preference,
      notes: state.answers[it.sample_id].notes || ""
    }}))
  }};
  const slug = state.reviewer_name.toLowerCase().normalize("NFD").replace(/\\p{{M}}/gu, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "reviewer";
  const blob = new Blob([JSON.stringify(payload, null, 2) + "\\n"], {{type:"application/json"}});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `human-eval-${{slug}}.json`;
  a.click();
  URL.revokeObjectURL(url);
}}
render();
</script>
</body>
</html>
"""
    HTML_OUT.write_text(html, encoding="utf-8")
    print(f"Wrote {CSV_OUT.relative_to(ROOT)}, {KEY_OUT.relative_to(ROOT)}, {HTML_OUT.relative_to(ROOT)} ({len(blind_items)} items)")


if __name__ == "__main__":
    main()

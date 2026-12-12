# Lyreo · Đánh giá thực nghiệm AI, độ bền ASR và kiểm chứng Full-Stack

[Báo cáo CS2028](final-report.md) · [Nhật ký và hội thoại gốc](ai-usage-log.md) · [Gói minh chứng thô](evidence/prompts-manifest.json) · Ngày cập nhật 13/12/2026

Tài liệu này tổng hợp bốn nhóm phép đo thực nghiệm có dữ liệu thô đóng gói sẵn trong [`docs/coursework/evidence/`](evidence/prompts-manifest.json). Để đối chiếu toàn bộ SHA-256, phân rã lỗi và bảng số liệu offline trong < 1 giây (không cần GPU hay mạng):

```bash
python3 tools/research/verify_coursework_evidence.py
```

## 1. Đối chứng trên 100 cặp câu Anh–Việt (400 lượt sinh)

Trong [lần thử tám câu](ai-usage-log.md#đối-chứng-prompt-dịch-câu), phương án C thay đổi đồng thời chỉ dẫn và ví dụ. Lần này nhóm giữ nguyên mô hình (`Qwen2.5-0.5B-Instruct`, FP16, greedy decoding), phân tách bốn biến thể (`B`, `I`, `E`, `C`) trên 100 cặp câu độc lập từ OPUS-100 en–vi (`400` phản hồi, không tự sửa JSON, không retry). Toàn bộ phản hồi thô (bao gồm cả 100% ca lỗi bị loại) được lưu tại [translation-opus100-400.jsonl](evidence/translation-opus100-400.jsonl) và tổng hợp trong [translation-opus100-metrics.json](evidence/translation-opus100-metrics.json).

### Chọn mẫu và cách chấm

Tập [OPUS-100, en–vi, test](https://huggingface.co/datasets/Helsinki-NLP/opus-100/tree/805090dc28bf78897da9641cdf08b61287580df9/en-vi) có 2.000 cặp câu. Sắp xếp chỉ số hàng từ 0 theo SHA-256 của chuỗi `lyreo-{i}`, lấy 100 hàng đầu. Cả bốn phương án dùng đúng 100 hàng này. Mỗi lần gọi chỉ cung cấp câu tiếng Anh. Bản dịch tiếng Việt tham chiếu chỉ dùng ở bước chấm. Tập này độc lập với hai ví dụ do nhóm soạn. Không biết mô hình có từng tiếp xúc với các câu này trong huấn luyện hay chưa.

Mô hình cục bộ Qwen2.5-0.5B-Instruct, revision và cấu hình sinh giữ nguyên như [lần chạy trước](ai-usage-log.md#tái-lập-phép-đo). Mỗi tổ hợp chạy đúng một lượt, tổng cộng 400 phản hồi. Không tự sửa JSON và không gọi lại khi thất bại.

| Biến thể | Nội dung thêm vào B | JSON hợp lệ | Đúng cấu trúc và ID | chrF++ trên cả 100 câu |
|---|---|---:|---:|---:|
| B | Prompt chỉ dịch của trình soạn bài | 73 | 0 | 0,00 |
| I | Chỉ dẫn dùng đúng khóa `tr`, viết tiếng Việt và bỏ Markdown | 84 | 0 | 0,00 |
| E | Hai ví dụ đầu vào và đầu ra | 69 | 66 | 17,66 |
| C | Cả chỉ dẫn và hai ví dụ | 76 | 74 | 20,05 |

Đúng cấu trúc đòi hỏi một đối tượng chỉ có khóa `tr`, chứa một cặp gồm ID nguyên 1 và bản dịch không rỗng trong giới hạn của [bộ chấm](ai-usage-log.md#tái-lập-phép-đo). Đây là tiêu chí của phép đo một câu. Phản hồi không khớp được tính là chuỗi trống khi đo mức hữu dụng của toàn bộ luồng. Vì vậy điểm 0 của B và I cho biết bộ chấm không trích được bản dịch đúng hợp đồng. Điểm đó không cho biết mọi câu trong các phản hồi đều sai nghĩa.

**So từng hàng và phân rã lỗi cấu trúc.** E và C cùng đạt ở 60 câu, cùng không đạt ở 20 câu; thêm chỉ dẫn vào E giúp 14 câu chuyển sang đạt nhưng làm 6 câu chuyển sang không đạt. Nhờ lưu nguyên `raw_response` trong [translation-opus100-400.jsonl](evidence/translation-opus100-400.jsonl), bảng dưới phân rã chính xác nguyên nhân thất bại trên cả 400 lượt:

| Biến thể | Đạt (`ok`) | Sai khóa (`vi-VN`/`translation`) | Bao Markdown | JSON cắt/lỗi cú pháp | Sai schema khác | Sai ID |
|---|---:|---:|---:|---:|---:|---:|
| B | 0 | 72 | 25 | 2 | 1 | 0 |
| I | 0 | 67 | 7 | 9 | 16 | 1 |
| E | 66 | 0 | 1 | 30 | 3 | 0 |
| C | 74 | 0 | 0 | 24 | 2 | 0 |

Chỉ dẫn riêng (`I`) giảm bao Markdown từ 25 xuống 7 nhưng vẫn có **67/100** ca dùng sai tên khóa (hoặc không đúng `{"tr":...}`). Chỉ khi có ví dụ few-shot (`E` và `C`), mô hình mới tuân thủ đúng khóa `tr` và kiểu cặp `[1, "..."]`.

### Kiểm toán lỗi bề mặt trên các đầu ra hợp lệ & chuẩn bị chấm mù song ngữ

Để kiểm chứng lập luận *"JSON hợp lệ vẫn có thể sai nghĩa"*, nhóm chạy bộ kiểm toán tất định trên các đầu ra đạt chuẩn cấu trúc tại [translation-auto-audit.json](evidence/translation-auto-audit.json) (đây là kiểm tra tự động dựa trên quy tắc bề mặt, **không thay thế** người chấm song ngữ):

| Biến thể (số câu hợp lệ) | Số câu bị gắn cờ | Sót từ tiếng Anh | Lẫn ký tự CJK / ngoài Latin | Lệch số liệu |
|---|---:|---:|---:|---:|
| E (66 câu đạt) | 21 | 19 | 2 | 1 |
| C (74 câu đạt) | 24 | 23 | 2 | 0 |

Hai phản ví dụ tiêu biểu trong gói dữ liệu thô (`schema_id_valid=true`):
- **`sample_id=389`** (*"Justin's been absent for the past two days."*): trả `{"tr":[[1,"Justin đã缺席了两天。"]]}` — hợp lệ JSON và đúng ID, nhưng lẫn chữ Hán giữa câu tiếng Việt.
- **`sample_id=676`** (*"Game 5 Jamsil Stadium Division Finals Game 5"*): biến thể E trả `"Giải đấu 5 vòng loại Giải bóng đá VĐQG Đà Nẵng mùa giải năm 2023."` — bịa thông tin hoàn toàn nhưng vẫn qua được mọi bộ lọc cấu trúc.

Để có đánh giá chất lượng dịch độc lập từ con người, nhóm đã tạo bộ chấm mù 30 cặp câu phân tầng (đã ẩn nhãn `E`/`C`) tại [human-eval-blind-sheet.csv](evidence/human-eval-blind-sheet.csv) cùng công cụ chấm nhanh [human_eval_app.html](../../tools/research/human_eval_app.html) và script tính đồng thuận Cohen's κ [analyze_human_eval.py](../../tools/research/analyze_human_eval.py).

### So sánh nội dung trên cùng mẫu

[chrF++](https://github.com/mjpost/sacrebleu) đo mức trùng khớp các cụm ký tự và từ với bản dịch tham chiếu. Để bổ sung một góc nhìn về nghĩa, nhóm dùng [MiniLM đa ngôn ngữ](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/e8f8c211226b894fcb81acc59f3b34ba3efd5f42) mã hóa bản dịch và câu tiếng Việt tham chiếu thành hai vector rồi tính cosine. Mô hình đối chiếu khác mô hình dịch. Điểm cosine không phải phần trăm dịch đúng.

| Mẫu so sánh | E | C |
|---|---:|---:|
| chrF++ trên 60 câu cùng đạt cấu trúc | 26,60 | 25,99 |
| Cosine trung bình trên cùng 60 câu | 0,679 | 0,699 |
| Cosine trên từng tập đạt riêng (66 và 74 câu) | 0,681 | 0,706 |
| Đối chứng lệch cặp, dịch vòng danh sách tham chiếu một vị trí trước khi lọc | 0,183 | 0,185 |

Khi thay bản tham chiếu đúng bằng câu khác, cosine giảm rõ ở cả hai phương án. Nhưng trên 60 câu chung, chrF++ nghiêng về E còn cosine nghiêng về C. Hai cách chấm không đồng ý về thứ tự. Chênh lệch nhỏ, mẫu hẹp và mỗi câu chỉ có một tham chiếu. Chưa có cơ sở nói C dịch tốt hơn hoặc dùng điểm tự động để duyệt bài.

**Quyết định.** Ưu tiên C cho lần đánh giá tiếp theo về định dạng. Giữ nguyên prompt sản phẩm. Khi chấm song ngữ, cần ẩn tên biến thể và kiểm tra riêng chủ thể, số lượng, phủ định và cụm từ. Không dùng trùng khớp bề mặt để thay thế việc đọc nghĩa. Kết quả này chưa đo các nhà cung cấp trực tuyến của Lyreo.

<details>
<summary>Tái lập 400 phản hồi và phép chấm tự động</summary>

Dùng thư mục tạm bên ngoài Git. Tải [test.parquet](https://huggingface.co/datasets/Helsinki-NLP/opus-100/resolve/805090dc28bf78897da9641cdf08b61287580df9/en-vi/test-00000-of-00001.parquet) và đặt tên `test.parquet`. SHA-256 là `f53af271885d858845bdfc9b8de5477d85cb7d3211dde5b4c9078a3c192b8f03`. Đặt các tệp trọng số safetensors, cấu hình và tokenizer của MiniLM ở revision liên kết trên vào thư mục `encoder/`. Bổ sung PyArrow 26.0.1 và SacreBLEU 2.6.0 trong môi trường đánh giá riêng.

Giữ nguyên phần đầu khối Python [tái lập phép đo](ai-usage-log.md#tái-lập-phép-đo) đến hết định nghĩa `run`. Thay vòng lặp `for name, prefix, idx` cuối cùng bằng khối sau.

```python
from pathlib import Path
import pyarrow.parquet as pq
data = pq.read_table("test.parquet")["translation"].to_pylist()
sample = sorted(range(len(data)),key=lambda i: hashlib.sha256(f"lyreo-{i}".encode()).digest())[:100]
instruction, examples = c[len(b):].split("\n",1)
out = Path("observations.jsonl")
with out.open("w") as f:
    for variant,prefix in [("B",b),("I",b+instruction+"\n"),("E",b+examples),("C",c)]:
        for i in sample:
            raw = run(prefix+"Sentences:\n1|"+data[i]["en"]+"\n")
            valid,good = check(raw,1)
            hyp = json.loads(raw)["tr"][0][1] if good else ""
            print(json.dumps([variant,i,valid,good,hyp]),file=f,flush=True)
        print(variant,flush=True)
```

Dấu kiểm tra SHA-256 của `observations.jsonl` ở lần chạy này là `51ce8cd4a7b3a0186974a570b408b6896104964a3487774a8ffa86f46698542f`. Tệp chỉ lưu mã phương án, chỉ số hàng, hai cờ kiểm tra và bản dịch trích được. Tệp không chứa phản hồi thô bị loại. Đầu ra có thể thay đổi khi khác thiết bị hoặc thư viện.

Chạy khối dưới trong tiến trình Python riêng. Hàm `encode` lấy trung bình vector token có mặt trong attention mask rồi chuẩn hóa L2. Giới hạn 128 token cho mỗi chuỗi ở bước mã hóa. Nhóm tra cách so sánh vector bằng Context7 và kiểm tra lại [hướng dẫn Sentence Transformers](https://www.sbert.net/docs/sentence_transformer/usage/semantic_textual_similarity.html). Agent Reach giúp định vị kho SacreBLEU.

```python
import json,statistics,torch,pyarrow.parquet as pq
from transformers import AutoModel, AutoTokenizer
from sacrebleu.metrics import CHRF
torch.set_num_threads(4)
tok=AutoTokenizer.from_pretrained("encoder")
net=AutoModel.from_pretrained("encoder").eval()
def encode(lines):
    vectors=[]
    with torch.inference_mode():
        for i in range(0,len(lines),16):
            x=tok(lines[i:i+16],padding=True,truncation=True,max_length=128,return_tensors="pt")
            w=x["attention_mask"].unsqueeze(-1)
            v=(net(**x).last_hidden_state*w).sum(1)/w.sum(1)
            vectors.append(torch.nn.functional.normalize(v))
    return torch.cat(vectors)
data=pq.read_table("test.parquet")["translation"].to_pylist()
records=[json.loads(line) for line in open("observations.jsonl")]
metric=CHRF(word_order=2)
for name in "BIEC":
    rows=[r for r in records if r[0]==name]
    if not rows: continue
    refs=[data[r[1]]["vi"] for r in rows]
    hyp=[r[-1] for r in rows]
    good=torch.tensor([bool(r[3]) for r in rows])
    print(name,len(rows),sum(r[2] for r in rows),sum(r[3] for r in rows),
          round(metric.corpus_score(hyp,[refs]).score,2))
    if good.any():
        v=encode(hyp)
        u=encode(refs)
        print("paired vs shifted",round((v*u).sum(1)[good].mean().item(),3),
              round((v*u.roll(1,0)).sum(1)[good].mean().item(),3))
        print("avg all missing=0",round(((v*u).sum(1)*good).mean().item(),3))
shared = set.intersection(*[{r[1] for r in records if r[0]==k and r[3]} for k in "EC"])
for k in "EC":
    pairs=[(r[-1],data[r[1]]["vi"]) for r in records if r[0]==k and r[1] in shared]
    h,t=map(list,zip(*pairs))
    print(k,len(h),round(metric.corpus_score(h,[t]).score,2),
          round((encode(h)*encode(t)).sum(1).mean().item(),3))
```

</details>

## 2. Đo thời gian phản hồi của AI Service

Dữ liệu từng lượt cho 8.640 yêu cầu đo được đóng gói tại [nlp-load-trials.json](evidence/nlp-load-trials.json).

**Phạm vi.** Chạy FastAPI của dự án bằng một tiến trình Uvicorn trên loopback với khóa nội bộ tạm. Gửi `POST /v1/nlp/analyze` ở chế độ local, mỗi yêu cầu chứa mười câu *We called off the meeting.* Kiểm tra HTTP thành công, metadata `lightweight-nlp` và đúng 60 token đầu ra. Đây là [bộ tách từ và nhận diện thực thể theo quy tắc](../../apps/ai-service/app/runtime/nlp.py). Không dùng mock, không đo suy luận LLM, Azure, Core hay PostgreSQL.

Máy đo Intel Core i7-11800H, Python 3.12.16, Uvicorn 0.52.4, HTTPX 0.28.1. Một client dùng lại kết nối. Mỗi tác vụ gửi tuần tự và chờ phản hồi trước khi gửi tiếp. Với mỗi mức đồng thời, làm nóng bốn yêu cầu mỗi tác vụ, sau đó đo ba lượt, mỗi lượt 480 yêu cầu. Client và server chạy cùng vòng lặp sự kiện. Máy phát triển còn có tác vụ khác trong lúc đo.

### Vì sao đo lần thứ hai?

Lần đầu dùng socket do đoạn mã đo tạo sẵn. Ở mức một tác vụ, thời gian trung vị gần 43 ms ngay cả với dữ liệu ngắn. Lần thứ hai bật `TCP_NODELAY` trên socket lắng nghe trước khi bind để kiểm tra độ nhạy với thiết lập vận chuyển. Hai lượt dùng cùng hàm xử lý và payload. Không thay đổi máy chủ triển khai.

| Socket trong phép đo | Đồng thời | Yêu cầu/giây | p50 (ms) | p95 (ms) |
|---|---:|---:|---:|---:|
| Không đặt thêm cờ | 1 | 23,4 | 42,82 | 43,88 |
| Không đặt thêm cờ | 4 | 92,2 | 42,77 | 45,82 |
| Không đặt thêm cờ | 16 | 347,8 | 43,99 | 49,82 |
| Bật TCP_NODELAY | 1 | 654,2 | 1,43 | 1,64 |
| Bật TCP_NODELAY | 4 | 631,6 | 5,92 | 7,14 |
| Bật TCP_NODELAY | 16 | 611,8 | 24,06 | 38,30 |

Mỗi cột báo trung vị của ba giá trị theo lượt. p95 lấy phần tử thứ 456 sau khi sắp 480 thời gian tăng dần. **Cả 8.640 yêu cầu đo đều qua ba kiểm tra**, không tính phần làm nóng. Độ trễ HTTP đo đến khi nhận phản hồi, còn thông lượng tính cả lúc tạo yêu cầu và kiểm tra kết quả.

Với cờ bật, tăng từ 4 lên 16 tác vụ không tăng thông lượng và p95 tăng từ 7,14 lên 38,30 ms. Kết quả cũng nhạy với socket của chính chương trình đo. Hai cấu hình chạy nối tiếp trên máy dùng chung nên chưa cô lập được toàn bộ nguyên nhân. Không dùng bảng này làm cam kết hiệu năng production. Cần tách máy tạo tải, thử đường đi qua Core và đo dài hạn trước khi xác lập ngưỡng vận hành.

<details>
<summary>Mã đo cục bộ cho hai cấu hình</summary>

Chạy bằng môi trường Python của `apps/ai-service` từ thư mục đó, ví dụ qua stdin. Để chạy cấu hình thứ hai, thêm `sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)` ngay trước `sock.bind`. Mã dùng cổng trống do hệ điều hành cấp, chỉ lắng nghe trên máy cục bộ và dừng server sau phép đo.

```python
import asyncio, httpx, os, secrets, socket, statistics, time, uvicorn
key = secrets.token_hex(24)
os.environ.update(AI_SERVICE_INTERNAL_TOKEN=key, AI_RUNTIME_MODE="local")
from app.main import app

async def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False))
        task = asyncio.create_task(server.serve(sockets=[sock]))
        while not server.started:
            if task.done():
                await task
                raise RuntimeError("startup")
            await asyncio.sleep(.01)
        try:
            async with httpx.AsyncClient(base_url="http://127.0.0.1:%d" % sock.getsockname()[1],
                    headers={"X-Lyreo-Internal-Token":key},trust_env=False,timeout=10) as client:
                async def loop(n):
                    times = []
                    for _ in range(n):
                        body = dict(invocation_id=secrets.token_hex(12),provider="LOCAL_NLP",
                                    model="lightweight",input={"sentences":["We called off the meeting."]*10})
                        start = time.perf_counter()
                        r = await client.post("/v1/nlp/analyze",json=body)
                        times.append(1000*(time.perf_counter()-start))
                        r.raise_for_status()
                        data = r.json()
                        assert data["metadata"]["runtime"] == "lightweight-nlp"
                        assert len(data["output"]["tokens"]) == 60
                    return times
                for c in (1, 4, 16):
                    await asyncio.gather(*(loop(4) for _ in range(c)))
                    for trial in range(3):
                        start = time.perf_counter()
                        groups = await asyncio.gather(*(loop(480//c) for _ in range(c)))
                        elapsed = time.perf_counter()-start
                        times = sorted(sum(groups, []))
                        print(c,trial+1,len(times),round(480/elapsed,1),
                              round(statistics.median(times),2),round(times[455],2))
        finally:
            server.should_exit = True
            await task
asyncio.run(main())
```

</details>

## 3. Độ bền nhận dạng tiếng nói dưới nhiễu nền và tốc độ nói (192 lượt)

Mở rộng phép thử [48 mẫu sạch](ai-usage-log.md#nhận-dạng-tiếng-nói-trên-48-mẫu-tổng-hợp), nhóm đánh giá trực tiếp `faster-whisper-small.en` (CPU `int8`) trên **192 lượt tổng hợp** (`2 giọng en-us/en-gb × 2 tốc độ 150/210 wpm × 4 điều kiện âm thanh × 12 câu`). Nhiễu trắng được trộn tất định bằng `ffmpeg` (`anoisesrc`, seed 42) theo mức SNR hiệu chỉnh RMS trên WAV 16 kHz mono. Toàn bộ 192 dòng thô nằm tại [asr-noise-robustness.jsonl](evidence/asr-noise-robustness.jsonl) và [asr-noise-summary.json](evidence/asr-noise-summary.json).

| Điều kiện thu (48 lượt / mức) | Sửa từ thô (244 từ) | WER thô | WER sau chuẩn hóa số | Số câu khớp đúng (`48` tối đa) | Điểm yếu nhất theo giọng × tốc độ |
|---|---:|---:|---:|---:|---|
| Sạch (`clean`) | 12 | 4,92% | **2,87%** | 42/48 | `en-gb 210`: 4,92% |
| Nhiễu trắng SNR 20 dB | 31 | 12,70% | **10,25%** | 32/48 | `en-gb 210`: 16,39% |
| Nhiễu trắng SNR 10 dB | 85 | 34,84% | **34,43%** | 19/48 | `en-gb 210`: 40,98% |
| Nhiễu trắng SNR 5 dB | 139 | 56,97% | **56,97%** | 14/48 | `en-gb 210`: **70,49%** |

**Kết luận thiết kế.** Ở môi trường ồn (SNR ≤ 10 dB) kết hợp tốc độ nói nhanh và giọng Anh–Anh, WER tăng gấp hơn 10 lần (từ 2,87% lên 34,43–70,49%). Kết quả này giải thích vì sao Lyreo **không tự phát hành bản lời ASR** mà bắt buộc có bước duyệt thủ công trước khi mở luyện Dictation/Shadowing, đồng thời trả thông báo không trừ lượt (*"Lượt chấm chưa bị trừ"*) khi đầu vào không nhận ra giọng nói.

## 4. Kiểm thử E2E xuyên stack thật (`fullstack-e2e-smoke.json`)

Để bổ sung cho các bộ kiểm thử dùng mock API/Testcontainers, [smoke_fullstack_e2e.py](../../tools/research/smoke_fullstack_e2e.py) chạy trực tiếp trên stack local sống gồm **Core Service (`:8080`) + PostgreSQL 18 + Keycloak 26 (`:8081`) + FastAPI AI Service (`:8000`, chế độ `runtime_mode=mock`)** tại commit `8bd4f23`. Báo cáo không chứa token nằm tại [fullstack-e2e-smoke.json](evidence/fullstack-e2e-smoke.json):

| Bước | Hành vi kiểm chứng trực tiếp qua HTTP thật | Kết quả quan sát |
|---|---|---|
| 0–1. Auth Core ↔ Keycloak | `POST /api/v1/auth/login` (learner 1) & `/register` (learner 2) | `200 OK` (49,2 ms), `201 Created` (104,8 ms) |
| 2. Catalog & Audio Range | `GET /api/v1/lessons/{id}/audio` với header `Range: bytes=0-1023` | `206 Partial Content`, `bytes 0-1023/926478` |
| 3. Dictation Matcher | Gửi thiếu từ, gửi thừa 1 từ cuối, gửi câu đúng tới `check-progress` | Thiếu → gợi ý (`matched=false`); thừa → `firstWrongWordIndex=6`; đúng → `matched=true` |
| 4. Shadowing Idempotency & Privacy | Gửi 2 lần cùng `Idempotency-Key`; tài khoản 2 đọc `attemptId` của tài khoản 1 | Cả 2 trả `202` cùng `attemptId`, job `SUCCEEDED`, không lộ `providerRaw`, tài khoản 2 nhận `404` |
| 5. Lexicon → Vocabulary | Tra `"meeting"` (`GET /api/v1/lexicon/search`), lưu đúng `lexiconSenseId`, kiểm tra lại status | `200 OK`, `saved_verified=true` |

Phạm vi lưu ý: phép smoke này xác nhận luồng HTTP, PostgreSQL ACID, lease/worker và ranh giới bảo mật trên stack thật; bước thực thi FastAPI trong lần chạy dùng `runtime_mode=mock` nên không dùng để suy ra độ chính xác chấm phát âm của Azure Speech.

---

> [!NOTE]
> **Tổng hợp Phạm vi hiệu lực (Threats to Validity):** (1) Thử nghiệm dịch câu đo trên mô hình nhỏ cục bộ `Qwen2.5-0.5B-Instruct` nhằm tách tác động của cấu trúc prompt, không đại diện cho chất lượng ngữ nghĩa của Gemini/Groq trên luồng production; (2) Thử nghiệm ASR dùng âm tổng hợp `eSpeak NG` + nhiễu trắng chuẩn hóa thay cho giọng người nói tự nhiên trong lớp học; (3) Kết quả đo tải HTTP NLP (`POST /v1/nlp/analyze`, gói dữ liệu thô [nlp-load-trials.json](evidence/nlp-load-trials.json)) chạy trên loopback máy phát triển, không thay thế kiểm thử tải đầu-cuối qua Core/PostgreSQL.

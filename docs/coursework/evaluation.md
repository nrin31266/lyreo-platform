# Lyreo · Đối chứng dịch câu và đo tải cục bộ

[Báo cáo CS2028](final-report.md) · [Nhật ký và prompt gốc](ai-usage-log.md) · Ngày đo 13/12/2026

Hai phép đo trả lời hai câu hỏi riêng. Thêm ví dụ vào prompt giúp mô hình tuân thủ cấu trúc hay còn cải thiện nội dung dịch? Khi nhiều yêu cầu cùng gửi vào một tác vụ của AI Service, thời gian phản hồi thay đổi ra sao? Cả hai dùng mã ứng dụng tại [17c157f](https://github.com/nrin31266/lyreo-platform/tree/17c157f), không đổi cấu hình triển khai.

## 1. Đối chứng trên 100 cặp câu Anh–Việt

Trong [lần thử tám câu](ai-usage-log.md#đối-chứng-prompt-dịch-câu), phương án C thay đổi đồng thời chỉ dẫn và ví dụ. Vì vậy, dù kết quả về cấu trúc tốt hơn, chưa thể biết thành phần nào có tác dụng. Lần này nhóm giữ nguyên mô hình, phân tách hai yếu tố và thay tập đánh giá.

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

**So từng hàng thay vì chỉ so tổng.** E và C cùng đạt ở 60 câu, cùng không đạt ở 20 câu. Thêm chỉ dẫn vào E giúp 14 câu chuyển sang đạt nhưng làm 6 câu chuyển sang không đạt. Chỉ dẫn riêng cho nhiều JSON hợp lệ nhất (84), song không có phản hồi nào của I đáp ứng đủ định dạng.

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

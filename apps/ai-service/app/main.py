import logging
import os
os.environ.setdefault('OMP_NUM_THREADS', '2')
os.environ.setdefault('MKL_NUM_THREADS', '2')
os.environ.setdefault('PYTORCH_CUDA_ALLOC_CONF', 'expandable_segments:True')

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

from .config import settings
from .providers.azure_speech import Assessment, AssessmentError, AzureSpeech, MAX_WAV_BYTES
from .providers.errors import provider_error_message
from .providers.gemini import GeminiProvider
from .providers.groq import GroqProvider
from .providers.openai_compatible import OpenAICompatibleProvider
from .runtime.kokoro import KokoroRuntime
from .runtime.mock import MockRuntime
from .runtime.nlp import LightweightNlpRuntime
from .runtime.ipa import IpaRuntime
from .runtime.whisperx import WhisperXRuntime
from .schemas import ExecuteRequest, ExecuteResponse, HealthResponse
from .security import verify_internal_token

# HTTPX request summaries include the full signed media URL.
logging.getLogger('httpx').setLevel(logging.WARNING)

cfg = settings()
mock = MockRuntime()
whisperx = WhisperXRuntime(cfg)
kokoro = KokoroRuntime(cfg)
nlp_runtime = LightweightNlpRuntime()
groq = GroqProvider(cfg.groq_base_url)
gemini = GeminiProvider(cfg.gemini_base_url)
azure_speech = AzureSpeech(cfg.azure_speech_region, cfg.azure_speech_endpoint)

app = FastAPI(
    title='Lyreo AI Service',
    version='0.1.0',
    description=(
        'Thin AI capability runtime. Business orchestration and product prompts '
        'live in Java Core Service.'
    ),
)


@app.middleware('http')
async def reject_oversized_declared_requests(request: Request, call_next):
    """Cheap safety guard before FastAPI parses a large JSON body.

    Core normally passes media by short-lived object URL rather than base64. The edge/reverse
    proxy should still enforce its own body limit; this guard catches accidental oversized
    requests when the AI service is reached directly on a private network.
    """
    raw_length = request.headers.get('content-length')
    if raw_length:
        try:
            if int(raw_length) > cfg.max_request_bytes:
                return JSONResponse(status_code=413, content={'detail': 'request body too large'})
        except ValueError:
            return JSONResponse(status_code=400, content={'detail': 'invalid content-length'})
    return await call_next(request)


@app.exception_handler(ValueError)
async def value_error_handler(_: Request, error: ValueError):
    return JSONResponse(status_code=400, content={'detail': str(error)})


@app.exception_handler(httpx.HTTPStatusError)
async def provider_http_error_handler(request: Request, error: httpx.HTTPStatusError):
    # Do not proxy full provider bodies/headers: they can contain sensitive operational detail.
    content = {
        'detail': 'upstream AI provider request failed',
        'provider_status': error.response.status_code,
    }
    message = provider_error_message(error, request)
    if message:
        content['provider_message'] = message
    return JSONResponse(
        status_code=error.response.status_code
        if error.response.status_code in {400, 401, 403, 404, 413, 422, 429} else 502,
        headers={'Retry-After': error.response.headers['Retry-After']}
        if error.response.status_code == 429 and 'Retry-After' in error.response.headers else None,
        content=content,
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, error: Exception):
    import traceback
    logging.error("Unhandled exception in AI service: %s\n%s", error, traceback.format_exc())
    return JSONResponse(
        status_code=500,
        content={'detail': 'Internal server error'},
    )


@app.get('/health', response_model=HealthResponse)
async def health():
    return HealthResponse(status='ok', runtime_mode=cfg.ai_runtime_mode)


def is_mock() -> bool:
    return cfg.ai_runtime_mode.lower() == 'mock'


def _should_mock(provider: str, credential: str | None, *local_providers: str) -> bool:
    if not is_mock():
        return False
    has_live_credential = bool(credential and credential.strip())
    return provider.upper() in local_providers or not has_live_credential


def _require_provider_credential(value: str | None) -> str:
    # 401 is intentionally route-fallback-safe in the Java adapter. A missing provider secret is
    # deployment/runtime configuration failure, not an invalid learner lesson payload.
    if value is None or not value.strip():
        raise HTTPException(status_code=401, detail='provider credential is not configured')
    return value


@app.post('/v1/stt', response_model=ExecuteResponse, dependencies=[Depends(verify_internal_token)])
async def stt(
    req: ExecuteRequest,
    x_lyreo_provider_credential: str | None = Header(default=None),
):
    provider = req.provider.upper()
    if _should_mock(provider, x_lyreo_provider_credential, 'LOCAL_WHISPERX'):
        return await mock.stt(req)
    if provider == 'LOCAL_WHISPERX':
        return await whisperx.stt(req)
    if provider == 'GROQ':
        return await groq.transcribe(req, _require_provider_credential(x_lyreo_provider_credential))
    raise HTTPException(501, f'STT provider {req.provider} is not implemented')


@app.post('/v1/align', response_model=ExecuteResponse, dependencies=[Depends(verify_internal_token)])
async def align(req: ExecuteRequest):
    if is_mock():
        return await mock.align(req)
    provider = req.provider.upper()
    if provider == 'LOCAL_WHISPERX':
        return await whisperx.align(req)
    raise HTTPException(501, f'Alignment provider {req.provider} is not implemented')


@app.post('/v1/tts', response_model=ExecuteResponse, dependencies=[Depends(verify_internal_token)])
async def tts(
    req: ExecuteRequest,
    x_lyreo_provider_credential: str | None = Header(default=None),
):
    provider = req.provider.upper()
    if _should_mock(provider, x_lyreo_provider_credential, 'LOCAL_KOKORO', 'KOKORO'):
        return await mock.tts(req)
    if provider in {'LOCAL_KOKORO', 'KOKORO'}:
        return await kokoro.tts(req)
    if provider == 'GEMINI':
        return await gemini.tts(req, _require_provider_credential(x_lyreo_provider_credential))
    if provider == 'GROQ':
        return await groq.tts(req, _require_provider_credential(x_lyreo_provider_credential))
    raise HTTPException(501, f'TTS provider {req.provider} is not implemented')


@app.get('/v1/tts/voices', dependencies=[Depends(verify_internal_token)])
async def tts_voices():
    """Voice discovery for the local TTS runtime.

    Static metadata only — no model load. Preview callers can discover available
    voices without hard-coding Kokoro metadata.
    """
    return {'voices': kokoro.voices(), 'default_voice': cfg.kokoro_default_voice}


@app.post('/v1/nlp/analyze', response_model=ExecuteResponse, dependencies=[Depends(verify_internal_token)])
async def nlp(req: ExecuteRequest):
    if req.options.get("operation") == "sentence_ipa_v1":
        return await IpaRuntime().analyze(req)
    if is_mock():
        return await mock.nlp(req)
    return await nlp_runtime.analyze(req)


@app.post(
    '/v1/multimodal/judge',
    response_model=ExecuteResponse,
    dependencies=[Depends(verify_internal_token)],
)
async def judge(
    req: ExecuteRequest,
    x_lyreo_provider_credential: str | None = Header(default=None),
):
    if _should_mock(req.provider, x_lyreo_provider_credential):
        return await mock.judge(req)
    if req.provider.upper() == 'GEMINI':
        return await gemini.judge(req, _require_provider_credential(x_lyreo_provider_credential))
    raise HTTPException(501, f'Pronunciation judge provider {req.provider} is not implemented')


@app.post(
    '/v1/speech/pronunciation-assessment',
    response_model=Assessment,
    dependencies=[Depends(verify_internal_token)],
)
async def pronunciation_assessment(
    referenceText: str = Form(max_length=6_000),
    audio: UploadFile = File(),
    x_lyreo_provider_credential: str | None = Header(default=None),
):
    credential = _require_provider_credential(x_lyreo_provider_credential)
    if cfg.azure_speech_language != 'en-US' or cfg.azure_speech_enable_prosody:
        raise HTTPException(422, 'AZURE_SPEECH_NOT_CONFIGURED')
    content = await audio.read(MAX_WAV_BYTES + 1)
    if len(content) > MAX_WAV_BYTES:
        raise HTTPException(413, 'ASSESSMENT_AUDIO_TOO_LARGE')
    try:
        return await azure_speech.assess(content, referenceText, credential)
    except AssessmentError as error:
        headers = {'Retry-After': '10'} if error.status == 429 else None
        raise HTTPException(error.status, error.code, headers=headers) from None


@app.post('/v1/llm/generate', response_model=ExecuteResponse, dependencies=[Depends(verify_internal_token)])
async def llm(
    req: ExecuteRequest,
    x_lyreo_provider_credential: str | None = Header(default=None),
):
    provider = req.provider.upper()
    if _should_mock(provider, x_lyreo_provider_credential, 'DEV_MOCK'):
        return await mock.llm(req, x_lyreo_provider_credential)

    credential = _require_provider_credential(x_lyreo_provider_credential)
    if provider in {'GROQ', 'TUTOR_GROQ'}:
        return await OpenAICompatibleProvider(cfg.groq_base_url).complete(req, credential)
    if provider in {'DEEPSEEK', 'TUTOR_DEEPSEEK'}:
        return await OpenAICompatibleProvider(cfg.deepseek_base_url).complete(req, credential)
    if provider in {'GEMINI', 'TUTOR_GEMINI'}:
        return await gemini.complete(req, credential)
    raise HTTPException(
        501,
        f'LLM provider {req.provider} is not implemented. '
        'Add a capability adapter, not business orchestration.',
    )

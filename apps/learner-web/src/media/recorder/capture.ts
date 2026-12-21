import { claimAudio } from '@/media/focus';

// Keep the list in sync with AssessmentAudio's container and codec whitelists.
const formats = [
  ['audio/webm;codecs=opus', 'webm'],
  ['audio/ogg;codecs=opus', 'ogg'],
  ['audio/mp4;codecs=mp4a.40.2', 'm4a'],
  ['audio/mp4', 'm4a'],
] as const;

export function supportIssue() {
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined'
    || !formats.some(([type]) => MediaRecorder.isTypeSupported?.(type))) return 'unsupported';
}

export type Failure = 'denied' | 'missing' | 'busy' | 'failed' | 'empty' | 'tooLarge'
  | 'interrupted' | 'disconnected' | 'unsupported';
type Capture = {
  device: string;
  maxSeconds: number;
  maxBytes: number;
  signal: AbortSignal;
  started: (stop: () => void) => void;
  level: (value: number | null, seconds: number) => void;
  ready: (file: File) => void;
  fail: (failure: Failure) => void;
};

function analyse(stream: MediaStream, signal: AbortSignal) {
  try {
    const context = new AudioContext();
    signal.addEventListener('abort', () => { void context.close().catch(() => {}); }, { once: true });
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    void context.resume().catch(() => {});
    return () => {
      if (context.state !== 'running') return null;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    };
  } catch {
    return () => null;
  }
}

function createRecorder(stream: MediaStream) {
  for (const [mimeType, extension] of formats) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      return { recorder: new MediaRecorder(stream, { mimeType }), extension, mimeType };
    } catch { /* A device may reject a format advertised by the browser. */ }
  }
}

export async function capture(options: Capture) {
  const { signal, maxBytes, maxSeconds, device } = options;
  function fail(error: Failure) {
    if (!signal.aborted) options.fail(error);
  }
  const release = claimAudio(() => fail('interrupted'));
  signal.addEventListener('abort', release, { once: true });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: device ? { deviceId: { exact: device } } : true,
    });
    const stopTracks = () => {
      signal.removeEventListener('abort', stopTracks);
      stream.getTracks().forEach(track => track.stop());
    };
    // getUserMedia's prompt may resolve long after navigation or cancellation.
    if (signal.aborted) return stopTracks();
    signal.addEventListener('abort', stopTracks, { once: true });
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') return fail('missing');
    track.addEventListener('ended', () => fail('disconnected'), { signal });
    const input = track.getSettings().deviceId;
    if (input && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        void navigator.mediaDevices.enumerateDevices().then(devices => {
          if (!devices.some(item => item.kind === 'audioinput' && item.deviceId === input)) fail('disconnected');
        }).catch(() => {});
      }, { signal });
    }
    const config = createRecorder(stream);
    if (!config) return fail('unsupported');
    const { recorder, extension, mimeType } = config;
    const chunks: Blob[] = [];
    let size = 0;
    let stopped = false;
    recorder.addEventListener('dataavailable', event => {
      if (!event.data.size) return;
      size += event.data.size;
      if (size > maxBytes) return fail('tooLarge');
      chunks.push(event.data);
    }, { signal });
    recorder.addEventListener('error', () => fail('failed'), { signal });
    recorder.addEventListener('stop', () => {
      if (document.hidden) return fail('interrupted');
      if (!stopped) return fail('disconnected');
      if (!size) return fail('empty');
      const type = recorder.mimeType || mimeType;
      options.ready(new File(chunks, `recording.${extension}`, { type }));
    }, { signal });
    recorder.start(250);
    const read = analyse(stream, signal);
    const start = performance.now();
    const meter = window.setInterval(() => {
      options.level(read(), Math.floor((performance.now() - start) / 1000));
    }, 100);
    function stop() {
      if (signal.aborted || stopped) return;
      stopped = true;
      if (recorder.state !== 'inactive') recorder.stop();
      stopTracks();
      window.clearInterval(meter);
    }
    const timer = window.setTimeout(stop, maxSeconds * 1000);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      window.clearInterval(meter);
      if (recorder.state !== 'inactive') recorder.stop();
    }, { once: true });
    options.started(stop);
  } catch (error) {
    switch (error && typeof error === 'object' && 'name' in error ? error.name : '') {
      case 'NotAllowedError': case 'SecurityError': fail('denied'); break;
      case 'NotFoundError': case 'OverconstrainedError': fail('missing'); break;
      case 'NotReadableError': fail('busy'); break;
      default: fail('failed');
    }
  }
}

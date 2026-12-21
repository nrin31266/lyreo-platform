import { HttpError } from './errors';

export type ServerEvent = { event: string; data: string; id: string };

export async function* readEvents(response: Response, signal: AbortSignal): AsyncGenerator<ServerEvent> {
  if (!response.body || response.headers.get('content-type')?.split(';')[0].trim() !== 'text/event-stream') {
    throw new HttpError(response.status, 'INVALID_STREAM');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let event = '';
  let id = '';
  let size = 0;
  const data: string[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      buffer += value;
      // A CR at a chunk boundary may be the first half of CRLF.
      const lines = buffer.split(/\r\n|\r(?!\n|$)|\n/);
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line) {
          if (data.length) yield { event: event || 'message', data: data.join('\n'), id };
          event = '';
          data.length = 0;
          size = 0;
          continue;
        }
        if (line.startsWith(':')) continue;
        size += line.length;
        if (size > 1_048_576) throw new HttpError(200, 'INVALID_STREAM');
        const separator = line.indexOf(':');
        const field = separator < 0 ? line : line.slice(0, separator);
        const text = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /, '');
        if (field === 'data') data.push(text);
        if (field === 'event') event = text;
        if (field === 'id' && !text.includes('\0')) id = text;
      }
      if (buffer.length > 1_048_576) throw new HttpError(200, 'INVALID_STREAM');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

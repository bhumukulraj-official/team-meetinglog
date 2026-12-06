import { GlobalWindow } from 'happy-dom';

export const E2E_APP_ORIGIN = 'https://meetinglog.example.test';
export const e2eDomWindow = new GlobalWindow({ url: E2E_APP_ORIGIN });

const PRESERVED_NODE_GLOBALS = new Set([
  'Request',
  'Response',
  'Headers',
  'fetch',
  'FormData',
  'Blob',
  'File',
  'URL',
  'URLSearchParams',
  'AbortController',
  'AbortSignal',
  'TextEncoder',
  'TextDecoder',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'crypto',
  'performance',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'structuredClone',
  'process',
  'Buffer',
  'console',
]);

const g = globalThis as Record<string, unknown>;
g.window = e2eDomWindow;
g.document = e2eDomWindow.document;

for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(e2eDomWindow))) {
  if (!PRESERVED_NODE_GLOBALS.has(key) && !(key in g)) {
    const val = (e2eDomWindow as unknown as Record<string, unknown>)[key];
    if (val !== undefined) {
      g[key] = val;
    }
  }
}
for (const key of Object.getOwnPropertyNames(e2eDomWindow)) {
  if (!PRESERVED_NODE_GLOBALS.has(key) && !(key in g)) {
    const val = (e2eDomWindow as unknown as Record<string, unknown>)[key];
    if (val !== undefined) {
      g[key] = val;
    }
  }
}

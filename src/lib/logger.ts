import { getClock } from './clock';
import { getEnv } from './env';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED_KEYS = new Set([
  'notes',
  'tasknotes',
  'callnotes',
  'contactlabel',
  'contact_label',
  'participants',
  'outcome',
  'title',
  'tasktitle',
  'password',
  'passwordhash',
  'password_hash',
  'token',
  'rawtoken',
  'tokenhash',
  'token_hash',
  'csrftoken',
  'csrf_token',
  'cookie',
  'set-cookie',
  'authorization',
  'sessionsecret',
  'session_secret',
  'csv',
  'csvbody',
  'csvcontent',
  'filecontent',
]);

export function redactSensitiveValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactSensitiveValue(entry, seen));
  }
  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  const out: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
    const normalized = key.toLowerCase();
    if (REDACTED_KEYS.has(normalized)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveValue(entryValue, seen);
    }
  }
  return out;
}

export type LogSink = (jsonLine: string) => void;

const stdoutSink: LogSink = (jsonLine) => {
  process.stdout.write(`${jsonLine}\n`);
};

let activeLogSink: LogSink = stdoutSink;

export function setLogSinkForTests(sink: LogSink | null): void {
  activeLogSink = sink ?? stdoutSink;
}

export function logEvent(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {},
): void {
  let configuredLevel: LogLevel = 'info';
  try {
    configuredLevel = getEnv().LOG_LEVEL;
  } catch {
    configuredLevel = 'info';
  }

  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[configuredLevel] && activeLogSink === stdoutSink) {
    return;
  }

  const sanitizedFields = redactSensitiveValue(fields) as Record<string, unknown>;
  const record = {
    timestamp: getClock().now().toISOString(),
    level,
    event,
    ...sanitizedFields,
  };
  activeLogSink(JSON.stringify(record));
}

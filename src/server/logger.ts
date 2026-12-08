export type LogSeverity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR';

const REDACTED_KEYS = new Set([
  'apikey', 'api_key', 'authorization', 'cookie', 'password', 'secret', 'token', 'uri', 'mongodb_uri',
]);

function sanitize(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) clean[key] = '[REDACTED]';
    else if (value instanceof Error) clean[key] = value.message;
    else clean[key] = value;
  }
  return clean;
}

/** Writes structured JSON logs with Cloud Logging `severity` and automatic secret redaction. */
export function log(severity: LogSeverity, message: string, meta?: Record<string, unknown>): void {
  const entry = {
    severity,
    message,
    timestamp: new Date().toISOString(),
    ...(meta ? sanitize(meta) : {}),
  };
  const line = `${JSON.stringify(entry)}\n`;
  if (severity === 'ERROR' || severity === 'WARNING') process.stderr.write(line);
  else process.stdout.write(line);
}


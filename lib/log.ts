// Structured server logger. Never pass user content: only event names and metadata.
type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

// An error's message can quote data (a pg error may carry a row's values), so only its name and code
// go to the log. The routes throw errors whose message is a short code when the reason matters.
function serialize(value: unknown): unknown {
  if (value instanceof Error) {
    const code = (value as { code?: unknown }).code;
    return { name: value.name, code: typeof code === "string" ? code : value.message.slice(0, 64) };
  }
  return value;
}

function write(level: Level, event: string, fields: Fields = {}): void {
  const entry: Fields = { level, event, time: new Date().toISOString() };
  for (const [key, value] of Object.entries(fields)) entry[key] = serialize(value);
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};

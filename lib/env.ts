// Reads a server-side variable that must be set. Throws with the variable's name only (never its value).
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

// A positive whole number from the environment (caps, limits), or the fallback when it's unset or not one.
export function intEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

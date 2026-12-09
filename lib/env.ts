// Reads a server-side variable that must be set. Throws with the variable's name only (never its value).
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

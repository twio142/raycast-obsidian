import { execFile } from "child_process";
import fs from "fs";
import { prefs } from "./prefs";
import { samePath, Vault } from "./vaults";

export type Unavailable = "not-installed" | "disabled" | "not-running" | "vault-closed";

export type CliResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "unavailable"; reason: Unavailable }
  | { kind: "error"; message: string };

const TIMEOUT_MS = 10_000;
const MAC_BUNDLED = "/Applications/Obsidian.app/Contents/MacOS/obsidian-cli";
const DISABLED = "Command line interface is not enabled";

/** The "Obsidian CLI path" setting, else the CLI bundled with Obsidian on macOS, else `obsidian` from PATH. */
export function resolveCli(): string {
  const fromPrefs = prefs().cliPath?.trim();
  if (fromPrefs) return fromPrefs;
  if (process.platform === "darwin" && fs.existsSync(MAC_BUNDLED)) return MAC_BUNDLED;
  return "obsidian";
}

interface RunOptions {
  /** Outputs that mean "nothing found" for this command, e.g. `No backlinks found.` They become ok with "". */
  empty?: string[];
}

/**
 * Runs the CLI against the active vault. Never passes `vault=` and never sets a cwd: both open a closed vault.
 */
export function cli(args: string[], options: RunOptions = {}): Promise<CliResult<string>> {
  return new Promise((resolve) => {
    execFile(resolveCli(), args, { timeout: TIMEOUT_MS, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve(classify(error, String(stdout ?? ""), String(stderr ?? ""), options));
    });
  });
}

function classify(
  error: (Error & { code?: unknown; killed?: boolean }) | null,
  stdout: string,
  stderr: string,
  options: RunOptions,
): CliResult<string> {
  if (error?.code === "ENOENT") return { kind: "unavailable", reason: "not-installed" };
  const out = stdout.trim();
  const all = `${out}\n${stderr}`;
  if (all.includes(DISABLED)) return { kind: "unavailable", reason: "disabled" };
  if (error) {
    if (all.includes("unable to find Obsidian")) return { kind: "unavailable", reason: "not-running" };
    if (error.killed) return { kind: "error", message: "The Obsidian CLI timed out." };
    return { kind: "error", message: stderr.trim() || out || error.message };
  }
  if (out === "Vault not found.") return { kind: "unavailable", reason: "vault-closed" };
  // Only `exit`, `quit` and `vault` exist while no vault is open.
  if (/^Error: Command "[^"]*" not found/.test(out)) return { kind: "unavailable", reason: "vault-closed" };
  if (out.startsWith("Error: ")) return { kind: "error", message: out.slice("Error: ".length) };
  if (options.empty?.includes(out)) return { kind: "ok", value: "" };
  return { kind: "ok", value: stdout };
}

export function parseJson<T>(result: CliResult<string>, empty: T): CliResult<T> {
  if (result.kind !== "ok") return result;
  if (!result.value.trim()) return { kind: "ok", value: empty };
  try {
    return { kind: "ok", value: JSON.parse(result.value) as T };
  } catch {
    return { kind: "error", message: `Unexpected output from the Obsidian CLI: ${result.value.trim().slice(0, 200)}` };
  }
}

/**
 * Runs `expr` inside Obsidian and returns its value, but only if the active vault is `vault`.
 * Prints with console.log (a top-level `return` is a syntax error).
 */
export async function evalIn<T>(vault: Vault, expr: string): Promise<CliResult<T>> {
  const code = `console.log(JSON.stringify({ base: app.vault.adapter.basePath, value: (${expr}) }))`;
  const result = parseJson<{ base?: string; value: T } | null>(await cli(["eval", `code=${code}`]), null);
  if (result.kind !== "ok") return result;
  if (!result.value || typeof result.value.base !== "string") {
    return { kind: "error", message: "Unexpected output from the Obsidian CLI." };
  }
  if (!samePath(result.value.base, vault.path)) return { kind: "unavailable", reason: "vault-closed" };
  return { kind: "ok", value: result.value.value };
}

/** Path of the active vault (the only vault the CLI answers for). */
export async function activeVaultPath(): Promise<CliResult<string>> {
  const raw = await cli(["eval", "code=console.log(JSON.stringify(app.vault.adapter.basePath))"]);
  const result = parseJson<string | null>(raw, null);
  if (result.kind !== "ok") return result;
  if (typeof result.value !== "string") return { kind: "error", message: "Unexpected output from the Obsidian CLI." };
  return { kind: "ok", value: result.value };
}

/** Runs a CLI command after checking that `vault` is the active vault. */
export async function cliIn(vault: Vault, args: string[], options?: RunOptions): Promise<CliResult<string>> {
  const active = await activeVaultPath();
  if (active.kind !== "ok") return active;
  if (!samePath(active.value, vault.path)) return { kind: "unavailable", reason: "vault-closed" };
  return cli(args, options);
}

export function isStopping(result: CliResult<unknown>): boolean {
  return result.kind === "unavailable" && (result.reason === "not-installed" || result.reason === "disabled");
}

/** A user-facing title and hint for a failed result. */
export function describe(result: CliResult<unknown>): { title: string; hint: string } {
  if (result.kind === "error") return { title: "Obsidian CLI error", hint: result.message };
  if (result.kind === "ok") return { title: "", hint: "" };
  switch (result.reason) {
    case "not-installed":
      return {
        title: "Obsidian CLI not found",
        hint: "Install Obsidian 1.12.7 or later, enable its CLI, then restart Raycast.",
      };
    case "disabled":
      return {
        title: "Obsidian CLI is turned off",
        hint: "Enable Command line interface in Obsidian Settings > General > Advanced.",
      };
    case "not-running":
      return { title: "Obsidian is not running", hint: "Open a vault in Obsidian." };
    case "vault-closed":
      return { title: "No vault open in Obsidian", hint: "Open a vault in Obsidian." };
  }
}

/** Quotes a value for embedding in an eval script. */
export const js = (value: unknown) => JSON.stringify(value);

/** Escapes newlines and tabs for the CLI's `content=` values, which take `\n` and `\t`. */
export const cliContent = (text: string) => text.replace(/\r?\n/g, "\\n").replace(/\t/g, "\\t");

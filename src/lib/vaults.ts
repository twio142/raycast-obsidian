import fs from "fs";
import os from "os";
import path from "path";
import { configFolder, prefs, splitList } from "./prefs";

export interface Vault {
  name: string;
  /** Absolute path of the vault folder. */
  path: string;
  /** Id from obsidian.json, if the vault is registered there. Unambiguous in obsidian:// links, unlike the name. */
  id?: string;
}

function expandHome(p: string): string {
  return p.replace(/^~(?=$|[/\\])/, os.homedir());
}

function obsidianJsonPath(): string {
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "obsidian", "obsidian.json");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "obsidian", "obsidian.json");
  }
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"), "obsidian", "obsidian.json");
}

/** The "Vault paths" setting if set, else every vault in obsidian.json (its "open" flag is not used). */
export function listVaults(): Vault[] {
  const registered = Object.entries(
    readJson<{ vaults?: Record<string, { path: string }> }>(obsidianJsonPath())?.vaults ?? {},
  ).map(([id, v]) => ({ id, path: v.path }));
  const fromPrefs = splitList(prefs().vaultPaths).map(expandHome);
  const paths = fromPrefs.length > 0 ? fromPrefs : registered.map((v) => v.path);
  const seen = new Set<string>();
  return paths
    .map((p) => path.resolve(p))
    .filter((p) => fs.existsSync(p) && !seen.has(normalize(p)) && seen.add(normalize(p)))
    .map((p) => ({ name: path.basename(p), path: p, id: registered.find((v) => samePath(v.path, p))?.id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Comparable form of an absolute path (case-insensitive on Windows and macOS). Symlinks are not resolved. */
export function normalize(p: string): string {
  const resolved = path.resolve(p).replace(/[/\\]+$/, "");
  return process.platform === "linux" ? resolved : resolved.toLowerCase();
}

export function samePath(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

/** The vault from the list whose path is `p`, or a vault built from the path. */
export function vaultForPath(p: string, vaults: Vault[] = listVaults()): Vault {
  return vaults.find((v) => samePath(v.path, p)) ?? { name: path.basename(p), path: p };
}

export function configPath(vault: Vault, ...parts: string[]): string {
  return path.join(vault.path, configFolder(), ...parts);
}

export function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** Ids of enabled community plugins. */
export function enabledCommunityPlugins(vault: Vault): string[] {
  const ids = readJson<unknown>(configPath(vault, "community-plugins.json"));
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

export function hasAdvancedUri(vault: Vault): boolean {
  return enabledCommunityPlugins(vault).includes("obsidian-advanced-uri");
}

/** core-plugins.json is either an array of enabled ids (older) or an object of id → enabled. */
export function isCorePluginEnabled(vault: Vault, id: string): boolean {
  const json = readJson<unknown>(configPath(vault, "core-plugins.json"));
  if (Array.isArray(json)) return json.includes(id);
  if (json && typeof json === "object") return (json as Record<string, unknown>)[id] === true;
  return false;
}

/** Vault-relative path with forward slashes. */
export function toRel(vault: Vault, abs: string): string {
  return path.relative(vault.path, abs).split(path.sep).join("/");
}

export function toAbs(vault: Vault, rel: string): string {
  return path.join(vault.path, ...rel.split("/"));
}

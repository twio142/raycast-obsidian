import { prefs, splitList } from "./prefs";
import { configPath, readJson, Vault } from "./vaults";

export interface Exclusions {
  /** Plain vault-relative folder or path prefixes, without a trailing slash. */
  prefixes: string[];
  /** Obsidian's regex filters (`/.../` in userIgnoreFilters). */
  regexes: RegExp[];
  /** True if a vault-relative path (forward slashes) is excluded. */
  test(rel: string): boolean;
}

/**
 * Dot files and folders, the "Excluded folders" setting, and Obsidian's own excluded files
 * (`userIgnoreFilters` in `<config>/app.json`).
 */
export function loadExclusions(vault: Vault): Exclusions {
  const app = readJson<{ userIgnoreFilters?: unknown }>(configPath(vault, "app.json"));
  const filters = Array.isArray(app?.userIgnoreFilters)
    ? app.userIgnoreFilters.filter((x): x is string => typeof x === "string")
    : [];
  const prefixes: string[] = [];
  const regexes: RegExp[] = [];
  for (const raw of [...splitList(prefs().excludedFolders), ...filters]) {
    const f = raw.trim();
    const re = /^\/(.+)\/([a-z]*)$/.exec(f);
    if (re) {
      try {
        regexes.push(new RegExp(re[1], re[2]));
        continue;
      } catch {
        // not a valid regex: treat it as a path
      }
    }
    const prefix = f.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (prefix) prefixes.push(prefix);
  }
  return {
    prefixes,
    regexes,
    test(rel) {
      if (rel.split("/").some((seg) => seg.startsWith("."))) return true;
      if (prefixes.some((p) => rel === p || rel.startsWith(`${p}/`))) return true;
      return regexes.some((r) => r.test(rel));
    },
  };
}

/** Globs that make fast-glob and rg skip the excluded folders (regex filters are applied afterwards). */
export function folderGlobs(ex: Exclusions): string[] {
  return ex.prefixes.map((p) => `${p}/**`);
}

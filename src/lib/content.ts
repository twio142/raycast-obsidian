import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { folderGlobs, loadExclusions } from "./exclusions";
import { prefs } from "./prefs";
import { toRel, Vault } from "./vaults";

export interface Line {
  id: string;
  /** Vault-relative note path. */
  path: string;
  /** 1-based line number. */
  line: number;
  text: string;
  lower: string;
}

export type LoadLinesResult = { kind: "ok"; lines: Line[] } | { kind: "no-rg" } | { kind: "error"; message: string };

const RG_CANDIDATES = ["/opt/homebrew/bin/rg", "/usr/local/bin/rg"];

/** The rg path setting, else Homebrew's locations, else `rg` from PATH. */
export function resolveRg(): string {
  const fromPrefs = prefs().rgPath?.trim();
  if (fromPrefs) return fromPrefs;
  return RG_CANDIDATES.find((p) => fs.existsSync(p)) ?? "rg";
}

/** Every non-empty line of every note, loaded once with rg. */
export function loadLines(vault: Vault): Promise<LoadLinesResult> {
  const ex = loadExclusions(vault);
  const args = [
    "--no-config",
    "--no-ignore",
    "-L",
    "--null",
    "-n",
    "--no-heading",
    "--color",
    "never",
    "-g",
    "*.md",
    ...folderGlobs(ex).flatMap((g) => ["-g", `!${g}`]),
    "-e",
    "\\S",
    vault.path,
  ];
  return new Promise((resolve) => {
    execFile(resolveRg(), args, { maxBuffer: 1024 * 1024 * 1024, timeout: 60_000 }, (error, stdout, stderr) => {
      const err = error as (Error & { code?: unknown }) | null;
      if (err?.code === "ENOENT") return resolve({ kind: "no-rg" });
      // Exit 1 means no matches; 2 means some files could not be read (still usable).
      if (err && err.code !== 1 && err.code !== 2) return resolve({ kind: "error", message: stderr || err.message });
      const lines: Line[] = [];
      for (const raw of stdout.split("\n")) {
        const nul = raw.indexOf("\0");
        if (nul < 0) continue;
        const rest = raw.slice(nul + 1);
        const colon = rest.indexOf(":");
        if (colon < 0) continue;
        const rel = toRel(vault, raw.slice(0, nul));
        if (ex.test(rel)) continue;
        const line = Number(rest.slice(0, colon));
        const text = rest.slice(colon + 1).replace(/\r$/, "");
        lines.push({ id: `${rel}:${line}`, path: rel, line, text, lower: text.toLowerCase() });
      }
      resolve({ kind: "ok", lines });
    });
  });
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const HAN = /\p{Script=Han}/u;

/** Index of the first occurrence of q that isn't inside a word, or -1. CJK has no word boundaries: any match counts. */
function wordMatchIndex(lower: string, q: string): number {
  let i = lower.indexOf(q);
  if (HAN.test(q)) return i;
  while (i >= 0) {
    const before = i > 0 ? lower[i - 1] : "";
    const after = lower[i + q.length] ?? "";
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return i;
    i = lower.indexOf(q, i + 1);
  }
  return -1;
}

export interface Match {
  line: Line;
  /** 0-based column of the match used for "Open Match in Obsidian". */
  column: number;
}

/**
 * Case-insensitive substring search over the loaded lines, ranked best first:
 * whole-word match, then the note's title also contains the query, then newer note, then path and line.
 */
export function searchLines(
  lines: Line[],
  query: string,
  notes: Map<string, { titleLower: string; mtime: number }>,
  limit: number,
): { matches: Match[]; total: number } {
  const q = query.toLowerCase();
  if (!q) return { matches: [], total: 0 };
  const found: { line: Line; column: number; word: boolean; title: boolean; mtime: number }[] = [];
  for (const l of lines) {
    const first = l.lower.indexOf(q);
    if (first < 0) continue;
    const note = notes.get(l.path);
    if (!note) continue;
    const wordAt = wordMatchIndex(l.lower, q);
    found.push({
      line: l,
      column: wordAt >= 0 ? wordAt : first,
      word: wordAt >= 0,
      title: note.titleLower.includes(q),
      mtime: note.mtime,
    });
  }
  found.sort(
    (a, b) =>
      Number(b.word) - Number(a.word) ||
      Number(b.title) - Number(a.title) ||
      b.mtime - a.mtime ||
      a.line.path.localeCompare(b.line.path) ||
      a.line.line - b.line.line,
  );
  return { matches: found.slice(0, limit).map(({ line, column }) => ({ line, column })), total: found.length };
}

export const noteName = (rel: string) => path.posix.basename(rel, path.posix.extname(rel));

import fg from "fast-glob";
import fs from "fs";
import path from "path";
import { evalIn } from "./cli";
import { Exclusions, folderGlobs, loadExclusions } from "./exclusions";
import { toAbs, Vault } from "./vaults";

export type NoteExt = "md" | "canvas" | "base";
export const NOTE_EXTS: NoteExt[] = ["md", "canvas", "base"];

export interface Note {
  vault: Vault;
  /** Vault-relative, forward slashes. */
  path: string;
  abs: string;
  title: string;
  /** Vault-relative folder, "" for the root. */
  folder: string;
  ext: NoteExt;
  mtime: number;
}

export function makeNote(vault: Vault, rel: string, mtime: number): Note {
  const ext = path.posix.extname(rel).slice(1) as NoteExt;
  const folder = path.posix.dirname(rel);
  return {
    vault,
    path: rel,
    abs: toAbs(vault, rel),
    title: path.posix.basename(rel, `.${ext}`),
    folder: folder === "." ? "" : folder,
    ext,
    mtime,
  };
}

const LISTING_EXPR =
  `app.vault.getFiles().filter(f => ${JSON.stringify(NOTE_EXTS)}.includes(f.extension))` +
  `.map(f => [f.path, f.stat.mtime])`;

/** Notes of the vault, newest first. CLI `eval` when `useCli` (the vault is active), else fast-glob. */
export async function listNotes(vault: Vault, useCli: boolean): Promise<{ notes: Note[]; source: "cli" | "files" }> {
  const ex = loadExclusions(vault);
  let notes: Note[] | undefined;
  let source: "cli" | "files" = "files";
  if (useCli) {
    const result = await evalIn<[string, number][]>(vault, LISTING_EXPR);
    if (result.kind === "ok") {
      // getFiles() includes excluded files, so filter them here.
      notes = result.value.filter(([rel]) => !ex.test(rel)).map(([rel, mtime]) => makeNote(vault, rel, mtime));
      source = "cli";
    }
  }
  notes ??= await globNotes(vault, ex);
  notes.sort((a, b) => b.mtime - a.mtime);
  return { notes, source };
}

async function globNotes(vault: Vault, ex: Exclusions): Promise<Note[]> {
  const entries = await fg(`**/*.{${NOTE_EXTS.join(",")}}`, {
    cwd: vault.path,
    dot: false,
    followSymbolicLinks: true,
    onlyFiles: true,
    stats: true,
    suppressErrors: true,
    ignore: folderGlobs(ex),
  });
  return entries
    .filter((e) => !ex.test(e.path))
    .map((e) => makeNote(vault, e.path, e.stats?.mtimeMs ?? 0));
}

/** Vault-relative folders, without the root. CLI `folders` is used by the caller when the vault is active. */
export async function globFolders(vault: Vault): Promise<string[]> {
  const ex = loadExclusions(vault);
  const dirs = await fg("**", {
    cwd: vault.path,
    dot: false,
    followSymbolicLinks: true,
    onlyDirectories: true,
    suppressErrors: true,
    ignore: folderGlobs(ex),
  });
  return dirs.filter((d) => !ex.test(d)).sort((a, b) => a.localeCompare(b));
}

/** Builds notes for vault-relative paths (e.g. from the CLI), with mtimes from the filesystem. */
export function notesFromPaths(vault: Vault, rels: string[]): Note[] {
  return rels.map((rel) => {
    let mtime = 0;
    try {
      mtime = fs.statSync(toAbs(vault, rel)).mtimeMs;
    } catch {
      // missing file: keep it, Obsidian still lists it
    }
    return makeNote(vault, rel, mtime);
  });
}

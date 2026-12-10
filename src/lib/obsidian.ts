import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { cliIn, CliResult, describe, evalIn, isStopping, js } from "./cli";
import { toAbs, Vault } from "./vaults";

export const uri = {
  openPath: (abs: string) => `obsidian://open?path=${encodeURIComponent(abs)}`,
  openVault: (vault: Vault) => `obsidian://open?vault=${encodeURIComponent(vault.id ?? vault.name)}`,
  search: (vault: Vault, query: string) =>
    `obsidian://search?vault=${encodeURIComponent(vault.id ?? vault.name)}&query=${encodeURIComponent(query)}`,
  showPlugin: (id: string) => `obsidian://show-plugin?id=${encodeURIComponent(id)}`,
  advWorkspace: (vault: Vault, workspace: string) =>
    `obsidian://adv-uri?vault=${encodeURIComponent(vault.id ?? vault.name)}&workspace=${encodeURIComponent(workspace)}`,
};

const DEADLINE_MS = 15_000;
const BACKOFF_MS = [100, 200, 400, 800, 1200, 1600, 2000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Step<T> = () => Promise<CliResult<T>>;

/**
 * Repeats `step` until it returns ok and `done(value)` holds, backing off 100 ms → 2 s, until the deadline.
 * `vault-closed` (including an identity mismatch) means "not ready yet"; `not-installed` and `disabled` stop at once.
 */
async function until<T>(deadline: number, step: Step<T>, done: (value: T) => boolean = () => true): Promise<CliResult<T>> {
  let last: CliResult<T> = { kind: "error", message: "Timed out waiting for Obsidian." };
  for (let attempt = 0; Date.now() < deadline; attempt++) {
    last = await step();
    if (last.kind === "ok" && done(last.value)) return last;
    if (isStopping(last)) return last;
    await sleep(Math.min(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)], Math.max(0, deadline - Date.now())));
  }
  return last.kind === "ok" ? { kind: "error", message: "Timed out waiting for Obsidian." } : last;
}

/** Where to put the cursor: a line and column with a selection length, or a `#Heading` / `#^block` subpath. */
export type Position = { line: number; column: number; length: number } | { subpath: string };

function selectionScript(notePath: string, pos: Position): string {
  const target =
    "subpath" in pos
      ? `(() => {
          const sub = ${js(pos.subpath)}.replace(/^#/, "");
          const cache = app.metadataCache.getFileCache(file) || {};
          if (sub.startsWith("^")) {
            const block = (cache.blocks || {})[sub.slice(1)];
            return block ? { line: block.position.start.line, ch: 0, len: 0 } : null;
          }
          const name = sub.split("#").pop();
          const h = (cache.headings || []).find(h => h.heading === name);
          return h ? { line: h.position.start.line, ch: 0, len: 0 } : null;
        })()`
      : js({ line: pos.line, ch: pos.column, len: pos.length });
  const body = `(() => {
    const file = app.workspace.getActiveFile();
    if (!file || file.path !== ${js(notePath)}) return "waiting";
    const editor = app.workspace.activeEditor && app.workspace.activeEditor.editor;
    if (!editor) return "waiting";
    const t = ${target};
    if (!t) return "missing";
    const from = { line: t.line, ch: t.ch }, to = { line: t.line, ch: t.ch + t.len };
    editor.setSelection(from, to);
    editor.scrollIntoView({ from, to }, true);
    return "ok";
  })()`;
  return body.replace(/\s*\n\s*/g, " ");
}

/**
 * Opens a note and moves the cursor to a position, following the official extension's "Open Match" flow.
 * The obsidian:// link handles a cold start and makes the note's vault active; the CLI then applies the position.
 */
export async function openAtPosition(vault: Vault, notePath: string, pos: Position): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  await open(uri.openPath(toAbs(vault, notePath)));
  await closeMainWindow();

  const openNote = () => cliIn(vault, ["open", `path=${notePath}`]);
  const fail = async (result: CliResult<unknown>) => {
    const { title, hint } = describe(result);
    await showToast({
      style: Toast.Style.Failure,
      title: "Opened the note, but not at the position",
      message: `${title}. ${hint}`,
    });
  };

  // Wait until the link has made the note's vault active, then open the note.
  // A timeout of this open is fine: Obsidian may still be starting.
  const isActive = await until(deadline, () => evalIn<boolean>(vault, "true"));
  if (isActive.kind !== "ok") return fail(isActive);
  await openNote();
  const ready = await until(deadline, () => evalIn<boolean>(vault, "app.workspace.layoutReady"), (v) => v === true);
  if (ready.kind !== "ok") return fail(ready);
  // A workspace restore during a cold start can replace the first open.
  await openNote();

  const select = () => evalIn<string>(vault, selectionScript(notePath, pos));
  const selected = await until(deadline, select, (v) => v === "ok" || v === "missing");
  if (selected.kind !== "ok") return fail(selected);
  if (selected.value === "missing") {
    return fail({ kind: "error", message: "The heading or block no longer exists" });
  }
  await sleep(500);
  await select();
}

/** Loads a workspace: CLI when the vault is active, else Advanced URI, else open the vault and wait until it is active. */
export async function loadWorkspace(vault: Vault, name: string, active: boolean, advancedUri: boolean): Promise<void> {
  const load = () => cliIn(vault, ["workspace:load", `name=${name}`]);
  if (active) {
    const result = await load();
    if (result.kind === "ok") {
      await open(uri.openVault(vault));
      await closeMainWindow();
      return;
    }
    if (isStopping(result)) {
      const { title, hint } = describe(result);
      await showToast({ style: Toast.Style.Failure, title, message: hint });
      return;
    }
  }
  if (advancedUri) {
    await open(uri.advWorkspace(vault, name));
    await closeMainWindow();
    return;
  }
  const deadline = Date.now() + DEADLINE_MS;
  await open(uri.openVault(vault));
  await closeMainWindow();
  const result = await until(deadline, load);
  if (result.kind !== "ok") {
    const { title, hint } = describe(result);
    await showToast({
      style: Toast.Style.Failure,
      title: `Could not load workspace "${name}"`,
      message: `${title}. ${hint}`,
    });
  }
}

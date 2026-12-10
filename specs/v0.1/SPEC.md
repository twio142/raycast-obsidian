# Spec (v0.1)

A Raycast extension for Obsidian that uses the Obsidian CLI when the vault is open and falls back to the filesystem when it isn't. See [RESEARCH.md](RESEARCH.md) for the findings behind each decision.

Platforms: macOS and Windows, same as the official extension.

## Principles

- **CLI first, filesystem fallback.** The CLI is fast (answers from Obsidian's in-memory index) and knows things the filesystem doesn't (tags, tasks, links). It only answers for the **active vault** (see "Vaults"), so every feature that can work without it must have a fallback.
- **Never launch Obsidian as a side effect.** Only explicit "Open in Obsidian" actions open the app.
- **No required plugins.** Advanced URI is used only when it is enabled and nothing else works.
- **Features that need the CLI say so.** When no vault is active, CLI-only commands show an empty view explaining that a vault must be open in Obsidian, with an action to open one.
- **When undecided, follow the official extension.**

## Commands

| Command           | Source (in order)                    | Notes                                            |
| ----------------- | ------------------------------------ | ------------------------------------------------ |
| Search Notes      | CLI `eval` → `fast-glob`             | Title and content search, see below              |
| Search Tags       | CLI only                             |                                                  |
| Search Tasks      | CLI only                             |                                                  |
| Search Bookmarks  | `<config>/bookmarks.json`            |                                                  |
| Search Workspaces | `workspaces.json`                    | Listing never needs the CLI                      |
| Search Vaults     | `obsidian.json`                      | CLI `vaults verbose` adds nothing the file lacks |
| Search Plugins    | Plugin folder scan; marketplace list | Installed and marketplace sections               |
| Create Note       | CLI `create` → Node fs               | Form: title, folder, content                     |

## Vaults

- Vault list: the "Vault paths" setting if set, else every vault in `obsidian.json` (same as the official extension). `obsidian.json` is used only for this list; its `"open"` flag is not used (it stays `true` after the window closes).
- Every command works on one vault at a time; results are never mixed.

### Active vault

The CLI is never given `vault=` or a `cwd`: both open a closed vault as a side effect. Without them, it answers for the **active vault** only. The active vault is identified with `eval` (`app.vault.adapter.basePath`), and that path is the only way to know a vault is open. A second open vault that isn't active is indistinguishable from a closed one and is treated as closed.

### CLI-only commands: Search Tags, Search Tasks

- Respect the same exclusions as the note listing (see "Note search"). Tags come from one `eval` over `app.metadataCache` (inline tags plus frontmatter `tags`/`tag`, per note), filtered, then counted per tag; CLI `tags counts` can't be used because it counts excluded notes too.
- Always work on the active vault; no vault selection.
- No active vault (Obsidian not running, no vault window): an empty view explaining that a vault must be open in Obsidian.

### Other commands: Search Notes, Bookmarks, Workspaces, Plugins, Create Note

- One vault: no vault selection.
- More than one vault: a vault dropdown.
    - List commands: dropdown in the search bar (`searchBarAccessory`). Changing it reloads the list for that vault.
    - Create Note (a form): a vault dropdown field above the folder field; the folder options follow the selected vault.
    - Each dropdown remembers its last choice (`storeValue`), per command; the initial choice is the active vault if there is one.
- The CLI is used only when the selected vault is the active vault; otherwise the filesystem fallback.

### Showing the vault

- List commands: the vault name in the search bar placeholder (e.g. "Search notes in Markdown…") and in the navigation title.
- Create Note: the vault name in the navigation title.
- Search Tags and Search Tasks show the active vault's name the same way.

## Actions

Actions marked (CLI) are hidden when the item's vault isn't the active vault. Actions with a fallback use it instead.

- Note
    - Open in Obsidian (`obsidian://open`)
    - Quick Look (macOS Quick Look on the file, `Action.ToggleQuickLook`)
    - Toggle Detail (shows or hides the side panel, see "Note search")
    - Append text (CLI `append` → Node fs)
    - Delete (CLI `delete`, to Obsidian's trash → move to system trash)
    - List properties (CLI)
    - List links (CLI)
    - List backlinks (CLI)
    - List tasks (CLI): the Search Tasks view for this note only, filtered from the same `tasks` call
    - `.canvas` and `.base` files: only Open in Obsidian, Quick Look, Toggle Detail and Delete; append, properties, links, backlinks and tasks are hidden.
- Bookmark (all types are listed, read from `<config>/bookmarks.json`: the CLI drops group membership. Ungrouped bookmarks always come first, without a section header, even if they sit between groups in Obsidian, so a group's items always run until the next section header; each group is a `List.Section` titled with the group name, in Obsidian's order. Raycast sections can't nest, so a nested group becomes its own section titled "Parent / Child".)
    - File: Open in Obsidian; with a heading or block subpath, open at that position (see "Open at a position")
    - Folder: reveal in Obsidian's file explorer (CLI `eval`, file explorer's `revealInFolder`); Show in Finder as fallback
    - Search: open Obsidian's search with the query (`obsidian://search?vault=<v>&query=<q>`)
    - URL: open in the default browser
- Vault (Search Vaults)
    - Open in Obsidian (`obsidian://open?vault=<v>`)
    - Show in Finder
    - Copy path
- Tag
    - List notes with the tag (from the same `eval` as the tag list)
- Task
    - List filter: search bar dropdown with Todo (default), Done, All; remembered (`storeValue`). Filtered in memory from one `tasks verbose format=json` call. Tasks in excluded files (see "Note search") are left out.
    - Toggle completion (CLI `task ref=<path>:<line> toggle`)
    - Open in Obsidian at the task's line (see "Open at a position" below)
- Workspace
    - Load (see below)
- Plugin
    - Show in Obsidian (`obsidian://show-plugin?id=<id>`)
    - Open repo (marketplace `repo` field; hidden when the plugin isn't in the marketplace)

## CLI wrapper

All CLI calls go through one function that returns a typed result, so commands never parse error text.

```ts
type CliResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "unavailable"; reason: "not-installed" | "disabled" | "not-running" | "vault-closed" }
  | { kind: "error"; message: string };
```

Classification:

1. Binary not found (`ENOENT`) → `unavailable: not-installed`.
2. Output `Command line interface is not enabled. Please turn it on in Settings > General > Advanced.` → `unavailable: disabled`. Applies to every command, even `vaults`.
3. Non-zero exit with `The CLI is unable to find Obsidian` → `unavailable: not-running`.
4. Output `Vault not found.` → `unavailable: vault-closed` (no active vault).
5. Output `Error: Command "<x>" not found` → `unavailable: vault-closed`. Happens when no vault is open (only `exit`, `quit`, `vault` exist then).
6. Any other output starting with `Error: ` → `error`.
7. Known "nothing found" messages (e.g. `No backlinks found.`, printed even with `format=json`) → `ok` with an empty result. Collect the exact messages per command while implementing.
8. Requested JSON that fails to parse → `error`.
9. Otherwise → `ok`.

Rules:

- Run with `execFile` (no shell) and a 10 s timeout, as the official extension does.
- Never pass `vault=` and never set `cwd` to a vault folder: both open a closed vault. Every call targets the active vault.
- `eval` scripts print with `console.log(JSON.stringify(...))`. Top-level `return` is a syntax error.
- Identity check: a result counts only if it came from the expected vault. `eval` calls include `app.vault.adapter.basePath` in their output; other calls are preceded by one `eval` that prints it. A different path → treat as `vault-closed` for that vault.
- Error toasts reuse the official hints: "Enable Command line interface in Obsidian Settings > General > Advanced." for `disabled`, "Install Obsidian 1.12.7 or later, enable its CLI, then restart Raycast." for `not-installed`.

Binary lookup (same as the official extension, plus a setting):

1. The "Obsidian CLI path" setting, if set.
2. macOS: `/Applications/Obsidian.app/Contents/MacOS/obsidian-cli`. Bundled with Obsidian 1.12.7+, present even if the user never registered the CLI.
3. Otherwise `obsidian` from `PATH` (this covers Windows, where registration adds the install folder to `PATH`).

### Open at a position

Used by "Open Match in Obsidian" (content search) and "Open task in Obsidian". Same flow as the official extension:

1. Open `obsidian://open?path=<abs path>` and close the Raycast window. This handles cold start.
2. CLI `open path=<note>`, ignoring a timeout.
3. Poll `eval` for `app.workspace.layoutReady`.
4. CLI `open path=<note>` again (a workspace restore can replace the first open).
5. Poll `eval` to set the editor selection and scroll it into view, then check once more after 500 ms.

Every CLI step only proceeds once the identity check shows the note's vault is the active vault (the `obsidian://` link in step 1 makes it active). Retries back off 100 ms → 2 s, with a 15 s deadline. `not-installed` and `disabled` stop immediately; `vault-closed` (including `Command "<x>" not found` and an identity mismatch) means "not ready yet" and is retried. If it fails, the note is still open; show a toast explaining why the position wasn't applied.

## Note search

Follows the official extension's structure.

- **Listing** (fetched up front, filtered in memory):
    - CLI: `eval` over `app.vault.getFiles()` returning `path`, `title`, `mtime`, `ctime` (and aliases from `app.metadataCache` if cheap).
    - Fallback: `fast-glob` (bundled npm package; follows symlinks, ignores `.gitignore`) plus `stat` for times.
    - Extensions: `.md`, `.canvas`, `.base`.
    - Exclude: dot files and folders (config folder, `.git`, `.trash`), the "Excluded folders" setting, and `userIgnoreFilters` from `<config>/app.json`. The same exclusions apply to every source: the CLI listing (`getFiles()` returns excluded files too, so filter its output), `fast-glob` (`ignore` patterns), and `rg` (`--no-config --no-ignore -L`, no `--hidden`, so dot files and folders are skipped by default; plus one `-g '!<folder>/**'` per excluded folder).
    - Follow symlinks to directories.
    - No cache: the listing is fetched each time the command opens (the CLI listing takes ~9 ms, and content search loads fresh lines anyway).
- **List item:** title is the note name; subtitle is the note's folder relative to the vault root, omitted for notes in the root.
- **Detail panel:** toggled by an action ("Toggle Detail"), off by default, remembered across runs (`useCachedState`). Shows the note's content as markdown (read on selection, not up front). `.canvas` and `.base` files show their path and modified time instead.
- **Empty query:** all notes sorted by last modified, newest first.
- **No sort options.** The official extension's sort dropdown is replaced by the vault dropdown (see "Vaults").
- **Listing source:** CLI `eval` only when the selected vault is the active vault; otherwise `fast-glob`.
- **Title matching:** Raycast's built-in filtering.
- **Pinyin:** when enabled, add full pinyin and initials of each note title to `List.Item` `keywords`. Titles only, not line items.
- **Content search** (when enabled):
    - **Load once:** when the command opens, one `rg --no-config --no-ignore -L --null -n --no-heading --color never -g '*.md' <excluded-folder globs> -e '\S' <vault>` collects every non-empty line of every note with its line number, kept in memory. Works whether or not the vault is open. If `rg` isn't found, content search is unavailable and the list says so.
    - **Search in memory on each keystroke:** case-insensitive substring match over the loaded lines. No process runs while typing. Edits made after the command opened are not seen until it is reopened.
    - **Rank all matches**, best first: whole-word match before a match inside a word (CJK queries always count as whole-word), then the note's title also contains the query, then more recently modified note, then path and line number.
    - **Render only the top 100** as line items. Raycast cannot filter large lists itself (it froze at 10,000 items, see RESEARCH.md). Each line item gets the current query as its keyword, so Raycast's filter keeps it; the launcher keeps the rendered order.
    - Two sections, notes first, then lines; `filtering={{ keepSectionOrder: true }}` keeps title matches above content matches. Notes stay filtered by Raycast (pinyin keywords).
    - No line items while the search bar is empty (the search text is still reported through `onSearchTextChange`).
    - Line item: the line text as title, note name and line number as subtitle. Column for "Open Match in Obsidian" (see "Open at a position") is computed from the query.

## Create Note

- Form fields: vault (only with more than one vault, see "Vaults"), title, folder, content.
- Folder options: CLI `folders` when the selected vault is the active vault; otherwise the vault's folders from `fast-glob` (same exclusions as the note listing). The vault root is the first option.
- Creates with CLI `create path=<folder>/<title>.md content=<content>` when the vault is active; otherwise writes the file with Node fs.
- "Open after creating" setting (default on): opens the new note with `obsidian://open`.

## Workspaces

Requires the core Workspaces plugin (`core-plugins.json`), as in the official extension.

- List from `<config>/workspaces.json`; mark the `active` one.
- Load:
    1. Vault is the active vault → CLI `workspace:load name=<name>`.
    2. Otherwise, Advanced URI enabled → `obsidian://adv-uri?vault=<v>&workspace=<w>`.
    3. Otherwise → open the vault with `obsidian://open?vault=<v>`, retry until the identity check shows it is the active vault, then `workspace:load name=<name>`. Same backoff and 15 s deadline as "Open at a position". Toast on failure.

## Plugins

- Installed: always scan `<config>/plugins/*/manifest.json` (no CLI: `plugins format=json` only returns `id` and `version`). Skip folders without a valid manifest, key by manifest `id`. Enabled state is not shown.
- Marketplace: fetch `community-plugins.json` from `obsidianmd/obsidian-releases`, optionally ranked by `community-plugin-stats.json` downloads. Cache it. Shown only while the search bar has text; both sections match plugin names only (filtered in memory, top 100 marketplace matches rendered with the query as keyword).
- Advanced URI is considered available when `obsidian-advanced-uri` is in `community-plugins.json`.

## Settings

Extension-wide:

- Vault paths (optional; default: all vaults in `obsidian.json`). A leading `~` is expanded. Symlinks are not supported: give the real path Obsidian uses.
- Config folder name (default `.obsidian`).
- Excluded folders (comma separated, vault-relative), applied together with Obsidian's own excluded files (`userIgnoreFilters`).
- Obsidian CLI path (optional).

Search Notes:

- Primary action for notes (dropdown, as in the official extension): Open in Obsidian (default), Quick Look. The chosen action runs on Enter; the others keep their place in the action panel.
- Content search on/off; path to `rg` (optional, since Raycast's `PATH` doesn't include Homebrew).
- Pinyin matching on/off.

Create Note:

- Open after creating (default on).
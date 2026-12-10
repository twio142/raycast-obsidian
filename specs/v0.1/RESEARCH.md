# Research (v0.1)

Findings gathered before the v0.1 spec. Sources: `obsidian help`, manual CLI tests, the [official Raycast extension](https://github.com/raycast/extensions/tree/main/extensions/obsidian) source, [Obsidian CLI docs](https://help.obsidian.md/cli), [Obsidian URI docs](https://help.obsidian.md/Extending+Obsidian/Obsidian+URI), and [Advanced URI docs](https://publish.obsidian.md/advanced-uri-doc/Home).

## Obsidian CLI

### Availability

The CLI talks to the running app. It only works when a window of the target vault is open.

| Obsidian state                           | Exit code   | Output                                                                                             |
| ---------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| Not running                              | non-zero    | `The CLI is unable to find Obsidian. Please make sure Obsidian is running and try again.`          |
| Running, no vault window, no `vault=`    | 0           | `Vault not found.`                                                                                 |
| Running, `vault=<unknown name>`          | 0           | `Vault not found.`                                                                                 |
| Running, `vault=<closed vault>`          | 0           | Opens the vault; the command itself fails with `Error: Command "<x>" not found. Did you mean: ...` |
| Running, vault window open               | 0           | Command output                                                                                     |
| Command error (e.g. `eval` syntax error) | 0           | `Error: <message>` on stdout                                                                       |
| CLI turned off in Obsidian's settings    | not checked | `Command line interface is not enabled. Please turn it on in Settings > General > Advanced.`       |

- The docs say the first command launches Obsidian if it isn't running. In practice it does not: it prints the "unable to find Obsidian" error and exits.
- Exit code 0 does not mean success. Every failure except "not running" is reported as text on stdout.
- Vault targeting: if the cwd is inside a vault, that vault is used; otherwise the active vault. `vault=<name|id>` must be the first argument.
- Both `vault=<name>` and a cwd inside a closed vault **open that vault**. Only a call with neither is free of side effects; it answers for the active vault.
- `vault info=name` (no `vault=`, cwd outside any vault) reports only the active vault, even when several vault windows are open; with no vault window it prints `Vault not found.`. So there is no side-effect-free way to ask whether a specific, non-active vault is open.
- While no vault is open, the CLI only supports `exit`, `quit` and `vault`. Any other command fails with `Error: Command "<x>" not found`.
- `vault=<name>` with a closed vault **opens that vault** as a side effect. The command in the same call still runs against the no-vault command set and fails as above; the next call works (`obsidian vault="<closed vault>" files total` failed, then returned `31`).

### Install location

Requires Obsidian installer 1.12.7+. The CLI must be turned on in Obsidian's settings, which registers it as below.

- macOS: the binary ships inside the app at `/Applications/Obsidian.app/Contents/MacOS/obsidian-cli`. Registration symlinks it to `/usr/local/bin/obsidian` (needs admin). On the dev machine the symlink is `/opt/homebrew/bin/obsidian` → the same bundled binary. The bundled path exists whether or not the CLI was registered.
- Windows: an `Obsidian.com` terminal redirector is placed next to `Obsidian.exe` in the install folder, and registration adds that folder to the user's `PATH`. The docs don't name a default install folder.
- Linux: registration copies the binary to `~/.local/bin/obsidian`. Irrelevant for us: Raycast doesn't run on Linux.
- Raycast does not put `/opt/homebrew/bin` on the `PATH` it gives extensions, so binaries must be resolved by absolute path or configured by the user. Not verified: what `PATH` Raycast for Windows gives extensions.

### Performance

- `obsidian files` on a 477-file vault: 13 ms. It answers from the app's in-memory index, so per-keystroke calls are viable. Process spawn overhead from Node is extra and not measured yet.
- `files` returns paths only (no mtime, no title), so it is not enough on its own for "sort by last modified".

### `eval`

- Runs JS inside Obsidian. Output must be printed with `console.log(...)`; `return` fails with `Error: Illegal return statement`.
- Useful to fetch everything in one call, e.g.:

    ```sh
    obsidian eval code="console.log(JSON.stringify(app.vault.getFiles().filter(f => ['md','canvas','base'].includes(f.extension)).map(f => ({path: f.path, title: f.basename, mtime: f.stat.mtime, ctime: f.stat.ctime}))))"
    ```

- Can also read `app.metadataCache` (aliases, tags, links) and drive the workspace (e.g. open a file at a line via `app.workspace.openLinkText(path, "", true, { eState: { line } })`).
- A bare expression prints its value with a `=> ` prefix (`obsidian eval code="1+1"` → `=> 2`). The official extension copes by searching the output for a marker string. `console.log` output comes back without any prefix.
- The listing `eval` above: 44 ms for 460 files, output parsed cleanly by `jq`.

### Output formats

- `format=json` (not `--json`) is supported by: `bookmarks`, `plugins`, `plugins:enabled`, `tags`, `tasks`, `properties` (yaml/json/tsv), `backlinks`, `outline` (tree/md/json), `search`, `search:context`, `unresolved`, `hotkeys`, `base:query`.
- Text only: `files`, `folders`, `links`, `workspaces`, `vaults`, `recents`, `aliases`.

### Relevant commands

- Files: `files [folder=] [ext=]`, `read`, `create name= path= content= template= open`, `append content= heading= inline`, `prepend`, `delete [permanent]`, `move to=`, `rename name=`, `open [newtab]`.
- Metadata: `properties path= format=json`, `links path=`, `backlinks path= format=json`, `aliases`, `outline`.
- Tags: `tags counts format=json`, `tag name= verbose`.
- Tasks: `tasks verbose format=json`, `task ref=<path>:<line> toggle|done|todo|status="<char>"`.
- Search: `search query= format=json`, `search:context query= format=json`.
- Bookmarks: `bookmarks verbose format=json`.
- Workspaces: `workspaces`, `workspace:load name=`, `workspace:save`, `workspace:delete`.
- Vaults: `vaults verbose`, `vault info=path`.
- Plugins: `plugins filter=community versions format=json`, `plugins:enabled`, `plugin id=`, `plugin:install`, `plugin:enable`.
- The command list depends on enabled plugins: e.g. `templater:*` and `homepage` appear only with those plugins, and `daily` is missing when the Daily notes core plugin is off. Do not hardcode command availability.

## Obsidian files on disk

- Vault registry: `obsidian.json`
    - macOS: `~/Library/Application Support/obsidian/obsidian.json`
    - Windows: `%APPDATA%/obsidian/obsidian.json`
    - Linux: `$XDG_CONFIG_HOME/obsidian/obsidian.json` (default `~/.config`)
    - Shape: `{ vaults: { <id>: { path, ts, open? } } }`. `open: true` marks the vault that was open last. It stays `true` after its last window is closed, so it does not tell whether the vault is open now.
- Per-vault config folder: `.obsidian` by default, but the user can rename it.
    - `app.json`: `userIgnoreFilters` lists folders excluded in Obsidian's settings.
    - `bookmarks.json`, `workspaces.json` (`{ workspaces: {<name>: ...}, active }`).
    - `community-plugins.json`: ids of **enabled** community plugins.
    - `plugins/<folder>/manifest.json`: one per **installed** plugin (`id`, `name`, `version`, `author`, `description`, optional `authorUrl`, `fundingUrl`). No repo field. Folder name may differ from `id`.
    - `core-plugins.json`: core plugin enabled state.

## Obsidian URI (built in, no plugin)

- `open`: `vault`, `file`, `path`, `paneType=tab|split|window`. Shorthands `obsidian://vault/<vault>/<note>` and `obsidian:///abs/path`.
- `new`: `vault`, `name`, `file`, `path`, `content`, `clipboard`, `silent`, `append`, `prepend`, `heading`, `overwrite`, `paneType`.
- `daily`: same parameters as `new`.
- `unique`, `search` (`query`), `choose-vault`, `show-plugin?id=`, `hook-get-address`.
- Cannot: open at a line/heading/block, load a workspace.

## Advanced URI plugin

- Adds: open at `line`/`column`/`offset`/`heading`/`block`, load a workspace (`obsidian://adv-uri?vault=<v>&workspace=<w>`), plus many others.
- Works when the vault window is closed: Obsidian opens the vault first, then hands the URI to the plugin.
- Installed and usable when its id `obsidian-advanced-uri` is listed in `community-plugins.json` (must be enabled to work).
- Everything it gives us is also possible through the CLI (`workspace:load`, `eval`) when the vault window is open.

## Official Raycast extension

- Filesystem plus `obsidian://` URIs, Advanced URI for some actions, and the CLI for one action: "Open Match in Obsidian" (see below).
- Vaults: a "Path to Vault" preference (comma separated), else every vault in `obsidian.json`. Results are never mixed across vaults:
    - One vault: the command opens directly.
    - More than one: a `VaultSelection` list (vault name; actions Select Vault, Show in Finder, Copy Path) pushes the command's view for the chosen vault. Used by Search Notes, Bookmarks, Random Note, Search Media, Create Note, Open Workspace, and the menu bar.
    - The choice is not remembered between runs.
    - Daily note, append task and quick capture take a per-command "vault name" preference instead.
    - Open Workspace only offers vaults where Advanced URI is enabled.
- File listing: `fast-glob` in Node. Excludes `.git`, `.obsidian`, `.trash`, `.excalidraw`, `.mobile`, `**/*.excalidraw.md`, the vault's `userIgnoreFilters`, and a user preference. Config folder name is a preference.
- Cache: note metadata in Raycast `Cache` (100 MB capacity), 5-minute TTL, shared across commands, updated in place on edit/delete.
- Title search: Fuse.js over `title` and `path`, `threshold: 0.3`, applied word by word.
- Content search: Node file reads, no `rg`. Title/path matches first, then reads files one by one, stops at 50 results, skips files over 1 MiB (extension JS heap is ~100 MB). Supports `tag:abc query`. Each exact occurrence is a separate result with line, column and highlighted context; fuzzy-only candidates without a literal title, path or content match are excluded. Search and previews work without the CLI.
- Search is throttled (`throttle={true}`) and stale results are dropped.
- Advanced URI is used for: open workspace, daily note, daily note append, append to note, append task, open in new tab. Plugin presence checked via `community-plugins.json`; dependent actions are hidden when missing. A newer "Quick Capture" command avoids the plugin.
- Workspaces: list from `workspaces.json`, open with the `adv-uri` workspace link. The command only offers vaults where Advanced URI is enabled (`community-plugins.json`) and the core Workspaces plugin is enabled (`core-plugins.json`). If no vault qualifies, it shows a "Required plugins missing" page linking to the plugin. No CLI or retry path.
- Platforms: `["macOS", "Windows"]`.
- No `fd`, no `rg`. Listing and search run in Node; the Obsidian CLI is the only binary it runs.
- Dependencies: `fast-glob`, `fuse.js`, `minisearch`, `luxon`, `yaml`, `pako`, `uuid`.

### Open Match in Obsidian (`src/api/open-match/open-match.service.ts`)

Added 2026-08-27 ("Exact Content Match Navigation"). Requires Obsidian 1.12.7+ with the CLI turned on in Settings > General > Advanced.

- Binary: `/Applications/Obsidian.app/Contents/MacOS/obsidian-cli` on macOS if it exists, otherwise `obsidian` from `PATH` (this is the Windows path).
- Runs the CLI with `execFile` (no shell), 10 s timeout per call, `vault=<name>` as the first argument.
- Flow, with a 15 s overall deadline:
    1. Open `obsidian://open?path=...` with Raycast's `open()` and close the Raycast window at the same time. The URI handles cold start (launches Obsidian, opens the vault).
    2. CLI `open path=<note>`; a timeout here is ignored because Obsidian may still be starting.
    3. Poll `eval code=app.workspace.layoutReady ? "raycast-layout-ready" : "waiting"` until ready.
    4. CLI `open path=<note>` again, because a cold-start workspace restore can replace the first open.
    5. Poll `eval` with an IIFE that checks the active file and editor, then calls `editor.setSelection(from, to)` and `editor.scrollIntoView(...)`, returning a marker string. After success, waits 500 ms and runs it once more to confirm.
- Retry delays: 100, 200, 400, 800, 1200, 1600, 2000 ms (last value repeats).
- Errors matching `/ENOENT|not found|not enabled|command line interface|unknown command|invalid vault/i` stop the retries; others are retried until the deadline.
- Error toast "Could not open the matching line", with hints: "Enable Command line interface in Obsidian Settings > General > Advanced." (message matches `not enabled|command line interface`) or "Install Obsidian 1.12.7 or later, enable its CLI, then restart Raycast." (matches `ENOENT|not found|cannot find`).
- Reads output with `output.includes(marker)`, i.e. it relies on `eval` printing the value of the last expression. Exit code non-zero is treated as an error with stderr as the message.

## Community plugin marketplace

- `https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json`: ~11.5k entries, `{ id, name, author, description, repo }`.
- `https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugin-stats.json`: keyed by id, includes `downloads` and `updated` (ms timestamp). Usable for ranking.

## Other notes

- `fd` respects `.gitignore` and hides dotfiles by default. Needs `-L --no-ignore --hidden` (then exclude the config folder explicitly).
- Pinyin: Raycast's built-in filtering matches `List.Item` `keywords`. Generating full pinyin and initials per title (e.g. with `pinyin-pro`) gives pinyin search with no custom filter code.

## Test results

- `eval` listing: 44 ms, 460 files, clean JSON.
- `eval code="1+1"` → `=> 2`.
- `eval code="return 1"` → `Error: Illegal return statement`, exit code 0.
- `tasks verbose format=json`: flat array of `{ status, text, file, line }`. `status` is the checkbox character (`"x"`, `" "`, ...), `text` is the raw line including the `- [x] ` prefix, `file` is vault-relative, `line` is a string.
- `vaults verbose`: name and path printed with no visible separator. Use `obsidian.json` instead.
- An unknown vault name returns `Vault not found.` (exit 0).
- `vault=<closed vault> files total`: opens the vault, prints `Error: Command "files" not found. Did you mean: links, bases?`; the repeated call returns the count.
- `rg -n --no-heading '\S' <vault> -g '*.md'` from a terminal: 55,711 lines in 55 ms, inflated by the user's `ripgreprc` (`--hidden`, see below). The correct count is 20,697.
- `tags counts format=json`: `[{ tag, count }]`. `tag` includes the `#`; `count` is a string. Sorted by name.
- `tag name=<tag> verbose`: plain text. First line `<#tag>\t<count>`, then one vault-relative path per line. Accepts the name with `#`.
- `bookmarks verbose format=json`: `[{ type, value, title }]`; for `type: "file"`, `value` is a vault-relative path. Other bookmark types (group, search, URL) not seen yet.
- `bookmarks verbose` with a group: the group appears as its own flat entry (`{ "type": "group", "value": "", "title": "Untitled group" }`) and the output does not show which bookmarks belong to it. A heading bookmark comes back as `"value": "Soft Skills.md#Watch List"` with its custom title. `--json` is accepted as well as `format=json`.
- `workspaces`: one name per line, the active one suffixed with ` (active)`.
- `plugins filter=community versions format=json`: `[{ id, version }]` only. No name, description, author or enabled state.
- `properties path=<note> format=json`: plain object; lists as arrays, wikilinks as raw strings (`"[[Design]]"`).
- `links path=<note>`: resolved vault-relative paths, one per line. Unresolved links not tested.
- `backlinks path=<note> format=json` with no backlinks: prints `No backlinks found.` (not JSON).
- `folders`: vault-relative paths including nested folders; the root is not listed.
- (Measured in Tinycast, a Raycast-compatible launcher, not in Raycast itself.) CLI spawned from a Raycast extension (`execFile`, bundled `obsidian-cli`, no `vault=`, no `cwd`), 20 runs each: identity `eval` (`app.vault.adapter.basePath`) min 3 / median 7 / max 59 ms; full listing `eval` (460 files, 47 KB JSON) min 6 / median 9 / max 103 ms. It reaches the active vault; with no vault window open, both print `Vault not found.` in ~3 ms.
- (Measured in Tinycast, not Raycast.) Raycast list with one item per vault line (`filtering={{ keepSectionOrder: true }}`, line text as keywords): Raycast froze completely already at 10,000 line items. Raycast cannot filter that many items itself.
- (Measured in Tinycast.) Lines loaded once with `rg` (252 ms, 461 notes, 20,697 lines), searched in memory on each keystroke (case-insensitive substring), all matches ranked, top 100 rendered with the query as keyword: responsive. A common word: 729 matching lines, filter + rank 2 ms. The launcher keeps the rendered order of the line items (its filter does not re-sort them). `navigationTitle` is not displayed in Tinycast.
- Line count explained: 20,697 is correct. The earlier terminal count (55,711) came from the user's `ripgreprc`, which sets `--hidden` and so also searched `.md` files inside `.obsidian` (35,157 lines).
- rg flags for the extension: `--no-config` (ignore the user's `ripgreprc`), `--no-ignore` (Obsidian ignores `.gitignore`, `.ignore`, `.rgignore` and the global gitignore; rg applies gitignore rules only inside git repositories, but git-backed vaults are common), `-L` (follow symlinks). Without `--hidden`, rg already skips dot files and folders, so `-g '!.*'` is redundant.

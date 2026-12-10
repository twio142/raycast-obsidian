# Obsidian for Raycast

Search and manage your Obsidian vaults from Raycast: notes (titles and contents), tags, tasks, bookmarks, workspaces, vaults and plugins.

The extension talks to Obsidian through the [Obsidian CLI](https://help.obsidian.md/cli) when your vault is open, and reads the vault folder directly when it isn't. It never opens Obsidian unless you ask it to.

## Requirements

- [Obsidian](https://obsidian.md) 1.12.7 or later, with the CLI turned on in Settings > General > Advanced > Command line interface. Needed for Search Tags, Search Tasks and the note actions marked "needs an open vault" below. Everything else works without it.
- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) for searching note contents, e.g. `brew install ripgrep`. Without it, Search Notes matches titles only.
- No Obsidian plugins are required. If [Advanced URI](https://publish.obsidian.md/advanced-uri-doc/Home) is enabled, Search Workspaces uses it to load a workspace in a vault that isn't open.

## The active vault

The Obsidian CLI only answers for the **active vault**: the vault whose window you used last. Features that need the CLI work only for that vault.

- Search Tags and Search Tasks always use the active vault. With no vault open in Obsidian, they show a message instead, with an action to open one.
- The other commands work on any vault. With more than one vault, pick it from the dropdown in the search bar (or the Vault field in Create Note). The dropdown remembers your choice per command and starts on the active vault.
- The vault's name is shown in the search bar placeholder, e.g. "Search notes in Notes…".

## Commands

### Search Notes

Search note titles and, with ripgrep, the lines of every note.

- With an empty search, all notes are listed, most recently modified first.
- Notes come first, then matching lines (up to 100, best first: whole-word matches, then notes whose title also matches, then newer notes).
- Each line result shows the line and the note name with its line number. "Open Match in Obsidian" opens the note with the match selected.
- Markdown notes, canvases (`.canvas`) and bases (`.base`) are listed. Content search covers Markdown notes only.
- The note's folder is shown next to its title (nothing for notes in the vault root).
- Toggle Detail (⌘D) shows the note's content in a side panel; it stays on or off across runs.
- Contents are loaded when the command opens. Edits made while it is open show up the next time you open it.

### Search Tags

All tags in the active vault with the number of notes that use them. Press Enter to list the notes with a tag.

### Search Tasks

All tasks in the active vault, grouped by note. The dropdown filters Todo (default), Done or All and remembers your choice.

- Enter: mark the task done or todo.
- ⌘O: open the note in Obsidian at the task's line.

### Search Bookmarks

Your Obsidian bookmarks, in Obsidian's order. Bookmarks outside any group come first; each group gets its own section ("Parent / Child" for nested groups).

- File: open it in Obsidian, at the heading or block if the bookmark points to one.
- Folder: reveal it in Obsidian's file explorer (needs an open vault), or show it in Finder.
- Search: run the search in Obsidian.
- URL: open it in your browser.

### Search Workspaces

Workspaces saved with Obsidian's core Workspaces plugin, with the current one marked "Active". Press Enter to load one. This opens Obsidian if needed.

### Search Vaults

All your vaults. Open one in Obsidian, show it in Finder, or copy its path.

### Search Plugins

Installed community plugins, with their versions. Type to also search the community plugin marketplace (matched by plugin name, most downloaded first).

- Show in Obsidian: opens the plugin's page in Obsidian's settings.
- Open Repository: opens the plugin's GitHub repository.

### Create Note

A form with a title, a folder (the vault root first) and the content. By default the new note opens in Obsidian afterwards.

## Note actions

Available on notes in Search Notes, and in the note lists opened from tags, links and backlinks.

| Action                 | Shortcut | Notes                                                                                  |
| ---------------------- | -------- | -------------------------------------------------------------------------------------- |
| Open in Obsidian       | ↵        | Default primary action                                                                 |
| Open Match in Obsidian |          | Line results only                                                                      |
| Quick Look             | ⌘Y       | Can be made the primary action                                                         |
| Toggle Detail          | ⌘D       |                                                                                        |
| Append Text            | ⇧⌘A      | Adds text to the end of the note                                                       |
| List Properties        | ⇧⌘P      | Needs an open vault. Each property is a section, each value a line; ↵ copies the value |
| List Links             | ⌘L       | Needs an open vault                                                                    |
| List Backlinks         | ⇧⌘L      | Needs an open vault                                                                    |
| List Tasks             | ⇧⌘T      | Needs an open vault. The note's tasks, with the same Todo / Done / All filter          |
| Delete                 | ⌃X       | Moves the note to Obsidian's trash when the vault is open, else to the system trash    |

"Needs an open vault" means the note's vault must be the active vault; otherwise the action is hidden. Canvases and bases only offer Open, Quick Look, Toggle Detail and Delete.

## Preferences

### All commands

| Preference         | Default                       | Description                                                                                                                                                                       |
| ------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vault Paths        | every vault Obsidian knows    | Comma-separated vault folders. `~` is expanded. Use the real folder, not a symlink to it.                                                                                         |
| Config Folder Name | `.obsidian`                   | Change it if you renamed the vault's config folder.                                                                                                                               |
| Excluded Folders   | none                          | Comma-separated folders, relative to the vault, to leave out of notes, tags, tasks and folders. Obsidian's own "Excluded files" and all hidden (dot) folders are always left out. |
| Obsidian CLI Path  | the CLI bundled with Obsidian | Only needed if the CLI isn't found. On Windows, `obsidian` from `PATH` is used.                                                                                                   |

### Search Notes

| Preference               | Default          | Description                                                                   |
| ------------------------ | ---------------- | ----------------------------------------------------------------------------- |
| Primary Action for Notes | Open in Obsidian | What Enter does: Open in Obsidian or Quick Look.                              |
| Content Search           | on               | Search the lines of every note.                                               |
| rg Path                  | Homebrew's `rg`  | Raycast doesn't see your shell's `PATH`, so set this if `rg` lives elsewhere. |
| Pinyin                   | off              | Match Chinese note titles by full pinyin and initials.                        |

### Create Note

| Preference     | Default | Description                    |
| -------------- | ------- | ------------------------------ |
| After Creating | on      | Open the new note in Obsidian. |

## Troubleshooting

- **Tags, tasks or note actions are missing while my vault is open.** Click into the vault's window in Obsidian so it becomes the active vault. If you set Vault Paths, make sure it is the vault's real folder and not a symlink.
- **"Obsidian CLI is turned off".** Turn on Settings > General > Advanced > Command line interface in Obsidian.
- **"Obsidian CLI not found".** Install Obsidian 1.12.7 or later and turn on its CLI, then restart Raycast, or set Obsidian CLI Path.
- **"rg not found".** Install ripgrep or set rg Path.

## Development

```sh
npm install
npm run dev
```

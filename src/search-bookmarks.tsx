import { Action, ActionPanel, closeMainWindow, Icon, List, open, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import fs from "fs/promises";
import path from "path";
import { NoVaults } from "./components/Unavailable";
import { cliIn, js } from "./lib/cli";
import { noteName } from "./lib/content";
import { useVaultSelection } from "./lib/hooks";
import { openAtPosition, uri } from "./lib/obsidian";
import { configPath, toAbs, Vault } from "./lib/vaults";

type Bookmark =
  | { type: "file"; path: string; subpath?: string; title?: string }
  | { type: "folder"; path: string; title?: string }
  | { type: "search"; query: string; title?: string }
  | { type: "url"; url: string; title?: string }
  | { type: "group"; title?: string; items?: Bookmark[] };

type Leaf = Exclude<Bookmark, { type: "group" }>;

interface Section {
  /** undefined for the ungrouped bookmarks. */
  title?: string;
  items: Leaf[];
}

/** Ungrouped bookmarks first, then one section per group ("Parent / Child" for nested groups), in Obsidian's order. */
function toSections(items: Bookmark[]): Section[] {
  const ungrouped: Leaf[] = [];
  const groups: Section[] = [];
  const walkGroup = (group: Extract<Bookmark, { type: "group" }>, parents: string[]) => {
    const names = [...parents, group.title || "Untitled group"];
    const section: Section = { title: names.join(" / "), items: [] };
    groups.push(section);
    for (const item of group.items ?? []) {
      if (item.type === "group") walkGroup(item, names);
      else section.items.push(item);
    }
  };
  for (const item of items) {
    if (item.type === "group") walkGroup(item, []);
    else ungrouped.push(item);
  }
  return [{ items: ungrouped }, ...groups];
}

async function loadBookmarks(vault: Vault | undefined): Promise<Section[]> {
  if (!vault) return [];
  try {
    const json = JSON.parse(await fs.readFile(configPath(vault, "bookmarks.json"), "utf8")) as { items?: Bookmark[] };
    return toSections(json.items ?? []);
  } catch {
    return [];
  }
}

function title(b: Leaf): string {
  if (b.title) return b.title;
  switch (b.type) {
    case "file":
      return `${noteName(b.path)}${b.subpath ?? ""}`;
    case "folder":
      return path.posix.basename(b.path) || b.path;
    case "search":
      return b.query;
    case "url":
      return b.url;
  }
}

const ICONS = { file: Icon.Document, folder: Icon.Folder, search: Icon.MagnifyingGlass, url: Icon.Globe };

async function revealFolder(vault: Vault, folder: string) {
  const code =
    `(() => { const f = app.vault.getAbstractFileByPath(${js(folder)}); ` +
    `const e = app.internalPlugins.getPluginById("file-explorer"); ` +
    `if (!f || !e || !e.enabled) return false; e.instance.revealInFolder(f); return true; })()`;
  const result = await cliIn(vault, ["eval", `code=console.log(JSON.stringify(${code}))`]);
  if (result.kind !== "ok" || result.value.trim() !== "true") {
    await showToast({ style: Toast.Style.Failure, title: "Could not reveal the folder in Obsidian" });
    return;
  }
  await open(uri.openVault(vault));
  await closeMainWindow();
}

function BookmarkActions({ vault, bookmark, isActive }: { vault: Vault; bookmark: Leaf; isActive: boolean }) {
  switch (bookmark.type) {
    case "file": {
      const abs = toAbs(vault, bookmark.path);
      const subpath = bookmark.subpath;
      return (
        <ActionPanel>
          {subpath ? (
            <Action
              title="Open in Obsidian"
              icon={Icon.AppWindow}
              onAction={() => openAtPosition(vault, bookmark.path, { subpath })}
            />
          ) : (
            <Action.Open title="Open in Obsidian" icon={Icon.AppWindow} target={uri.openPath(abs)} />
          )}
        </ActionPanel>
      );
    }
    case "folder": {
      const abs = toAbs(vault, bookmark.path);
      return (
        <ActionPanel>
          {isActive && (
            <Action
              title="Reveal in Obsidian"
              icon={Icon.AppWindow}
              onAction={() => revealFolder(vault, bookmark.path)}
            />
          )}
          <Action.ShowInFinder path={abs} />
        </ActionPanel>
      );
    }
    case "search":
      return (
        <ActionPanel>
          <Action.Open title="Search in Obsidian" icon={Icon.MagnifyingGlass} target={uri.search(vault, bookmark.query)} />
        </ActionPanel>
      );
    case "url":
      return (
        <ActionPanel>
          <Action.OpenInBrowser url={bookmark.url} />
        </ActionPanel>
      );
  }
}

function subtitle(b: Leaf): string | undefined {
  // The folder only, omitted at the vault root (the title already names the file).
  if (b.type === "file" || b.type === "folder") return path.posix.dirname(b.path).replace(/^\.$/, "") || undefined;
  if (b.type === "url" && b.title) return b.url;
  if (b.type === "search" && b.title) return b.query;
  return undefined;
}

export default function Command() {
  const selection = useVaultSelection();
  const { vault, isActive } = selection;
  const { data, isLoading } = usePromise(loadBookmarks, [vault], { execute: !selection.isLoading });

  if (!selection.isLoading && selection.vaults.length === 0) return <NoVaults />;
  const name = vault?.name ?? "";

  return (
    <List
      isLoading={selection.isLoading || isLoading}
      navigationTitle={name ? `Search Bookmarks in ${name}` : "Search Bookmarks"}
      searchBarPlaceholder={name ? `Search bookmarks in ${name}…` : "Search bookmarks…"}
      searchBarAccessory={selection.dropdown}
    >
      <List.EmptyView icon={Icon.Bookmark} title="No bookmarks" />
      {vault &&
        (data ?? []).map((section, i) => (
          <List.Section key={`${i}:${section.title ?? ""}`} title={section.title}>
            {section.items.map((b, j) => (
              <List.Item
                key={`${i}:${j}`}
                title={title(b)}
                subtitle={subtitle(b)}
                icon={ICONS[b.type]}
                actions={<BookmarkActions vault={vault} bookmark={b} isActive={isActive} />}
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}

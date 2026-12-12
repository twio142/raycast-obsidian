import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { NoteList } from "./components/NoteList";
import { NoActiveVault } from "./components/Unavailable";
import { CliResult, evalIn } from "./lib/cli";
import { loadExclusions } from "./lib/exclusions";
import { useActiveVault } from "./lib/hooks";
import { notesFromPaths } from "./lib/notes";
import { Vault } from "./lib/vaults";

interface Tag {
  /** Tag name without the leading `#`. */
  tag: string;
  /** Vault-relative paths of the notes with the tag. */
  paths: string[];
}

/**
 * Each note's tags (inline and frontmatter `tags`/`tag`), from Obsidian's metadata cache in one `eval`.
 * CLI `tags counts` can't be used: it counts excluded notes too, so the counting happens here after filtering.
 */
const NOTE_TAGS_EXPR = `app.vault.getMarkdownFiles().map(f => {
  const c = app.metadataCache.getFileCache(f) || {};
  const fm = c.frontmatter || {};
  let t = fm.tags != null ? fm.tags : fm.tag != null ? fm.tag : [];
  if (typeof t === "string") t = t.split(/[,\\s]+/);
  if (!Array.isArray(t)) t = [];
  const tags = (c.tags || []).map(x => x.tag)
    .concat(t.filter(x => typeof x === "string" && x))
    .map(x => x.replace(/^#/, ""))
    .filter(x => x);
  return [f.path, tags];
}).filter(x => x[1].length > 0)`.replace(/\s*\n\s*/g, " ");

async function loadTags(vault: Vault): Promise<CliResult<Tag[]>> {
  const result = await evalIn<[string, string[]][]>(vault, NOTE_TAGS_EXPR);
  if (result.kind !== "ok") return result;
  const ex = loadExclusions(vault);
  const byTag = new Map<string, Set<string>>();
  for (const [rel, tags] of result.value) {
    if (ex.test(rel)) continue;
    for (const tag of tags) {
      const paths = byTag.get(tag) ?? new Set<string>();
      paths.add(rel);
      byTag.set(tag, paths);
    }
  }
  const tags = [...byTag.entries()].map(([tag, paths]) => ({ tag, paths: [...paths] }));
  return { kind: "ok", value: tags.sort((a, b) => a.tag.localeCompare(b.tag)) };
}

export default function Command() {
  const { vault, failure, isLoading: vaultLoading } = useActiveVault();
  const { data, isLoading } = usePromise(loadTags, [vault!], { execute: !!vault });

  if (failure) return <NoActiveVault failure={failure} />;
  if (data && data.kind !== "ok") return <NoActiveVault failure={data} />;
  const tags = data?.kind === "ok" ? data.value : [];

  return (
    <List
      isLoading={vaultLoading || isLoading}
      navigationTitle={vault ? `Search Tags in ${vault.name}` : "Search Tags"}
      searchBarPlaceholder={vault ? `Search tags in ${vault.name}…` : "Search tags…"}
    >
      <List.EmptyView icon={Icon.Hashtag} title="No tags" />
      {vault &&
        tags.map((t) => (
          <List.Item
            key={t.tag}
            title={t.tag}
            icon={Icon.Hashtag}
            accessories={[{ text: String(t.paths.length) }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="List Notes with Tag"
                  icon={Icon.List}
                  target={<TagNotes vault={vault} tag={t} />}
                />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}

function TagNotes({ vault, tag }: { vault: Vault; tag: Tag }) {
  const notes = notesFromPaths(vault, tag.paths).sort((a, b) => b.mtime - a.mtime);
  return (
    <NoteList
      notes={notes}
      isActive
      navigationTitle={`Notes with ${tag.tag}`}
      searchBarPlaceholder={`Search notes with ${tag.tag}…`}
    />
  );
}

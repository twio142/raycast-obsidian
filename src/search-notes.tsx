import { Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { NoteActions } from "./components/NoteActions";
import { noteIcon, noteKeywords, useNoteDetail, useShowDetail } from "./components/NoteList";
import { NoVaults } from "./components/Unavailable";
import { LoadLinesResult, loadLines, searchLines } from "./lib/content";
import { useVaultSelection } from "./lib/hooks";
import { listNotes, Note } from "./lib/notes";
import { prefs } from "./lib/prefs";
import { Vault } from "./lib/vaults";

const TOP_LINES = 100;
const MAX_TITLE_CHARS = 200;

async function load(vault: Vault | undefined, isActive: boolean) {
  if (!vault) return undefined;
  const [listing, lines] = await Promise.all([
    listNotes(vault, isActive),
    prefs().contentSearch ? loadLines(vault) : Promise.resolve<LoadLinesResult | undefined>(undefined),
  ]);
  return { vault, ...listing, lines };
}

export default function Command() {
  const selection = useVaultSelection();
  const { vault, isActive } = selection;
  const { data, isLoading } = usePromise(load, [vault, isActive], { execute: !selection.isLoading });
  const [query, setQuery] = useState("");
  const [showDetail, setShowDetail] = useShowDetail();
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Only data for the selected vault counts (a stale load for another vault is ignored).
  const current = data && vault && data.vault.path === vault.path ? data : undefined;
  const notes = useMemo(() => (current?.notes ?? []).filter((n) => !deleted.has(n.path)), [current, deleted]);
  const notesByPath = useMemo(
    () => new Map(notes.map((n) => [n.path, { note: n, titleLower: n.title.toLowerCase(), mtime: n.mtime }])),
    [notes],
  );

  const lines = current?.lines;
  const { matches, total } = useMemo(
    () => (lines?.kind === "ok" ? searchLines(lines.lines, query, notesByPath, TOP_LINES) : { matches: [], total: 0 }),
    [lines, query, notesByPath],
  );

  const selectedNote: Note | undefined = useMemo(() => {
    if (!selectedId) return notes[0];
    const path = selectedId.startsWith("line:") ? selectedId.slice(5).replace(/:\d+$/, "") : selectedId;
    return notesByPath.get(path)?.note;
  }, [selectedId, notes, notesByPath]);
  const detail = useNoteDetail(selectedNote, showDetail);

  if (!selection.isLoading && selection.vaults.length === 0) return <NoVaults />;

  const name = vault?.name ?? "";
  const toggleDetail = () => setShowDetail(!showDetail);
  const onDeleted = (n: Note) => setDeleted((s) => new Set(s).add(n.path));
  const detailFor = (note: Note) =>
    note === selectedNote ? <List.Item.Detail markdown={detail.markdown} isLoading={detail.isLoading} /> : undefined;

  const contentNote =
    query && lines?.kind === "no-rg"
      ? "rg not found: content search is unavailable. Set its path in the extension preferences."
      : query && lines?.kind === "error"
        ? `Content search failed: ${lines.message}`
        : undefined;

  return (
    <List
      isLoading={selection.isLoading || isLoading}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelectedId}
      isShowingDetail={showDetail && notes.length > 0}
      navigationTitle={name ? `Search Notes in ${name}` : "Search Notes"}
      searchBarPlaceholder={name ? `Search notes in ${name}…` : "Search notes…"}
      searchBarAccessory={selection.dropdown}
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title="No matching notes" description={contentNote} />
      <List.Section title="Notes">
        {notes.map((note) => (
          <List.Item
            key={note.path}
            id={note.path}
            title={note.title}
            subtitle={note.folder || undefined}
            keywords={noteKeywords(note)}
            icon={noteIcon(note)}
            quickLook={{ path: note.abs, name: note.title }}
            detail={detailFor(note)}
            actions={
              <NoteActions note={note} isActive={isActive} onToggleDetail={toggleDetail} onDeleted={onDeleted} />
            }
          />
        ))}
      </List.Section>
      {query && (
        <List.Section
          title="Lines"
          subtitle={contentNote ?? (total > matches.length ? `${matches.length} of ${total}` : `${total}`)}
        >
          {matches.map(({ line, column }) => {
            const note = notesByPath.get(line.path)!.note;
            return (
              <List.Item
                key={line.id}
                id={`line:${line.id}`}
                title={line.text.length > MAX_TITLE_CHARS ? `${line.text.slice(0, MAX_TITLE_CHARS)}…` : line.text}
                subtitle={`${note.title}:${line.line}`}
                // The query as keyword makes Raycast's filter keep every rendered match, in this order.
                keywords={[query]}
                icon={Icon.Text}
                quickLook={{ path: note.abs, name: note.title }}
                detail={detailFor(note)}
                actions={
                  <NoteActions
                    note={note}
                    isActive={isActive}
                    onToggleDetail={toggleDetail}
                    onDeleted={onDeleted}
                    match={{ line: line.line - 1, column, length: query.length }}
                  />
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

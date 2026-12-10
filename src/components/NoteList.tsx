import { Icon, Image, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import fs from "fs/promises";
import { useState } from "react";
import { Note } from "../lib/notes";
import { pinyinKeywords } from "../lib/pinyin";
import { prefs } from "../lib/prefs";
import { NoteActions } from "./NoteActions";

const MAX_DETAIL_CHARS = 50_000;

/** The detail panel's on/off state, remembered across runs. */
export function useShowDetail() {
  return useCachedState("show-detail", false);
}

/** Markdown for the detail panel of the selected note, read on selection. */
export function useNoteDetail(note: Note | undefined, enabled: boolean) {
  const { data, isLoading } = usePromise(
    async (abs: string | undefined, ext: string | undefined) => {
      if (!abs) return "";
      if (ext !== "md") {
        const stat = await fs.stat(abs);
        return `**${abs}**\n\nModified ${new Date(stat.mtimeMs).toLocaleString()}`;
      }
      const text = await fs.readFile(abs, "utf8");
      return text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}\n\n…` : text;
    },
    [enabled ? note?.abs : undefined, note?.ext],
  );
  return { markdown: data ?? "", isLoading };
}

/** Icon by file type: note, canvas, base, or any other attachment (links can point to images, PDFs, ...). */
export function noteIcon(note: Note): Image.ImageLike {
  switch (note.ext as string) {
    case "md":
      return Icon.Document;
    case "canvas":
      return Icon.AppWindowGrid3x3;
    case "base":
      return Icon.AppWindowList;
    default:
      return Icon.Paperclip;
  }
}

export function noteKeywords(note: Note): string[] | undefined {
  return prefs().pinyin ? pinyinKeywords(note.title) : undefined;
}

/** A plain list of notes with note actions and the detail panel (used for tag notes, links and backlinks). */
export function NoteList(props: {
  notes: Note[];
  isActive: boolean;
  isLoading?: boolean;
  navigationTitle?: string;
  searchBarPlaceholder?: string;
  emptyTitle?: string;
  emptyIcon?: Image.ImageLike;
}) {
  const [showDetail, setShowDetail] = useShowDetail();
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const notes = props.notes.filter((n) => !deleted.has(n.path));
  const selected = notes.find((n) => n.path === selectedId) ?? notes[0];
  const detail = useNoteDetail(selected, showDetail);

  return (
    <List
      isLoading={props.isLoading}
      isShowingDetail={showDetail && notes.length > 0}
      navigationTitle={props.navigationTitle}
      searchBarPlaceholder={props.searchBarPlaceholder}
      onSelectionChange={setSelectedId}
    >
      <List.EmptyView icon={props.emptyIcon ?? Icon.Document} title={props.emptyTitle ?? "No notes"} />
      {notes.map((note) => (
        <List.Item
          key={note.path}
          id={note.path}
          title={note.title}
          subtitle={note.folder || undefined}
          icon={noteIcon(note)}
          keywords={noteKeywords(note)}
          quickLook={{ path: note.abs, name: note.title }}
          detail={
            note === selected ? <List.Item.Detail markdown={detail.markdown} isLoading={detail.isLoading} /> : undefined
          }
          actions={
            <NoteActions
              note={note}
              isActive={props.isActive}
              onToggleDetail={() => setShowDetail(!showDetail)}
              onDeleted={(n) => setDeleted((s) => new Set(s).add(n.path))}
            />
          }
        />
      ))}
    </List>
  );
}

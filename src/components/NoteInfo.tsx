import { Action, ActionPanel, Detail, Icon, Image, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { cliIn, CliResult, describe, parseJson } from "../lib/cli";
import { Note, notesFromPaths } from "../lib/notes";
import { NoteList } from "./NoteList";

/** "No links found." and the like: printed instead of output (even with format=json). */
const NOTHING_FOUND = /^No [\w ]+ found\.$/;

function emptyMessages(out: CliResult<string>): CliResult<string> {
  return out.kind === "ok" && NOTHING_FOUND.test(out.value.trim()) ? { kind: "ok", value: "" } : out;
}

function failureMarkdown(result: CliResult<unknown>): string {
  const { title, hint } = describe(result);
  return `# ${title}\n\n${hint}`;
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (value && typeof value === "object") return JSON.stringify(value);
  return String(value ?? "");
}

/** Icon by the kind of value, like Obsidian's property types. */
function valueIcon(key: string, value: unknown): Image.ImageLike {
  if (key === "tags" || key === "tag") return Icon.Tag;
  if (typeof value === "boolean") return value ? Icon.CheckCircle : Icon.Circle;
  if (typeof value === "number") return Icon.Calculator;
  if (typeof value === "string") {
    if (/^\[\[.*\]\]$/.test(value)) return Icon.Link;
    if (/^https?:\/\//.test(value)) return Icon.Globe;
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return Icon.Calendar;
  }
  return Icon.ShortParagraph;
}

export function Properties({ note }: { note: Note }) {
  const { data, isLoading } = usePromise(async () =>
    parseJson<Record<string, unknown>>(
      emptyMessages(await cliIn(note.vault, ["properties", `path=${note.path}`, "format=json"])),
      {},
    ),
  );
  const title = `Properties of ${note.title}`;
  if (data && data.kind !== "ok") return <Detail navigationTitle={title} markdown={failureMarkdown(data)} />;
  const entries = Object.entries(data?.kind === "ok" ? (data.value ?? {}) : {});
  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Search properties…">
      <List.EmptyView icon={Icon.List} title="No properties" />
      {entries.map(([key, value]) => {
        // One section per property, one item per value; an empty property still shows (a section needs an item).
        const values = (Array.isArray(value) ? value : [value]).filter((v) => v !== null && v !== "");
        return (
          <List.Section key={key} title={key}>
            {values.length === 0 ? (
              <List.Item id={`${key}:empty`} title="Empty" icon={Icon.Minus} keywords={[key]} />
            ) : (
              values.map((v, i) => (
                <List.Item
                  key={`${key}:${i}`}
                  id={`${key}:${i}`}
                  title={formatValue(v)}
                  icon={valueIcon(key, v)}
                  // The property name as keyword: searching for it keeps all its values.
                  keywords={[key]}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Value" content={formatValue(v)} />
                    </ActionPanel>
                  }
                />
              ))
            )}
          </List.Section>
        );
      })}
    </List>
  );
}

/** Paths from a backlinks JSON result, whatever its shape: strings, objects with a file/path field, or a path-keyed object. */
function pathsFrom(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((x) => {
        if (typeof x === "string") return x;
        if (x && typeof x === "object") {
          const o = x as Record<string, unknown>;
          const p = o.file ?? o.path ?? o.source;
          return typeof p === "string" ? p : undefined;
        }
        return undefined;
      })
      .filter((x): x is string => !!x);
  }
  if (value && typeof value === "object") return Object.keys(value);
  return [];
}

function LinkedNotes({ note, kind }: { note: Note; kind: "links" | "backlinks" }) {
  const { data, isLoading } = usePromise(async (): Promise<CliResult<string[]>> => {
    if (kind === "links") {
      const out = emptyMessages(await cliIn(note.vault, ["links", `path=${note.path}`]));
      if (out.kind !== "ok") return out;
      return { kind: "ok", value: out.value.split("\n").map((s) => s.trim()).filter(Boolean) };
    }
    const out = parseJson<unknown>(
      emptyMessages(await cliIn(note.vault, ["backlinks", `path=${note.path}`, "format=json"])),
      [],
    );
    if (out.kind !== "ok") return out;
    return { kind: "ok", value: pathsFrom(out.value) };
  });
  const title = `${kind === "links" ? "Links" : "Backlinks"} of ${note.title}`;
  if (data && data.kind !== "ok") return <Detail navigationTitle={title} markdown={failureMarkdown(data)} />;
  const paths = [...new Set(data?.kind === "ok" ? data.value : [])];
  return (
    <NoteList
      notes={notesFromPaths(note.vault, paths)}
      isActive
      isLoading={isLoading}
      navigationTitle={title}
      searchBarPlaceholder={`Search ${kind}…`}
      emptyTitle={kind === "links" ? "No links" : "No backlinks"}
      emptyIcon={kind === "links" ? Icon.Link : Icon.ArrowLeft}
    />
  );
}

export const Links = ({ note }: { note: Note }) => <LinkedNotes note={note} kind="links" />;
export const Backlinks = ({ note }: { note: Note }) => <LinkedNotes note={note} kind="backlinks" />;

import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  trash,
  useNavigation,
} from "@raycast/api";
import fs from "fs/promises";
import { cliContent, cliIn } from "../lib/cli";
import { Note } from "../lib/notes";
import { openAtPosition, uri } from "../lib/obsidian";
import { prefs } from "../lib/prefs";
import { Backlinks, Links, Properties } from "./NoteInfo";
import { TaskList } from "./TaskList";

export interface NoteActionsProps {
  note: Note;
  /** The note's vault is the active vault: CLI actions are shown. */
  isActive: boolean;
  onToggleDetail: () => void;
  onDeleted?: (note: Note) => void;
  /** For content matches: where "Open Match in Obsidian" puts the cursor. */
  match?: { line: number; column: number; length: number };
}

export function NoteActions({ note, isActive, onToggleDetail, onDeleted, match }: NoteActionsProps) {
  const isMarkdown = note.ext === "md";
  const openAction = (
    <Action.Open title="Open in Obsidian" target={uri.openPath(note.abs)} icon={Icon.AppWindow} />
  );
  const openMatch = match ? (
    <Action
      title="Open Match in Obsidian"
      icon={Icon.Center}
      onAction={() => openAtPosition(note.vault, note.path, match)}
    />
  ) : null;
  const quickLook = <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />;
  const primary =
    prefs().primaryAction === "quicklook" ? (
      <>
        {quickLook}
        {openMatch}
        {openAction}
      </>
    ) : (
      <>
        {openMatch}
        {openAction}
        {quickLook}
      </>
    );

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        <Action
          title="Toggle Detail"
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["cmd"], key: "d" }}
          onAction={onToggleDetail}
        />
      </ActionPanel.Section>
      {isMarkdown && (
        <ActionPanel.Section>
          <Action.Push
            title="Append Text"
            icon={Icon.Plus}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
            target={<AppendForm note={note} isActive={isActive} />}
          />
          {isActive && (
            <>
              <Action.Push
                title="List Properties"
                icon={Icon.List}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                target={<Properties note={note} />}
              />
              <Action.Push
                title="List Links"
                icon={Icon.Link}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
                target={<Links note={note} />}
              />
              <Action.Push
                title="List Backlinks"
                icon={Icon.ArrowLeft}
                shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                target={<Backlinks note={note} />}
              />
              <Action.Push
                title="List Tasks"
                icon={Icon.CheckCircle}
                shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                target={<TaskList vault={note.vault} file={note.path} />}
              />
            </>
          )}
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        <Action
          title="Delete"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => deleteNote(note, isActive, onDeleted)}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

async function deleteNote(note: Note, isActive: boolean, onDeleted?: (note: Note) => void) {
  const confirmed = await confirmAlert({
    title: `Delete "${note.title}"?`,
    message: isActive ? "It moves to Obsidian's trash." : "It moves to the system trash.",
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting…" });
  try {
    let viaCli = false;
    if (isActive) {
      const result = await cliIn(note.vault, ["delete", `path=${note.path}`]);
      if (result.kind === "error") throw new Error(result.message);
      viaCli = result.kind === "ok";
    }
    if (!viaCli) await trash(note.abs);
    toast.style = Toast.Style.Success;
    toast.title = `Deleted "${note.title}"`;
    onDeleted?.(note);
  } catch (e) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not delete the note";
    toast.message = e instanceof Error ? e.message : String(e);
  }
}

function AppendForm({ note, isActive }: { note: Note; isActive: boolean }) {
  const { pop } = useNavigation();

  async function submit({ text }: { text: string }) {
    if (!text.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Nothing to append" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Appending…" });
    try {
      let done = false;
      if (isActive) {
        const result = await cliIn(note.vault, ["append", `path=${note.path}`, `content=${cliContent(text)}`]);
        if (result.kind === "error") throw new Error(result.message);
        done = result.kind === "ok";
      }
      if (!done) {
        const current = await fs.readFile(note.abs, "utf8");
        const separator = current === "" || current.endsWith("\n") ? "" : "\n";
        await fs.appendFile(note.abs, `${separator}${text}${text.endsWith("\n") ? "" : "\n"}`);
      }
      toast.style = Toast.Style.Success;
      toast.title = `Appended to "${note.title}"`;
      pop();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not append";
      toast.message = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <Form
      navigationTitle={`Append to ${note.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Append" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="text" title="Text" autoFocus />
    </Form>
  );
}

import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import path from "path";
import { cliIn, CliResult, describe, parseJson } from "../lib/cli";
import { noteName } from "../lib/content";
import { loadExclusions } from "../lib/exclusions";
import { openAtPosition } from "../lib/obsidian";
import { Vault } from "../lib/vaults";
import { NoActiveVault } from "./Unavailable";

interface Task {
  status: string;
  /** The raw line, including the "- [ ] " prefix. */
  text: string;
  file: string;
  line: number;
}

type Filter = "todo" | "done" | "all";

const isDone = (t: Task) => t.status === "x" || t.status === "X";
const label = (t: Task) => t.text.replace(/^\s*(?:[-*+]|\d+[.)])\s+\[.\]\s?/, "").trim();

async function loadTasks(vault: Vault): Promise<CliResult<Task[]>> {
  const result = parseJson<{ status: string; text: string; file: string; line: string | number }[]>(
    await cliIn(vault, ["tasks", "verbose", "format=json"], { empty: ["No tasks found."] }),
    [],
  );
  if (result.kind !== "ok") return result;
  const ex = loadExclusions(vault);
  return {
    kind: "ok",
    value: result.value.filter((t) => !ex.test(t.file)).map((t) => ({ ...t, line: Number(t.line) })),
  };
}

/**
 * Tasks of the vault, or of one note when `file` is set (filtered from the same `tasks` call), with a
 * Todo / Done / All dropdown.
 */
export function TaskList({ vault, file }: { vault: Vault; file?: string }) {
  const { data, isLoading, revalidate } = usePromise(loadTasks, [vault]);
  const [filter, setFilter] = useState<Filter>("todo");

  const sections = useMemo(() => {
    const tasks = (data?.kind === "ok" ? data.value : []).filter((t) => !file || t.file === file);
    const shown = tasks.filter((t) => filter === "all" || (filter === "done") === isDone(t));
    const byFile = new Map<string, Task[]>();
    for (const t of shown) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);
    return [...byFile.entries()];
  }, [data, filter]);

  if (data && data.kind !== "ok") return <NoActiveVault failure={data} />;

  async function toggle(task: Task) {
    const result = await cliIn(vault, ["task", `ref=${task.file}:${task.line}`, "toggle"]);
    if (result.kind === "ok") {
      await showToast({ style: Toast.Style.Success, title: isDone(task) ? "Marked as todo" : "Marked as done" });
      revalidate();
    } else {
      const { title, hint } = describe(result);
      await showToast({ style: Toast.Style.Failure, title, message: hint });
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={file ? `Tasks in ${noteName(file)}` : `Search Tasks in ${vault.name}`}
      searchBarPlaceholder={file ? `Search tasks in ${noteName(file)}…` : `Search tasks in ${vault.name}…`}
      searchBarAccessory={
        <List.Dropdown id={file ? "note-task-filter" : "task-filter"} tooltip="Show" storeValue defaultValue="todo" onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item value="todo" title="Todo" />
          <List.Dropdown.Item value="done" title="Done" />
          <List.Dropdown.Item value="all" title="All" />
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.CheckCircle} title="No tasks" />
      {sections.map(([taskFile, tasks]) => (
        <List.Section
          key={taskFile}
          // A single note's list needs no header; otherwise the note name, and its folder unless at the root.
          title={file ? undefined : noteName(taskFile)}
          subtitle={file ? undefined : path.posix.dirname(taskFile).replace(/^\.$/, "") || undefined}
        >
          {tasks.map((task) => (
            <List.Item
              key={`${task.file}:${task.line}`}
              title={label(task) || task.text}
              icon={isDone(task) ? Icon.CheckCircle : task.status === " " ? Icon.Circle : Icon.CircleEllipsis}
              keywords={[noteName(taskFile)]}
              accessories={[{ text: `Line ${task.line}` }]}
              actions={
                <ActionPanel>
                  <Action
                    title={isDone(task) ? "Mark as Todo" : "Mark as Done"}
                    icon={isDone(task) ? Icon.Circle : Icon.CheckCircle}
                    onAction={() => toggle(task)}
                  />
                  <Action
                    title="Open in Obsidian"
                    icon={Icon.AppWindow}
                    shortcut={{ modifiers: ["cmd"], key: "o" }}
                    onAction={() => openAtPosition(vault, task.file, { line: task.line - 1, column: 0, length: 0 })}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

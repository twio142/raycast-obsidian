import { Action, ActionPanel, Form, getPreferenceValues, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import fs from "fs/promises";
import { cliContent, cliIn } from "./lib/cli";
import { loadExclusions } from "./lib/exclusions";
import { useVaultSelection } from "./lib/hooks";
import { globFolders } from "./lib/notes";
import { uri } from "./lib/obsidian";
import { toAbs, Vault } from "./lib/vaults";

interface Values {
  title: string;
  folder: string;
  content: string;
}

/** Folders of the vault, root first. CLI `folders` when the vault is active, else the filesystem. */
async function loadFolders(vault: Vault | undefined, isActive: boolean): Promise<string[]> {
  if (!vault) return [];
  if (isActive) {
    const result = await cliIn(vault, ["folders"]);
    if (result.kind === "ok") {
      const ex = loadExclusions(vault);
      const folders = result.value
        .split("\n")
        .map((s) => s.trim().replace(/\/+$/, ""))
        .filter((s) => s && s !== "/" && !ex.test(s))
        .sort((a, b) => a.localeCompare(b));
      return ["", ...folders];
    }
  }
  return ["", ...(await globFolders(vault))];
}

export default function Command() {
  const selection = useVaultSelection();
  const { vault, isActive } = selection;
  const { data: folders, isLoading } = usePromise(loadFolders, [vault, isActive], { execute: !selection.isLoading });
  const { openAfterCreate } = getPreferenceValues<{ openAfterCreate: boolean }>();

  async function submit(values: Values) {
    if (!vault) return;
    const title = values.title.trim();
    if (!title) {
      await showToast({ style: Toast.Style.Failure, title: "The note needs a title" });
      return;
    }
    if (/[\\/:]/.test(title)) {
      await showToast({ style: Toast.Style.Failure, title: "Titles can't contain / \\ or :" });
      return;
    }
    const rel = values.folder ? `${values.folder}/${title}.md` : `${title}.md`;
    const abs = toAbs(vault, rel);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating…" });
    try {
      const exists = await fs.stat(abs).then(
        () => true,
        () => false,
      );
      if (exists) throw new Error(`"${rel}" already exists`);
      let created = false;
      if (isActive) {
        const result = await cliIn(vault, ["create", `path=${rel}`, `content=${cliContent(values.content)}`]);
        if (result.kind === "error") throw new Error(result.message);
        created = result.kind === "ok";
      }
      if (!created) await fs.writeFile(abs, values.content, { flag: "wx" });
      toast.style = Toast.Style.Success;
      toast.title = `Created "${title}"`;
      if (openAfterCreate) await open(uri.openPath(abs));
      await popToRoot({ clearSearchBar: true });
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not create the note";
      toast.message = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <Form
      isLoading={selection.isLoading || isLoading}
      navigationTitle={vault ? `Create Note in ${vault.name}` : "Create Note"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Note" icon={Icon.NewDocument} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {selection.formField}
      <Form.TextField id="title" title="Title" placeholder="Note title" autoFocus />
      <Form.Dropdown id="folder" title="Folder" key={vault?.path ?? ""}>
        {(folders ?? [""]).map((f) => (
          <Form.Dropdown.Item key={f} value={f} title={f || "/ (vault root)"} icon={Icon.Folder} />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="content" title="Content" />
    </Form>
  );
}

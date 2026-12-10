import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { NoVaults } from "./components/Unavailable";
import { activeVaultPath } from "./lib/cli";
import { uri } from "./lib/obsidian";
import { listVaults, samePath } from "./lib/vaults";

export default function Command() {
  const vaults = useMemo(listVaults, []);
  const { data: active } = usePromise(activeVaultPath);
  const activePath = active?.kind === "ok" ? active.value : undefined;

  if (vaults.length === 0) return <NoVaults />;

  return (
    <List searchBarPlaceholder="Search vaults…">
      <List.EmptyView icon={Icon.Folder} title="No matching vaults" />
      {vaults.map((vault) => (
        <List.Item
          key={vault.path}
          title={vault.name}
          subtitle={vault.path}
          icon={Icon.Folder}
          accessories={activePath && samePath(activePath, vault.path) ? [{ tag: "Active" }] : undefined}
          actions={
            <ActionPanel>
              <Action.Open title="Open in Obsidian" icon={Icon.AppWindow} target={uri.openVault(vault)} />
              <Action.ShowInFinder path={vault.path} />
              <Action.CopyToClipboard title="Copy Path" content={vault.path} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

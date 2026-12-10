import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { CliResult, describe } from "../lib/cli";
import { uri } from "../lib/obsidian";
import { listVaults } from "../lib/vaults";

/** Empty view for CLI-only commands when there is no active vault (or the CLI can't be used). */
export function NoActiveVault({ failure }: { failure: CliResult<unknown> }) {
  const { title, hint } = describe(failure);
  const vaults = listVaults();
  return (
    <List>
      <List.EmptyView
        icon={Icon.Plug}
        title={title}
        description={`${hint}\nThis command needs a vault open in Obsidian.`}
        actions={
          <ActionPanel>
            {vaults.length === 1 ? (
              <Action.Open title={`Open ${vaults[0].name}`} target={uri.openVault(vaults[0])} icon={Icon.AppWindow} />
            ) : vaults.length > 1 ? (
              <ActionPanel.Submenu title="Open Vault" icon={Icon.AppWindow}>
                {vaults.map((v) => (
                  <Action.Open key={v.path} title={v.name} target={uri.openVault(v)} />
                ))}
              </ActionPanel.Submenu>
            ) : null}
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

/** Empty view when no vault was found. */
export function NoVaults() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Folder}
        title="No vaults found"
        description="Open a vault in Obsidian once, or set Vault Paths in the extension preferences."
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

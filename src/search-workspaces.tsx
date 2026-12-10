import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { NoVaults } from "./components/Unavailable";
import { useVaultSelection } from "./lib/hooks";
import { loadWorkspace } from "./lib/obsidian";
import { configPath, hasAdvancedUri, isCorePluginEnabled, readJson, Vault } from "./lib/vaults";

interface Workspaces {
  enabled: boolean;
  names: string[];
  active?: string;
}

async function loadWorkspaces(vault: Vault | undefined): Promise<Workspaces> {
  if (!vault) return { enabled: false, names: [] };
  if (!isCorePluginEnabled(vault, "workspaces")) return { enabled: false, names: [] };
  const json = readJson<{ workspaces?: Record<string, unknown>; active?: string }>(configPath(vault, "workspaces.json"));
  return { enabled: true, names: Object.keys(json?.workspaces ?? {}), active: json?.active };
}

export default function Command() {
  const selection = useVaultSelection();
  const { vault, isActive } = selection;
  const { data, isLoading } = usePromise(loadWorkspaces, [vault], { execute: !selection.isLoading });

  if (!selection.isLoading && selection.vaults.length === 0) return <NoVaults />;
  const name = vault?.name ?? "";

  return (
    <List
      isLoading={selection.isLoading || isLoading}
      navigationTitle={name ? `Search Workspaces in ${name}` : "Search Workspaces"}
      searchBarPlaceholder={name ? `Search workspaces in ${name}…` : "Search workspaces…"}
      searchBarAccessory={selection.dropdown}
    >
      {data && !data.enabled ? (
        <List.EmptyView
          icon={Icon.Plug}
          title="Workspaces plugin is off"
          description="Turn on the core Workspaces plugin in Obsidian Settings > Core plugins."
        />
      ) : (
        <List.EmptyView icon={Icon.AppWindowSidebarLeft} title="No workspaces" />
      )}
      {vault &&
        data?.names.map((ws) => (
          <List.Item
            key={ws}
            title={ws}
            icon={Icon.AppWindowSidebarLeft}
            accessories={ws === data.active ? [{ tag: "Active" }] : undefined}
            actions={
              <ActionPanel>
                <Action
                  title="Load Workspace"
                  icon={Icon.AppWindow}
                  onAction={() => loadWorkspace(vault, ws, isActive, hasAdvancedUri(vault))}
                />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}

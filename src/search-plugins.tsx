import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useFetch, usePromise } from "@raycast/utils";
import fs from "fs/promises";
import path from "path";
import { useMemo, useState } from "react";
import { NoVaults } from "./components/Unavailable";
import { useVaultSelection } from "./lib/hooks";
import { uri } from "./lib/obsidian";
import { configPath, Vault } from "./lib/vaults";

const RELEASES = "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master";
/** Raycast can't filter ~11k items itself (it froze at 10k), so the marketplace is filtered here and only this many render. */
const TOP_MARKETPLACE = 100;

interface Manifest {
  id: string;
  name: string;
  version?: string;
  author?: string;
  description?: string;
}

interface MarketplacePlugin {
  id: string;
  name: string;
  author: string;
  description: string;
  repo: string;
}

/** Installed plugins from `<config>/plugins/*\/manifest.json`, keyed by manifest id. */
async function scanInstalled(vault: Vault | undefined): Promise<Manifest[]> {
  if (!vault) return [];
  const dir = configPath(vault, "plugins");
  let folders: string[];
  try {
    folders = await fs.readdir(dir);
  } catch {
    return [];
  }
  const byId = new Map<string, Manifest>();
  await Promise.all(
    folders.map(async (folder) => {
      try {
        const m = JSON.parse(await fs.readFile(path.join(dir, folder, "manifest.json"), "utf8")) as Manifest;
        if (typeof m.id === "string" && m.id && typeof m.name === "string") byId.set(m.id, m);
      } catch {
        // no valid manifest: skip
      }
    }),
  );
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Name only: exact match, then prefix, then substring; 0 for no match. */
function nameScore(name: string, q: string): number {
  const n = name.toLowerCase();
  return n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1 : 0;
}

export default function Command() {
  const selection = useVaultSelection();
  const { vault } = selection;
  const { data: installed, isLoading } = usePromise(scanInstalled, [vault], { execute: !selection.isLoading });
  // raw.githubusercontent.com serves JSON as text/plain, so useFetch would not parse it: parse explicitly.
  const { data: marketData, isLoading: marketLoading } = useFetch<MarketplacePlugin[], undefined>(
    `${RELEASES}/community-plugins.json`,
    {
      keepPreviousData: true,
      async parseResponse(response) {
        const json: unknown = JSON.parse(await response.text());
        return Array.isArray(json) ? (json as MarketplacePlugin[]) : [];
      },
    },
  );
  const marketplace = Array.isArray(marketData) ? marketData : undefined;
  const { data: statsData } = useFetch<Record<string, number>, undefined>(`${RELEASES}/community-plugin-stats.json`, {
    keepPreviousData: true,
    async parseResponse(response) {
      const json = JSON.parse(await response.text()) as Record<string, { downloads?: number }>;
      return Object.fromEntries(Object.entries(json).map(([id, s]) => [id, s?.downloads ?? 0]));
    },
  });
  const stats = statsData && typeof statsData === "object" ? statsData : undefined;
  const [query, setQuery] = useState("");

  const byId = useMemo(() => new Map((marketplace ?? []).map((p) => [p.id, p])), [marketplace]);
  const installedIds = useMemo(() => new Set((installed ?? []).map((m) => m.id)), [installed]);

  const q = query.trim().toLowerCase();
  // Both sections are filtered here, by name only; the launcher's own filter would also match descriptions.
  const installedShown = useMemo(
    () =>
      (installed ?? [])
        .map((m) => ({ m, score: nameScore(m.name, q) }))
        .filter((x) => !q || x.score > 0)
        .sort((a, b) => b.score - a.score || a.m.name.localeCompare(b.m.name))
        .map((x) => x.m),
    [installed, q],
  );

  const { shown, total } = useMemo(() => {
    const downloads = (p: MarketplacePlugin) => stats?.[p.id] ?? 0;
    const candidates = (marketplace ?? []).filter((p) => !installedIds.has(p.id));
    const matching = q
      ? candidates
          .map((p) => ({ p, score: nameScore(p.name, q) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score || downloads(b.p) - downloads(a.p))
          .map((x) => x.p)
      : [];
    return { shown: matching.slice(0, TOP_MARKETPLACE), total: matching.length };
  }, [marketplace, stats, q, installedIds]);

  if (!selection.isLoading && selection.vaults.length === 0) return <NoVaults />;
  const name = vault?.name ?? "";

  const actions = (id: string) => {
    const repo = byId.get(id)?.repo;
    return (
      <ActionPanel>
        <Action.Open title="Show in Obsidian" icon={Icon.AppWindow} target={uri.showPlugin(id)} />
        {repo && <Action.OpenInBrowser title="Open Repository" url={`https://github.com/${repo}`} />}
      </ActionPanel>
    );
  };

  return (
    <List
      isLoading={selection.isLoading || isLoading || marketLoading}
      filtering={{ keepSectionOrder: true }}
      onSearchTextChange={setQuery}
      navigationTitle={name ? `Search Plugins in ${name}` : "Search Plugins"}
      searchBarPlaceholder={name ? `Search plugins in ${name}…` : "Search plugins…"}
      searchBarAccessory={selection.dropdown}
    >
      <List.EmptyView icon={Icon.Plug} title={q ? "No matching plugins" : "No plugins installed"} />
      <List.Section title="Installed">
        {installedShown.map((m) => (
          <List.Item
            key={`installed:${m.id}`}
            title={m.name}
            subtitle={m.description}
            icon={Icon.Plug}
            keywords={query ? [query] : undefined}
            accessories={[{ text: m.version }]}
            actions={actions(m.id)}
          />
        ))}
      </List.Section>
      {q && (
        <List.Section
          title="Marketplace"
          subtitle={total > shown.length ? `${shown.length} of ${total}` : String(total)}
        >
          {shown.map((p) => (
            <List.Item
              key={`market:${p.id}`}
              title={p.name}
              subtitle={p.description}
              icon={Icon.Download}
              // Already filtered here: the query as keyword keeps every rendered item, in this order.
              keywords={query ? [query] : undefined}
              accessories={[
                { text: p.author },
                ...(stats?.[p.id] ? [{ text: `${stats[p.id].toLocaleString()} ↓` }] : []),
              ]}
              actions={actions(p.id)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

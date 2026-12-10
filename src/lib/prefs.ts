import { getPreferenceValues } from "@raycast/api";

export interface Prefs {
  vaultPaths?: string;
  configFolder?: string;
  excludedFolders?: string;
  cliPath?: string;
  // Search Notes options: missing in other commands, which use the defaults (Open in Obsidian, no pinyin).
  primaryAction?: "open" | "quicklook";
  contentSearch?: boolean;
  rgPath?: string;
  pinyin?: boolean;
}

export const prefs = () => getPreferenceValues<Prefs>();

export function configFolder(): string {
  return prefs().configFolder?.trim() || ".obsidian";
}

/** Splits a comma-separated setting, trimming entries and dropping empty ones. */
export function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

import { Form, List } from "@raycast/api";
import type { ComponentProps } from "react";
import { usePromise } from "@raycast/utils";
import { ReactElement, useMemo, useState } from "react";
import { activeVaultPath, CliResult } from "./cli";
import { listVaults, samePath, Vault, vaultForPath } from "./vaults";

export interface VaultSelection {
  vaults: Vault[];
  /** The selected vault; undefined while loading or when there is no vault. */
  vault?: Vault;
  /** True when the selected vault is the active vault, so the CLI can be used. */
  isActive: boolean;
  activePath?: string;
  isLoading: boolean;
  /** Search bar dropdown, only with more than one vault. */
  dropdown?: ReactElement<ComponentProps<typeof List.Dropdown>>;
  /** Form field, only with more than one vault. */
  formField?: ReactElement;
}

/** The active vault (identity check) and, with more than one vault, a remembered vault dropdown. */
export function useVaultSelection(): VaultSelection {
  const vaults = useMemo(listVaults, []);
  const { data: active, isLoading: activeLoading } = usePromise(activeVaultPath);
  const activePath = active?.kind === "ok" ? active.value : undefined;
  const [selectedPath, setSelectedPath] = useState<string>();

  const multiple = vaults.length > 1;
  const vault = multiple
    ? selectedPath
      ? (vaults.find((v) => samePath(v.path, selectedPath)) ?? vaults[0])
      : undefined
    : vaults[0];
  const isActive = !!vault && !!activePath && samePath(vault.path, activePath);
  const defaultValue = (activePath && vaults.find((v) => samePath(v.path, activePath))?.path) ?? vaults[0]?.path;

  // Rendered only once the active vault is known, so it can be the initial choice; storeValue remembers the last one.
  const dropdown =
    multiple && !activeLoading ? (
      <List.Dropdown tooltip="Vault" storeValue defaultValue={defaultValue} onChange={setSelectedPath}>
        {vaults.map((v) => (
          <List.Dropdown.Item key={v.path} value={v.path} title={v.name} />
        ))}
      </List.Dropdown>
    ) : undefined;
  const formField =
    multiple && !activeLoading ? (
      <Form.Dropdown id="vault" title="Vault" storeValue defaultValue={defaultValue} onChange={setSelectedPath}>
        {vaults.map((v) => (
          <Form.Dropdown.Item key={v.path} value={v.path} title={v.name} />
        ))}
      </Form.Dropdown>
    ) : undefined;

  return {
    vaults,
    vault,
    isActive,
    activePath,
    isLoading: activeLoading || (multiple && !vault),
    dropdown,
    formField,
  };
}

export interface ActiveVault {
  vault?: Vault;
  /** The failed result when there is no active vault. */
  failure?: CliResult<unknown>;
  isLoading: boolean;
}

/** For CLI-only commands: the active vault, or why there is none. */
export function useActiveVault(): ActiveVault {
  const { data, isLoading } = usePromise(activeVaultPath);
  if (isLoading || !data) return { isLoading: true };
  if (data.kind !== "ok") return { failure: data, isLoading: false };
  return { vault: vaultForPath(data.value), isLoading: false };
}

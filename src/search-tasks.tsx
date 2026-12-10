import { List } from "@raycast/api";
import { TaskList } from "./components/TaskList";
import { NoActiveVault } from "./components/Unavailable";
import { useActiveVault } from "./lib/hooks";

export default function Command() {
  const { vault, failure } = useActiveVault();
  if (failure) return <NoActiveVault failure={failure} />;
  if (!vault) return <List isLoading searchBarPlaceholder="Search tasks…" />;
  return <TaskList vault={vault} />;
}

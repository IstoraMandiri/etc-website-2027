// The paths the batch may write. Nothing on GitHub repeats this limit (docs/repo-config.md).

export const botFolders = ["content/news/", "content/videos/", "content/data/"] as const;

export const botSidecars = ["credits.yaml", "data.yaml"] as const;

export const managedEventPrefix = "content/wiki/events/";

export function isBotPath(path: string, managed: (folder: string) => boolean): boolean {
  if (botFolders.some((folder) => path.startsWith(folder))) return true;
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (path.startsWith("content/") && (botSidecars as readonly string[]).includes(name)) {
    return true;
  }
  if (path.startsWith(managedEventPrefix)) {
    const folder = path.slice(managedEventPrefix.length).split("/")[0];
    return Boolean(folder) && managed(folder as string);
  }
  return false;
}

type FolderLink = { collection?: unknown; saved_folder?: unknown };

export function cleanFolderName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function folderKey(value: string): string {
  return cleanFolderName(value).toLowerCase();
}

export function linkFolder(link: FolderLink): string {
  return cleanFolderName(link.saved_folder) || cleanFolderName(link.collection) || "Websites";
}

export function listLinkFolders(links: FolderLink[], savedNames: string[]) {
  const folders = new Map<string, { name: string; count: number }>();
  for (const name of savedNames) {
    folders.set(folderKey(name), { name, count: 0 });
  }
  for (const link of links) {
    const name = linkFolder(link);
    const key = folderKey(name);
    const folder = folders.get(key);
    if (folder) folder.count += 1;
    else folders.set(key, { name, count: 1 });
  }
  return [...folders.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function linkDomain(url: unknown): string {
  if (typeof url !== "string" || !url) return "Saved link";
  try {
    return new URL(url).hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

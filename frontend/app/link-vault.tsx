import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FolderDialog, FolderPicker } from "@/src/components/folder-picker";
import { TextField } from "@/src/components/form";
import { IconButton, LibraryRow } from "@/src/components/library";
import { AppHeader, Card, Chip, EmptyState, Icon, Loading, PrimaryButton, SectionLabel } from "@/src/components/ui";
import { api, useInvalidateAll, useLinkFolders, useLinks } from "@/src/lib/api";
import { formatDate, KIND_ICON } from "@/src/lib/format";
import { cleanFolderName, folderKey, linkDomain, linkFolder, listLinkFolders } from "@/src/lib/link-folders";
import { makeStyles, useTheme } from "@/src/theme";

const KINDS = [
  ["all", "All types"], ["github", "GitHub"], ["instagram", "Instagram"],
  ["youtube", "YouTube"], ["article", "Web"],
] as const;

type SavedLink = {
  id: string; title?: string; url?: string; kind?: string; collection?: string; saved_folder?: string;
  summary?: string; note?: string; tags?: string[]; use_cases?: string[]; search_keywords?: string[];
  reminder_due?: string; created_at?: string;
};

const linkCount = (count: number) => `${count} ${count === 1 ? "link" : "links"}`;

export default function SavedLinks() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < 360;
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; folder?: string; view?: string }>();
  const { data, isLoading, isError, refetch } = useLinks();
  const folderNames = useLinkFolders();
  const invalidate = useInvalidateAll();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>(KINDS.find(([key]) => key === params.kind)?.[0] ?? "all");
  const [tag, setTag] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(kind !== "all");
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [moving, setMoving] = useState<SavedLink | null>(null);
  const [progress, setProgress] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const links: SavedLink[] = useMemo(() => [...(data ?? [])]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))), [data]);
  const folders = useMemo(() => listLinkFolders(links, folderNames.data ?? []), [links, folderNames.data]);
  const folder = cleanFolderName(params.folder);
  const overview = !folder && params.view !== "all" && !query.trim() && kind === "all" && !tag;
  const tags = useMemo(() => [...new Set(links.flatMap(link => link.tags ?? []))].sort(), [links]);

  const visibleLinks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return links.filter(link => {
      if (folder && folderKey(linkFolder(link)) !== folderKey(folder)) return false;
      if (kind !== "all" && (link.kind || "article") !== kind) return false;
      if (tag && !link.tags?.includes(tag)) return false;
      return !needle || [
        link.title, link.url, link.summary, link.note, linkFolder(link),
        ...(link.tags ?? []), ...(link.search_keywords ?? []), ...(link.use_cases ?? []),
      ].join(" ").toLowerCase().includes(needle);
    });
  }, [links, folder, query, kind, tag]);

  const navigateFolder = (name = "", view = "") => {
    setQuery("");
    setKind("all");
    setTag("");
    router.setParams({ folder: name, view, kind: "" });
  };

  const create = useMutation({
    mutationFn: (name: string) => {
      if (folders.some(item => folderKey(item.name) === folderKey(name))) throw Error("A folder with that name already exists.");
      return api.createLinkFolder(name);
    },
    onSuccess: ({ name }) => {
      void folderNames.refetch();
      setNewFolder(null);
      navigateFolder(name);
    },
  });

  const move = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.moveLink(id, name),
    onSuccess: () => { setMoving(null); invalidate(); },
  });

  const analyze = useMutation({
    mutationFn: () => api.analyzeSavedLinks(10, (done, total) => setProgress(`${done} of ${total}`)),
    onSuccess: result => {
      setProgress(`${result.analyzed} analyzed · ${result.needs_review} to review · ${result.failed} failed`);
      invalidate();
    },
  });

  const saveLink = () => router.push({ pathname: "/paste-link", params: folder ? { folder } : {} });
  const openLink = (id: string) => router.push({ pathname: "/link/[id]", params: { id } });
  const shown = overview ? visibleLinks.slice(0, 5) : visibleLinks;
  const filtersActive = Boolean(kind !== "all" || tag);

  return (
    <View style={styles.screen}>
      <AppHeader title="Saved links" subtitle={data ? linkCount(links.length) : undefined} back
        onBack={folder || params.view === "all" ? () => navigateFolder() : undefined}
        right={compact
          ? <IconButton label="Save link" icon="plus" onPress={saveLink} testID="vault-add" />
          : <PrimaryButton title="Save link" onPress={saveLink} icon="plus" testID="vault-add" style={styles.save} />} />
      <FlatList data={shown} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        refreshing={refreshing} onRefresh={async () => {
          setRefreshing(true);
          try { await Promise.allSettled([refetch(), folderNames.refetch()]); }
          finally { setRefreshing(false); }
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.searchRow}>
              <View style={styles.searchBox}>
                <Icon name="magnify" size={20} color={colors.muted} />
                <TextInput style={styles.input} value={query} onChangeText={setQuery}
                  placeholder={folder ? "Search this folder" : "Search saved links"} placeholderTextColor={colors.muted}
                  accessibilityLabel={folder ? "Search this folder" : "Search saved links"} testID="vault-search"
                  autoCorrect={false} returnKeyType="search" />
              </View>
              <IconButton icon={filtersActive ? "filter-check-outline" : "filter-variant"} label={filtersOpen ? "Hide filters" : "Show filters"}
                onPress={() => setFiltersOpen(!filtersOpen)} />
            </View>
            {filtersOpen ? (
              <View style={styles.filters}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {KINDS.map(([key, label]) => <Chip key={key} label={label} active={kind === key}
                    onPress={() => setKind(key)} testID={`vault-kind-${key}`} />)}
                </ScrollView>
                {tags.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {tags.map(label => <Chip key={label} label={`#${label}`} active={tag === label}
                      onPress={() => setTag(tag === label ? "" : label)} testID={`vault-tag-${label}`} />)}
                  </ScrollView>
                ) : null}
                <PrimaryButton variant="secondary" icon="auto-fix" title="Analyze saved links" loading={analyze.isPending}
                  disabled={!links.length} onPress={() => { setProgress(""); analyze.mutate(); }} />
                {progress || analyze.isError ? <Text accessibilityLiveRegion="polite" style={styles.meta}>
                  {analyze.isError ? analyze.error.message : progress}
                </Text> : null}
              </View>
            ) : null}
            {folder || params.view === "all" ? (
              <View style={styles.breadcrumb} accessibilityLabel="Folder path">
                <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => navigateFolder()}>
                  <Text style={styles.textAction}>Folders</Text>
                </Pressable>
                <Icon name="chevron-right" size={17} color={colors.muted} />
                <Text style={styles.crumb} numberOfLines={1}>{folder || "All links"}</Text>
              </View>
            ) : null}
            {overview ? (
              <View>
                <SectionLabel right={
                  <Pressable accessibilityRole="button" style={styles.textButton} testID="new-link-folder"
                    onPress={() => { create.reset(); setNewFolder(""); }}>
                    <Icon name="folder-plus-outline" size={19} color={colors.brandPrimary} />
                    <Text style={styles.textAction}>New folder</Text>
                  </Pressable>
                }>Folders</SectionLabel>
                {folders.length ? (
                  <View style={styles.folders}>
                    {folders.map(item => (
                      <Card key={folderKey(item.name)} style={styles.folder}>
                        <LibraryRow title={item.name} subtitle={linkCount(item.count)} icon="folder-outline" folder
                          onPress={() => navigateFolder(item.name)} />
                      </Card>
                    ))}
                  </View>
                ) : !isLoading ? (
                  <Card><Text style={styles.meta}>Create a folder to file links by topic, or let SubMind sort them by source.</Text></Card>
                ) : null}
              </View>
            ) : null}
            <SectionLabel right={overview ? (
              <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => navigateFolder("", "all")}>
                <Text style={styles.textAction}>All links</Text>
              </Pressable>
            ) : <Text style={styles.meta}>{linkCount(visibleLinks.length)}</Text>}>
              {overview ? "Recently saved" : query || filtersActive ? "Search results" : folder ? "Links" : "All links"}
            </SectionLabel>
          </View>
        }
        renderItem={({ item }) => (
          <Card style={styles.link}>
            <LibraryRow title={item.title || linkDomain(item.url)}
              subtitle={[linkDomain(item.url), !folder ? linkFolder(item) : "", item.reminder_due ? `Reminder ${formatDate(item.reminder_due)}` : ""].filter(Boolean).join(" · ")}
              icon={KIND_ICON[item.kind || "article"] || "link-variant"} testID={`link-${item.id}`} onPress={() => openLink(item.id)}
              trailing={<IconButton icon="folder-move-outline" label={`Move ${item.title || "link"} to folder`}
                testID={`move-${item.id}`} onPress={() => { move.reset(); setMoving(item); }} />} />
          </Card>
        )}
        ListEmptyComponent={
          isLoading ? <Loading /> : isError ? <EmptyState icon="alert-circle-outline" title="Couldn’t load links"
            action={<PrimaryButton title="Try again" onPress={() => void refetch()} />} />
          : query.trim() || filtersActive ? <EmptyState icon="magnify" title="No matching links" />
          : <EmptyState icon="bookmark-outline" title={folder ? "This folder is empty" : "No saved links yet"}
            message={folder ? "Save a link here or move one from another folder." : "Paste a URL to save your first link."} />
        }
      />

      {newFolder !== null ? (
        <FolderDialog title="New folder" close={() => { if (!create.isPending) setNewFolder(null); }}>
          <TextField label="Folder name" placeholder="e.g. Research" value={newFolder} onChangeText={setNewFolder} testID="link-folder-name" />
          {create.isError ? <Text accessibilityRole="alert" style={styles.error}>{create.error.message}</Text> : null}
          <PrimaryButton title="Create folder" loading={create.isPending} disabled={!cleanFolderName(newFolder)}
            onPress={() => create.mutate(cleanFolderName(newFolder))} />
        </FolderDialog>
      ) : null}
      {moving ? (
        <FolderPicker title="Move to folder" folders={folders.map(item => item.name)}
          value={cleanFolderName(moving.saved_folder)} busy={move.isPending} error={move.error?.message}
          close={() => setMoving(null)}
          onChange={name => move.mutate({ id: moving.id, name })} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20 },
  header: { gap: 13 },
  save: { paddingHorizontal: 11 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  searchBox: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 12, flex: 1, minHeight: 44, flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minWidth: 0, color: colors.onSurface, fontSize: 15, paddingVertical: 9 },
  filters: { gap: 8 },
  chips: { gap: 6, paddingVertical: 2 },
  breadcrumb: { flexDirection: "row", alignItems: "center", gap: 5 },
  crumb: { flex: 1, color: colors.onSurface, fontSize: 13, fontWeight: "600" },
  folders: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  folder: { flexGrow: 1, flexBasis: 205, padding: 0 },
  link: { padding: 0, marginBottom: 7 },
  textButton: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 5 },
  textAction: { color: colors.brandPrimary, fontSize: 13, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  error: { color: colors.error, fontSize: 14 },
}));

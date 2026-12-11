import { useMutation } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FolderDialog, FolderPicker } from "@/src/components/folder-picker";
import { TextField } from "@/src/components/form";
import { IconButton, LibraryRow } from "@/src/components/library";
import { PaperCard, PaperClip } from "@/src/components/paper";
import { AppHeader, Card, Chip, EmptyState, Icon, Loading, PrimaryButton, SectionLabel } from "@/src/components/ui";
import { api, useInvalidateAll, useLinkFolders, useLinks } from "@/src/lib/api";
import { formatDate, KIND_ICON } from "@/src/lib/format";
import { cleanFolderName, folderKey, linkDomain, linkFolder, listLinkFolders } from "@/src/lib/link-folders";
import { makeStyles, paper } from "@/src/theme";

const FILTERS = [
  ["all", "All links"], ["instagram", "Instagram"], ["promos", "Promo links"],
  ["article", "Web"], ["github", "GitHub"],
] as const;
const FOLDER_TONES = ["teal", "peach", "purple", "yellow"] as const;

type SavedLink = {
  id: string; title?: string; url?: string; kind?: string; collection?: string; saved_folder?: string;
  summary?: string; note?: string; tags?: string[]; use_cases?: string[]; search_keywords?: string[];
  reminder_due?: string; created_at?: string; category?: string; thumbnail?: string;
};

const linkCount = (count: number) => `${count} ${count === 1 ? "link" : "links"}`;
const matchesPromo = (link: SavedLink) => /\b(promo(?:tion)?|discount|coupon|voucher|offer|giveaway|sale|deals?)\b/i.test(
  [link.category, link.title, link.summary, ...(link.tags ?? [])].filter(Boolean).join(" "),
);

export default function LinkVault() {
  return <SavedLinks />;
}

export function SavedLinks({ tab = false }: { tab?: boolean }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; folder?: string; view?: string }>();
  const { data, isLoading, isError, refetch } = useLinks();
  const folderNames = useLinkFolders();
  const invalidate = useInvalidateAll();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [moving, setMoving] = useState<SavedLink | null>(null);
  const [progress, setProgress] = useState("");
  const [openError, setOpenError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const links: SavedLink[] = useMemo(() => [...(data ?? [])]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))), [data]);
  const folders = useMemo(() => listLinkFolders(links, folderNames.data ?? []), [links, folderNames.data]);
  const folder = cleanFolderName(params.folder);
  const kind = FILTERS.find(([key]) => key === params.kind)?.[0] ?? "all";
  const browsingFolders = !folder && params.view === "folders";
  const tags = useMemo(() => [...new Set(links.flatMap(link => link.tags ?? []))].sort(), [links]);

  const visibleLinks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return links.filter(link => {
      if (folder && folderKey(linkFolder(link)) !== folderKey(folder)) return false;
      if (kind === "promos" ? !matchesPromo(link) : kind !== "all" && (link.kind || "article") !== kind) return false;
      if (tag && !link.tags?.includes(tag)) return false;
      return !needle || [
        link.title, link.url, link.summary, link.note, linkFolder(link),
        ...(link.tags ?? []), ...(link.search_keywords ?? []), ...(link.use_cases ?? []),
      ].join(" ").toLowerCase().includes(needle);
    });
  }, [links, folder, query, kind, tag]);

  const navigateFolder = (name = "", view = "folders") => {
    setQuery("");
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

  const saveLink = () => router.push({ pathname: "/paste-link", params: {
    ...(folder ? { folder } : {}), ...(kind === "instagram" ? { source: "instagram" } : {}),
  } });
  const openLink = (id: string) => router.push({ pathname: "/link/[id]", params: { id } });
  const openSource = (item: SavedLink, url: string) => {
    setOpenError("");
    void WebBrowser.openBrowserAsync(url).then(() => api.linkOpened(item.id).catch(() => {}))
      .catch(() => setOpenError("Couldn’t open the source. You can copy the URL from the link details."));
  };
  const footerInset = (tab ? 0 : insets.bottom) + 11;

  return (
    <View style={styles.screen}>
      <AppHeader title="Link & Insta Saver" subtitle="Save links, social posts, and reminders" back={!tab || !!folder}
        onBack={folder ? () => navigateFolder() : undefined}
        right={<IconButton label="Open reminders" icon="bell-outline" onPress={() => router.push("/reminders")} />} />
      <FlatList data={browsingFolders ? [] : visibleLinks} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: footerInset + 75 }]}
        refreshing={refreshing} onRefresh={async () => {
          setRefreshing(true);
          try { await Promise.allSettled([refetch(), folderNames.refetch()]); }
          finally { setRefreshing(false); }
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            {!browsingFolders ? (
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Icon name="magnify" size={21} />
                  <TextInput style={styles.input} value={query} onChangeText={setQuery}
                    placeholder={folder ? "Search this folder" : "Search saved links & posts"} placeholderTextColor={styles.meta.color}
                    accessibilityLabel={folder ? "Search this folder" : "Search saved links"} testID="vault-search"
                    autoCorrect={false} returnKeyType="search" />
                </View>
                <IconButton icon={tag ? "filter-check-outline" : "filter-variant"} label={filtersOpen ? "Hide filters" : "Show filters"}
                  onPress={() => setFiltersOpen(!filtersOpen)} />
              </View>
            ) : null}
            {!folder ? (
              <View style={styles.filtersRow}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips} style={styles.filterBar}>
                  {FILTERS.map(([key, label]) => <Chip key={key} label={label} active={!browsingFolders && kind === key}
                    onPress={() => { setTag(""); router.setParams({ view: "", kind: key }); }} testID={`vault-kind-${key}`} />)}
                </ScrollView>
                <Pressable accessibilityRole="button" accessibilityLabel="Browse folders"
                  accessibilityState={{ selected: browsingFolders }} testID="vault-folders" onPress={() => navigateFolder()}
                  style={[styles.browse, browsingFolders && styles.browseSelected]}>
                  <Icon name={browsingFolders ? "folder-open-outline" : "folder-outline"} size={22}
                    color={browsingFolders ? paper.ink : undefined} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.breadcrumb}>
                <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => navigateFolder()}>
                  <Text style={styles.textAction}>Folders</Text>
                </Pressable>
                <Icon name="chevron-right" size={17} />
                <Text style={styles.crumb} numberOfLines={1}>{folder}</Text>
              </View>
            )}
            {filtersOpen && !browsingFolders ? (
              <View style={styles.filters}>
                {tags.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {tags.map(label => <Chip key={label} label={`#${label}`} active={tag === label}
                    onPress={() => setTag(tag === label ? "" : label)} testID={`vault-tag-${label}`} />)}
                </ScrollView> : null}
                <PrimaryButton variant="secondary" icon="auto-fix" title="Analyze saved links" loading={analyze.isPending}
                  disabled={!links.length} onPress={() => { setProgress(""); analyze.mutate(); }} />
                {progress || analyze.isError ? <Text accessibilityLiveRegion="polite" style={styles.meta}>
                  {analyze.isError ? analyze.error.message : progress}
                </Text> : null}
              </View>
            ) : null}

            {openError ? <Text accessibilityRole="alert" style={styles.error}>{openError}</Text> : null}
            {browsingFolders ? (
              <View>
                <SectionLabel right={<Pressable accessibilityRole="button" style={styles.textButton} testID="new-link-folder"
                  onPress={() => { create.reset(); setNewFolder(""); }}>
                  <Icon name="folder-plus-outline" size={19} color={styles.textAction.color} />
                  <Text style={styles.textAction}>New folder</Text>
                </Pressable>}>Folders</SectionLabel>
                {folders.length ? (
                  <View style={styles.folders}>
                    {folders.map(item => <Card key={folderKey(item.name)} style={styles.folder}>
                      <LibraryRow title={item.name} subtitle={linkCount(item.count)} icon="folder-outline" folder
                        onPress={() => navigateFolder(item.name)} />
                    </Card>)}
                  </View>
                ) : isLoading ? <Loading /> : (
                  <Card><Text style={styles.meta}>Create a folder to file links by topic, or let SubMind sort them by source.</Text></Card>
                )}
              </View>
            ) : !isLoading && !isError ? <Text style={styles.count}>{linkCount(visibleLinks.length)}</Text> : null}
          </View>
        }
        renderItem={({ item, index }) => {
          const tone = FOLDER_TONES[index % FOLDER_TONES.length];
          const icon = KIND_ICON[item.kind || "article"] || "link-variant";
          const title = item.title || linkDomain(item.url);
          const source = item.kind === "instagram" ? "Instagram" : item.kind === "github" ? "GitHub" : "Web link";
          const sourceUrl = item.url && /^https?:\/\//i.test(item.url) ? item.url : undefined;
          const thumbnail = /^https?:\/\//i.test(item.thumbnail ?? "") ? item.thumbnail : undefined;
          return (
            <View style={styles.linkWrap}>
              <PaperCard backing={tone} angle={index % 2 === 0 ? -1.8 : 1.4} style={styles.link}>
                <PaperClip tone={tone} />
                <Pressable onPress={() => openLink(item.id)} testID={`link-${item.id}`}
                  accessibilityRole="button" accessibilityLabel={title} style={styles.openLink}>
                  <View style={styles.source}>
                    <Icon name={icon} size={15} />
                    <Text style={styles.meta} numberOfLines={1}>{source === "Instagram" ? "Instagram post" : `${source} · ${linkDomain(item.url)}`}</Text>
                  </View>
                  <View style={styles.linkBody}>
                    {thumbnail ? <Image source={thumbnail} style={styles.thumbnail} contentFit="cover" /> : null}
                    <View style={styles.linkCopy}>
                      <Text style={styles.linkTitle} numberOfLines={2}>{title}</Text>
                      {item.reminder_due ? <View style={styles.reminder}>
                        <Icon name="bell-outline" size={14} color={paper.ink} />
                        <Text style={styles.reminderText}>Reminder {formatDate(item.reminder_due)}</Text>
                      </View> : !folder ? <Text style={styles.meta} numberOfLines={1}>{linkFolder(item)}</Text> : null}
                    </View>
                  </View>
                </Pressable>
                <View style={styles.linkActions}>
                  <IconButton icon="folder-move-outline" label={`Move ${title} to folder`}
                    testID={`move-${item.id}`} onPress={() => { move.reset(); setMoving(item); }} />
                  {sourceUrl ? <Pressable accessibilityRole="button" accessibilityLabel={`Open source for ${title}`} style={styles.viewLink}
                    onPress={() => openSource(item, sourceUrl)}>
                    <Text style={styles.viewLabel}>Open source</Text><Icon name="arrow-top-right" size={15} />
                  </Pressable> : null}
                </View>
              </PaperCard>
            </View>
          );
        }}
        ListEmptyComponent={browsingFolders ? null : isLoading ? <Loading /> : isError ?
          <EmptyState icon="alert-circle-outline" title="Couldn’t load links" action={<PrimaryButton title="Try again" onPress={() => void refetch()} />} /> :
          query.trim() || kind !== "all" || tag ? <EmptyState icon="magnify" title="No matching links" /> :
          <EmptyState icon="bookmark-outline" title={folder ? "This folder is empty" : "No saved links yet"}
            message={folder ? "Save a link here or move one from another folder." : "Save a page or Instagram post to find it here later."} />}
      />
      <View pointerEvents="box-none" style={[styles.floating, { bottom: footerInset }]}>
        <PrimaryButton title="Add link / post" onPress={saveLink} icon="plus-circle-outline" testID="vault-add" style={styles.add} />
      </View>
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
          close={() => setMoving(null)} onChange={name => move.mutate({ id: moving.id, name })} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20 },
  header: { gap: 10, paddingBottom: 10 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  searchBox: { backgroundColor: colors.surfaceSecondary, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 10,
    boxShadow: `2px 3px 0px ${paper.peach}`, paddingHorizontal: 10, flex: 1, minHeight: 44, flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minWidth: 0, color: colors.onSurface, fontSize: 14, paddingVertical: 9 },
  filters: { gap: 8 },
  filtersRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterBar: { flex: 1 },
  filterChips: { gap: 6, paddingVertical: 3 },
  browse: { width: 42, minHeight: 40, alignItems: "center", justifyContent: "center", borderWidth: 1.5,
    borderColor: colors.borderStrong, borderRadius: 10, backgroundColor: colors.surfaceSecondary },
  browseSelected: { borderColor: paper.ink, backgroundColor: paper.yellow },
  chips: { gap: 6, paddingVertical: 3, paddingHorizontal: 20 },
  breadcrumb: { flexDirection: "row", alignItems: "center", gap: 5 },
  crumb: { flex: 1, color: colors.onSurface, fontSize: 14, fontWeight: "800" },
  folders: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  folder: { flexGrow: 1, flexBasis: 205, padding: 0 },
  count: { color: colors.muted, fontSize: 12, fontWeight: "700", marginTop: 1 },
  linkWrap: { paddingHorizontal: 2, paddingTop: 6, marginBottom: 13 },
  link: { padding: 11, gap: 5 },
  openLink: { gap: 8, minHeight: 54 },
  source: { flexDirection: "row", alignItems: "center", gap: 5, marginRight: 28 },
  linkBody: { flexDirection: "row", gap: 10 },
  thumbnail: { width: 70, height: 70, borderRadius: 8, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.surfaceTertiary },
  linkCopy: { flex: 1, gap: 4, justifyContent: "center" },
  linkTitle: { color: colors.onSurface, fontSize: 17, lineHeight: 21, fontWeight: "900" },
  reminder: { backgroundColor: paper.green, alignSelf: "flex-start", borderRadius: 5, flexDirection: "row",
    alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4 },
  reminderText: { color: paper.ink, fontSize: 11, fontWeight: "800" },
  linkActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  viewLink: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 8, minHeight: 34, borderRadius: 8, alignSelf: "flex-end" },
  viewLabel: { color: colors.onSurface, fontSize: 12, fontWeight: "800" },
  floating: { position: "absolute", left: 0, right: 0, width: "100%", maxWidth: 920, alignSelf: "center", alignItems: "flex-end", paddingHorizontal: 20 },
  add: { borderRadius: 22, boxShadow: `2px 3px 0px ${paper.ink}` },
  textButton: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 5 },
  textAction: { color: colors.brandPrimary, fontSize: 13, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  error: { color: colors.error, fontSize: 14 },
}));

import { useMutation } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CollectionCover } from "@/src/components/collection-cover";
import { FolderDialog, FolderPicker } from "@/src/components/folder-picker";
import { TextField } from "@/src/components/form";
import { IconButton } from "@/src/components/library";
import { Chip, EmptyState, Icon, Loading, PrimaryButton } from "@/src/components/ui";
import { api, useInvalidateAll, useLinkFolders, useLinks, useReminders } from "@/src/lib/api";
import { extractSharedUrl, formatDate, KIND_ICON } from "@/src/lib/format";
import { cleanFolderName, folderKey, linkDomain, linkFolder, listLinkFolders } from "@/src/lib/link-folders";
import { makeStyles, useTheme } from "@/src/theme";

const MODES = [
  { key: "collections", title: "Collections", icon: "folder-multiple-outline" },
  { key: "feed", title: "Feed", icon: "view-grid-outline" },
  { key: "list", title: "List", icon: "format-list-bulleted" },
] as const;

const FILTERS = [
  ["", "All links"], ["instagram", "Instagram"], ["promos", "Promo links"],
  ["article", "Web"], ["github", "GitHub"],
] as const;

type ViewMode = typeof MODES[number]["key"];

type SavedLink = {
  id: string;
  title?: string;
  url?: string;
  kind?: string;
  collection?: string;
  saved_folder?: string;
  summary?: string;
  note?: string;
  tags?: string[];
  use_cases?: string[];
  search_keywords?: string[];
  created_at?: string;
  category?: string;
  thumbnail?: string;
};

const source = (link: SavedLink) => linkDomain(link.url);
const titleOf = (link: SavedLink) => link.title || source(link);
const countLabel = (count: number) => `${count} ${count === 1 ? "link" : "links"}`;
const matchesPromo = (link: SavedLink) => /\b(promo(?:tion)?|discount|coupon|voucher|offer|giveaway|sale|deals?)\b/i.test(
  [link.category, link.title, link.summary, ...(link.tags ?? [])].filter(Boolean).join(" "),
);
const previewOf = (link: SavedLink) => ({
  id: String(link.id), title: titleOf(link), thumbnail: link.thumbnail, icon: KIND_ICON[link.kind || ""] || "link-variant",
});

export default function LinkVault() {
  return <SavedLinks />;
}

export function SavedLinks({ tab = false }: { tab?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; folder?: string; view?: string; scope?: string; sort?: string }>();
  const { data, isLoading, isError, refetch } = useLinks();
  const folderNames = useLinkFolders();
  const reminders = useReminders();
  const invalidate = useInvalidateAll();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [tag, setTag] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [moving, setMoving] = useState<SavedLink | null>(null);
  const [progress, setProgress] = useState("");
  const [status, setStatus] = useState("");
  const [captureError, setCaptureError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const captureRef = useRef<TextInput>(null);

  const folder = cleanFolderName(params.folder);
  const kind = FILTERS.find(([key]) => key === params.kind)?.[0] ?? "";
  const remindersOnly = params.scope === "reminders";
  const mode = MODES.find(item => item.key === params.view)?.key
    ?? (folder || kind || params.view === "all" || remindersOnly ? "list" : "collections");
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const showCollections = mode === "collections" && !words.length && !tag && !kind;
  const sortByName = params.sort === "name";

  const links: SavedLink[] = useMemo(() => [...(data ?? [])]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))), [data]);
  const groups = useMemo(() => {
    const byFolder = new Map<string, SavedLink[]>();
    for (const link of links) {
      const key = folderKey(linkFolder(link));
      const members = byFolder.get(key);
      if (members) members.push(link);
      else byFolder.set(key, [link]);
    }
    return listLinkFolders(links, folderNames.data ?? []).map(item => ({
      ...item, links: byFolder.get(folderKey(item.name)) ?? [],
    }));
  }, [links, folderNames.data]);
  const reminderDates = useMemo(() => {
    const dates = new Map<string, string>();
    for (const item of reminders.data ?? []) {
      if (!item.completed && (item.kind === "link" || item.ref_type === "link") && item.ref_id && item.due_date) {
        const id = String(item.ref_id);
        if (!dates.has(id) || item.due_date < dates.get(id)!) dates.set(id, item.due_date);
      }
    }
    return dates;
  }, [reminders.data]);
  const withReminders = links.filter(link => reminderDates.has(String(link.id)));
  const tags = [...new Set(links.flatMap(link => link.tags ?? []))].sort();
  const members = folder ? groups.find(group => folderKey(group.name) === folderKey(folder))?.links ?? [] : links;
  const visibleLinks = members.filter(link => {
    if (remindersOnly && !reminderDates.has(String(link.id))) return false;
    if (kind === "promos" ? !matchesPromo(link) : kind && (link.kind || "article") !== kind) return false;
    if (tag && !link.tags?.includes(tag)) return false;
    if (!words.length) return true;
    const text = [
      titleOf(link), link.url, link.summary, link.note, linkFolder(link), link.category,
      ...(link.tags ?? []), ...(link.search_keywords ?? []), ...(link.use_cases ?? []),
    ].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
  if (sortByName) visibleLinks.sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" }));

  const navigate = (view: ViewMode, name = "", scope = "") => {
    setQuery("");
    setTag("");
    setStatus("");
    setCaptureError("");
    router.setParams({ view, folder: name, scope, kind: "" });
  };

  const create = useMutation({
    mutationFn: (name: string) => {
      if (groups.some(item => folderKey(item.name) === folderKey(name))) throw Error("A collection with that name already exists.");
      return api.createLinkFolder(name);
    },
    onSuccess: ({ name }) => {
      void folderNames.refetch();
      setNewFolder(null);
      navigate("list", name);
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
    onError: error => setProgress(error.message),
  });

  const startSave = (text = "") => {
    const value = text.trim();
    const link = extractSharedUrl(value);
    if (value && !link) {
      setCaptureError("Enter or paste a valid web link.");
      return;
    }
    setDraft("");
    setCaptureError("");
    router.push({ pathname: "/paste-link", params: {
      ...(folder ? { folder } : {}),
      ...(link ? { url: value } : {}),
      ...(kind === "instagram" ? { source: "instagram" } : {}),
    } });
  };

  const paste = async () => {
    setCaptureError("");
    try {
      const text = await Clipboard.getStringAsync();
      if (extractSharedUrl(text)) {
        startSave(text);
        return;
      }
    } catch {
      // The keyboard can still paste when the browser blocks clipboard reads.
    }
    setCaptureError("Paste a link into the field to continue.");
    captureRef.current?.focus();
  };

  const shareCollection = async () => {
    const items = members.filter(link => link.url && /^https?:\/\//i.test(link.url));
    if (!items.length) return;
    const message = [folder, ...items.map(link => `${titleOf(link)}\n${link.url}`)].join("\n\n");
    setStatus("");
    try {
      if (Platform.OS === "web") {
        if (!await Clipboard.setStringAsync(message)) throw Error("Clipboard unavailable");
        setStatus("Collection copied to the clipboard.");
      } else {
        await Share.share({ message, title: folder });
      }
    } catch {
      setStatus("Couldn’t share this collection. Try again.");
    }
  };

  const openLink = (id: string) => router.push({ pathname: "/link/[id]", params: { id: String(id) } });
  const openSource = (item: SavedLink, url: string) => {
    setStatus("");
    void WebBrowser.openBrowserAsync(url).then(() => api.linkOpened(item.id).catch(() => {}))
      .catch(() => setStatus("Couldn’t open the source. You can copy the URL from link details."));
  };
  const openCreate = () => { create.reset(); setNewFolder(""); };
  const regularGrid = width >= 1050 || (!tab && width >= 800);
  const desktopRail = tab && width >= 1000;
  const tileWidth = regularGrid ? "31.1%" : "48.3%";
  const focus = folder || remindersOnly;
  const heading = folder || (remindersOnly ? "Links with reminders" : "Library");
  const hasFilters = Boolean(words.length || kind || tag);
  const sectionTitle = hasFilters ? "Search results" : mode === "feed" ? "Recent saves" : focus ? "Saved in this view" : "All saved links";

  const collectionCard = (name: string, icon: string, items: SavedLink[], onPress: () => void, testID: string, action = false) => (
    <Pressable key={testID} testID={testID} accessibilityRole="button"
      accessibilityLabel={action ? name : `${name}, ${countLabel(items.length)}`}
      onPress={onPress} style={({ pressed }) => [styles.collection, { width: tileWidth }, pressed && styles.pressed]}>
      <CollectionCover name={name} icon={icon} previews={items.slice(0, 2).map(previewOf)} action={action} />
      <Text style={styles.collectionTitle} numberOfLines={2}>{name}</Text>
      {!action ? <Text style={styles.collectionCount}>{countLabel(items.length)}</Text> : null}
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.toolbar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.toolbarInner}>
          {focus || !tab ? (
            <IconButton label={focus ? "Back to collections" : "Back"} icon="arrow-left"
              onPress={() => focus ? navigate("collections") : router.canGoBack() ? router.back() : router.replace("/(tabs)")} />
          ) : !desktopRail ? (
            <View style={styles.brand}><Icon name="bookmark-box-multiple-outline" size={21} color={colors.brandPrimary} /></View>
          ) : null}
          {!desktopRail ? <Text style={styles.brandText}>SubMind</Text> : null}
          <View style={styles.toolbarActions}>
            <IconButton label="Reminders" icon="bell-outline" onPress={() => router.push("/reminders")} />
            <IconButton label={tab ? "Settings" : "Add and tools"} icon={tab ? "cog-outline" : "dots-horizontal"}
              onPress={() => router.push(tab ? "/settings" : "/actions")} />
          </View>
        </View>
      </View>

      <FlatList data={showCollections ? [] : visibleLinks} keyExtractor={item => String(item.id)}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshing={refreshing} onRefresh={async () => {
          setRefreshing(true);
          try { await Promise.allSettled([refetch(), folderNames.refetch(), reminders.refetch()]); }
          finally { setRefreshing(false); }
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.intro}>
              <View style={styles.titleCopy}>
                <Text accessibilityRole="header" style={[styles.heading, regularGrid && styles.headingWide]}>{heading}</Text>
                <Text style={styles.subtitle}>{focus ? countLabel(members.filter(link => !remindersOnly || reminderDates.has(String(link.id))).length)
                  : `${countLabel(links.length)} saved · ${groups.length} ${groups.length === 1 ? "collection" : "collections"}`}</Text>
              </View>
              {folder && members.some(link => link.url && /^https?:\/\//i.test(link.url)) ? (
                <IconButton label={Platform.OS === "web" ? "Copy collection" : "Share collection"} icon="share-variant-outline"
                  onPress={() => void shareCollection()} />
              ) : null}
              {!focus ? regularGrid ? <PrimaryButton title="New collection" icon="plus" onPress={openCreate} />
                : <IconButton label="Create a collection" icon="folder-plus-outline" onPress={openCreate} /> : null}
            </View>

            <View style={styles.searchRow}>
              <View style={styles.search}>
                <Icon name="magnify" size={21} color={colors.muted} />
                <TextInput style={styles.input} accessibilityLabel={folder ? "Search this collection" : "Search saved links"}
                  placeholder={folder ? "Search this collection" : "Search titles, tags, or notes"} placeholderTextColor={colors.muted}
                  value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" testID="vault-search" />
                {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery("")} style={styles.clear}>
                  <Icon name="close-circle-outline" size={19} color={colors.muted} />
                </Pressable> : null}
              </View>
              <IconButton label={filtersOpen ? "Hide link filters" : "Show link filters"} icon={filtersOpen ? "filter-check-outline" : "filter-variant"}
                onPress={() => setFiltersOpen(!filtersOpen)} />
            </View>

            {!focus ? <View accessibilityRole="tablist" style={styles.modes}>
              {MODES.map(item => {
                const selected = (hasFilters && mode === "collections" ? "list" : mode) === item.key;
                return <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected }}
                  onPress={() => item.key === "collections" ? navigate("collections") : router.setParams({ view: item.key })} testID={`library-mode-${item.key}`}
                  style={[styles.mode, selected && styles.modeSelected]}>
                  <Icon name={item.icon} size={17} color={selected ? colors.brandPrimary : colors.muted} />
                  <Text style={[styles.modeLabel, selected && styles.modeLabelSelected]}>{item.title}</Text>
                </Pressable>;
              })}
            </View> : null}

            {filtersOpen ? (
              <View style={styles.filters}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {FILTERS.map(([key, label]) => <Chip key={label} label={label} active={kind === key}
                    onPress={() => router.setParams({ kind: key })} testID={`vault-kind-${key || "all"}`} />)}
                </ScrollView>
                {tags.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {tags.map(label => <Chip key={label} label={`#${label}`} active={tag === label}
                    onPress={() => setTag(tag === label ? "" : label)} />)}
                </ScrollView> : null}
                <PrimaryButton variant="secondary" icon="auto-fix" title="Analyze saved links" loading={analyze.isPending}
                  disabled={!links.length} onPress={() => { setProgress(""); analyze.mutate(); }} />
                {progress ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{progress}</Text> : null}
              </View>
            ) : null}
            {status ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{status}</Text> : null}

            {showCollections ? <>
              <View style={styles.grid}>
                {collectionCard("All saved", "bookmark-multiple-outline", links, () => navigate("list"), "collection-all")}
                {collectionCard("With reminders", "bell-outline", withReminders, () => navigate("list", "", "reminders"), "collection-reminders")}
                {groups.map(item => collectionCard(item.name, "folder-outline", item.links,
                  () => navigate("list", item.name), `collection-${folderKey(item.name)}`))}
                {collectionCard("New collection", "plus", [], openCreate, "new-link-folder", true)}
              </View>
              {isLoading ? <Loading /> : null}
              {isError || folderNames.isError ? <EmptyState icon="alert-circle-outline" title="Some collections couldn’t load"
                action={<PrimaryButton title="Retry" onPress={() => { void refetch(); void folderNames.refetch(); }} />} /> : null}
            </> : <View style={styles.section}>
              <View>
                <Text style={styles.sectionTitle}>{sectionTitle}</Text>
                {!isLoading ? <Text style={styles.meta}>{countLabel(visibleLinks.length)}</Text> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={sortByName ? "Sort by newest" : "Sort by title"}
                onPress={() => router.setParams({ sort: sortByName ? "" : "name" })} style={styles.sort}>
                <Icon name={sortByName ? "sort-alphabetical-ascending" : "sort-clock-descending-outline"} size={18} color={colors.muted} />
                <Text style={styles.sortText}>{sortByName ? "Title" : "Newest"}</Text>
              </Pressable>
            </View>}
          </View>
        }
        renderItem={({ item }) => {
          const title = titleOf(item);
          const uri = item.thumbnail && /^https?:\/\//i.test(item.thumbnail) ? item.thumbnail : undefined;
          const url = item.url && /^https?:\/\//i.test(item.url) ? item.url : undefined;
          const due = reminderDates.get(String(item.id));
          const card = mode === "feed";
          return (
            <View style={[styles.link, card && styles.feed]}>
              <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => openLink(item.id)} testID={`link-${item.id}`}
                style={[styles.linkContent, card && styles.feedContent]}>
                <View style={[styles.linkMark, card && styles.feedMark, card && !uri && styles.feedPlaceholder]}>
                  {uri ? <Image source={uri} style={styles.image} contentFit="cover" />
                    : <Icon name={KIND_ICON[item.kind || ""] || "link-variant"} size={card ? 34 : 20} color={colors.brandPrimary} />}
                </View>
                <View style={styles.linkCopy}>
                  {card ? <Text style={styles.linkSource}>{source(item)}</Text> : null}
                  <Text style={styles.linkTitle} numberOfLines={2}>{title}</Text>
                  {card && (item.summary || item.note) ? <Text style={styles.meta} numberOfLines={2}>{item.summary || item.note}</Text> : null}
                  <Text style={styles.meta} numberOfLines={1}>{[!card ? source(item) : "", !folder ? linkFolder(item) : "",
                    due ? `Reminder ${formatDate(due)}` : "", card && item.created_at ? formatDate(item.created_at) : ""].filter(Boolean).join(" · ")}</Text>
                </View>
              </Pressable>
              <View style={[styles.rowActions, card && styles.feedActions]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Move ${title} to a collection`} testID={`move-${item.id}`}
                  style={styles.smallAction} onPress={() => { move.reset(); setMoving(item); }}>
                  <Icon name="folder-move-outline" color={colors.muted} size={19} />
                </Pressable>
                {url ? <Pressable accessibilityRole="button" accessibilityLabel={`Open source for ${title}`}
                  onPress={() => openSource(item, url)} style={styles.smallAction}>
                  <Icon name="arrow-top-right" color={colors.muted} size={20} />
                </Pressable> : null}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={showCollections ? null : isLoading || (remindersOnly && reminders.isLoading) ? <Loading /> :
          isError || (remindersOnly && reminders.isError) ? <EmptyState icon="alert-circle-outline" title="Couldn’t load links"
            action={<PrimaryButton title="Retry" onPress={() => { void refetch(); void reminders.refetch(); }} />} /> :
          <EmptyState icon="bookmark-outline" title={hasFilters ? "No matches" : remindersOnly ? "No link reminders" : "No saved links"}
            message={hasFilters ? "Try another word, source, or tag." : remindersOnly ? "Set a reminder from any saved link." : "Paste a link to add it here."} />}
      />

      <View style={[styles.dock, { paddingBottom: (tab ? 0 : insets.bottom) + 9 }]}>
        <View style={styles.dockInner}>
          {captureError ? <Text accessibilityRole="alert" style={styles.error}>{captureError}</Text> : null}
          <View style={styles.capture}>
            <Icon name="link-variant" size={20} color={colors.brandPrimary} />
            <TextInput ref={captureRef} testID="library-capture" accessibilityLabel="Link to save" placeholder="Save a link…"
              placeholderTextColor={colors.muted} style={styles.input} value={draft} onChangeText={value => { setCaptureError(""); setDraft(value); }}
              autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" onSubmitEditing={() => startSave(draft)} />
            <Pressable testID="vault-add" accessibilityRole="button" accessibilityLabel={draft.trim() ? "Continue saving link" : "Paste link"}
              style={styles.paste} onPress={() => draft.trim() ? startSave(draft) : void paste()}>
              <Text style={styles.pasteLabel}>{draft.trim() ? "Continue" : "Paste"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Open save form" testID="library-save-form"
              style={styles.smallAction} onPress={() => startSave()}><Icon name="plus" color={colors.onSurface} size={23} /></Pressable>
          </View>
        </View>
      </View>

      {newFolder !== null ? (
        <FolderDialog title="New collection" close={() => { if (!create.isPending) setNewFolder(null); }}>
          <TextField label="Collection name" placeholder="e.g. Design research" value={newFolder} onChangeText={setNewFolder} testID="link-folder-name" />
          {create.isError ? <Text accessibilityRole="alert" style={styles.error}>{create.error.message}</Text> : null}
          <PrimaryButton title="Create collection" loading={create.isPending} disabled={!cleanFolderName(newFolder)}
            onPress={() => create.mutate(cleanFolderName(newFolder))} />
        </FolderDialog>
      ) : null}
      {moving ? (
        <FolderPicker title="Move to collection" folders={groups.map(item => item.name)}
          value={cleanFolderName(moving.saved_folder)} busy={move.isPending} error={move.error?.message}
          close={() => setMoving(null)} onChange={name => move.mutate({ id: moving.id, name })} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  toolbar: { borderBottomColor: colors.border, borderBottomWidth: 1, backgroundColor: colors.surface },
  toolbarInner: { width: "100%", maxWidth: 1180, alignSelf: "center", flexDirection: "row", alignItems: "center",
    gap: 9, paddingHorizontal: 18, paddingBottom: 9 },
  brand: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" },
  brandText: { color: colors.onSurface, fontSize: 18, fontWeight: "800", letterSpacing: -0.5 },
  toolbarActions: { marginLeft: "auto", gap: 7, flexDirection: "row" },
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 18, paddingBottom: 20 },
  header: { gap: 13, paddingBottom: 8 },
  intro: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  titleCopy: { flex: 1, gap: 4, minWidth: 0 },
  heading: { color: colors.onSurface, fontSize: 36, fontWeight: "800", letterSpacing: -1.5 },
  headingWide: { fontSize: 44, letterSpacing: -2 },
  subtitle: { color: colors.muted, fontSize: 13 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    paddingHorizontal: 11, flex: 1, minHeight: 46, flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minWidth: 0, color: colors.onSurface, fontSize: 15, paddingVertical: 9 },
  clear: { minHeight: 40, justifyContent: "center" },
  modes: { flexDirection: "row", alignItems: "center", gap: 4, padding: 4, borderRadius: 12, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  mode: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 9, borderRadius: 9 },
  modeSelected: { backgroundColor: colors.brandSoft },
  modeLabel: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  modeLabelSelected: { color: colors.brandPrimary },
  filters: { gap: 7 },
  chips: { gap: 6, paddingVertical: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: "3.2%", rowGap: 10 },
  collection: { minHeight: 154, backgroundColor: colors.surfaceSecondary, borderWidth: 1,
    borderColor: colors.border, borderRadius: 15, padding: 10 },
  collectionTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "800" },
  collectionCount: { color: colors.muted, fontSize: 11, marginTop: 3 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  section: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 3 },
  sectionTitle: { color: colors.onSurface, fontSize: 17, fontWeight: "800", marginBottom: 3 },
  sort: { minHeight: 39, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, borderRadius: 9,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  sortText: { color: colors.onSurface, fontSize: 12, fontWeight: "700" },
  link: { padding: 8, borderRadius: 13, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    flexDirection: "row", alignItems: "center", gap: 3, marginBottom: 7 },
  linkContent: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  linkMark: { width: 38, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.brandSoft },
  image: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  linkCopy: { flex: 1, gap: 3, minWidth: 0 },
  linkTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "800" },
  linkSource: { color: colors.brandPrimary, fontSize: 12, fontWeight: "700" },
  rowActions: { flexDirection: "row" },
  smallAction: { minWidth: 35, minHeight: 42, alignItems: "center", justifyContent: "center" },
  feed: { flexDirection: "column", alignItems: "stretch", marginBottom: 12, padding: 10 },
  feedContent: { flexDirection: "column", alignItems: "stretch" },
  feedMark: { width: "100%", height: 130 },
  feedPlaceholder: { height: 68 },
  feedActions: { justifyContent: "flex-end" },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  dock: { paddingTop: 8, paddingHorizontal: 18, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  dockInner: { width: "100%", maxWidth: 700, alignSelf: "center", gap: 5 },
  capture: { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderStrong, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 9, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 7 },
  paste: { minHeight: 34, paddingHorizontal: 12, borderRadius: 9, justifyContent: "center", backgroundColor: colors.brandPrimary },
  pasteLabel: { color: colors.onBrandPrimary, fontSize: 13, fontWeight: "800" },
  error: { color: colors.error, fontSize: 13 },
}));

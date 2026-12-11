import { useState } from "react";
import { useRouter, type Href } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton, LibraryRow } from "@/src/components/library";
import { Card, Icon, PrimaryButton, SectionLabel } from "@/src/components/ui";
import { useAccounts, useArchivedSubscriptions, useLinks, useMemory, useNotes, useReminders, useSubscriptions } from "@/src/lib/api";
import { formatDate, KIND_ICON } from "@/src/lib/format";
import { linkDomain } from "@/src/lib/link-folders";
import { font, makeStyles, useTheme } from "@/src/theme";

const FOLDERS = [
  { label: "Saved links", icon: "bookmark-outline", route: "/link-vault", tone: "accentGreen", unit: "link", testID: "tile-links" },
  { label: "Subscriptions", icon: "credit-card-outline", route: "/(tabs)/subscriptions", tone: "accentBlue", unit: "plan", testID: "tile-subscriptions" },
  { label: "Notes", icon: "note-text-outline", route: "/notes", tone: "accentPurple", unit: "note", testID: "tile-notes" },
  { label: "Reminders", icon: "bell-outline", route: "/reminders", tone: "accentOrange", unit: "open reminder", testID: "tile-reminders" },
  { label: "Accounts", icon: "account-multiple-outline", route: "/accounts", tone: "accentPink", unit: "account", testID: "tile-accounts" },
  { label: "Offers", icon: "ticket-percent-outline", route: "/promo-vault", tone: "accentYellow", unit: "offer", testID: "tile-offers" },
] as const;

const TOOLS = [
  { title: "Memory", icon: "head-lightbulb-outline", route: "/memory", testID: "tile-memory" },
  { title: "Watchlist", icon: "eye-outline", route: "/watchlist" },
  { title: "Spending insights", icon: "chart-bar", route: "/insights" },
  { title: "More tools", icon: "apps", route: "/restored-tools" },
] as const;

export default function Library() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const links = useLinks();
  const notes = useNotes();
  const subscriptions = useSubscriptions();
  const reminders = useReminders();
  const archive = useArchivedSubscriptions();
  const accounts = useAccounts();
  const memory = useMemory();

  const archivedIds = new Set((archive.data ?? []).map((item) => String(item.id)));
  const upcoming = (reminders.data ?? []).filter((item) => !item.completed && !archivedIds.has(String(item.ref_id ?? "")));
  const next = [...upcoming].sort((a, b) => String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))[0];
  const counts = [links.data?.length, subscriptions.data?.length, notes.data?.length, reminders.data && upcoming.length, accounts.data?.length, memory.data?.promos?.length];
  const recent = [...(links.data ?? [])]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, 4);
  const go = (href: Href) => () => router.push(href);
  const wide = width >= 700;

  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([links, notes, subscriptions, reminders, archive, accounts, memory].map(query => query.refetch()));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.topInner}>
          <View style={styles.brand}>
            <View style={styles.logo}><Icon name="folder-heart" size={20} color={colors.onBrandPrimary} /></View>
            <Text style={styles.wordmark}>SubMind</Text>
          </View>
          <View style={styles.topActions}>
            <IconButton label="Search library" icon="magnify" onPress={go("/search")} />
            <IconButton label="Settings" icon="cog-outline" onPress={go("/settings")} />
          </View>
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brandPrimary} />}>
        <View style={[styles.intro, wide && styles.introWide]}>
          <View style={styles.introCopy}>
            <Text accessibilityRole="header" style={styles.heading}>Your library</Text>
            <Text style={styles.introText}>Find your links, notes, and subscriptions.</Text>
          </View>
          <PrimaryButton title="Save a link" icon="plus" onPress={go("/paste-link")} testID="library-save-link" />
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Open reminders" onPress={go("/reminders")}
          style={({ pressed }) => [styles.upcoming, pressed && styles.pressed]}>
          <View style={styles.upcomingIcon}><Icon name="calendar-clock-outline" color={colors.onSurfaceInverse} size={25} /></View>
          <View style={styles.upcomingCopy}>
            <Text style={styles.upcomingLabel}>Upcoming</Text>
            <Text style={styles.upcomingTitle} numberOfLines={2}>
              {next?.title || (reminders.isError ? "Reminders unavailable" : reminders.isPending ? "Loading reminders…" : "No open reminders")}
            </Text>
            {next?.due_date ? <Text style={styles.upcomingDate}>{formatDate(next.due_date)}</Text> : null}
          </View>
          <Icon name="arrow-right" size={21} color={colors.onSurfaceInverse} />
        </Pressable>

        <View>
          <SectionLabel>Folders</SectionLabel>
          <View style={styles.grid}>
            {FOLDERS.map((folder, index) => {
              const count = counts[index];
              const tone = colors[folder.tone];
              return (
                <Pressable key={folder.route} accessibilityRole="button" accessibilityLabel={folder.label}
                  testID={folder.testID} onPress={go(folder.route)}
                  style={({ pressed }) => [styles.folder, { width: wide ? "32%" : "48.5%" }, pressed && styles.pressed]}>
                  <View style={styles.folderTop}>
                    <View style={[styles.folderIcon, { backgroundColor: tone + "20" }]}>
                      <Icon name="folder" color={tone} size={32} />
                      <View style={styles.folderBadge}><Icon name={folder.icon} color={colors.onSurface} size={13} /></View>
                    </View>
                    <Icon name="arrow-top-right" color={colors.muted} size={17} />
                  </View>
                  <View style={styles.folderCopy}>
                    <Text style={styles.folderTitle}>{folder.label}</Text>
                    {count !== undefined ? <Text style={styles.meta}>{count} {folder.unit}{count === 1 ? "" : "s"}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <SectionLabel right={
            <Pressable accessibilityRole="button" onPress={go("/link-vault")} style={styles.textButton}>
              <Text style={styles.textButtonLabel}>View all links</Text>
            </Pressable>
          }>Recently saved</SectionLabel>
          <Card style={styles.list}>
            {recent.length ? recent.map((link, index) => (
              <View key={link.id} style={index > 0 && styles.separator}>
                <LibraryRow title={link.title || linkDomain(link.url)} subtitle={linkDomain(link.url)}
                  icon={KIND_ICON[link.kind] || "link-variant"} onPress={go({ pathname: "/link/[id]", params: { id: String(link.id) } })} />
              </View>
            )) : (
              <Text style={styles.empty}>{links.isError ? "Saved links are unavailable." : links.isPending ? "Loading links…" : "Your recently saved links will appear here."}</Text>
            )}
          </Card>
        </View>

        <View>
          <SectionLabel>Tools</SectionLabel>
          <Card style={styles.list}>
            {TOOLS.map((tool, index) => (
              <View key={tool.route} style={index > 0 && styles.separator}>
                <LibraryRow title={tool.title} icon={tool.icon} onPress={go(tool.route)}
                  testID={"testID" in tool ? tool.testID : undefined} />
              </View>
            ))}
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  topBar: { borderBottomWidth: 1, borderBottomColor: colors.border },
  topInner: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9 },
  logo: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  wordmark: { color: colors.onSurface, fontSize: 19, fontWeight: "800", letterSpacing: -0.45 },
  topActions: { flexDirection: "row", gap: 8 },
  content: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 34, gap: 26 },
  intro: { alignItems: "flex-start", gap: 16 },
  introWide: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  introCopy: { gap: 5 },
  heading: { ...font.display, color: colors.onSurface, fontSize: 46, letterSpacing: -1.8, lineHeight: 52 },
  introText: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  upcoming: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 18, backgroundColor: colors.surfaceInverse },
  upcomingIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF1C" },
  upcomingCopy: { flex: 1, gap: 4 },
  upcomingLabel: { color: colors.onSurfaceInverse, fontSize: 12, fontWeight: "600" },
  upcomingTitle: { color: colors.onSurfaceInverse, fontSize: 17, fontWeight: "700" },
  upcomingDate: { color: colors.onSurfaceInverse, fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  folder: { minHeight: 108, gap: 9, padding: 13, borderRadius: 16, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  folderTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  folderIcon: { width: 48, height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  folderBadge: { position: "absolute", right: 2, bottom: 1, padding: 2, borderRadius: 6, backgroundColor: colors.surfaceSecondary },
  folderCopy: { gap: 3 },
  folderTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 12 },
  textButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 3 },
  textButtonLabel: { color: colors.brandPrimary, fontSize: 13, fontWeight: "700" },
  list: { padding: 0, overflow: "hidden" },
  separator: { borderTopWidth: 1, borderTopColor: colors.divider },
  empty: { color: colors.muted, fontSize: 14, padding: 16 },
  pressed: { opacity: 0.72 },
}));

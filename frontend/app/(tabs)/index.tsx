import { useRouter, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton, LibraryRow } from "@/src/components/library";
import { PaperAction, PaperCard } from "@/src/components/paper";
import { Card, Icon, SectionLabel } from "@/src/components/ui";
import { useArchivedSubscriptions, useInbox, useInsights, useLinks, usePromoCodes, useReminders } from "@/src/lib/api";
import { formatDate, KIND_ICON, money } from "@/src/lib/format";
import { linkDomain } from "@/src/lib/link-folders";
import { font, makeStyles, paper, useTheme } from "@/src/theme";

const ACTIONS = [
  { title: "Save a promo code", description: "Keep discount codes handy", icon: "ticket-percent-outline", tone: "yellow", route: "/add-promo-code" },
  { title: "Save a link", description: "Bookmark a page and set a reminder", icon: "link-variant", tone: "teal", route: "/paste-link" },
  { title: "Instagram quick save", description: "Keep posts and reels worth revisiting", icon: "instagram", tone: "purple", route: "/paste-link?source=instagram" },
  { title: "Ask AI", description: "Find answers in your saved records", icon: "robot-outline", tone: "coral", route: "/(tabs)/ai" },
] as const;

const TOOLS = [
  { title: "Brain map", icon: "graph-outline", route: "/tool-brain" },
  { title: "Notes", icon: "note-text-outline", route: "/notes" },
  { title: "Accounts", icon: "account-multiple-outline", route: "/accounts" },
  { title: "Inbox", icon: "inbox-outline", route: "/(tabs)/inbox" },
  { title: "Watchlist", icon: "eye-outline", route: "/watchlist" },
  { title: "More tools", icon: "apps", route: "/restored-tools" },
] as const;

export default function Home() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const codes = usePromoCodes();
  const links = useLinks();
  const reminders = useReminders();
  const archive = useArchivedSubscriptions();
  const insights = useInsights();
  const inbox = useInbox("needs_review");
  const [refreshing, setRefreshing] = useState(false);
  const wide = width >= 760;

  const archivedIds = new Set((archive.data ?? []).map(item => String(item.id)));
  const next = (reminders.data ?? []).filter(item => !item.completed && !archivedIds.has(String(item.ref_id ?? "")))
    .sort((a, b) => String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))[0];
  const recent = [...(links.data ?? [])]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))).slice(0, 3);
  const go = (href: Href) => () => router.navigate(href);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([codes, links, reminders, archive, insights, inbox].map(query => query.refetch()));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 14 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brandPrimary} />}>
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" onPress={go("/settings")} style={styles.brand}>
            <View style={styles.logo}><Icon name="wallet-outline" size={21} color={paper.ink} /></View>
            <Text style={styles.wordmark}>SubMind</Text>
          </Pressable>
          <View style={styles.topActions}>
            <IconButton label="Reminders" icon="bell-outline" onPress={go("/reminders")} />
            <IconButton label="Open add menu" icon="menu" onPress={go("/actions")} testID="tab-add" />
          </View>
        </View>

        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.heading, wide && styles.headingWide]}>What’s the plan today?</Text>
          <Text style={styles.subtitle}>Keep track of subscriptions, deals, and links.</Text>
          <View pointerEvents="none" style={styles.underline} />
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel="Search SubMind" style={styles.search} onPress={go("/search")}>
          <Icon name="magnify" size={21} color={colors.onSurface} />
          <Text style={styles.searchText}>Search plans, promo codes, or links</Text>
        </Pressable>

        <View style={[styles.main, wide && styles.mainWide]}>
          <View style={wide && styles.heroColumn}>
            <PaperCard tone="orange" backing="blue" angle={3} style={styles.hero}>
              <View pointerEvents="none" style={styles.seam} />
              <View style={styles.heroCopy}>
                <Text style={styles.heroLabel}>Promo code vault</Text>
                <Text style={styles.heroNumber}>{codes.data?.length ?? (codes.isLoading ? "…" : "—")}</Text>
                <Text style={styles.heroMeta}>{codes.data?.length === 1 ? "Saved promo code" : "Saved promo codes"}</Text>
              </View>
              <View pointerEvents="none" style={styles.sticker}>
                <View style={styles.stickerCircle}>
                  <Icon name="emoticon-happy-outline" size={36} color={paper.ink} />
                </View>
                <View style={styles.stickerTape} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Open promo vault" onPress={go("/(tabs)/promos")} style={styles.heroButton}>
                <Text style={styles.heroButtonText}>Open vault</Text>
                <Icon name="arrow-right" size={17} color={paper.ink} />
              </Pressable>
            </PaperCard>
          </View>
          <View style={[styles.actions, wide && styles.actionsWide]}>
            {ACTIONS.map(action => <PaperAction key={action.title} {...action} onPress={go(action.route)}
              testID={action.route === "/paste-link" ? "library-save-link" : undefined} />)}
          </View>
        </View>

        <View style={[styles.summary, wide && styles.mainWide]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Monthly subscription spending" onPress={go("/insights")} style={wide && styles.summaryWide}>
            <PaperCard tone="blue" style={styles.summaryCard}>
              <Icon name="chart-donut" size={26} color={paper.ink} />
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryLabel}>Monthly spend</Text>
                <Text numberOfLines={2} style={styles.summaryText}>{insights.data ? money(insights.data.monthly_spend, insights.data.currency) : "See subscription spending"}</Text>
              </View>
              <Icon name="arrow-top-right" size={19} color={paper.ink} />
            </PaperCard>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Open reminders" onPress={go("/reminders")} style={wide && styles.summaryWide}>
            <PaperCard tone="green" style={styles.summaryCard}>
              <Icon name="calendar-clock-outline" size={26} color={paper.ink} />
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryLabel}>Upcoming reminder</Text>
                <Text numberOfLines={2} style={styles.summaryText}>{next?.title || (reminders.isLoading ? "Loading…" : "Nothing scheduled")}</Text>
                {next?.due_date ? <Text style={styles.summaryLabel}>{formatDate(next.due_date)}</Text> : null}
              </View>
              <Icon name="arrow-top-right" size={19} color={paper.ink} />
            </PaperCard>
          </Pressable>
        </View>

        {recent.length ? (
          <View>
            <SectionLabel right={<Pressable accessibilityRole="button" onPress={go("/(tabs)/links")}>
              <Text style={styles.sectionLink}>All saved links</Text>
            </Pressable>}>Recently saved</SectionLabel>
            <Card style={styles.list}>
              {recent.map((link, index) => (
                <View key={link.id} style={index > 0 && styles.separator}>
                  <LibraryRow title={link.title || linkDomain(link.url)} subtitle={linkDomain(link.url)}
                    icon={KIND_ICON[link.kind] || "link-variant"} onPress={go({ pathname: "/link/[id]", params: { id: String(link.id) } })} />
                </View>
              ))}
            </Card>
          </View>
        ) : null}

        <View>
          <SectionLabel>Tools</SectionLabel>
          <Card style={styles.list}>
            {TOOLS.map((tool, index) => <View key={tool.route} style={index > 0 && styles.separator}>
              <LibraryRow title={tool.title} icon={tool.icon} onPress={go(tool.route)}
                subtitle={tool.title === "Inbox" && inbox.data?.length ? `${inbox.data.length} to review` : undefined} />
            </View>)}
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 30, gap: 16 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  logo: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: paper.ink, backgroundColor: paper.teal, alignItems: "center", justifyContent: "center" },
  wordmark: { color: colors.onSurface, fontSize: 19, fontWeight: "900", letterSpacing: -0.6 },
  topActions: { flexDirection: "row", gap: 7 },
  intro: { gap: 3, paddingBottom: 5 },
  heading: { ...font.display, color: colors.onSurface, fontSize: 35, lineHeight: 40, letterSpacing: -1.7 },
  headingWide: { fontSize: 48, lineHeight: 54, letterSpacing: -2.4 },
  subtitle: { color: colors.onSurfaceTertiary, fontSize: 14, lineHeight: 20 },
  underline: { height: 4, width: 86, borderRadius: 3, backgroundColor: paper.blue, marginTop: 1, transform: [{ rotate: "-3deg" }] },
  search: { backgroundColor: colors.surfaceSecondary, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 10,
    boxShadow: `2px 2px 0px ${paper.peach}`, flexDirection: "row", alignItems: "center", gap: 9, minHeight: 42, paddingHorizontal: 12 },
  searchText: { color: colors.muted, flex: 1, fontSize: 13 },
  main: { gap: 16, marginTop: 3 },
  mainWide: { flexDirection: "row", alignItems: "flex-start", gap: 20 },
  heroColumn: { flex: 1.06, minWidth: 0 },
  hero: { padding: 15, minHeight: 194, overflow: "hidden", alignItems: "flex-start", gap: 8 },
  heroCopy: { width: "66%", gap: 3 },
  heroLabel: { color: paper.ink, fontSize: 13, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.65 },
  heroNumber: { ...font.poster, color: paper.ink, fontSize: 52, lineHeight: 61 },
  heroMeta: { color: paper.ink, fontSize: 14, fontWeight: "700" },
  heroButton: { flexDirection: "row", gap: 6, alignItems: "center", borderWidth: 1.5, borderColor: paper.ink,
    backgroundColor: paper.cream, borderRadius: 8, paddingHorizontal: 10, minHeight: 38, marginTop: 3 },
  heroButtonText: { color: paper.ink, fontSize: 13, fontWeight: "800" },
  seam: { position: "absolute", top: -13, bottom: -15, right: "25%", borderLeftWidth: 4, borderStyle: "dashed", borderColor: paper.cream, transform: [{ rotate: "10deg" }] },
  sticker: { position: "absolute", right: 15, top: 29, width: "30%", minWidth: 74, alignItems: "center", transform: [{ rotate: "9deg" }] },
  stickerCircle: { backgroundColor: paper.yellow, width: 57, height: 57, borderRadius: 29, borderWidth: 2, borderColor: paper.ink, alignItems: "center", justifyContent: "center" },
  stickerTape: { width: 56, height: 13, borderRadius: 2, backgroundColor: paper.cream, marginTop: -2, transform: [{ rotate: "-14deg" }] },
  actions: { gap: 7 },
  actionsWide: { flex: 1 },
  summary: { gap: 9, marginTop: 4 },
  summaryWide: { flex: 1 },
  summaryCard: { minHeight: 66, gap: 11, flexDirection: "row", alignItems: "center" },
  summaryCopy: { flex: 1, gap: 2 },
  summaryLabel: { color: paper.ink, fontSize: 12, fontWeight: "600" },
  summaryText: { color: paper.ink, fontSize: 17, fontWeight: "900" },
  sectionLink: { color: colors.brandPrimary, fontSize: 13, fontWeight: "800" },
  list: { padding: 0, overflow: "hidden" },
  separator: { borderTopWidth: 1, borderTopColor: colors.divider },
}));

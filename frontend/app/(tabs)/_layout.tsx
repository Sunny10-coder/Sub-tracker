import { Tabs, useRouter } from "expo-router";
import { useEffect, type ComponentProps } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/src/components/ui";
import { useReminders, useSubscriptions, useSettings, useArchivedSubscriptions, useLinks, useNotes } from "@/src/lib/api";
import { refreshHomeWidget } from "@/src/lib/widget-sync";
import { syncReminderNotifications } from "@/src/lib/notify";
import { makeStyles, useTheme } from "@/src/theme";

const NAV_ITEMS = [
  { key: "index", icon: "bookmark-multiple-outline", label: "Library" },
  { key: "subscriptions", icon: "wallet-outline", label: "Plans" },
  { key: "promos", icon: "ticket-percent-outline", label: "Promos" },
  { key: "ai", icon: "creation-outline", label: "AI" },
] as const;

const DESKTOP_WIDTH = 1000;
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function TabBar({ state, navigation, wide }: TabBarProps & { wide: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const active = state.routes[state.index]?.name;

  return (
    <View style={[styles.bar, wide ? [styles.rail, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 14 }] :
      [styles.bottom, { paddingBottom: Math.max(insets.bottom, 5) }]]}>
      {wide ? <View style={styles.brand}>
        <View style={styles.brandIcon}><Icon name="bookmark-box-multiple-outline" size={25} color={colors.brandPrimary} /></View>
        <Text style={styles.brandText}>SubMind</Text>
      </View> : null}
      <View style={[styles.tabItems, wide && styles.railItems]} accessibilityRole="tablist">
        {NAV_ITEMS.map(tab => {
          const route = state.routes.find(item => item.name === tab.key);
          if (!route) return null;
          const selected = active === route.name || (tab.key === "index" && active === "links");
          return (
            <Pressable key={route.key} testID={`tab-${route.name}`} style={[styles.tab, wide && styles.railTab]}
              accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigation.navigate(route.name);
              }}>
              <View style={[styles.tabLabel, wide && styles.railLabel, selected && styles.selected]}>
                <Icon name={tab.icon} size={22} color={selected ? colors.brandPrimary : colors.muted} />
                <Text style={[styles.label, wide && styles.railText, selected && styles.selectedLabel]}>{tab.label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Add and tools" testID="tab-add"
        style={[styles.tab, wide && [styles.railTab, styles.moreRail]]} onPress={() => router.push("/actions")}>
        <View style={[styles.tabLabel, wide && styles.railLabel]}>
          <Icon name="dots-horizontal" size={22} color={colors.muted} />
          <Text style={[styles.label, wide && styles.railText]}>More</Text>
        </View>
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const wide = useWindowDimensions().width >= DESKTOP_WIDTH;
  // Mirror server reminders to local notifications whenever they change.
  const reminders = useReminders();
  const subs=useSubscriptions();
  const archived=useArchivedSubscriptions();
  const settings=useSettings();
  const widgetLinks=useLinks();
  const widgetNotes=useNotes();
  useEffect(()=>{
    if(!subs.data||!reminders.data||!widgetLinks.data||!widgetNotes.data)return;
    void refreshHomeWidget({subscriptions:subs.data,reminders:reminders.data,links:widgetLinks.data});
  },[subs.data,reminders.data,widgetLinks.data,widgetNotes.data]);
  useEffect(() => {
    if(!reminders.data||!subs.data||!archived.data)return;
    const lead=Math.max(1,Math.min(30,Number(settings.data?.cancel_notice_days)||3));
    const auto=(subs.data||[]).filter((sub:any)=>["active","trial"].includes(String(sub.status||"").toLowerCase()))
      .filter((sub:any)=>sub.auto_renew!==false)
      .map((sub:any)=>{
        const deadline=String(sub.status==="Trial"?sub.trial_end||sub.renewal_date:sub.renewal_date||"").slice(0,10);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(deadline))return null;
        const d=new Date(deadline+"T12:00:00");
        if(Number.isNaN(d.getTime()))return null;
        d.setDate(d.getDate()-lead);
        return {id:"sub-alert:"+String(sub.id),kind:"subscription",ref_id:String(sub.id),
          title:(sub.status==="Trial"?"Trial ending: ":"Review renewal: ")+String(sub.provider||"Subscription")+
          " · "+deadline, due_date:[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"),completed:false};
      }).filter(Boolean);
    // The notification mirror cancels any previously scheduled item absent
    // from the latest list, including subscriptions moved to Accounts archive.
    const archivedIds=new Set((archived.data||[]).map((x:any)=>String(x.id)));
    void syncReminderNotifications([
      ...(reminders.data||[]).filter((r:any)=>!archivedIds.has(String(r.ref_id||""))),
      ...auto
    ] as any);
  },[reminders.data,subs.data,archived.data,settings.data?.cancel_notice_days]);

  return (
    <Tabs tabBar={props => <TabBar {...props} wide={wide} />}
      screenOptions={{ headerShown: false, tabBarPosition: wide ? "left" : "bottom" }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="links" />
      <Tabs.Screen name="subscriptions" />
      <Tabs.Screen name="promos" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="ai" />
    </Tabs>
  );
}

const useStyles = makeStyles(colors => ({
  bar: { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
  bottom: { flexDirection: "row", borderTopWidth: 1, paddingTop: 4 },
  rail: { width: 190, borderRightWidth: 1, paddingHorizontal: 12, gap: 18 },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 5 },
  brandIcon: { height: 39, width: 39, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.brandSoft },
  brandText: { color: colors.onSurface, fontSize: 18, fontWeight: "800", letterSpacing: -0.5 },
  tabItems: { flex: 4, flexDirection: "row" },
  railItems: { flex: 0, flexDirection: "column", gap: 5 },
  tab: { flex: 1, minHeight: 51, alignItems: "center", justifyContent: "center" },
  railTab: { flex: 0, alignItems: "stretch" },
  moreRail: { marginTop: "auto" },
  tabLabel: { minWidth: 49, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4 },
  railLabel: { flexDirection: "row", justifyContent: "flex-start", gap: 10, paddingHorizontal: 10 },
  selected: { backgroundColor: colors.brandSoft },
  label: { color: colors.muted, fontSize: 10, fontWeight: "700" },
  railText: { fontSize: 14 },
  selectedLabel: { color: colors.brandPrimary, fontWeight: "800" },
}));

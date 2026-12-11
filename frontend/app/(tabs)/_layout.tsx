import { Tabs, useRouter } from "expo-router";
import { useEffect, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/src/components/ui";
import { useInbox, useReminders, useSubscriptions, useSettings, useArchivedSubscriptions, useLinks, useNotes } from "@/src/lib/api";
import { refreshHomeWidget } from "@/src/lib/widget-sync";
import { syncReminderNotifications } from "@/src/lib/notify";
import { makeStyles, useTheme } from "@/src/theme";

const TAB_META: Record<string, { icon: string; selectedIcon: string; label: string }> = {
  index: { icon: "folder-outline", selectedIcon: "folder", label: "Library" },
  subscriptions: { icon: "credit-card-outline", selectedIcon: "credit-card", label: "Plans" },
  inbox: { icon: "inbox-outline", selectedIcon: "inbox", label: "Inbox" },
  ai: { icon: "message-processing-outline", selectedIcon: "message-processing", label: "Ask AI" },
};

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function TabBar({ state, navigation }: TabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const review = useInbox("needs_review");
  const reviewCount = review.data?.length ?? 0;
  const routes = state.routes.filter((route) => TAB_META[route.name]);

  const renderTab = (route: TabBarProps["state"]["routes"][number]) => {
    const selected = state.routes[state.index]?.key === route.key;
    const tab = TAB_META[route.name];
    const count = route.name === "inbox" ? reviewCount : 0;
    return (
      <Pressable key={route.key} testID={`tab-${route.name}`} style={styles.tab}
        accessibilityRole="tab" accessibilityLabel={count ? `${tab.label}, ${count} to review` : tab.label}
        accessibilityState={{ selected }}
        onPress={() => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!selected && !event.defaultPrevented) navigation.navigate(route.name);
        }}>
        <View style={[styles.iconPill, selected && styles.selected]}>
          <Icon name={selected ? tab.selectedIcon : tab.icon} size={22} color={selected ? colors.brandPrimary : colors.muted} />
          {count > 0 ? <View style={styles.count}><Text style={styles.countText}>{count > 99 ? "99+" : count}</Text></View> : null}
        </View>
        <Text style={[styles.label, selected && styles.selectedLabel]}>{tab.label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={styles.barItems}>
        {routes.slice(0, 2).map(renderTab)}
        <Pressable testID="tab-add" style={styles.tab} accessibilityRole="button" accessibilityLabel="Add"
          onPress={() => router.push("/actions")}>
          <View style={[styles.iconPill, styles.add]}><Icon name="plus" size={24} color={colors.onBrandPrimary} /></View>
          <Text style={styles.label}>Add</Text>
        </Pressable>
        {routes.slice(2).map(renderTab)}
      </View>
    </View>
  );
}

export default function TabsLayout() {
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
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="subscriptions" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="ai" />
    </Tabs>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: { backgroundColor: colors.surfaceSecondary, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 },
  barItems: { width: "100%", maxWidth: 680, alignSelf: "center", flexDirection: "row" },
  tab: { flex: 1, minHeight: 54, alignItems: "center", justifyContent: "center", gap: 3 },
  iconPill: { minWidth: 44, height: 29, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  selected: { backgroundColor: colors.brandSoft },
  add: { backgroundColor: colors.brandPrimary },
  label: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  selectedLabel: { color: colors.brandPrimary, fontWeight: "800" },
  count: {
    position: "absolute", top: -2, right: -8, minWidth: 17, height: 17, paddingHorizontal: 3,
    borderRadius: 9, backgroundColor: colors.error, alignItems: "center", justifyContent: "center",
  },
  countText: { color: colors.onError, fontSize: 9, fontWeight: "800" },
}));

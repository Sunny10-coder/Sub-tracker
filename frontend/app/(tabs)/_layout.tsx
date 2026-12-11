import { Tabs } from "expo-router";
import { useEffect, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/src/components/ui";
import { useReminders, useSubscriptions, useSettings, useArchivedSubscriptions, useLinks, useNotes } from "@/src/lib/api";
import { refreshHomeWidget } from "@/src/lib/widget-sync";
import { syncReminderNotifications } from "@/src/lib/notify";
import { makeStyles, paper, useTheme } from "@/src/theme";

const NAV_ITEMS = [
  { key: "index", icon: "home-outline", selectedIcon: "home", label: "Home" },
  { key: "links", icon: "link-variant", selectedIcon: "link-variant", label: "Links" },
  { key: "subscriptions", icon: "wallet-outline", selectedIcon: "wallet", label: "Subs" },
  { key: "promos", icon: "ticket-percent-outline", selectedIcon: "ticket-percent", label: "Promos" },
  { key: "ai", icon: "creation-outline", selectedIcon: "creation", label: "AI" },
] as const;

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function TabBar({ state, navigation }: TabBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 5) }]}>
      <View style={styles.barItems} accessibilityRole="tablist">
        {NAV_ITEMS.map(tab => {
          const route = state.routes.find(item => item.name === tab.key);
          if (!route) return null;
          const selected = state.routes[state.index]?.key === route.key;
          return (
            <Pressable key={route.key} testID={`tab-${route.name}`} style={styles.tab}
              accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigation.navigate(route.name);
              }}>
              <View style={[styles.tabLabel, selected && styles.selected]}>
                <Icon name={selected ? tab.selectedIcon : tab.icon} size={22} color={selected ? paper.ink : colors.onSurface} />
                <Text style={[styles.label, selected && styles.selectedLabel]}>{tab.label}</Text>
              </View>
            </Pressable>
          );
        })}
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
      <Tabs.Screen name="links" />
      <Tabs.Screen name="subscriptions" />
      <Tabs.Screen name="promos" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="ai" />
    </Tabs>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: { backgroundColor: colors.surfaceSecondary, borderTopWidth: 2, borderTopColor: colors.borderStrong, paddingTop: 5 },
  barItems: { width: "100%", maxWidth: 620, alignSelf: "center", flexDirection: "row" },
  tab: { flex: 1, minHeight: 53, alignItems: "center", justifyContent: "center" },
  tabLabel: { minWidth: 52, minHeight: 46, paddingHorizontal: 5, borderRadius: 9, alignItems: "center", justifyContent: "center", gap: 2 },
  selected: { backgroundColor: paper.peach, borderWidth: 1.25, borderColor: paper.ink },
  label: { color: colors.onSurface, fontSize: 10, fontWeight: "700" },
  selectedLabel: { color: paper.ink, fontWeight: "900" },
}));

import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { useAccounts, useInsights, useSubscriptions } from "@/src/lib/api";
import { money, formatDate, daysUntil } from "@/src/lib/format";
import { AppHeader, Badge, CategoryDot, Chip, EmptyState, Icon, Loading, PrimaryButton, SectionLabel } from "@/src/components/ui";
import { IconButton } from "@/src/components/library";
import { PaperCard, PaperTabs } from "@/src/components/paper";
import { makeStyles, paper, useTheme } from "@/src/theme";

const AREAS = [
  { key: "subscriptions", label: "Subs", tone: "yellow" },
  { key: "/accounts", label: "Accounts", tone: "blue" },
  { key: "/(tabs)/promos", label: "Promos", tone: "green" },
  { key: "/reminders", label: "Reminders", tone: "coral" },
] as const;

const FILTERS = ["Current", "Active", "Trial", "Paused"];

const statusTone: any = { Active: "success", Trial: "mint", Paused: "warning", Cancelled: "error", Expired: "muted", Unknown: "muted" };

/** Use the meaningful next date; never claim an expired date is a future renewal. */
export function subscriptionDeadline(item: any): {date:string|null;label:string;days:number|null} {
  const status=String(item?.status||"").toLowerCase();
  const candidates = status==="trial"
    ? [{value:item.trial_end,label:"TRIAL ENDS"},{value:item.renewal_date,label:"RENEWS"}]
    : status==="cancelled"
      ? [{value:item.access_end,label:"ACCESS ENDS"}]
      : status==="expired"
        ? [{value:item.access_end||item.expiry_date,label:"EXPIRED"}]
        : [{value:item.renewal_date,label:item.auto_renew===false?"ACCESS / BILLING DATE":"RENEWS"},
           {value:item.expiry_date,label:"EXPIRES"},{value:item.access_end,label:"ACCESS ENDS"}];
  for(const candidate of candidates){
    const raw=String(candidate.value||"").slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))continue;
    const days=daysUntil(raw);
    if(days!==null)return {date:raw,label:candidate.label,days};
  }
  return {date:null,label:"DATE UNKNOWN",days:null};
}
export function sortedByNearestDeadline(items:any[]):any[] {
  return [...items].sort((a,b)=>{
    const da=subscriptionDeadline(a).days, db=subscriptionDeadline(b).days;
    if(da===null)return db===null?String(a.provider||"").localeCompare(String(b.provider||"")):1;
    if(db===null)return -1;
    // Already overdue dates are urgent, nearest overdue first.
    const rank=(n:number)=>n<0?0:1;
    if(rank(da)!==rank(db))return rank(da)-rank(db);
    if(da!==db)return da<0?db-da:da-db;
    return String(a.provider||"").localeCompare(String(b.provider||""));
  });
}

export default function Subscriptions() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState("Current");
  const accounts = useAccounts();
  const insights = useInsights();
  const { data, isLoading, isFetching, refetch } = useSubscriptions(filter === "Current" ? undefined : filter);
  const visible = sortedByNearestDeadline((data||[]).filter((item:any)=>{
    const status=String(item.status||"").toLowerCase();
    return filter!=="Current" || !["cancelled","expired"].includes(status);
  }));
  const urgency=(days:number|null)=>{
    if(days===null)return {text:"DATE UNKNOWN",color:colors.muted};
    if(days<0)return {text:Math.abs(days)+"D OVERDUE",color:colors.error};
    if(days===0)return {text:"TODAY",color:colors.error};
    if(days<=3)return {text:days+"D LEFT",color:colors.error};
    if(days<=7)return {text:days+"D LEFT",color:colors.warning};
    if(days<=30)return {text:days+"D LEFT",color:colors.brandPrimary};
    return {text:days+"D LEFT",color:colors.success};
  };

  return (
    <View style={styles.container}>
      <AppHeader title="Subs & accounts" subtitle="Recurring expenses and linked services"
        right={<IconButton label="Add subscription" icon="plus" onPress={() => router.push("/add-subscription")} />} />
      <FlatList
          data={visible}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => {
            void refetch();
            void accounts.refetch();
            void insights.refetch();
          }} tintColor={colors.brandPrimary} />}
          ListHeaderComponent={
            <View style={styles.summary}>
              <PaperTabs items={AREAS} selected="subscriptions" onSelect={key => {
                const destination = AREAS.find(area => area.key === key)?.key;
                if (destination && destination !== "subscriptions") router.navigate(destination);
              }} />
              <Pressable accessibilityRole="button" accessibilityLabel="View linked accounts" onPress={() => router.push("/accounts")}>
                <PaperCard tone="yellow" backing="peach" style={styles.summaryCard}>
                  <Icon name="account-multiple-outline" color={paper.ink} size={27} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.summaryTitle}>Linked accounts</Text>
                    <Text style={styles.summaryMeta}>{accounts.data ? `${accounts.data.length} saved service accounts` : "View saved service accounts"}</Text>
                  </View>
                  <Icon name="chevron-right" color={paper.ink} size={23} />
                </PaperCard>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Subscription spending" onPress={() => router.push("/insights")}>
                <PaperCard tone="blue" backing="purple" style={styles.summaryCard}>
                  <Icon name="chart-donut" color={paper.ink} size={27} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.summaryTitle}>Subscription expenses</Text>
                    {insights.data ? <Text style={styles.summaryAmount}>{money(insights.data.monthly_spend, insights.data.currency)} <Text style={styles.summaryMeta}>/ month</Text></Text> :
                      <Text style={styles.summaryMeta}>View monthly spending</Text>}
                    {insights.data?.spend_is_partial ? <Text style={styles.summaryMeta}>See Insights for other currencies</Text> : null}
                  </View>
                  <Icon name="arrow-top-right" color={paper.ink} size={19} />
                </PaperCard>
              </Pressable>
              <SectionLabel>Subscriptions</SectionLabel>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {FILTERS.map(label => <Chip key={label} label={label} active={filter === label}
                  onPress={() => setFilter(label)} testID={`sub-filter-${label}`} />)}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={isLoading ? <Loading /> : (
            <EmptyState
              icon="wallet-outline"
              title={filter === "Current" ? "No subscriptions yet" : `No ${filter.toLowerCase()} subscriptions`}
              message={filter === "Current" ? "Add a subscription to see its cost and next due date." : undefined}
              action={<PrimaryButton title="Add subscription" icon="plus" onPress={() => router.push("/add-subscription")} style={{ marginTop: 8 }} />}
            />
          )}
          renderItem={({ item, index }) => {
            const deadline=subscriptionDeadline(item);
            const due=urgency(deadline.days);
            return (
              <Pressable accessibilityRole="button" accessibilityLabel={item.provider || "Open subscription"}
                onPress={() => router.push({ pathname: "/subscription/[id]", params: { id: String(item.id) } })} testID={`sub-${item.id}`}>
              <PaperCard style={styles.card} backing={index % 2 === 0 ? "teal" : "coral"}>
                <View style={styles.row}>
                  <CategoryDot category={item.category} size={46} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.rowTop}>
                      <Text style={styles.title} numberOfLines={1}>{item.provider}</Text>
                      <Badge label={item.status} tone={statusTone[item.status] || "muted"} />
                    </View>
                    <Text style={styles.sub} numberOfLines={1}>
                      {[item.plan,item.billing_cycle].filter(Boolean).join(" · ") || "Plan details unavailable"}
                    </Text>
                  </View>
                  <Text style={styles.amount}>{money(item.price, item.currency)}</Text>
                </View>
                <View style={[styles.deadline,{borderLeftColor:due.color}]}>
                  <View style={{flex:1,gap:3}}>
                    <Text style={styles.deadlineLabel}>{deadline.label}</Text>
                    <Text style={styles.dateText} testID={`sub-date-${item.id}`}>
                      {deadline.date?formatDate(deadline.date):"Add a renewal date"}
                    </Text>
                  </View>
                  <Text style={[styles.countdown,{color:due.color}]} testID={`sub-countdown-${item.id}`}>
                    {due.text}
                  </Text>
                </View>
              </PaperCard>
              </Pressable>
            );
          }}
        />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  content: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20, paddingTop: 3, paddingBottom: 18, gap: 10 },
  summary: { gap: 11, marginBottom: 3 },
  summaryCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 11 },
  summaryTitle: { color: paper.ink, fontSize: 17, lineHeight: 21, fontWeight: "900" },
  summaryMeta: { color: paper.ink, fontSize: 12, marginTop: 1, fontWeight: "600" },
  summaryAmount: { color: paper.ink, fontSize: 21, fontWeight: "900" },
  chips: { gap: 7, paddingBottom: 3 },
  card:{padding:12,gap:8},
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  deadline:{borderRadius:12,backgroundColor:colors.surfaceTertiary,paddingHorizontal:13,paddingVertical:10,
    borderLeftWidth:4,flexDirection:"row",alignItems:"center",gap:9},
  deadlineLabel:{color:colors.muted,fontSize:11,fontWeight:"700",letterSpacing:0.7},
  dateText:{color:colors.onSurface,fontSize:19,fontWeight:"800"},
  countdown:{fontSize:19,fontWeight:"900",textAlign:"right",minWidth:75},
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { color: colors.onSurfaceSecondary, fontSize: 16, fontWeight: "800", flex: 1 },
  sub: { color: colors.muted, fontSize: 13, marginTop: 3 },
  amount: { color: colors.onSurface, fontSize: 16, fontWeight: "800" },
}));

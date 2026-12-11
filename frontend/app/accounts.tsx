import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAccounts, useArchivedSubscriptions, useInvalidateAll } from "@/src/lib/api";
import { AppHeader, Card, ChipRow, EmptyState, Icon, Loading, PrimaryButton } from "@/src/components/ui";
import { PaperCard } from "@/src/components/paper";
import { makeStyles, paper, useTheme } from "@/src/theme";

const FILTERS = ["All", "With plans", "No plans", "Cancelled / expired"] as const;
export default function Accounts() {
  const styles = useStyles(), { colors } = useTheme(), insets = useSafeAreaInsets();
  const router = useRouter(), invalidate = useInvalidateAll();
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<string>("All");
  const { data = [], isLoading, isFetching, refetch } = useAccounts();
  const archive=useArchivedSubscriptions();
  const records = useMemo(() => data.filter((a:any) => {
    const matched = [a.provider,a.email,a.notes,a.status].join(" ").toLowerCase().includes(query.toLowerCase().trim());
    return matched && (filter === "All" || filter === "Cancelled / expired" || (filter === "With plans" ? a.plans?.length > 0 : !a.plans?.length));
  }).sort((a:any,b:any) => String(a.provider).localeCompare(String(b.provider))), [data,filter,query]);
  const refresh = () => { refetch(); archive.refetch(); invalidate(); };
  const archived = (archive.data ?? []).filter((item:any)=>
    [item.provider,item.plan,item.product,item.account_email,item.status].join(" ").toLowerCase()
      .includes(query.toLowerCase().trim()));
  return <View style={styles.page}>
    <AppHeader title="Linked accounts" subtitle="Sign-ins and connected subscriptions" back
      right={<Pressable accessibilityLabel="Add account" accessibilityRole="button" onPress={()=>router.push("/add-account")}>
        <Icon name="plus-circle-outline" color={colors.brandPrimary} size={28}/>
      </Pressable>} />
    <View style={styles.summary}>
      <PaperCard tone="yellow" backing="peach" style={styles.summaryCard}>
        <Icon name="account-multiple-outline" size={27} color={paper.ink} />
        <Text style={styles.summaryTitle}>{data.length} {data.length === 1 ? "saved service" : "saved services"}</Text>
      </PaperCard>
    </View>
    <View style={styles.search}>
      <Icon name="magnify" color={colors.muted} size={20}/>
      <TextInput style={styles.input} placeholder="Search providers, mail IDs or notes"
        placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} testID="accounts-search"/>
    </View>
    <ChipRow items={FILTERS as unknown as string[]} value={filter} onChange={setFilter} testIDPrefix="accounts-filter"/>
    {filter === "Cancelled / expired" ? <FlatList data={archived} keyExtractor={(i:any)=>String(i.id)}
       refreshControl={<RefreshControl refreshing={archive.isFetching} onRefresh={refresh} tintColor={colors.brandPrimary}/>}
       contentContainerStyle={{padding:16,gap:9,paddingBottom:insets.bottom+40}}
       ListEmptyComponent={<EmptyState icon="archive-outline" title="No cancelled plans" message="Cancelled and expired plans appear here with their original details and payment history."/>}
       renderItem={({item}:any)=><Card style={styles.card} onPress={()=>router.push({pathname:"/subscription/[id]",params:{id:item.id}})}>
          <View style={styles.iconBox}><Icon name="archive-outline" color={colors.brandPrimary} size={27}/></View><View style={{flex:1,gap:4}}>
            <Text style={styles.name}>{item.provider}</Text><Text style={styles.meta}>{item.plan||item.product||"Plan"} · {item.status}</Text>
            <Text style={styles.meta}>{item.account_email||"Sign-in email unknown"} · previous subscription</Text>
          </View><Icon name="chevron-right" size={23} color={colors.muted}/></Card>}/>
      :isLoading ? <Loading/> : <FlatList
      data={records} keyExtractor={(a:any)=>String(a.id)}
      refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refresh} tintColor={colors.brandPrimary}/>}
      contentContainerStyle={{padding:16,gap:9,paddingBottom:insets.bottom+40}}
      ListEmptyComponent={<EmptyState icon="account-multiple-outline" title="No accounts found"
        message="Import your private SubMind records or add a service with its sign-in email."
        action={<PrimaryButton title="Add account" icon="plus" onPress={()=>router.push("/add-account")}/>}/>}
      renderItem={({item})=><Card onPress={()=>router.push({pathname:"/account/[id]",params:{id:item.id}})} style={styles.card} testID={"account-"+item.id}>
        <View style={styles.iconBox}><Icon name="account-circle-outline" color={colors.brandPrimary} size={30}/></View>
        <View style={{flex:1,gap:4}}>
          <Text style={styles.name} numberOfLines={1}>{item.provider||"Unknown provider"}</Text>
          <Text style={styles.meta} numberOfLines={1}>{item.email||"Mail ID not recorded"}</Text>
          <Text style={styles.meta}>{item.plans?.length||0} linked plan(s) · {item.status||"Status unknown"}</Text>
        </View>
        <Icon name="chevron-right" size={23} color={colors.muted}/>
      </Card>}/>
    }
  </View>;
}
const useStyles = makeStyles(c=>({
  page:{flex:1,backgroundColor:c.surface},
  summary: { width: "100%", maxWidth: 920, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 12 },
  summaryCard: { flexDirection: "row", alignItems: "center", gap: 11 },
  summaryTitle: { color: paper.ink, fontSize: 20, fontWeight: "900" },
  search:{borderRadius:10,borderWidth:1.5,borderColor:c.borderStrong,flexDirection:"row",alignItems:"center",gap:8,marginHorizontal:16,marginBottom:8,paddingHorizontal:12,backgroundColor:c.surfaceSecondary,minHeight:46},
  input:{flex:1,paddingVertical:11,color:c.onSurface,fontSize:14},
  card:{flexDirection:"row",alignItems:"center",gap:12},
  iconBox:{width:45,height:45,borderRadius:10,justifyContent:"center",alignItems:"center",backgroundColor:c.surfaceTertiary},
  name:{fontSize:17,color:c.onSurface,fontWeight:"700"},
  meta:{fontSize:12,color:c.muted},
}));

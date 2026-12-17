import { IconButton } from "@/src/components/library";
import { PaperCard, PaperClip, PaperTabs } from "@/src/components/paper";
import { font, makeStyles, paper, useTheme } from "@/src/theme";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { api, useInvalidateAll, usePromoCodes, usePromoFindings, usePromoSources } from "@/src/lib/api";
import { expiryFromText } from "@/src/lib/vault-intelligence";
import { AppHeader, EmptyState, Icon, Loading, PrimaryButton } from "@/src/components/ui";
import { formatDate } from "@/src/lib/format";
import { key } from "@/src/lib/direct-providers";

type Mode="saved"|"sources"|"discover";
const MODES = [
  { key: "saved", label: "Saved", tone: "yellow" },
  { key: "sources", label: "Monitor", tone: "teal" },
  { key: "discover", label: "Discover", tone: "purple" },
] as const;
const NO_RECORDS: any[] = [];
const codeExpiry = (record: any) => record.expiry_date || record.expires_at || record.valid_until;
const OFFER_RE=/(?:promo|discount|coupon|giveaway|offer|free credits?|free trial|voucher|limited time|deal|sale|redeem|save \d+%)/i;
const btn=(backgroundColor:string):any=>({backgroundColor,paddingHorizontal:15,paddingVertical:14,borderRadius:9,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:8});
function remaining(date:unknown):number|null {
 if(!date||!/^\d{4}-\d\d-\d\d$/.test(String(date)))return null;
 const t=Date.parse(String(date)+"T00:00:00Z");if(!Number.isFinite(t))return null;
 const now=new Date();const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
 return Math.round((t-today)/86400000);
}
export default function PromoVault() {
 return <PromoCodes />;
}

export function PromoCodes({ tab = false }: { tab?: boolean }) {
 const { colors } = useTheme();
 const styles = useStyles();
 const input:any={backgroundColor:colors.surfaceTertiary,borderRadius:9,paddingHorizontal:13,paddingVertical:13,color:colors.onSurface,fontSize:14};
 const dim:any={color:colors.muted,fontSize:12,lineHeight:19};
 const card:any={backgroundColor:colors.surfaceSecondary,borderWidth:1.5,borderColor:colors.border,borderRadius:13,padding:15,gap:11};
 const router=useRouter(),insets=useSafeAreaInsets(),invalidate=useInvalidateAll();
 const codes=usePromoCodes(),sources=usePromoSources(),findings=usePromoFindings();
 const [mode,setMode]=useState<Mode>("saved");
 const [provider,setProvider]=useState("");
 const [keywords,setKeywords]=useState("");
 const { q: initialQuery } = useLocalSearchParams<{ q?: string }>();
 const [q,setQ]=useState(typeof initialQuery === "string" ? initialQuery : "");
 const [copied,setCopied]=useState("");
 const [copyError,setCopyError]=useState("");
 const [busy,setBusy]=useState("");
 const [message,setMessage]=useState("");
 const [results,setResults]=useState<any[]>([]);
 const sourceList = sources.data ?? NO_RECORDS;
 const codeList = codes.data ?? NO_RECORDS;
 const findingList = findings.data ?? NO_RECORDS;
 const saved = useMemo(() => [
   ...codeList.map(c => ({ ...c, kind: "coupon" })),
   ...findingList.map(f => ({ ...f, kind: "finding" })),
 ].filter(item => !q.trim() || [item.provider, item.title, item.code, item.description, item.discount_text]
   .join(" ").toLowerCase().includes(q.trim().toLowerCase()))
   .sort((a,b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))), [codeList, findingList, q]);
 const feature = saved.find(item => item.code && (remaining(codeExpiry(item)) ?? 0) >= 0) ?? saved.find(item => item.code);
 const copy = async (item: { id: string; code: string }) => {
   setCopyError("");
   try {
     if (!await Clipboard.setStringAsync(item.code)) throw Error("Clipboard unavailable");
     setCopied(item.id);
   } catch {
     setCopyError("Couldn’t copy the code. Try again or select it to copy.");
   }
 };
 const addCode = () => router.push("/add-promo-code");
 const refresh=()=>{invalidate();codes.refetch();sources.refetch();findings.refetch()};
 const addSource=async()=>{
  if(!provider.trim())return;
  setBusy("add");
  try {
    await api.addPromoSource({provider:provider.trim(),keywords:keywords.trim()});
    setProvider("");setKeywords("");refresh();setMessage("Monitoring source saved. Scan it whenever you want fresh offers.");
  }catch(e:any){Alert.alert("Cannot save source",e.message)}
  finally{setBusy("")}
 };
 const removeSource=(s:any)=>Alert.alert("Remove monitoring source?","Existing saved offers will stay in your Promo Vault.",[
  {text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:async()=>{await api.deletePromoSource(s.id);refresh();}}
 ]);
 const saveResults=async (items:any[],source:any)=>{
  let count=0;
  for(const item of items.slice(0,12)){
    const description=String(item.description||"");
    const title=String(item.title||"");
    if(!OFFER_RE.test(title+" "+description))continue;
    const url=String(item.url||"");
    if(!/^https?:\/\//i.test(url))continue;
    try{
      const result=await api.savePromoFinding({provider:source.provider,
        title:title.slice(0,220),description:description.slice(0,700),
        source_url:url,source_name:source.provider,source_id:source.id,expiry_date:expiryFromText(title+" "+description),
        checked_at:new Date().toISOString(),verification:"unverified",is_giveaway:/giveaway|free credits?/i.test(title+" "+description)});
      if(!result.duplicate)count++;
    }catch{ /* Skip individually invalid URLs without losing the remainder. */ }
  }
  return count;
 };
 const scanSource=async (source:any)=>{
   setBusy(source.id);setMessage("Checking "+source.provider+"…");setResults([]);
   try{
     const brave=await key("brave");
     if(!brave)throw Error("Add a working Brave Search API key under Settings → API Keys before monitoring sources.");
     const query=[source.provider,source.keywords,"promotions discounts giveaways coupon offers"].filter(Boolean).join(" ");
     const data=await api.dealsSearch(query);
     const items=data.items||[];
     const added=await saveResults(items,source);
     setResults(items);
     await api.updatePromoSource(source.id,{last_checked_at:new Date().toISOString(),last_result_count:items.length});
     refresh();
     setMessage(items.length+" results checked for "+source.provider+". "+added+" new source-backed offers saved for review. All offers remain unverified.");
     setMode("discover");
   }catch(e:any){Alert.alert("Monitoring unavailable",e.message||String(e));setMessage("The scan could not complete.");}
   finally{setBusy("")}
 };
 const scanAll=async()=>{
   if(!sourceList.length)return;
   setBusy("all");setMessage("Scanning selected sources sequentially…");setResults([]);
   try{
     if(!await key("brave"))throw Error("Configure a Brave Search API key first.");
     let checked=0,added=0;const all:any[]=[];
     for(const source of sourceList.filter((s:any)=>s.enabled!==false).slice(0,6)){
       const data=await api.dealsSearch([source.provider,source.keywords,"giveaway discount promo offers"].filter(Boolean).join(" "));
       const items=data.items||[];checked++;
       added+=await saveResults(items,source);all.push(...items);
       await api.updatePromoSource(source.id,{last_checked_at:new Date().toISOString(),last_result_count:items.length});
     }
     setResults(all.slice(0,50));setMessage("Checked "+checked+" sources; "+added+" new offers saved (unverified).");setMode("discover");refresh();
   }catch(e:any){Alert.alert("Some scans did not complete",e.message||String(e));refresh();}
   finally{setBusy("")}
 };
 const openSource=(raw:string)=>{
  if(/^https?:\/\//i.test(raw))WebBrowser.openBrowserAsync(raw).catch(e=>Alert.alert("Open failed",String(e)));
 };
 const remainingLabel=(date:any)=>{
   const d=remaining(date);
   return d===null?"Expiry not confirmed":d<0?"Expired "+Math.abs(d)+" days ago":d===0?"Expires today":d<=7?"Expires in "+d+" days":"Expires "+formatDate(date);
 };
 return <View style={{flex:1,backgroundColor:colors.surface}}>
  <AppHeader title="Promo code vault" subtitle="Your saved discounts and offers" back={!tab}
    right={<IconButton icon="plus" label="Add promo code" onPress={addCode} />} />
  <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    contentContainerStyle={[styles.page, { paddingBottom: (tab ? 0 : insets.bottom) + 26 }]}>
   <PaperTabs items={MODES} selected={mode} onSelect={next => setMode(next as Mode)} />
   {message?<Text style={{color:colors.brandPrimary,fontSize:12,lineHeight:18}}>{message}</Text>:null}
   {mode==="sources"?<>
      <View style={card}>
       <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:20}}>Monitor a source</Text>
       <Text style={dim}>Track a provider, specific website or offer category. A live search is performed only when you tap Scan. Run another scan when you need fresh results.</Text>
       <TextInput value={provider} onChangeText={setProvider} style={input} placeholder="Provider e.g. Higgsfield, Replit, Seedance" placeholderTextColor={colors.muted}/>
       <TextInput value={keywords} onChangeText={setKeywords} style={input} placeholder="Keywords, optional: student, 50%, free credits" placeholderTextColor={colors.muted}/>
       <Pressable disabled={!provider.trim()||!!busy} onPress={addSource} style={btn(colors.brandSoft)}>
        <Icon name="plus-circle" color={colors.onSurface} size={19}/><Text style={{color:colors.onSurface,fontWeight:"700"}}>Add monitor</Text>
       </Pressable>
      </View>
      {sourceList.length>0?<Pressable disabled={!!busy} onPress={scanAll} style={btn(colors.brandSoft)}>
       {busy==="all"?<ActivityIndicator color={colors.onSurface}/>:<Icon name="radar" color={colors.onSurface} size={21}/>}
       <Text style={{color:colors.onSurface,fontWeight:"700"}}>{busy==="all"?"Scanning…":"Scan all sources (up to 6)"}</Text>
      </Pressable>:null}
      {sourceList.length===0?<View style={card}><Text style={dim}>No sources yet. Add the platforms you want to monitor. You can edit your list any time.</Text></View>:sourceList.map((s:any)=>
        <View key={s.id} style={card}>
          <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
           <View style={{backgroundColor:colors.surfaceTertiary,padding:12,borderRadius:10}}><Icon name="radar" color={colors.brandPrimary} size={26}/></View>
           <View style={{flex:1}}>
             <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:17}}>{s.provider}</Text>
             <Text style={dim}>{s.keywords||"Offers, promo codes, giveaways"}</Text>
             <Text style={{color:colors.muted,fontSize:11}}>Last check: {s.last_checked_at?new Date(s.last_checked_at).toLocaleString():"Not checked"}</Text>
           </View>
          </View>
          <View style={{flexDirection:"row",gap:8}}>
           <Pressable disabled={!!busy} onPress={()=>scanSource(s)} style={{...btn(colors.brandSoft),flex:1}}>
            {busy===s.id?<ActivityIndicator color={colors.onSurface}/>:<Icon name="magnify-scan" color={colors.onSurface} size={20}/>}
            <Text style={{color:colors.onSurface,fontWeight:"700"}}>{busy===s.id?"Checking…":"Scan offers"}</Text>
           </Pressable>
           <Pressable disabled={!!busy} onPress={()=>removeSource(s)} style={btn(colors.surfaceTertiary)}>
            <Icon name="trash-can-outline" color={colors.error} size={19}/>
           </Pressable>
          </View>
        </View>
      )}
   </>:null}
   {mode === "saved" ? <>
     <View style={styles.search}>
       <Icon name="magnify" size={20} />
       <TextInput value={q} onChangeText={setQ} placeholder="Search promo codes & offers" accessibilityLabel="Search promo codes"
         placeholderTextColor={colors.muted} style={styles.searchInput} />
     </View>
     {feature ? (
       <PaperCard backing="yellow" angle={-2} style={styles.ticket}>
         <PaperClip tone="peach" />
         <Text style={styles.ticketProvider}>{feature.provider || "Saved promo code"}</Text>
         <Text selectable numberOfLines={2} style={styles.ticketCode}>{feature.code}</Text>
         {feature.discount_text ? <Text style={styles.ticketDiscount}>{feature.discount_text}</Text> : null}
         <View style={styles.perforation} />
         <View style={styles.ticketFooter}>
           <PrimaryButton title={copied === feature.id ? "Copied" : "Copy code"} icon={copied === feature.id ? "check" : "content-copy"}
             onPress={() => void copy(feature)} style={styles.ticketCopy} testID="promo-copy-feature" />
           <Text style={styles.ticketExpiry}>{codeExpiry(feature) ? remainingLabel(codeExpiry(feature)) : "Expiry unknown"}</Text>
         </View>
         {feature.source_url ? <Pressable accessibilityRole="button" onPress={() => openSource(feature.source_url)}>
           <Text style={styles.sourceLink}>Check terms at source</Text>
         </Pressable> : null}
       </PaperCard>
     ) : null}
     {copyError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{copyError}</Text> : null}
     {codes.isLoading || findings.isLoading ? <Loading /> : !saved.length ? (
       <EmptyState icon="ticket-percent-outline" title={q.trim() ? "No matching promo codes" : "No promo codes yet"}
         message={q.trim() ? undefined : "Add a code you want to keep for checkout."} />
     ) : saved.filter(item => item !== feature).map(item => (
       <PaperCard key={item.id + "-" + item.kind} style={styles.record}>
         <View style={styles.recordHeading}>
           <View style={styles.recordIcon}><Icon name={item.code ? "ticket-percent-outline" : "gift-outline"} color={paper.ink} size={20} /></View>
           <View style={{ flex: 1 }}>
             <Text selectable style={styles.recordTitle}>{item.code || item.title || item.provider || "Saved offer"}</Text>
             <Text style={styles.recordMeta}>{[item.provider, item.discount_text || item.description].filter(Boolean).join(" · ")}</Text>
           </View>
           {item.code ? (
             <IconButton icon={copied === item.id ? "check" : "content-copy"} label={copied === item.id ? "Copied" : `Copy ${item.code}`}
               onPress={() => void copy(item)} />
           ) : null}
         </View>
         {codeExpiry(item) ? <Text style={styles.recordMeta}>{remainingLabel(codeExpiry(item))}</Text> : null}
         {item.source_url ? <Pressable accessibilityRole="button" onPress={() => openSource(item.source_url)}>
           <Text style={styles.sourceLink}>Check terms at source</Text>
         </Pressable> : null}
       </PaperCard>
     ))}
     <PrimaryButton variant="secondary" title="Add a promo code" icon="plus" onPress={addCode} testID="promo-add" />
   </> : null}
   {mode==="discover"?<>
     <View style={card}>
       <Text style={{color:colors.onSurface,fontSize:18,fontWeight:"700"}}>Search live offers</Text>
       <Text style={dim}>Requires your Brave Search API key. Search results can be outdated or misleading; verify prices, eligibility and actual redemption at checkout.</Text>
       <Pressable onPress={()=>router.push("/deals")} style={btn(colors.brandPrimary)}>
        <Icon name="magnify" color={colors.onBrandPrimary} size={20}/><Text style={{color:colors.onBrandPrimary,fontWeight:"700"}}>Find plans & codes</Text>
       </Pressable>
       <Pressable onPress={()=>router.push("/gmail-sync")} style={btn(colors.surfaceTertiary)}>
        <Icon name="gmail" color={colors.onSurface} size={20}/><Text style={{color:colors.onSurface,fontWeight:"700"}}>Scan my Gmail offers</Text>
       </Pressable>
     </View>
     <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:16}}>Recent scan results</Text>
     {results.length===0?<Text style={dim}>Scan one or more monitored sources to populate recent results and save relevant offers in the vault.</Text>:results.slice(0,28).map((r:any,i:number)=>
       <Pressable key={String(r.url||"")+i} onPress={()=>openSource(String(r.url||""))} style={card}>
         <Text style={{color:colors.onSurface,fontWeight:"800",fontSize:15}}>{r.title}</Text>
         <Text style={dim} numberOfLines={3}>{r.description}</Text>
         <View style={{flexDirection:"row",gap:9,alignItems:"center"}}>
           <Text style={{color:colors.accentPink,fontWeight:"800",fontSize:11}}>Web result · Unverified</Text>
           <Icon name="open-in-new" color={colors.brandPrimary} size={17}/>
         </View>
       </Pressable>)}
   </>:null}
  </ScrollView>
 </View>;
}

const useStyles = makeStyles(colors => ({
  page: { width: "100%", maxWidth: 780, alignSelf: "center", paddingHorizontal: 20, paddingTop: 3, gap: 13 },
  search: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 43, paddingHorizontal: 10,
    borderColor: colors.borderStrong, borderWidth: 1.5, borderRadius: 10, backgroundColor: colors.surfaceSecondary },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 8, fontSize: 14, color: colors.onSurface },
  ticket: { borderStyle: "dashed", borderWidth: 1.8, alignItems: "center", paddingHorizontal: 14, gap: 6, marginTop: 1 },
  ticketProvider: { color: colors.onSurface, fontSize: 13, fontWeight: "800" },
  ticketCode: { ...font.poster, color: colors.onSurface, fontSize: 43, lineHeight: 49, letterSpacing: 1.4, textAlign: "center" },
  ticketDiscount: { color: colors.muted, fontSize: 13, textAlign: "center" },
  perforation: { alignSelf: "stretch", borderBottomWidth: 1.5, borderStyle: "dashed", borderColor: colors.divider, marginVertical: 2 },
  ticketFooter: { alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  ticketCopy: { paddingHorizontal: 10, minHeight: 38, paddingVertical: 7 },
  ticketExpiry: { color: colors.muted, flexShrink: 1, fontSize: 12, textAlign: "right" },
  record: { padding: 10, gap: 5 },
  recordHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  recordIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: paper.peach },
  recordTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "900" },
  recordMeta: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  sourceLink: { color: colors.brandPrimary, fontSize: 12, fontWeight: "800", paddingVertical: 4 },
}));

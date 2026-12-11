import { LibraryStat } from "@/src/components/library";
import { useTheme } from "@/src/theme";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { api, useInvalidateAll, usePromoCodes, usePromoFindings, usePromoSources } from "@/src/lib/api";
import { expiryFromText } from "@/src/lib/vault-intelligence";
import { AppHeader, Icon } from "@/src/components/ui";
import { key } from "@/src/lib/direct-providers";

type Mode="saved"|"sources"|"discover";
const MODES:{id:Mode;title:string}[]=[{id:"saved",title:"Saved"},{id:"sources",title:"Monitor"},{id:"discover",title:"Discover"}];
const OFFER_RE=/(?:promo|discount|coupon|giveaway|offer|free credits?|free trial|voucher|limited time|deal|sale|redeem|save \d+%)/i;
const btn=(backgroundColor:string):any=>({backgroundColor,paddingHorizontal:15,paddingVertical:14,borderRadius:9,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:8});
function remaining(date:unknown):number|null {
 if(!date||!/^\d{4}-\d\d-\d\d$/.test(String(date)))return null;
 const t=Date.parse(String(date)+"T00:00:00Z");if(!Number.isFinite(t))return null;
 const now=new Date();const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
 return Math.round((t-today)/86400000);
}
export default function PromoVault() {
 const { colors } = useTheme();
 const input:any={backgroundColor:colors.surfaceTertiary,borderRadius:9,paddingHorizontal:13,paddingVertical:13,color:colors.onSurface,fontSize:14};
 const dim:any={color:colors.muted,fontSize:12,lineHeight:19};
 const card:any={backgroundColor:colors.surfaceSecondary,borderWidth:1,borderColor:colors.border,borderRadius:13,padding:15,gap:11};
 const router=useRouter(),insets=useSafeAreaInsets(),invalidate=useInvalidateAll();
 const codes=usePromoCodes(),sources=usePromoSources(),findings=usePromoFindings();
 const [mode,setMode]=useState<Mode>("saved");
 const [provider,setProvider]=useState("");
 const [keywords,setKeywords]=useState("");
 const [q,setQ]=useState("");
 const [busy,setBusy]=useState("");
 const [message,setMessage]=useState("");
 const [results,setResults]=useState<any[]>([]);
 const [scannedSources,setScannedSources]=useState<string[]>([]);
 const sourceList=sources.data||[],codeList=codes.data||[],findingList=findings.data||[];
 const expiring=[...codeList,...findingList].filter((x:any)=>{
  const days=remaining(x.expiry_date||x.expires_at||x.valid_until);
  return days!==null&&days>=0&&days<=7;
 }).length;
 const saved=useMemo(()=>[...codeList.map((c:any)=>({...c,kind:"coupon"})),...findingList.map((f:any)=>({...f,kind:"finding"}))]
   .filter((x:any)=>!q.trim()||[x.provider,x.title,x.code,x.description,x.discount_text].join(" ").toLowerCase().includes(q.toLowerCase()))
   .sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))),[codeList,findingList,q]);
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
     setScannedSources(v=>[source.id,...v.filter(x=>x!==source.id)]);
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
   return d===null?"Expiry not confirmed":d<0?"Expired "+Math.abs(d)+" days ago":d===0?"Expires today":d<=7?"Expires in "+d+" days":"Expires "+String(date);
 };
 return <View style={{flex:1,backgroundColor:colors.surface}}>
  <AppHeader title="Offers" back />
  <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{width:"100%",maxWidth:920,alignSelf:"center",paddingHorizontal:15,paddingBottom:insets.bottom+55,gap:13}}>
   <Text style={{...dim,letterSpacing:0.2}}>Offers, giveaways, redeemable codes and expiry dates. Every source stays visible.</Text>
   <View style={{flexDirection:"row",gap:8}}>
     <LibraryStat label="Codes" value={codeList.length} />
     <LibraryStat label="Offers" value={findingList.length} />
     <LibraryStat label="Ending soon" value={expiring} />
   </View>
   <View style={{flexDirection:"row",gap:7}}>
    {MODES.map(tab=><Pressable key={tab.id} onPress={()=>setMode(tab.id)}
      style={{flex:1,alignItems:"center",paddingVertical:13,borderRadius:8,backgroundColor:mode===tab.id?colors.brandSoft:colors.surfaceTertiary}}>
      <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:12}}>{tab.title}</Text>
    </Pressable>)}
   </View>
   {message?<Text style={{color:colors.brandPrimary,fontSize:12,lineHeight:18}}>{message}</Text>:null}
   {mode==="sources"?<>
      <View style={card}>
       <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:20}}>Monitor a source</Text>
       <Text style={dim}>Track a provider, specific website or offer category. A live search is performed only when you tap Scan. It doesn't continuously run while the app is closed.</Text>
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
   {mode==="saved"?<>
     <TextInput value={q} onChangeText={setQ} placeholder="Search codes, providers or saved offers…" placeholderTextColor={colors.muted} style={input}/>
     <Text style={{color:colors.muted,fontSize:12}}>{saved.length} SAVED ITEMS · UNVERIFIED UNTIL CHECKED AT SOURCE</Text>
     {!saved.length?<View style={card}>
       <Icon name="ticket-percent-outline" size={40} color={colors.accentPurple}/>
       <Text style={{color:colors.onSurface,fontSize:19,fontWeight:"700"}}>Your promo collection</Text>
       <Text style={dim}>Gmail promotions and discovered offers appear here after scanning. Use Monitor to add selected providers or Discover to browse current offers.</Text>
       <Pressable onPress={()=>setMode("sources")} style={btn(colors.brandSoft)}><Text style={{color:colors.onSurface,fontWeight:"700"}}>Add a source</Text></Pressable>
     </View>:saved.map((c:any)=><View key={c.id+"-"+c.kind} style={{...card,borderColor:c.kind==="coupon"?colors.folder:colors.border}}>
       <View style={{flexDirection:"row",gap:10,alignItems:"center"}}>
        <Icon name={c.kind==="coupon"?"ticket-percent":"gift-outline"} size={25} color={c.kind==="coupon"?colors.accentPurple:colors.accentPink}/>
        <Text style={{color:colors.onSurface,flex:1,fontSize:17,fontWeight:"700"}}>{c.provider||c.title||"Saved offer"}</Text>
        <Text style={{color:colors.muted,fontSize:10,fontWeight:"700"}}>Unverified</Text>
       </View>
       {c.kind==="finding"&&c.title?<Text style={{color:colors.onSurface,fontWeight:"700",fontSize:14,lineHeight:19}}>{c.title}</Text>:null}
       {c.code?<Pressable onPress={()=>Clipboard.setStringAsync(c.code)} style={{backgroundColor:colors.surfaceTertiary,padding:13,borderRadius:8,flexDirection:"row",justifyContent:"space-between"}}>
        <Text style={{color:colors.muted,fontSize:18,fontWeight:"700",letterSpacing:1}}>{c.code}</Text><Icon name="content-copy" color={colors.brandPrimary}/>
       </Pressable>:null}
       {c.discount_text||c.description?<Text style={dim}>{c.discount_text||c.description}</Text>:null}
       <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
         <Icon name="calendar-alert-outline" color={remaining(c.expiry_date||c.expires_at||c.valid_until)!==null&&remaining(c.expiry_date||c.expires_at||c.valid_until)!<=7?colors.warning:colors.muted} size={18}/>
         <Text style={{color:colors.warning,fontSize:12,fontWeight:"800"}}>{remainingLabel(c.expiry_date||c.expires_at||c.valid_until)}</Text>
       </View>
       <Text style={{color:colors.muted,fontSize:11}}>Source: {c.source_name||c.source||"unknown"} · {String(c.created_at||"").slice(0,10)}</Text>
       {c.source_url?<Pressable onPress={()=>openSource(c.source_url)} style={btn(colors.surfaceTertiary)}>
        <Icon name="open-in-new" color={colors.brandPrimary} size={20}/>
        <Text style={{color:colors.onSurface,fontWeight:"700"}}>Verify source & terms</Text>
       </Pressable>:null}
     </View>)}
     <Pressable onPress={()=>setMode("sources")} style={btn(colors.surfaceTertiary)}><Icon name="radar" color={colors.brandPrimary}/><Text style={{color:colors.onSurface,fontWeight:"700"}}>Manage monitored sources</Text></Pressable>
   </>:null}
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
           <Text style={{color:colors.accentPink,fontWeight:"800",fontSize:11}}>WEB RESULT · UNVERIFIED</Text>
           <Icon name="open-in-new" color={colors.brandPrimary} size={17}/>
         </View>
       </Pressable>)}
   </>:null}
   <Text style={{...dim,fontSize:10,textAlign:"center"}}>Search requires a connected API key and an internet connection. Continuous monitoring needs an optional automation. Offers never count as verified until you confirm them.</Text>
  </ScrollView>
 </View>;
}

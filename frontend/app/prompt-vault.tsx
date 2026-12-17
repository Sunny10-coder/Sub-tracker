import { IconButton, LibraryStat } from "@/src/components/library";
import { useTheme } from "@/src/theme";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader, Icon } from "@/src/components/ui";
import { api, useInvalidateAll, useLinks, usePrompts } from "@/src/lib/api";
import { storage } from "@/src/utils/storage";

const LEGACY_KEY = "submind.saved-prompts.v1";
const MIGRATED = "submind.prompts.migrated.v1";
const CATEGORY = ["All", "AI", "Development", "Design", "Learning", "Other"];
export default function Prompts() {
 const { colors } = useTheme();
  const router=useRouter();const insets=useSafeAreaInsets();
  const {data:prompts=[],refetch}=usePrompts();
  const {data:links=[]}=useLinks();
  const invalidate=useInvalidateAll();
  const [kind,setKind]=useState<"prompt"|"idea">("prompt");
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("All");
  const [composer,setComposer]=useState(false);
  const [editing,setEditing]=useState("");
  const [title,setTitle]=useState("");const [body,setBody]=useState("");
  const [related,setRelated]=useState<string[]>([]);
  const [expanded,setExpanded]=useState("");
  const [saving,setSaving]=useState(false);
  const [migration,setMigration]=useState("");
  useEffect(()=>{
    let mounted=true;
    (async()=>{
      if(await storage.getItem(MIGRATED,false))return;
      const raw=await storage.getItem(LEGACY_KEY,"");
      if(typeof raw==="string"&&raw){
        const old=JSON.parse(raw);
        if(Array.isArray(old)){
          const present=await api.prompts();
          let count=0;
          for(const entry of old.slice(0,250)){
            if(!entry?.title||!entry?.text)continue;
            if(present.some((p:any)=>p.title===entry.title&&p.text===entry.text))continue;
            await api.createPrompt({title:entry.title,text:entry.text,created_at:entry.saved||new Date().toISOString(),source:"legacy"});
            count++;
          }
          if(count){invalidate();if(mounted)setMigration(count+" previous prompts migrated successfully.");}
        }
      }
      await storage.setItem(MIGRATED,true);
    })().catch(()=>{if(mounted)setMigration("Previous prompts could not be migrated. Your original data remains untouched.")});
    return ()=>{mounted=false};
  },[]);
  const rows=useMemo(()=>prompts.filter((p:any)=>{
    const text=[p.title,p.text,p.category,(p.tags||[]).join(" ")].join(" ").toLowerCase();
    return (!query||text.includes(query.toLowerCase())) && (category==="All"||String(p.category||"Other")===category);
  }),[prompts,query,category]);
  const reset=()=>{setEditing("");setTitle("");setBody("");setRelated([]);setKind("prompt");setComposer(false)};
  const startEdit=(p:any)=>{setEditing(p.id);setTitle(p.title);setBody(p.text);setRelated(p.related_ids||[]);setKind(p.kind==="idea"?"idea":"prompt");setComposer(true)};
  const save=async()=>{
    if(!title.trim()||!body.trim())return;
    setSaving(true);
    try{
      const payload={title:title.trim(),text:body.trim(),related_ids:related,kind};
      if(editing)await api.updatePrompt(editing,payload);
      else await api.createPrompt(payload);
      invalidate();refetch();reset();
    }catch(e:any){Alert.alert("Unable to save prompt",e.message||String(e))}
    finally{setSaving(false)}
  };
  const remove=(p:any)=>Alert.alert("Delete this prompt?","The original text will be deleted from this device.",[
    {text:"Cancel",style:"cancel"},{text:"Delete",style:"destructive",onPress:async()=>{try{await api.deletePrompt(p.id);invalidate();}catch(e:any){Alert.alert("Could not delete",e.message)}}}
  ]);
  const toggleRelated=(id:string)=>setRelated(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id].slice(0,10));
  const text: any={color:colors.onSurface};
  const border: any={backgroundColor:colors.surfaceSecondary,borderRadius:14,borderWidth:1,borderColor:colors.border};
  return <View style={{flex:1,backgroundColor:colors.surface}}>
  <AppHeader title="Prompts" back right={<IconButton icon="plus" label="New prompt" onPress={() => { reset(); setComposer(true); }} />} />
    <ScrollView contentContainerStyle={{width:"100%",maxWidth:920,alignSelf:"center",paddingHorizontal:15,paddingBottom:insets.bottom+113,gap:12}} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", gap: 9 }}>
        <LibraryStat label="Saved prompts" value={prompts.length} onPress={() => setCategory("All")} />
        <LibraryStat label="Linked references" value={prompts.reduce((total, prompt) => total + (prompt.related_ids?.length || 0), 0)}
          onPress={() => router.push("/tool-brain")} />
      </View>
      {migration?<Text style={{color:colors.warning,fontSize:12}}>{migration}</Text>:null}
      <Pressable onPress={()=>setComposer(!composer)} style={{backgroundColor:colors.surfaceSecondary,padding:14,borderRadius:10,flexDirection:"row",alignItems:"center",gap:10}}>
        <Icon name={composer?"close":"pencil-plus-outline"} size={23} color={colors.brandPrimary}/>
        <Text style={{color:colors.onSurface,fontWeight:"800",fontSize:14}}>{composer?"Close editor":editing?"Edit prompt":"Write or paste a prompt"}</Text>
        <View style={{flex:1}}/><Icon name={composer?"chevron-up":"chevron-down"} color={colors.muted}/>
      </Pressable>
      {composer?<View style={{...border,padding:15,gap:11,borderColor:colors.accentPurple+"88"}}>
        <Text style={{...text,fontSize:20,fontWeight:"700"}}>{editing?"Edit item":kind==="idea"?"New idea":"New prompt"}</Text>
        <View style={{flexDirection:"row",gap:8}}>
         {(["prompt","idea"] as const).map(x=><Pressable key={x} onPress={()=>setKind(x)} style={{flex:1,backgroundColor:kind===x?colors.brandSoft:colors.surfaceTertiary,padding:12,borderRadius:8,alignItems:"center"}}>
          <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:12}}>{x.toUpperCase()}</Text>
         </Pressable>)}
        </View>
        <TextInput value={title} onChangeText={setTitle} placeholder="Prompt title" placeholderTextColor={colors.muted} style={{backgroundColor:colors.surfaceTertiary,padding:15,borderRadius:10,color:colors.onSurface,fontSize:15}}/>
        <TextInput value={body} onChangeText={setBody} multiline textAlignVertical="top" placeholder="Paste or write your reusable AI instructions…" placeholderTextColor={colors.muted}
          style={{backgroundColor:colors.surfaceTertiary,padding:15,borderRadius:10,color:colors.onSurface,minHeight:160,lineHeight:22,fontSize:14}}/>
        <Text style={{...text,fontWeight:"700",fontSize:13}}>Link to your research</Text>
        <Text style={{color:colors.muted,fontSize:11}}>Select related saved links. Shared tags and manual connections will appear in Brain Map.</Text>
        {links.slice(0,8).map((l:any)=><Pressable key={l.id} onPress={()=>toggleRelated(l.id)}
          style={{flexDirection:"row",alignItems:"center",paddingVertical:6,gap:9}}>
          <Icon name={related.includes(l.id)?"checkbox-marked":"checkbox-blank-outline"} color={related.includes(l.id)?colors.accentGreen:colors.muted}/>
          <Text numberOfLines={1} style={{color:colors.onSurface,flex:1,fontSize:12}}>{l.title||l.url}</Text>
        </Pressable>)}
        <Pressable disabled={saving||!title.trim()||!body.trim()} onPress={save} style={{backgroundColor:colors.brandSoft,padding:15,alignItems:"center",borderRadius:10,opacity:saving?0.6:1}}>
          <Text style={{color:colors.onSurface,fontWeight:"700"}}>{saving?"Saving…":editing?"Update prompt":"Save prompt"}</Text>
        </Pressable>
      </View>:null}
      <View style={{flexDirection:"row",alignItems:"center",backgroundColor:colors.surfaceSecondary,borderRadius:9,paddingHorizontal:13}}>
        <Icon name="magnify" size={22} color={colors.muted}/>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search prompts, tags, ideas…" placeholderTextColor={colors.muted}
          style={{flex:1,color:colors.onSurface,padding:13,fontSize:14}}/>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
        {CATEGORY.map(c=><Pressable key={c} onPress={()=>setCategory(c)} style={{paddingHorizontal:13,paddingVertical:10,borderRadius:8,backgroundColor:category===c?colors.brandSoft:colors.surfaceTertiary}}>
          <Text style={{color:colors.onSurface,fontWeight:"800",fontSize:12}}>{c}</Text>
        </Pressable>)}
      </ScrollView>
      {rows.length===0?<View style={{...border,padding:25,alignItems:"center",gap:10}}>
        <Icon name="text-box-search-outline" size={40} color={colors.accentPurple}/>
        <Text style={{...text,fontWeight:"800"}}>No matching prompts</Text>
        <Text style={{color:colors.muted,textAlign:"center"}}>Save a prompt or a new idea above. Shared themes and related research links will connect automatically in Brain Map.</Text>
      </View>:rows.map((p:any)=>{
        const isExpanded=expanded===p.id;
        return <View key={p.id} style={{...border,overflow:"hidden"}}>
          <View style={{height:4,backgroundColor:colors.accentPurple}}/>
          <Pressable onPress={()=>setExpanded(isExpanded?"":p.id)} style={{padding:15,gap:10}}>
            <View style={{flexDirection:"row",gap:10,alignItems:"center"}}>
              <Icon name="auto-fix" size={24} color={colors.accentPurple}/>
              <View style={{flex:1,gap:4}}>
               <Text style={{color:p.kind==="idea"?colors.warning:colors.accentPurple,fontSize:10,fontWeight:"700"}}>{p.kind==="idea"?"IDEA":"Ai prompt"}</Text>
               <Text style={{...text,fontWeight:"700",fontSize:17}}>{p.title}</Text>
              </View>
              <Icon name={isExpanded?"chevron-up":"chevron-down"} color={colors.muted}/>
            </View>
            <Text numberOfLines={isExpanded?undefined:3} style={{color:colors.muted,fontSize:13,lineHeight:21}}>{p.text}</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>
              {(p.tags||[]).slice(0,5).map((tag:string,i:number)=><Text key={tag+i} style={{color:colors.brandPrimary,backgroundColor:colors.surfaceSecondary,paddingHorizontal:9,paddingVertical:5,fontSize:11,borderRadius:5}}>#{tag}</Text>)}
              {p.related_ids?.length?<Text style={{color:colors.warning,fontSize:11,padding:5}}>{p.related_ids.length} linked</Text>:null}
            </View>
          </Pressable>
          <View style={{flexDirection:"row",borderTopWidth:1,borderColor:colors.border}}>
            {[{label:"COPY",icon:"content-copy",action:()=>Clipboard.setStringAsync(p.text),color:colors.brandPrimary},
              {label:"EDIT",icon:"pencil-outline",action:()=>startEdit(p),color:colors.accentGreen},
              {label:"Delete",icon:"trash-can-outline",action:()=>remove(p),color:colors.error}]
              .map(x=><Pressable key={x.label} onPress={x.action} style={{flex:1,padding:13,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5}}>
                <Icon name={x.icon} color={x.color} size={17}/>
                <Text style={{color:x.color,fontWeight:"700",fontSize:11}}>{x.label}</Text>
              </Pressable>)}
          </View>
        </View>;
      })}
      <Text style={{fontSize:11,color:colors.muted,textAlign:"center",lineHeight:17}}>Prompts are kept in your private on-phone vault. Do not paste secrets or API keys into prompt text.</Text>
    </ScrollView>
  </View>;
}

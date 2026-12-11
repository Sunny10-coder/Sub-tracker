import { paper, useTheme } from "@/src/theme";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getVault } from "@/src/lib/local-vault";
import { clusterVault, type Cluster, type Tool } from "@/src/lib/brain-clusters";
import { recommendToolsForGoal, type GoalRecommendation } from "@/src/lib/tool-goal-matcher";
import { PaperCard, PaperTabs } from "@/src/components/paper";
import { AppHeader, Icon } from "@/src/components/ui";

const SIZE=800,CENTER=400,RADIUS=268;
const RINGS = Array.from({ length: 9 }, (_, index) => index);
const MAP_VIEWS = [
  { key: "overview", label: "Overview", tone: "teal" },
  { key: "topics", label: "Topics", tone: "purple" },
] as const;
const MAP_SECTIONS = [
  { key: "subscriptions", title: "Subscriptions", tone: "blue", route: "/(tabs)/subscriptions", x: 21, y: 23 },
  { key: "promo_codes", title: "Promo codes", tone: "yellow", route: "/(tabs)/promos", x: 78, y: 20 },
  { key: "links", title: "Saved links", tone: "purple", route: "/(tabs)/links", x: 81, y: 67 },
  { key: "accounts", title: "Accounts", tone: "green", route: "/accounts", x: 18, y: 63 },
  { key: "reminders", title: "Reminders", tone: "coral", route: "/reminders", x: 46, y: 86 },
] as const;

function SavedMap({ vault, width, onOpen }: { vault: Record<string, any>; width: number; onOpen: (route: Href) => void }) {
  const { colors } = useTheme();
  const height = Math.min(365, width * 0.93);
  const noteWidth = Math.min(width * 0.34, 128);
  return (
    <View style={[mapStyles.canvas, { width, height }]}>
      <Svg width={width} height={height} viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        {MAP_SECTIONS.map(node => <Line key={node.key} x1={50} y1={47} x2={node.x} y2={node.y}
          stroke={colors.borderStrong} strokeWidth={0.65} strokeDasharray="2 1.5" />)}
      </Svg>
      <View style={mapStyles.center}>
        <Text style={mapStyles.centerLabel}>SubMind</Text>
      </View>
      {MAP_SECTIONS.map(node => {
        const count = Array.isArray(vault[node.key]) ? vault[node.key].length : 0;
        return (
          <Pressable key={node.key} accessibilityRole="button" accessibilityLabel={`${node.title}, ${count} saved`}
            style={[mapStyles.note, { width: noteWidth, left: `${node.x}%`, top: `${node.y}%`, marginLeft: -noteWidth / 2, backgroundColor: paper[node.tone] }]}
            onPress={() => onOpen(node.route)}>
            <Text style={mapStyles.title}>{node.title}</Text>
            <Text style={mapStyles.count}>{count} saved</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const mapStyles = StyleSheet.create({
  canvas: { alignSelf: "center" },
  center: { position: "absolute", left: "50%", top: "47%", width: 67, height: 67, marginTop: -34, marginLeft: -34,
    borderRadius: 35, borderWidth: 1.5, borderColor: paper.ink, backgroundColor: paper.teal, alignItems: "center", justifyContent: "center" },
  centerLabel: { color: paper.ink, fontSize: 13, fontWeight: "900" },
  note: { position: "absolute", marginTop: -23, minHeight: 46, padding: 3, alignItems: "center", justifyContent: "center",
    borderRadius: 8, borderWidth: 1.5, borderColor: paper.ink, boxShadow: `2px 2px 0px ${paper.ink}`, gap: 2 },
  title: { color: paper.ink, fontSize: 11, fontWeight: "900", textAlign: "center" },
  count: { color: paper.ink, fontSize: 10 },
});
function graphPositions(groups:Cluster[]){
 return groups.map((cluster,i)=>{
   const angle=(i/Math.max(1,groups.length))*Math.PI*2-Math.PI/2;
   const x=CENTER+RADIUS*Math.cos(angle),y=CENTER+RADIUS*Math.sin(angle);
   const children=cluster.tools.slice(0,3).map((tool,j)=>{
     const spread=(j-1)*0.54;
     return {...tool,x:x+62*Math.cos(angle+spread),y:y+62*Math.sin(angle+spread),clusterId:cluster.id};
   });
   return {...cluster,x,y,children};
 });
}
export default function BrainMap(){
 const { colors } = useTheme();
 const FRAME:any={borderRadius:12,borderWidth:1.5,borderColor:colors.borderStrong,backgroundColor:colors.surfaceSecondary,overflow:"hidden"};
 const router=useRouter(),insets=useSafeAreaInsets(),{width}=useWindowDimensions();
 const [vault,setVault]=useState<Record<string,any>>({});
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [selectedId,setSelectedId]=useState("");
 const [mapView,setMapView]=useState("overview");
 const [selectedTool,setSelectedTool]=useState<Tool|null>(null);
 const [zoom,setZoom]=useState(1);
 const [query,setQuery]=useState("");
 const [goal,setGoal]=useState("");
 const [goalAnswer,setGoalAnswer]=useState<GoalRecommendation|null>(null);
 const [expanded,setExpanded]=useState(false);
 useFocusEffect(useCallback(()=>{
   let alive=true;setLoading(true);
   getVault().then(v=>{if(alive){setVault(v);setError("");setLoading(false);}})
     .catch(e=>{if(alive){setError(String(e?.message||e));setLoading(false);}});
   return()=>{alive=false};
 },[]));
 const groups=useMemo(()=>clusterVault(vault),[vault]);
 const positions=useMemo(()=>graphPositions(groups),[groups]);
 const selectedCluster=groups.find(g=>g.id===selectedId)||null;
 const filtered=useMemo(()=>groups.filter(g=>!query.trim()||
   [g.title,...g.tools.map(t=>t.name+" "+t.kind)].join(" ").toLowerCase().includes(query.toLowerCase())),[groups,query]);
 const recommend=()=>{
   const request=goal.trim();if(!request)return;
   const result=recommendToolsForGoal(vault,request);
   setGoalAnswer(result);
   if(result.results.length)setSelectedId(result.results[0].cluster);
 };
 const openTool=(tool:Tool)=>{
   if(tool.kind.includes("prompt")||tool.kind.includes("idea"))router.push("/prompt-vault");
   else if(tool.kind==="link")router.push("/link-vault");
   else if(tool.kind.includes("subscription"))router.push("/(tabs)/subscriptions");
   else if(tool.kind.includes("promo")||tool.kind.includes("offer"))router.push("/promo-vault");
   else if(tool.kind.includes("account"))router.push("/accounts");
   else router.push("/restored-tools");
 };
 const canvasWidth = Math.min(Math.max(width - 68, 220), 540);
 const visibleSize = canvasWidth * zoom;
 return <View style={{flex:1,backgroundColor:colors.surface}}>
  <AppHeader title="Brain map" subtitle="Connections across your saved tools" back />
 <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
  contentContainerStyle={{width:"100%",maxWidth:920,alignSelf:"center",paddingHorizontal:13,paddingBottom:insets.bottom+115,gap:15,paddingTop:11}}>
  <PaperCard backing="blue" angle={-0.7} style={{ padding: 10, paddingTop: 15 }}>
    <View pointerEvents="none" style={{ position: "absolute", top: -9, left: 22, right: 22, flexDirection: "row", justifyContent: "space-between" }}>
      {RINGS.map(index => <View key={index} style={{ width: 9, height: 18, borderRadius: 5, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surfaceTertiary }} />)}
    </View>
    <PaperTabs items={MAP_VIEWS} selected={mapView} onSelect={setMapView} />
    {mapView === "overview" ? (
      <SavedMap vault={vault} width={canvasWidth} onOpen={route => router.navigate(route)} />
    ) : (
      <>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",
      padding:11,gap:6}}>
      <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:13}}>Saved connections</Text>
      <View style={{flexDirection:"row",gap:5}}>
        {[1,1.25,1.5].map(z=><Pressable key={z} onPress={()=>setZoom(z)}
          style={{padding:8,borderRadius:7,backgroundColor:zoom===z?colors.brandSoft:colors.surfaceTertiary}}>
          <Text style={{color:colors.onSurface,fontSize:10,fontWeight:"700"}}>{Math.round(z*100)}%</Text>
        </Pressable>)}
      </View>
    </View>
    {loading?<Text style={{padding:40,color:colors.muted}}>Connecting your saved tools…</Text>:
     groups.length===0?<Text style={{padding:32,color:colors.muted,textAlign:"center"}}>Save a tool or link to begin building the map.</Text>:
     <ScrollView horizontal showsHorizontalScrollIndicator={false}
       contentContainerStyle={{minWidth:"100%", justifyContent:"center"}}>
      <Svg width={visibleSize} height={visibleSize} viewBox={"0 0 "+SIZE+" "+SIZE}>

        {positions.map(g=><Line key={"edge-"+g.id} x1={CENTER} y1={CENTER}
          x2={g.x} y2={g.y} stroke={colors.borderStrong} strokeWidth={selectedId===g.id?5:3} strokeDasharray="9 8"
          opacity={selectedId&&selectedId!==g.id?0.25:0.65}/>)}
        {positions.flatMap(g=>g.children.map(t=><Line key={"tool-line-"+t.id} x1={g.x} y1={g.y}
          x2={t.x} y2={t.y} stroke={colors.muted} strokeWidth={2.5} opacity={0.55} strokeDasharray="8 7"/>))}
        <Circle cx={CENTER} cy={CENTER} r={65} fill={paper.teal} stroke={paper.ink} strokeWidth={4}/>
        <SvgText x={CENTER} y={CENTER-7} textAnchor="middle" fill={paper.ink}
          fontWeight="900" fontSize={25}>SubMind</SvgText>
        <SvgText x={CENTER} y={CENTER+19} textAnchor="middle" fill={paper.ink} fontSize={19}>Brain</SvgText>
        {positions.map(g=><Circle key={"glow-"+g.id} cx={g.x} cy={g.y} r={selectedId===g.id?47:42}
          fill={g.color} opacity={selectedId===g.id?0.28:0.13}/>)}
        {positions.map(g=><Circle key={"hub-"+g.id} cx={g.x} cy={g.y} r={54} stroke={colors.borderStrong}
          strokeWidth={selectedId===g.id?5:2.5} fill={g.color} onPress={()=>{setSelectedId(g.id);setSelectedTool(null)}}/>)}
        {positions.map(g=><SvgText key={"hub-label-"+g.id} x={g.x} y={g.y-1}
          fontSize={16} textAnchor="middle" fill={paper.ink} fontWeight="900"
          onPress={()=>{setSelectedId(g.id);setSelectedTool(null)}}>
          {g.title.split(" ").slice(0,2).join(" ").slice(0,11)}
        </SvgText>)}
        {positions.map(g=><SvgText key={"count-"+g.id} x={g.x} y={g.y+22}
          fontSize={17} fill={paper.ink} textAnchor="middle" fontWeight="900"
          onPress={()=>setSelectedId(g.id)}>{g.tools.length} tools</SvgText>)}
        {positions.flatMap(g=>g.children.map(t=><Circle key={"tool-"+t.id} cx={t.x} cy={t.y}
          r={15} stroke={colors.surface} strokeWidth={2} fill={g.color}
          onPress={()=>{setSelectedId(g.id);setSelectedTool(t)}}/>))}
        {positions.flatMap(g=>g.children.map(t=><SvgText key={"name-"+t.id} x={t.x}
          y={t.y-18} fontSize={13} textAnchor="middle" fill={colors.onSurface}
          onPress={()=>{setSelectedId(g.id);setSelectedTool(t)}}>
          {t.name.slice(0,16)}</SvgText>))}
      </Svg>
     </ScrollView>}
    <Text style={{padding:11,fontSize:11,color:colors.muted,textAlign:"center"}}>
      Tap a cluster or tool node · zoom to inspect your relationships
    </Text>
      </>
    )}
  </PaperCard>
  <View style={{backgroundColor:colors.surfaceSecondary,borderColor:colors.border,borderWidth:1,padding:16,borderRadius:15,gap:10}}>
   <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:19}}>What do you want to achieve?</Text>
   <TextInput value={goal} onChangeText={setGoal} onSubmitEditing={recommend}
     returnKeyType="search" placeholder="e.g. Make a cinematic safety induction video"
     placeholderTextColor={colors.muted} style={{backgroundColor:colors.surfaceSecondary,color:colors.onSurface,
       borderRadius:10,padding:15,fontSize:14}}/>
   <Pressable onPress={recommend} disabled={!goal.trim()} style={{padding:14,borderRadius:10,
     flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9,
     backgroundColor:goal.trim()?colors.brandSoft:colors.surfaceTertiary}}>
      <Icon name="radar" size={23} color={colors.onSurface}/>
      <Text style={{color:colors.onSurface,fontWeight:"700"}}>Find tools I already have</Text>
   </Pressable>
   <Text style={{color:colors.muted,fontSize:11,lineHeight:16}}>Searches your own saved accounts, subscriptions, links and prompts. No AI credits used.</Text>
  </View>
  {goalAnswer?<View style={{...FRAME,padding:15,gap:11,borderColor:colors.brandPrimary+"77"}}>
    <Text style={{color:colors.onSurface,fontSize:17,fontWeight:"700"}}>{goalAnswer.hasMatch?"Matching tools":"No matching saved tools"}</Text>
    <Text style={{color:colors.muted,fontSize:12}}>{goalAnswer.hasMatch?
      goalAnswer.results.length+" saved services match your goal":"Try a different description or add a tool to your vault."}</Text>
    {goalAnswer.results.map((result,i)=><Pressable key={result.tool.id+i} onPress={()=>openTool(result.tool)}
      style={{padding:12,borderRadius:8,backgroundColor:colors.surfaceTertiary,flexDirection:"row",alignItems:"center",gap:10}}>
      <Text style={{color:colors.brandPrimary,fontWeight:"700"}}>{i+1}</Text>
      <View style={{flex:1}}>
       <Text style={{color:colors.onSurface,fontWeight:"800"}}>{result.tool.name}</Text>
       <Text style={{color:colors.muted,fontSize:11}}>{result.clusterTitle}</Text>
      </View>
      <Icon name="arrow-top-right" color={colors.brandPrimary}/>
    </Pressable>)}
    {goalAnswer.steps.map((step,i)=><Text key={i} style={{color:colors.muted,fontSize:12,lineHeight:18}}>{step}</Text>)}
    <Pressable onPress={()=>router.push({pathname:"/(tabs)/ai",params:{ask:goal}})}
      style={{backgroundColor:colors.surfaceTertiary,padding:12,borderRadius:8,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8}}>
      <Icon name="chat-processing-outline" color={colors.brandPrimary}/>
      <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:12}}>Discuss this goal in AI chat</Text>
    </Pressable>
  </View>:null}
  {selectedTool?<Pressable onPress={()=>openTool(selectedTool)} style={{...FRAME,padding:15,
    flexDirection:"row",alignItems:"center",gap:11,borderColor:colors.brandPrimary}}>
    <Icon name="link-variant" color={colors.brandPrimary} size={26}/>
    <View style={{flex:1}}>
      <Text style={{color:colors.onSurface,fontWeight:"700",fontSize:18}}>{selectedTool.name}</Text>
      <Text style={{color:colors.muted,fontSize:12}}>{selectedTool.kind.replace(/,/g," · ")}</Text>
    </View>
    <Icon name="arrow-top-right" color={colors.brandPrimary}/>
  </Pressable>:null}
  <View style={{flexDirection:"row",alignItems:"center",gap:9,backgroundColor:colors.surfaceTertiary,borderRadius:11,paddingHorizontal:12}}>
    <Icon name="magnify" size={22} color={colors.muted}/>
    <TextInput value={query} onChangeText={setQuery} placeholder="Find an existing tool, service or cluster…"
      placeholderTextColor={colors.muted} style={{color:colors.onSurface,flex:1,padding:13}}/>
  </View>
  {selectedCluster?<View style={{...FRAME,padding:13,gap:9,borderColor:selectedCluster.color}}>
    <Text style={{color:selectedCluster.color,fontSize:18,fontWeight:"700"}}>{selectedCluster.title}</Text>
    <Text style={{color:colors.muted,fontSize:12}}>{selectedCluster.description}</Text>
    {(expanded?selectedCluster.tools:selectedCluster.tools.slice(0,8)).map(t=><Pressable
      key={t.id} onPress={()=>openTool(t)} style={{backgroundColor:colors.surfaceTertiary,padding:12,borderRadius:8,
        flexDirection:"row",gap:11,alignItems:"center"}}>
      <Icon name="hexagon-multiple-outline" color={selectedCluster.color} size={20}/>
      <Text style={{color:colors.onSurface,fontWeight:"800",flex:1}}>{t.name}</Text>
      <Icon name="chevron-right" color={selectedCluster.color}/>
    </Pressable>)}
    {selectedCluster.tools.length>8?<Pressable onPress={()=>setExpanded(v=>!v)}>
      <Text style={{color:colors.brandPrimary,fontWeight:"700",textAlign:"center"}}>{expanded?"Show less":"Show all "+selectedCluster.tools.length+" TOOLS"}</Text>
    </Pressable>:null}
  </View>:null}
  {filtered.length>0?<ScrollView horizontal showsHorizontalScrollIndicator={false}
    contentContainerStyle={{gap:7}}>
    {filtered.map(g=><Pressable key={g.id} onPress={()=>{setSelectedId(g.id);setSelectedTool(null)}}
      accessibilityRole="button" style={{backgroundColor:selectedId===g.id?g.color:colors.surfaceSecondary,padding:11,borderWidth:1.5,borderColor:colors.borderStrong,borderRadius:8}}>
      <Text style={{color:selectedId===g.id?paper.ink:colors.onSurface,fontSize:11,fontWeight:"700"}}>{g.title} · {g.tools.length}</Text>
    </Pressable>)}
  </ScrollView>:null}
  {error?<Text style={{color:colors.error}}>{error}</Text>:null}
  <Text style={{fontSize:11,color:colors.muted,textAlign:"center",lineHeight:18}}>
    Clusters and goal recommendations use only your own saved records. Available features and plan limits still depend on each provider.
  </Text>
 </ScrollView>
 </View>;
}

import { useTheme } from "@/src/theme";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { getVault } from "@/src/lib/local-vault";
import { AppHeader, Icon } from "@/src/components/ui";

export default function ExportData() {
 const { colors } = useTheme();
 const router=useRouter();const insets=useSafeAreaInsets();
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");
 const exportFile=async()=>{
  setBusy(true);setStatus("Creating a JSON backup locally on this phone…");
  try{
   const vault=await getVault();
   const name="SubMind-private-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
   const file=new File(Paths.cache,name);
   file.create();
   await file.write(JSON.stringify({...vault,exported_at:new Date().toISOString()},null,2));
   if(!await Sharing.isAvailableAsync())throw Error("The device cannot open a share or save chooser.");
   setStatus("Select a private location in the Android share sheet. Your backup is not uploaded automatically.");
   await Sharing.shareAsync(file.uri,{mimeType:"application/json",dialogTitle:"Save SubMind private JSON backup",UTI:"public.json"});
  }catch(e:any){Alert.alert("Could not export",e.message||String(e));setStatus("Backup was not completed. Your stored data is unchanged.");}
  finally{setBusy(false)}
 };
 return <View style={{flex:1,backgroundColor:colors.surface}}>
  <AppHeader title="Backup" back />
  <ScrollView contentContainerStyle={{width:"100%",maxWidth:920,alignSelf:"center",paddingHorizontal:18,paddingBottom:insets.bottom+45,gap:18}}>
   <View style={{padding:24,borderRadius:16,backgroundColor:colors.surfaceSecondary,borderWidth:1,borderColor:colors.border,gap:15}}>
    <Icon name="database-export-outline" color={colors.brandPrimary} size={49}/>
    <Text style={{color:colors.onSurface,fontSize:24,fontWeight:"700"}}>Export your private vault</Text>
    <Text style={{color:colors.muted,fontSize:13,lineHeight:21}}>
      Your complete local SubMind JSON — accounts, subscriptions, prompts, links, Brain Map relationships, monitored sources, saved offers and review history — will be written to a file you choose to save or share.
    </Text>
    <Pressable disabled={busy} onPress={exportFile} style={{backgroundColor:colors.brandPrimary,padding:16,borderRadius:10,alignItems:"center",flexDirection:"row",gap:9,justifyContent:"center"}}>
      {busy?<ActivityIndicator color={colors.onBrandPrimary}/>:<Icon name="file-export-outline" color={colors.onBrandPrimary}/>}
      <Text style={{color:colors.onBrandPrimary,fontWeight:"700"}}>{busy?"Preparing…":"Export private JSON file"}</Text>
    </Pressable>
    {status?<Text style={{color:colors.warning,fontSize:12,lineHeight:19}}>{status}</Text>:null}
   </View>
   <View style={{padding:19,backgroundColor:colors.surfaceTertiary,borderRadius:13,gap:11}}>
    <Text style={{color:colors.onSurface,fontSize:17,fontWeight:"700"}}>Security notes</Text>
    <Text style={{color:colors.muted,fontSize:13,lineHeight:21}}>
      The exported JSON contains personal account emails, plan details and scanned email findings. It is not encrypted. Save it to a private folder or encrypted vault; do not share publicly or commit it to GitHub.
    </Text>
    <Text style={{color:colors.muted,fontSize:13,lineHeight:21}}>
      Gemini, Groq, NVIDIA and Brave API keys are intentionally excluded. Those credentials stay in Android secure storage and must be re-entered on a new device.
    </Text>
   </View>
   <Pressable onPress={()=>router.push("/import-data")} style={{backgroundColor:colors.surfaceTertiary,padding:16,borderRadius:11,flexDirection:"row",alignItems:"center",gap:12}}>
     <Icon name="file-import-outline" size={25} color={colors.accentGreen}/>
     <Text style={{color:colors.onSurface,fontWeight:"700",flex:1}}>Restore from a JSON file</Text><Icon name="arrow-right" color={colors.muted}/>
   </Pressable>
  </ScrollView>
 </View>;
}

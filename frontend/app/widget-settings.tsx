import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { AppHeader, Icon, PrimaryButton } from "@/src/components/ui";
import { hasNativeHomeWidget, refreshHomeWidget, requestHomeWidgetPin } from "@/src/lib/widget-sync";
import { makeStyles, paper } from "@/src/theme";

export default function WidgetSettings() {
  const styles=useStyles();
  const router=useRouter();
  const insets=useSafeAreaInsets();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const available=hasNativeHomeWidget();
  const pin=async()=>{
    setBusy(true);
    try{
      const requested=await requestHomeWidgetPin();
      setStatus(requested?
        "Widget request sent. Confirm it on your home screen.":
        "Use your phone's widget picker to add SubMind Overview manually.");
    }catch(e:any){setStatus(String(e?.message||"Could not request widget."));}
    finally{setBusy(false);}
  };
  const refresh=async()=>{
    setBusy(true);
    const updated=await refreshHomeWidget();
    setBusy(false);
    setStatus(updated?"Widget data updated.":"Widget is unavailable in this app installation.");
  };
  return(
    <View style={styles.container}>
      <AppHeader title="home widget" subtitle="Android home screen" back />
      <ScrollView contentContainerStyle={{padding:16,paddingBottom:insets.bottom+30,gap:13}}>
        <View style={styles.preview}>
          <Text style={styles.logo}>SubMind</Text>
          <Pressable style={[styles.row, { backgroundColor: paper.peach }]}
            onPress={()=>router.push("/(tabs)/subscriptions")}>
            <Icon name="calendar-clock-outline" size={21} color={paper.ink}/>
            <View><Text style={styles.rowTitle}>Expiring subscriptions</Text>
              <Text style={styles.rowDescription}>Next 30 days · upcoming deadlines</Text></View>
          </Pressable>
          <Pressable style={[styles.row, { backgroundColor: paper.purple }]}
            onPress={()=>router.push("/notes")}>
            <Icon name="note-text-outline" size={21} color={paper.ink}/>
            <View><Text style={styles.rowTitle}>Notes</Text>
              <Text style={styles.rowDescription}>Your latest saved note</Text></View>
          </Pressable>
          <Pressable style={[styles.row, { backgroundColor: paper.teal }]}
            onPress={()=>router.push("/link-vault")}>
            <Icon name="link-variant" size={21} color={paper.ink}/>
            <View><Text style={styles.rowTitle}>Reminder links</Text>
              <Text style={styles.rowDescription}>Links with active reminders</Text></View>
          </Pressable>
        </View>
        <Text style={styles.body}>
          Keep these three sections on your Android home screen.
          They refresh when SubMind opens or saved data changes.
        </Text>
        {available?(
          <PrimaryButton title="Add widget to home screen" icon="view-dashboard-outline"
            onPress={pin} loading={busy} disabled={busy} testID="pin-home-widget" />
        ):<Text style={styles.warning}>
          This installation does not contain the native widget module.
          Install the updated Android APK to enable the widget.
        </Text>}
        <PrimaryButton title="Refresh widget" icon="refresh" variant="secondary"
          onPress={()=>void refresh()} disabled={busy} testID="refresh-home-widget" />
        <Text style={styles.caption}>To add manually: long-press your Android home screen,
          choose Widgets, find SubMind and select Overview. Supported launchers may
          offer a direct add request above. If the widget contains no data yet, open
          SubMind and tap Refresh widget.</Text>
        <Text style={styles.caption}>The widget displays only short labels,
          not account emails or full notes. Its values may not change while the app
          is closed because the private SubMind database stays on the phone.</Text>
        {status?<Text style={styles.status}>{status}</Text>:null}
      </ScrollView>
    </View>
  );
}
const useStyles=makeStyles(c=>({
 container:{flex:1,backgroundColor:c.surface},
 preview:{backgroundColor:paper.ink,borderRadius:16,padding:10,gap:6},
 logo:{color:paper.cream,fontSize:17,fontWeight:"700" as const,padding:5},
 row:{borderRadius:10,minHeight:62,padding:12,gap:10,flexDirection:"row" as const,alignItems:"center" as const},
 rowTitle:{color:paper.ink,fontSize:17,fontWeight:"700" as const},
 rowDescription:{color:paper.ink,fontSize:12,marginTop:3},
 body:{color:c.onSurface,fontSize:15,lineHeight:23},
 warning:{color:c.warning,fontSize:14,lineHeight:21},
 caption:{color:c.muted,fontSize:13,lineHeight:20},
 status:{color:c.brandSecondary,fontSize:14,fontWeight:"700" as const}
}));

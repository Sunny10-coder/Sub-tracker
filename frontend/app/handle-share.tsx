import { useTheme } from "@/src/theme";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useIncomingShare } from "expo-sharing";
import { api, useInvalidateAll } from "@/src/lib/api";
import { Icon } from "@/src/components/ui";

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;
export default function HandleShare() {
 const { colors } = useTheme();
  const { sharedPayloads, isResolving, clearSharedPayloads, error } = useIncomingShare();
  const [message, setMessage] = useState("Reading Android share…");
  const [saved, setSaved] = useState(false);
  const [linkId, setLinkId] = useState("");
  const last = useRef("");
  const router = useRouter();
  const invalidate = useInvalidateAll();
  useEffect(() => {
    if (isResolving || !sharedPayloads.length) return;
    const text = sharedPayloads.map(x => String(x.value || "")).join(" ");
    const raw = text.match(URL_IN_TEXT)?.[0]?.replace(/[),.;]+$/, "");
    if (!raw) { setMessage("No website URL was found in the shared text. You can paste it manually."); return; }
    if (last.current === text) return;
    last.current = text;
    setMessage("Classifying and saving link on this phone…");
    api.ingestLink(raw, "share", text.replace(raw, "").trim().slice(0, 500))
      .then(r => {
        setSaved(true);setLinkId(r.link_id);setMessage(r.duplicate ? "Already in Saved links" : "Saved and categorised");
        invalidate();clearSharedPayloads();
      })
      .catch(e => { last.current = "";setMessage(String(e?.message || "Could not save link")); });
  }, [sharedPayloads, isResolving, invalidate, clearSharedPayloads]);
  return <View style={{flex:1,backgroundColor:colors.surface,justifyContent:"center",alignItems:"center",padding:30,gap:18}}>
    <Icon name={saved ? "check-circle" : "bookmark-plus-outline"} size={68} color={saved ? colors.accentGreen : colors.brandPrimary}/>
    {!saved && isResolving ? <ActivityIndicator color={colors.brandPrimary}/> : null}
    <Text style={{color:colors.onSurface,fontSize:27,fontWeight:"700",textAlign:"center"}}>Saved links</Text>
    <Text style={{color:colors.muted,fontSize:15,textAlign:"center",lineHeight:22}}>{error?.message || message}</Text>
    {saved && linkId ? <Pressable onPress={() => router.replace({ pathname: "/link/[id]", params: { id: linkId } })}
      style={{backgroundColor:colors.brandPrimary,padding:16,borderRadius:12,width:"100%",alignItems:"center"}}>
      <Text style={{color:colors.onBrandPrimary,fontWeight:"700"}}>Open saved link</Text>
    </Pressable> : null}
    <Pressable onPress={() => router.replace(saved ? "/link-vault" : "/paste-link")}
      style={{padding:14,borderRadius:12,borderWidth:1,borderColor:colors.muted,width:"100%",alignItems:"center"}}>
      <Text style={{color:colors.onSurface,fontWeight:"800"}}>{saved ? "Browse saved links" : "Paste manually"}</Text>
    </Pressable>
  </View>;
}

import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";

import { Icon } from "@/src/components/ui";
import { makeStyles } from "@/src/theme";

const tones = [
  ["#C6B5FF", "#9481DE", "#342657"], ["#A5D9EF", "#65ACCC", "#163A52"],
  ["#F3BDCE", "#C979A3", "#512642"], ["#B3DFCB", "#6DBCA5", "#153D37"],
  ["#F4D0A0", "#DBA26E", "#583922"], ["#B9C2FA", "#798CD9", "#283459"],
] as const;

export type CoverPreview = { id: string; title: string; thumbnail?: string; icon: string };

export function CollectionCover({ name, icon, previews, action = false }: {
  name: string; icon: string; previews: CoverPreview[]; action?: boolean;
}) {
  const styles = useStyles();
  const hash = Array.from(name).reduce((total, letter) => Math.imul(total ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const tone = tones[hash % tones.length];
  if (action) {
    return (
      <View style={[styles.cover, styles.empty]}>
        <View style={styles.emptyIcon}><Icon name={icon} size={22} /></View>
      </View>
    );
  }
  return (
    <View style={styles.cover} pointerEvents="none">
      <LinearGradient colors={[tone[0], tone[1]]} start={{ x: 0.05, y: 0 }} end={{ x: 0.94, y: 1 }} style={styles.folderBack} />
      <View style={styles.tickets}>
        {previews.slice(0, 2).map((preview, index) => (
          <View key={preview.id} style={[styles.ticket, index === 1 && styles.ticketSecond]}>
            {preview.thumbnail && /^https?:\/\//i.test(preview.thumbnail) ? (
              <Image source={preview.thumbnail} style={styles.thumbnail} contentFit="cover" />
            ) : (
              <>
                <Icon name={preview.icon} size={14} color={tone[2]} />
                <Text style={[styles.ticketTitle, { color: tone[2] }]} numberOfLines={1}>{preview.title}</Text>
              </>
            )}
          </View>
        ))}
      </View>
      <LinearGradient colors={[tone[0], tone[1]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.folderFront}>
        <View style={styles.glyph}><Icon name={icon} size={23} color={tone[2]} /></View>
        <View style={styles.lineMotif} />
      </LinearGradient>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  cover: { height: 107, position: "relative", marginBottom: 12 },
  folderBack: { position: "absolute", left: 5, right: 26, bottom: 4, height: 81, borderRadius: 13, opacity: 0.78 },
  tickets: { position: "absolute", top: 2, left: "23%", right: 9, flexDirection: "row", gap: 1, justifyContent: "flex-end" },
  ticket: {
    width: "52%", maxWidth: 108, height: 64, borderRadius: 9, borderWidth: 1, borderColor: "#FFFFFF",
    backgroundColor: "#F7F3FF", padding: 6, gap: 3, transform: [{ rotate: "-9deg" }], overflow: "hidden",
  },
  ticketSecond: { top: 7, marginLeft: -5, transform: [{ rotate: "9deg" }] },
  thumbnail: { position: "absolute", top: 0, left: 0, bottom: 0, right: 0 },
  ticketTitle: { fontSize: 8, fontWeight: "700" },
  folderFront: {
    position: "absolute", bottom: 0, left: 0, right: 0, height: 64, paddingHorizontal: 10,
    flexDirection: "row", alignItems: "center", borderRadius: 12,
    borderTopRightRadius: 19, borderTopLeftRadius: 5, borderColor: "#FFFFFF55", borderWidth: 1,
  },
  glyph: {
    width: 39, height: 37, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF39",
  },
  lineMotif: { marginLeft: "auto", width: 32, borderStyle: "dashed", borderTopWidth: 2, borderColor: "#FFFFFF70" },
  empty: {
    alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed",
    borderRadius: 15, borderColor: colors.borderStrong, backgroundColor: colors.surfaceTertiary,
  },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary },
}));

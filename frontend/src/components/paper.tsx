import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { makeStyles, paper, useTheme, type PaperTone } from "@/src/theme";

export function PaperCard({ children, tone, backing, angle = 0, style }: {
  children: ReactNode;
  tone?: PaperTone;
  backing?: PaperTone;
  angle?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={styles.stack}>
      {backing ? (
        <View pointerEvents="none" style={[styles.backing, {
          backgroundColor: paper[backing], transform: [{ rotate: `${angle}deg` }],
        }]} />
      ) : null}
      <View style={[styles.front, tone && { backgroundColor: paper[tone], borderColor: paper.ink }, style]}>
        {children}
      </View>
    </View>
  );
}

export function PaperClip({ tone = "teal" }: { tone?: PaperTone }) {
  return (
    <View pointerEvents="none" style={clipStyles.position}>
      <View style={clipStyles.outline}>
        <View style={[clipStyles.inside, { borderColor: paper[tone] }]} />
      </View>
    </View>
  );
}

export function PaperTabs({ items, selected, onSelect }: {
  items: readonly { label: string; key: string; tone: PaperTone }[];
  selected: string;
  onSelect: (key: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[tabStyles.row, { borderColor: colors.borderStrong }]}>
      {items.map(tab => (
        <Pressable key={tab.key} accessibilityRole="tab" accessibilityLabel={tab.label}
          accessibilityState={{ selected: tab.key === selected }} onPress={() => onSelect(tab.key)}
          style={[tabStyles.tab, {
            backgroundColor: paper[tab.tone], borderColor: paper.ink,
            opacity: tab.key === selected ? 1 : 0.81,
            marginBottom: tab.key === selected ? -2 : 0,
          }]}>
          <Text numberOfLines={1} style={tabStyles.tabLabel}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  stack: { marginBottom: 3 },
  backing: { position: "absolute", top: 3, left: 2, right: -2, bottom: -3, borderRadius: 13, borderWidth: 1.5, borderColor: paper.ink },
  front: { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderStrong, borderRadius: 13, borderWidth: 1.5, padding: 14 },
}));

const clipStyles = StyleSheet.create({
  position: { position: "absolute", top: -11, right: 19, transform: [{ rotate: "16deg" }], zIndex: 1 },
  outline: { width: 13, height: 34, borderWidth: 1.5, borderColor: paper.ink, borderRadius: 7, padding: 1 },
  inside: { flex: 1, borderWidth: 1.5, borderRadius: 7 },
});

const tabStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: 5, borderBottomWidth: 2 },
  tab: { borderTopLeftRadius: 10, borderTopRightRadius: 10, borderWidth: 1.5, borderBottomWidth: 0,
    flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 9, paddingHorizontal: 4, minHeight: 39 },
  tabLabel: { color: paper.ink, fontSize: 12, fontWeight: "800" },
});

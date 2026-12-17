import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Card, Icon } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";

export function IconButton({ icon, label, onPress, testID }: {
  icon: string; label: string; onPress: () => void; testID?: string;
}) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      testID={testID} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
      <Icon name={icon} size={21} />
    </Pressable>
  );
}

export function LibraryRow({ icon, title, subtitle, onPress, trailing, testID, folder }: {
  icon: string; title: string; subtitle?: string; onPress: () => void;
  trailing?: ReactNode; testID?: string; folder?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.rowWrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
        testID={testID} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={[styles.mark, folder && styles.folderMark]}>
          <Icon name={icon} size={23} color={folder ? colors.folder : colors.brandPrimary} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {trailing == null ? <Icon name="chevron-right" size={20} color={colors.muted} /> : null}
      </Pressable>
      {trailing}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  iconButton: {
    width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 12,
    backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1,
  },
  rowWrap: { flexDirection: "row", alignItems: "center", paddingRight: 12, gap: 2 },
  row: { flex: 1, flexDirection: "row", alignItems: "center", padding: 12, paddingRight: 0, minHeight: 65, gap: 12 },
  mark: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.brandSoft },
  folderMark: { backgroundColor: colors.folderSoft },
  copy: { flex: 1, gap: 4 },
  title: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  subtitle: { color: colors.muted, fontSize: 13 },
  pressed: { opacity: 0.68 },
}));

export function LibraryStat({ label, value, onPress }: { label: string; value: number; onPress?: () => void }) {

  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Card onPress={onPress} style={{ flex: 1, gap: 4, padding: 12 }}>
      <Text style={{ color: colors.brandPrimary, fontSize: 26, fontWeight: "700" }}>{value}</Text>
      <Text style={styles.subtitle}>{label}</Text>
    </Card>
  );
}

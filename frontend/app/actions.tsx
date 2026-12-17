import { useRouter, type Href } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton, LibraryRow } from "@/src/components/library";
import { makeStyles } from "@/src/theme";

const ACTIONS = [
  { icon: "ticket-percent-outline", label: "Save promo code", href: "/add-promo-code" },
  { icon: "link-variant", label: "Paste link", href: "/paste-link" },
  { icon: "wallet-plus-outline", label: "Add subscription", href: "/add-subscription" },
  { icon: "note-plus-outline", label: "Add note", href: "/notes?new=1" },
  { icon: "bell-plus-outline", label: "Add reminder", href: "/add-reminder" },
  { icon: "camera-outline", label: "Scan screenshot", href: "/scan?mode=camera" },
  { icon: "image-multiple-outline", label: "Choose photo", href: "/scan?mode=library" },
  { icon: "email-plus-outline", label: "Paste email", href: "/add-email" },
  { icon: "text-box-search-outline", label: "Process subscription text", href: "/add-note" },
  { icon: "tag-plus-outline", label: "Add plan", href: "/add-plan" },
  { icon: "message-processing-outline", label: "Ask AI", href: "/(tabs)/ai" },
  { icon: "inbox-outline", label: "Review inbox", href: "/(tabs)/inbox" },
  { icon: "magnify", label: "Search all records", href: "/search" },
  { icon: "apps", label: "More tools", href: "/restored-tools" },
  { icon: "cog-outline", label: "Settings", href: "/settings" },
] as const;

export default function Actions() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const close = () => router.canGoBack() ? router.back() : router.replace("/(tabs)");
  const open = (href: Href) => router.replace(href);

  return (
    <View style={[styles.overlay, { paddingTop: insets.top + 20 }]}>
      <Pressable accessibilityRole="button" style={styles.backdrop} testID="actions-backdrop" onPress={close} accessibilityLabel="Close add menu" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Add and tools</Text>
          <IconButton icon="close" label="Close" onPress={close} />
        </View>
        <ScrollView style={styles.list}>
          {ACTIONS.map((action, index) => (
            <View key={action.label} style={index > 0 && styles.separator}>
              <LibraryRow title={action.label} icon={action.icon} onPress={() => open(action.href)} testID={`action-${action.label}`} />
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#14221ABC" },
  sheet: { width: "100%", maxWidth: 600, maxHeight: "86%", flexShrink: 1, backgroundColor: colors.surface,
    paddingHorizontal: 16, paddingTop: 12, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 4, paddingBottom: 9 },
  title: { color: colors.onSurface, fontSize: 21, fontWeight: "700" },
  list: { flexGrow: 0, flexShrink: 1, borderRadius: 14, backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1 },
  separator: { borderTopWidth: 1, borderTopColor: colors.divider },
}));

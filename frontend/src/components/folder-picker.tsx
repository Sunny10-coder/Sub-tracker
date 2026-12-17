import type { ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton, LibraryRow } from "@/src/components/library";
import { Card, Icon } from "@/src/components/ui";
import { folderKey } from "@/src/lib/link-folders";
import { makeStyles, useTheme } from "@/src/theme";

export function FolderDialog({ title, close, children }: {
  title: string; close: () => void; children: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={[styles.overlay, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss dialog" style={styles.backdrop} onPress={close} />
        <Card style={styles.dialog}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <IconButton icon="close" label="Close dialog" onPress={close} />
          </View>
          {children}
        </Card>
      </View>
    </Modal>
  );
}

export function FolderPicker({ title, folders, value, onChange, close, busy, error }: {
  title: string; folders: string[]; value: string; onChange: (name: string) => void; close: () => void; busy?: boolean; error?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();

  return (
    <FolderDialog title={title} close={() => { if (!busy) close(); }}>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {busy ? <ActivityIndicator color={colors.brandPrimary} /> : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.options}>
        <LibraryRow title="Automatic" subtitle="Use the link’s source collection" icon="auto-fix"
          onPress={() => { if (!busy) onChange(""); }}
          trailing={value === "" ? <Icon name="check" color={colors.brandPrimary} /> : undefined} />
        {folders.map(name => (
          <View key={name} style={styles.option}>
            <LibraryRow title={name} icon="folder-outline" folder onPress={() => { if (!busy) onChange(name); }}
              trailing={folderKey(value) === folderKey(name) ? <Icon name="check" color={colors.brandPrimary} /> : undefined} />
          </View>
        ))}
      </ScrollView>
    </FolderDialog>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 20 },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#111F19A0" },
  dialog: { width: "100%", maxWidth: 480, maxHeight: "90%", gap: 14 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  title: { color: colors.onSurface, fontSize: 20, fontWeight: "700", flex: 1 },
  error: { color: colors.error },
  options: { flexGrow: 0, flexShrink: 1 },
  option: { borderTopWidth: 1, borderTopColor: colors.divider },
}));

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { FormScroll, TextField } from "@/src/components/form";
import { PaperCard } from "@/src/components/paper";
import { AppHeader, Icon, PrimaryButton } from "@/src/components/ui";
import { api, useInvalidateAll } from "@/src/lib/api";
import { makeStyles, paper } from "@/src/theme";

export default function AddPromoCode() {
  const styles = useStyles();
  const router = useRouter();
  const invalidate = useInvalidateAll();
  const [provider, setProvider] = useState("");
  const [code, setCode] = useState("");
  const [discount, setDiscount] = useState("");
  const [expiry, setExpiry] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const day = expiry.trim();
      if (day) {
        const parsed = new Date(day + "T12:00:00Z");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
          throw Error("Enter a valid expiry date in YYYY-MM-DD format.");
        }
      }
      return api.savePromoCode({
        provider: provider.trim(),
        code: code.trim(),
        discount_text: discount.trim(),
        expiry_date: day || null,
        source: "Manual",
      });
    },
    onSuccess: result => {
      if (result.duplicate) return;
      invalidate();
      router.dismissTo("/(tabs)/promos");
    },
  });

  const error = save.error?.message || (save.data?.duplicate ? "That code is already saved for this provider." : "");
  return (
    <View style={styles.screen}>
      <AppHeader title="Save a promo code" back />
      <FormScroll>
        <PaperCard tone="yellow" backing="peach" angle={-1} style={styles.intro}>
          <Icon name="ticket-percent-outline" color={paper.ink} size={29} />
          <Text style={styles.introText}>Keep the code, discount, and expiry together for your next checkout.</Text>
        </PaperCard>
        <TextField label="Provider" value={provider} onChangeText={setProvider} placeholder="e.g. Adobe" testID="promo-provider" />
        <TextField label="Promo code" value={code} onChangeText={setCode} placeholder="e.g. SAVE20" testID="promo-code" />
        <TextField label="Discount (optional)" value={discount} onChangeText={setDiscount} placeholder="e.g. 20% off annual plans" testID="promo-discount" />
        <TextField label="Expiry (optional)" value={expiry} onChangeText={setExpiry} placeholder="YYYY-MM-DD" testID="promo-expiry" />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <PrimaryButton title="Save code" icon="content-save-outline" onPress={() => save.mutate()}
          loading={save.isPending} disabled={!provider.trim() || !code.trim()} testID="promo-save" />
      </FormScroll>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  intro: { flexDirection: "row", alignItems: "center", gap: 11 },
  introText: { color: paper.ink, flex: 1, fontSize: 14, fontWeight: "600", lineHeight: 20 },
  error: { color: colors.error, fontSize: 14 },
}));

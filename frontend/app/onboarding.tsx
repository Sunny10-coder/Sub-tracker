import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, PrimaryButton } from "@/src/components/ui";
import { font, makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

const SLIDES = [
  { icon: "folder-heart-outline", title: "A library for your links",
    body: "Save pages, posts, and videos so you can find them later." },
  { icon: "bookmark-multiple-outline", title: "Make collections your own",
    body: "Group links by topic, browse recent saves, or search by what you remember." },
  { icon: "calendar-clock-outline", title: "Stay ahead of renewals",
    body: "See upcoming subscription dates and set reminders for links you want to revisit." },
];

export default function Onboarding() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [i, setI] = useState(0);

  const next = async () => {
    if (i < SLIDES.length - 1) {
      setI(i + 1);
    } else {
      await storage.setItem("onboarded", true);
      router.replace("/(tabs)");
    }
  };

  const s = SLIDES[i];
  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.hero}>
        <View style={styles.heroInner}>
          <Icon name={s.icon} size={70} color={colors.brandPrimary} />
        </View>
        <Text style={styles.brand}>SubMind</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title} testID="onboarding-title">{s.title}</Text>
        <Text style={styles.desc}>{s.body}</Text>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((_, idx) => (
            <View key={idx} style={[styles.dot, idx === i && styles.dotActive, { width: idx === i ? 24 : 8 }]} />
          ))}
        </View>
        <PrimaryButton
          title={i === SLIDES.length - 1 ? "Get started" : "Continue"}
          icon="arrow-right"
          onPress={next}
          testID="onboarding-next"
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: 24, width: "100%", maxWidth: 600, alignSelf: "center" },
  hero: { flex: 1, minHeight: 150, maxHeight: 320, backgroundColor: colors.surfaceSecondary, borderColor: colors.border,
    borderWidth: 1, borderRadius: 22, alignItems: "center", justifyContent: "center", marginTop: 16, gap: 10 },
  heroInner: { width: 100, height: 100, borderRadius: 24, backgroundColor: colors.brandSoft,
    alignItems: "center", justifyContent: "center" },
  brand: { color: colors.onSurface, fontSize: 25, fontWeight: "800", letterSpacing: -0.5 },
  body: { paddingTop: 28, gap: 12 },
  title: { ...font.display, color: colors.onSurface, fontSize: 36, letterSpacing: -0.8 },
  desc: { color: colors.muted, fontSize: 16, lineHeight: 24 },
  footer: { gap: 20 },
  dots: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  dot: { height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotActive: { backgroundColor: colors.brandPrimary },
}));

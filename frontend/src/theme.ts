import { useMemo, useSyncExternalStore } from "react";
import { Appearance, Platform, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

// Accent fills also serve as icon colors on the surrounding canvas.
const light = {
  surface: "#F7F7F0",
  surfaceSecondary: "#FFFDF8",
  surfaceTertiary: "#EDEFE6",
  surfaceInverse: "#183D32",
  onSurface: "#182923",
  onSurfaceSecondary: "#263B32",
  onSurfaceTertiary: "#3E5046",
  onSurfaceInverse: "#F8FAEE",
  muted: "#58675C",

  brand: "#255B45",
  onBrand: "#FFFFFF",
  brandPrimary: "#255B45",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#356355",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#7F5738",
  onBrandTertiary: "#FFFFFF",
  brandSoft: "#E1ECDD",
  folder: "#92601A",
  folderSoft: "#F5E7C7",

  success: "#2E694C",
  onSuccess: "#FFFFFF",
  warning: "#805516",
  onWarning: "#FFFFFF",
  error: "#A14138",
  onError: "#FFFFFF",
  info: "#355A77",
  onInfo: "#FFFFFF",

  border: "#DBE0D4",
  borderStrong: "#899689",
  divider: "#E5E8DF",

  accentRed: "#A14138",
  accentYellow: "#805516",
  accentOrange: "#95542E",
  accentBlue: "#355A77",
  accentPurple: "#685186",
  accentGreen: "#2E694C",
  accentPink: "#874765",
  onAccent: "#FFFFFF",
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  surface: "#161F1B",
  surfaceSecondary: "#202C25",
  surfaceTertiary: "#2B3A30",
  surfaceInverse: "#203C31",
  onSurface: "#F0F2E7",
  onSurfaceSecondary: "#E1E9DB",
  onSurfaceTertiary: "#CCD8C9",
  onSurfaceInverse: "#F2F6E8",
  muted: "#ABBCAE",

  brand: "#ACD3B3",
  onBrand: "#193226",
  brandPrimary: "#ACD3B3",
  onBrandPrimary: "#193226",
  brandSecondary: "#A5CAB9",
  onBrandSecondary: "#1C352A",
  brandTertiary: "#E4BB8F",
  onBrandTertiary: "#322818",
  brandSoft: "#294435",
  folder: "#E2BB76",
  folderSoft: "#423625",

  success: "#ACD3B3",
  onSuccess: "#193226",
  warning: "#E2BB76",
  onWarning: "#302415",
  error: "#FFABA1",
  onError: "#44221E",
  info: "#AAC6DF",
  onInfo: "#203043",

  border: "#3A4A3E",
  borderStrong: "#718675",
  divider: "#334338",

  // These fills are paired with white labels across the app.
  accentRed: "#A14138",
  accentYellow: "#805516",
  accentOrange: "#95542E",
  accentBlue: "#355A77",
  accentPurple: "#685186",
  accentGreen: "#2E694C",
  accentPink: "#874765",
  onAccent: "#FFFFFF",
};

export const defaultScheme = "light" satisfies ColorScheme;
export const themes = { light, dark };

let preference: ColorScheme | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getPreference() {
  return preference;
}

export function setColorScheme(scheme: ColorScheme | null) {
  preference = scheme;
  Appearance.setColorScheme?.(scheme ?? "unspecified");
  listeners.forEach(listener => listener());
}

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const override = useSyncExternalStore(subscribe, getPreference, getPreference);
  const scheme = override ?? (system === "light" || system === "dark" ? system : defaultScheme);
  return { scheme, colors: themes[scheme] };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}

export const font = {
  thin: { fontWeight: "500" as const },
  light: { fontWeight: "600" as const },
  regular: { fontWeight: "400" as const },
  semibold: { fontWeight: "600" as const },
  display: { fontFamily: Platform.select({ web: "Georgia, serif", ios: "Georgia", default: "serif" }) },
};

const ACCENT_KEYS = ["accentBlue", "accentPink", "accentOrange", "accentGreen", "accentPurple", "accentRed", "accentYellow"] as const;

export function accentFor(colors: ThemeColors, seed: string | number): string {
  const value = typeof seed === "number" ? seed : Array.from(seed).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return colors[ACCENT_KEYS[Math.abs(value) % ACCENT_KEYS.length]];
}

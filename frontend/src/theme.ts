import { useMemo, useSyncExternalStore } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

// Colored paper pieces keep the same ink color in both appearance modes.
export const paper = {
  ink: "#242019",
  cream: "#FFF9EB",
  orange: "#FF873C",
  peach: "#FFC58C",
  yellow: "#FCDD59",
  teal: "#70CED8",
  purple: "#D5B0EF",
  coral: "#FFA58E",
  blue: "#879EF6",
  green: "#A2D3A3",
} as const;

export type PaperTone = Exclude<keyof typeof paper, "ink" | "cream">;

const light = {
  surface: "#FBF5E7",
  surfaceSecondary: "#FFFCF5",
  surfaceTertiary: "#F1E7D4",
  surfaceInverse: "#242019",
  onSurface: "#242019",
  onSurfaceSecondary: "#2D271E",
  onSurfaceTertiary: "#50473B",
  onSurfaceInverse: "#FFF9EB",
  muted: "#605547",

  brand: "#864318",
  onBrand: "#242019",
  brandPrimary: "#944313",
  onBrandPrimary: "#FFF9EB",
  brandSecondary: "#28585F",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#8E352C",
  onBrandTertiary: "#FFFFFF",
  brandSoft: "#FFDFB5",
  folder: "#755213",
  folderSoft: "#FCE8A6",

  success: "#2B683D",
  onSuccess: "#FFFFFF",
  warning: "#805018",
  onWarning: "#FFFFFF",
  error: "#A73332",
  onError: "#FFFFFF",
  info: "#355679",
  onInfo: "#FFFFFF",

  border: "#3A3026",
  borderStrong: "#242019",
  divider: "#DED2BE",

  accentRed: "#A83D37",
  accentYellow: "#886112",
  accentOrange: "#A75121",
  accentBlue: "#415AB2",
  accentPurple: "#734697",
  accentGreen: "#30673D",
  accentPink: "#953F61",
  onAccent: "#FFFFFF",
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  ...light,
  surface: "#211C18",
  surfaceSecondary: "#2D251E",
  surfaceTertiary: "#3A3026",
  surfaceInverse: "#F7E8D1",
  onSurface: "#FFF5E4",
  onSurfaceSecondary: "#F7E8D1",
  onSurfaceTertiary: "#E4D2B7",
  onSurfaceInverse: "#242019",
  muted: "#CDBCA4",
  brand: "#FFD29C",
  brandPrimary: "#FFD29C",
  onBrandPrimary: "#242019",
  brandSecondary: "#9FDFE5",
  onBrandSecondary: "#242019",
  brandTertiary: "#FFAD99",
  onBrandTertiary: "#242019",
  brandSoft: "#514032",
  folder: "#FBD77B",
  folderSoft: "#473C23",
  success: "#A2D3A3",
  onSuccess: "#242019",
  warning: "#FBD77B",
  onWarning: "#242019",
  error: "#FFADA8",
  onError: "#242019",
  info: "#B4C3FF",
  onInfo: "#242019",
  border: "#A89174",
  borderStrong: "#E8D1AA",
  divider: "#5A4938",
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
  display: { fontWeight: "900" as const },
  poster: { fontFamily: "Anton" },
};

const ACCENT_KEYS = ["accentBlue", "accentPink", "accentOrange", "accentGreen", "accentPurple", "accentRed", "accentYellow"] as const;

export function accentFor(colors: ThemeColors, seed: string | number): string {
  const value = typeof seed === "number" ? seed : Array.from(seed).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return colors[ACCENT_KEYS[Math.abs(value) % ACCENT_KEYS.length]];
}

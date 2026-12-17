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
  surface: "#F4F4F9",
  surfaceSecondary: "#FFFFFF",
  surfaceTertiary: "#ECECF5",
  surfaceInverse: "#23233A",
  onSurface: "#1F2035",
  onSurfaceSecondary: "#2B2C45",
  onSurfaceTertiary: "#484966",
  onSurfaceInverse: "#F9F8FF",
  muted: "#61617B",
  brand: "#5142A6",
  onBrand: "#FFFFFF",
  brandPrimary: "#5142A6",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#266D70",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#9A4C61",
  onBrandTertiary: "#FFFFFF",
  brandSoft: "#EAE4FF",
  folder: "#5142A6",
  folderSoft: "#EAE4FF",
  success: "#2B683D",
  onSuccess: "#FFFFFF",
  warning: "#805018",
  onWarning: "#FFFFFF",
  error: "#A73347",
  onError: "#FFFFFF",
  info: "#355679",
  onInfo: "#FFFFFF",
  border: "#DDDDEB",
  borderStrong: "#B1B0C7",
  divider: "#E3E3EF",
  accentRed: "#A83D47",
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
  surface: "#131521",
  surfaceSecondary: "#1C2030",
  surfaceTertiary: "#272B3F",
  surfaceInverse: "#F0EDFF",
  onSurface: "#F5F3FF",
  onSurfaceSecondary: "#ECE9FC",
  onSurfaceTertiary: "#CFCCE4",
  onSurfaceInverse: "#19192B",
  muted: "#A7A7C2",
  brand: "#C5B6FF",
  onBrand: "#231A48",
  brandPrimary: "#C5B6FF",
  onBrandPrimary: "#231A48",
  brandSecondary: "#9DDFDD",
  onBrandSecondary: "#182E35",
  brandTertiary: "#FFB7CA",
  onBrandTertiary: "#3C1E32",
  brandSoft: "#30274D",
  folder: "#D0C0FF",
  folderSoft: "#30274D",
  success: "#B1DBB7",
  onSuccess: "#172C20",
  warning: "#FBD790",
  onWarning: "#322313",
  error: "#FFB0B7",
  onError: "#481D29",
  info: "#B4C3FF",
  onInfo: "#252849",
  border: "#33384C",
  borderStrong: "#535772",
  divider: "#34384F",
};

export const defaultScheme = "dark" satisfies ColorScheme;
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

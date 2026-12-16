import { createContext } from "react";
import type { ThemeColors, ThemePreset } from "./types";

// Keep the original preference keys stable across upgrades.
const sans =
  '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const system = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const serif = 'Georgia, "Times New Roman", serif';
const mono = '"JetBrains Mono", ui-monospace, monospace';

function palette(
  primary: string,
  secondary: string,
  accent: string,
  background: string,
  paper: string,
  border: string,
  textPrimary: string,
  textSecondary: string,
): ThemeColors {
  return {
    primary,
    secondary,
    accent,
    background,
    paper,
    border,
    textPrimary,
    textSecondary,
  };
}

type Treatment = {
  heading?: string;
  body?: string;
  radius: number;
  control: number;
  tint: number;
  elevated?: boolean;
};

function preset(
  id: string,
  name: string,
  style: Treatment,
  light: ThemeColors,
  dark: ThemeColors,
): ThemePreset {
  const {
    heading = sans,
    body = sans,
    radius,
    control,
    tint,
    elevated = false,
  } = style;
  return {
    id,
    name,
    colors: { light, dark },
    cssVariables: {
      "--font-sans": sans,
      "--font-headings": heading,
      "--font-document": body,
      "--border-radius-card": radius + "px",
      "--border-radius-button": control + "px",
      "--sidebar-color":
        "color-mix(in srgb, var(--primary-color) " +
        tint +
        "%, var(--bg-color))",
      "--shadow-elevation": elevated
        ? "0 1px 2px color-mix(in srgb, var(--text-primary) 6%, transparent), 0 4px 14px color-mix(in srgb, var(--text-primary) 3%, transparent)"
        : "none",
      "--shadow-button": elevated
        ? "0 1px 2px color-mix(in srgb, var(--text-primary) 10%, transparent)"
        : "none",
      "--border-style": "solid",
      "--border-width": "1px",
    },
    muiOverrides: (mode) => ({
      palette: { mode },
      shape: { borderRadius: control },
      typography: {
        fontFamily: sans,
        button: { fontWeight: 600, textTransform: "none" },
        ...Object.fromEntries(
          ["h1", "h2", "h3", "h4", "h5", "h6"].map((key) => [
            key,
            {
              fontFamily: heading,
              letterSpacing: heading === mono ? "normal" : "-0.02em",
            },
          ]),
        ),
      },
      components: {
        MuiButton: {
          styleOverrides: {
            root: { borderRadius: control },
            contained: {
              boxShadow: "var(--shadow-button)",
              "&:hover": { boxShadow: "var(--shadow-elevation)" },
            },
          },
        },
        MuiPaper: {
          styleOverrides: {
            root: { backgroundImage: "none" },
            rounded: { borderRadius: radius },
          },
        },
        MuiCard: {
          styleOverrides: {
            root: {
              boxShadow: "var(--shadow-elevation)",
              border:
                "var(--border-width) var(--border-style) var(--border-color)",
            },
          },
        },
        MuiDialog: {
          styleOverrides: {
            paper: {
              border:
                "var(--border-width) var(--border-style) var(--border-color)",
            },
          },
        },
        MuiTooltip: {
          styleOverrides: {
            tooltip: {
              backgroundColor: "var(--text-primary)",
              color: "var(--panel-color)",
            },
          },
        },
      },
    }),
  };
}

// Each pair lists brand, secondary and accent, then canvas, panel, rule, ink and muted ink.
export const presets = [
  preset(
    "default",
    "Slate",
    { radius: 8, control: 6, tint: 2, elevated: true },
    palette(
      "#345b89",
      "#49667d",
      "#216d72",
      "#f5f7fa",
      "#ffffff",
      "#d6dee7",
      "#182637",
      "#526176",
    ),
    palette(
      "#94bcea",
      "#a1b4c8",
      "#79ccc3",
      "#151b24",
      "#202936",
      "#374558",
      "#e9eff7",
      "#afbed0",
    ),
  ),
  preset(
    "fjord",
    "Fjord",
    { radius: 10, control: 6, tint: 6, elevated: true, heading: system },
    palette(
      "#006478",
      "#315a86",
      "#356769",
      "#f1f7f8",
      "#fcffff",
      "#cbdfe2",
      "#102f38",
      "#44636b",
    ),
    palette(
      "#6acdd8",
      "#92b7ef",
      "#84ceba",
      "#0c2029",
      "#132e39",
      "#2a4b56",
      "#e0f4f7",
      "#a6c6ce",
    ),
  ),
  preset(
    "editorial",
    "Editorial",
    { radius: 4, control: 4, tint: 1, heading: serif, body: serif },
    palette(
      "#894327",
      "#544836",
      "#626532",
      "#f6f2e9",
      "#fffdf7",
      "#ded5c5",
      "#302921",
      "#665b4d",
    ),
    palette(
      "#efaf86",
      "#d7bf95",
      "#bdc78b",
      "#211e1a",
      "#2c2822",
      "#51483c",
      "#f7efe1",
      "#c7bba8",
    ),
  ),
  preset(
    "grove",
    "Grove",
    { radius: 12, control: 8, tint: 5, heading: system },
    palette(
      "#236049",
      "#526440",
      "#835520",
      "#f3f7f3",
      "#fdfffc",
      "#d1dfd5",
      "#172e25",
      "#4b6358",
    ),
    palette(
      "#8bd2ab",
      "#becd8c",
      "#e6b675",
      "#111f1a",
      "#1a3027",
      "#345244",
      "#e6f2eb",
      "#a8c4b5",
    ),
  ),
  preset(
    "neobrutal",
    "Graphite",
    { radius: 3, control: 3, tint: 0, heading: system, body: system },
    palette(
      "#24272b",
      "#41464d",
      "#475d75",
      "#f4f4f5",
      "#ffffff",
      "#bfc1c5",
      "#101114",
      "#484b50",
    ),
    palette(
      "#f0f1f3",
      "#c7cbd1",
      "#a8c5e1",
      "#101113",
      "#1d1e21",
      "#484a50",
      "#fafafa",
      "#c4c6cb",
    ),
  ),
  preset(
    "iris",
    "Iris",
    { radius: 10, control: 8, tint: 4, elevated: true },
    palette(
      "#574b99",
      "#615679",
      "#8a4764",
      "#f6f5fb",
      "#ffffff",
      "#dedbed",
      "#28243f",
      "#5d5976",
    ),
    palette(
      "#bab4ff",
      "#cab9e6",
      "#e3a3bc",
      "#1a1828",
      "#27243a",
      "#443f5b",
      "#f2efff",
      "#bdb8d6",
    ),
  ),
  preset(
    "workbench",
    "Workbench",
    { radius: 4, control: 3, tint: 4, heading: mono, body: system },
    palette(
      "#00665e",
      "#375775",
      "#875322",
      "#f1f5f5",
      "#ffffff",
      "#c6d5d6",
      "#192d30",
      "#455f63",
    ),
    palette(
      "#5ad2c0",
      "#8bbcec",
      "#efb374",
      "#10171b",
      "#1a252a",
      "#36474e",
      "#e6f2f4",
      "#acc1c6",
    ),
  ),
  preset(
    "bordeaux",
    "Bordeaux",
    { radius: 7, control: 5, tint: 4, heading: serif, elevated: true },
    palette(
      "#83334f",
      "#6e5269",
      "#775626",
      "#faf5f6",
      "#fffcfc",
      "#e7d6dc",
      "#35202b",
      "#704f5f",
    ),
    palette(
      "#efa0bb",
      "#d2adc8",
      "#d9bb87",
      "#24181f",
      "#33232b",
      "#563b47",
      "#faeff3",
      "#cfb4bf",
    ),
  ),
  preset(
    "cobalt",
    "Cobalt",
    { radius: 6, control: 4, tint: 6 },
    palette(
      "#2054b4",
      "#2b5479",
      "#096970",
      "#f3f6fd",
      "#ffffff",
      "#ccd8ed",
      "#132647",
      "#455c7c",
    ),
    palette(
      "#83aeff",
      "#9ebfe1",
      "#76c9cc",
      "#0d182d",
      "#172742",
      "#31476b",
      "#e6eeff",
      "#adbfdf",
    ),
  ),
  preset(
    "dune",
    "Dune",
    {
      radius: 9,
      control: 6,
      tint: 4,
      heading: system,
      body: system,
      elevated: true,
    },
    palette(
      "#805913",
      "#565e4d",
      "#82503e",
      "#f8f6ef",
      "#fffffc",
      "#e0dbca",
      "#312d22",
      "#665f4b",
    ),
    palette(
      "#e5bf75",
      "#b9c5a2",
      "#dfa994",
      "#201f19",
      "#2e2b22",
      "#4f4b39",
      "#f6f1df",
      "#c9c0a6",
    ),
  ),
];

export const themePresetIds = new Set(presets.map((item) => item.id));

export const ThemePresetsContext = createContext(presets);

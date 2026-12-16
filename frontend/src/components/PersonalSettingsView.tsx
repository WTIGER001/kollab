import { useState } from "react";
import {
  Box, FormControl, FormControlLabel, FormLabel, IconButton, Radio, RadioGroup, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import { ArrowLeft, Moon, Sun } from "lucide-react";
import { useSession } from "../auth/SessionContext";
import { useAppStore } from "../store/useAppStore";
import { TagsManager } from "./TagsManager";
import { IntegrationsManager } from "./IntegrationsManager";
import { ThemeSelector } from "./ThemeSelector";

interface PersonalSettingsViewProps {
  displayName: string;
  username: string;
  onBack: () => void;
  personalPagesCount: number;
}

const statusText = {
  browser: "Changes apply to this browser.",
  loading: "Loading your settings…",
  saving: "Saving changes…",
  saved: "Changes save automatically to your account across devices.",
  error: "Settings may be out of date. Refresh to try again.",
};

const labelStyle = {
  color: "var(--text-primary)", fontWeight: 600,
  "&.Mui-focused": { color: "var(--text-primary)" },
};

export function PersonalSettingsView({
  displayName, username, onBack, personalPagesCount,
}: PersonalSettingsViewProps) {
  const { user } = useSession();
  const [tab, setTab] = useState(0);
  const {
    themeMode, setThemeMode, activeThemeId, setActiveThemeId,
    compactPages, setCompactPages, preferenceStatus,
  } = useAppStore();

  return (
    <Box sx={{
      flex: 1, height: "100%", overflowY: "auto", bgcolor: "var(--bg-color)",
      color: "var(--text-primary)", px: { xs: 2, sm: 3, md: 4 }, py: 3,
    }} className="scrollbar-thin">
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
        <IconButton aria-label="Back to Personal Space" size="small" onClick={onBack}
          sx={{ color: "var(--text-secondary)", border: "var(--border-width) var(--border-style) var(--border-color)" }}>
          <ArrowLeft size={16} />
        </IconButton>
        <Typography component="h1" variant="h5" sx={{ fontWeight: 800, fontFamily: "var(--font-headings)" }}>
          Settings
        </Typography>
      </Box>

      <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label="Settings sections"
        sx={{
          borderBottom: "var(--border-width) var(--border-style) var(--border-color)", mb: 3,
          "& .MuiTab-root": { minWidth: 0, px: 1.5, color: "var(--text-secondary)", textTransform: "none" },
          "& .MuiTab-root.Mui-selected": { color: "var(--primary-text-color)" },
          "& .MuiTabs-indicator": { bgcolor: "var(--primary-color)" },
        }}>
        <Tab label="General" />
        <Tab label="Tags" />
        <Tab label="Integrations" />
      </Tabs>

      {tab === 0 && (
        <Box sx={{ maxWidth: 1200, display: "grid", gap: 3, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
            <Box>
              <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>Appearance</Typography>
              <Typography variant="body2" role="status" sx={{ color: "var(--text-secondary)" }}>
                {statusText[preferenceStatus]}
              </Typography>
            </Box>
            <ToggleButtonGroup exclusive aria-label="Theme mode" value={themeMode} size="small"
              onChange={(_, mode) => { if (mode) setThemeMode(mode); }}
              sx={{
                "& .MuiToggleButton-root": {
                  color: "var(--text-secondary)", borderColor: "var(--border-color)", px: 2, gap: 1,
                  "&.Mui-selected, &.Mui-selected:hover": {
                    backgroundColor: "var(--primary-color)", color: "var(--primary-contrast)",
                  },
                },
              }}>
              <ToggleButton value="light"><Sun size={16} />Light</ToggleButton>
              <ToggleButton value="dark"><Moon size={16} />Dark</ToggleButton>
            </ToggleButtonGroup>
          </Box>
          <ThemeSelector activeThemeId={activeThemeId} onSelectTheme={setActiveThemeId} themeMode={themeMode} />
          <Box sx={{
            display: "flex", gap: { xs: 2, md: 6 }, flexWrap: "wrap",
            "& .MuiRadio-root": { color: "var(--text-secondary)" },
            "& .MuiRadio-root.Mui-checked": { color: "var(--primary-text-color)" },
          }}>
            <FormControl>
              <FormLabel id="project-layout" sx={labelStyle}>Project Pages</FormLabel>
              <RadioGroup row aria-labelledby="project-layout" value={compactPages ? "compact" : "grid"}
                onChange={(_, layout) => setCompactPages(layout === "compact")}>
                <FormControlLabel value="grid" control={<Radio size="small" />} label="Grid" />
                <FormControlLabel value="compact" control={<Radio size="small" />} label="Compact list" />
              </RadioGroup>
            </FormControl>
          </Box>
          <Box sx={{ borderTop: "var(--border-width) var(--border-style) var(--border-color)", pt: 2, overflowWrap: "anywhere" }}>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 700 }}>Account</Typography>
            <Typography>{displayName} (@{username})</Typography>
            <Typography variant="body2" sx={{ color: "var(--text-secondary)" }}>
              {personalPagesCount} private {personalPagesCount === 1 ? "page" : "pages"}
            </Typography>
          </Box>
        </Box>
      )}
      {tab === 1 && <TagsManager />}
      {tab === 2 && <IntegrationsManager scope="user" entityId={user?.id || ""} />}
    </Box>
  );
}

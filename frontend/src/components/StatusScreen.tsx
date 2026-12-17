import type { ReactNode } from "react";
import { Box, CircularProgress, Typography } from "@mui/material";
import { KollabLogo } from "./KollabLogo";

interface StatusScreenProps {
  title: string;
  message?: string;
  loading?: boolean;
  children?: ReactNode;
}

// This also renders from the root error boundary, outside the router and theme provider.
export function StatusScreen({ title, message, loading = false, children }: StatusScreenProps) {
  return (
    <Box component="main" sx={{
      minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center",
      p: 3, bgcolor: "var(--bg-color)", color: "var(--text-primary)", fontFamily: "var(--font-sans)",
    }}>
      <Box sx={{
        width: "100%", maxWidth: 540, minWidth: 0, textAlign: "center", overflowWrap: "anywhere",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
        "& .MuiButton-root": {
          minHeight: 42, textTransform: "none", fontFamily: "inherit", fontWeight: 600,
          borderRadius: "var(--border-radius-button)", color: "var(--primary-text-color)",
          "&:hover": { bgcolor: "var(--panel-color)" },
        },
        "& .MuiButton-contained": {
          color: "var(--primary-contrast)", bgcolor: "var(--primary-color)", boxShadow: "var(--shadow-button)",
          "&:hover": { bgcolor: "var(--primary-color)", boxShadow: "var(--shadow-elevation)" },
        },
        "& .MuiButton-outlined": { border: "var(--border-width) var(--border-style) var(--border-color)" },
      }}>
        <KollabLogo />
        <Box role={loading ? "status" : "alert"} sx={{ display: "grid", justifyItems: "center", gap: 1.5 }}>
          {loading && <CircularProgress size={24} aria-label={title} sx={{ color: "var(--primary-color)" }} />}
          <Typography component="h1" variant="h5" sx={{
            fontFamily: "var(--font-headings)", fontWeight: 600,
            color: loading ? "var(--text-primary)" : "var(--error-text-color)",
          }}>{title}</Typography>
          {message && <Typography sx={{ fontFamily: "inherit", color: "var(--text-secondary)" }}>{message}</Typography>}
        </Box>
        {children}
      </Box>
    </Box>
  );
}

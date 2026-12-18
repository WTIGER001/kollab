import { useRef, useState } from "react";
import { Box, Button, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { avatarKey, avatarSrc, useAvatar } from "../hooks/useAvatar";
import { saveAvatar } from "../services/api";
import { useToastStore } from "../store/useToastStore";
import { prepareAvatar } from "../utils/avatar";
import { UserAvatar } from "./UserAvatar";

interface ProfileAvatarProps {
  userId: string;
  displayName: string;
  username: string;
  personalPagesCount: number;
}

export function ProfileAvatar({ userId, displayName, username, personalPagesCount }: ProfileAvatarProps) {
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const { data, isError, refetch } = useAvatar(userId);
  const showToast = useToastStore(state => state.showToast);
  // Undefined follows the saved avatar. Null previews a return to initials.
  const [draft, setDraft] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = draft === undefined ? data : draft;

  async function select(file: File) {
    setError("");
    setBusy(true);
    try {
      setDraft(await prepareAvatar(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this image.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (draft === undefined) return;
    setBusy(true);
    setError("");
    try {
      const saved = await saveAvatar(draft);
      const queryKey = avatarKey(userId);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, saved);
      setDraft(undefined);
      showToast(saved ? "Avatar saved." : "Avatar removed.", "success");
    } catch {
      setError("Could not save your avatar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box component="section" aria-label="Profile" sx={{
      display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", pb: 3,
      borderBottom: "var(--border-width) var(--border-style) var(--border-color)",
    }}>
      <UserAvatar displayName={displayName} alt="Avatar preview" src={avatarSrc(preview)}
        sx={{ width: 80, height: 80, fontSize: 26, border: "var(--border-width) var(--border-style) var(--border-color)" }} />
      <Box sx={{ flex: "1 1 220px", minWidth: 0, overflowWrap: "anywhere" }}>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>{displayName}</Typography>
        <Typography variant="body2" sx={{ color: "var(--toolbar-text-color)" }}>
          @{username} · {personalPagesCount} private {personalPagesCount === 1 ? "page" : "pages"}
        </Typography>
        <Box sx={{
          display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mt: 1.5, mb: 1,
          "& .MuiButton-root": {
            textTransform: "none", color: "var(--primary-text-color)", borderRadius: "var(--border-radius-button)",
            "&:hover": { bgcolor: "var(--panel-color)" },
            "&:focus-visible": { outline: "2px solid var(--primary-text-color)", outlineOffset: 2 },
            "&.Mui-disabled": { color: "var(--text-secondary)", bgcolor: "var(--panel-color)" },
          },
          "& .MuiButton-contained": {
            color: "var(--primary-contrast)", bgcolor: "var(--primary-color)", boxShadow: "var(--shadow-button)",
            "&:hover": { bgcolor: "var(--secondary-color)", color: "var(--secondary-contrast)" },
          },
        }}>
          <input ref={input} type="file" hidden aria-label="Avatar image" accept="image/png,image/jpeg,image/webp"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void select(file);
            }} />
          {draft === undefined ? <>
            <Button variant="contained" disabled={busy} startIcon={<Camera size={16} />}
              onClick={() => input.current?.click()}>
              {busy ? "Preparing…" : data ? "Change avatar" : "Upload avatar"}
            </Button>
            {data && <Button disabled={busy} onClick={() => { setError(""); setDraft(null); }}>Remove avatar</Button>}
          </> : <>
            <Button variant="contained" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save avatar"}</Button>
            <Button disabled={busy} onClick={() => { setDraft(undefined); setError(""); }}>Cancel</Button>
          </>}
          {isError && draft === undefined && <Button onClick={() => void refetch()}>Retry loading</Button>}
        </Box>
        <Typography variant="body2" sx={{ color: "var(--toolbar-text-color)" }}>
          {draft === null ? "Save to show your initials again." : "PNG, JPEG or WebP up to 5 MB. Visible to signed-in users."}
        </Typography>
        {(error || (isError && draft === undefined)) && (
          <Typography role="alert" variant="body2" sx={{ color: "var(--error-text-color)" }}>
            {error || "Could not load your avatar."}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

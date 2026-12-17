import { Button } from "@mui/material";
import { StatusScreen } from "./StatusScreen";

export function StartupScreen({ failed = false, onRetry }: { failed?: boolean; onRetry?: () => void }) {
  if (!failed) {
    return <StatusScreen loading title="Connecting to Kollab" message="Loading server configuration…" />;
  }
  return (
    <StatusScreen title="Unable to connect to Kollab"
      message="The server configuration could not be loaded. Wait a moment, then try again.">
      <Button variant="contained" onClick={onRetry}>Try again</Button>
    </StatusScreen>
  );
}

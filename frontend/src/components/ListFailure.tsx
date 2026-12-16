import { Alert, Button } from "@mui/material";

export function ListFailure({ name, retry, stale }: { name: string; retry: () => void; stale: boolean }) {
  return <Alert severity="warning" action={<Button onClick={retry}>Retry</Button>}>
    Could not load {name}.{stale && " Showing older results."}
  </Alert>;
}

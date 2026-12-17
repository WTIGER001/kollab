import { Component, type ErrorInfo, type ReactNode } from "react";
import { Box, Button } from "@mui/material";
import { ChevronDown, ChevronUp, RefreshCw, Copy } from "lucide-react";
import { StatusScreen } from "./StatusScreen";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null, showDetails: false };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error in application:", error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private toggleDetails = () => {
    this.setState(prev => ({ showDetails: !prev.showDetails }));
  };

  public render() {
    if (!this.state.hasError) return this.props.children;

    const { error, errorInfo, showDetails } = this.state;
    const trace = `${error?.toString()}\n\nComponent Stack:\n${errorInfo?.componentStack ?? ""}`;
    return (
      <StatusScreen title="Something went wrong" message="An unexpected error stopped Kollab. Try reloading the page.">
        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", justifyContent: "center" }}>
          <Button variant="contained" startIcon={<RefreshCw size={16} />} onClick={this.handleReload}>
            Reload Page
          </Button>
          <Button variant="outlined" aria-expanded={showDetails} aria-controls="error-details"
            endIcon={showDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            onClick={this.toggleDetails}>
            Error Details
          </Button>
        </Box>
        <Box id="error-details" hidden={!showDetails} sx={{
          width: "100%", p: 2, textAlign: "left", bgcolor: "var(--panel-color)",
          border: "var(--border-width) var(--border-style) var(--border-color)",
          borderRadius: "var(--border-radius-card)",
        }}>
          <Button size="small" onClick={() => navigator.clipboard.writeText(trace)} startIcon={<Copy size={14} />}>
            Copy Stack Trace
          </Button>
          <Box component="pre" sx={{
            fontFamily: "var(--font-mono)", fontSize: "0.8125rem", whiteSpace: "pre-wrap",
            my: 1, maxHeight: "35dvh", overflow: "auto",
          }}>{trace}</Box>
        </Box>
      </StatusScreen>
    );
  }
}

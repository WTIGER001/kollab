import { useState } from "react";

interface LogoProps {
  size?: number;
  decorative?: boolean;
}

export function KollabLogo({ size = 80, decorative = false }: LogoProps) {
  return (
    <img src="/kollab.svg" alt={decorative ? "" : "Kollab"} width={size} height={size}
      style={{ display: "block", objectFit: "contain", flexShrink: 0 }} />
  );
}

export function SignInLogo({ url, size }: { url?: string; size?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  if (!url?.trim() || failedUrl === url) return <KollabLogo />;

  const height = size === "Small" ? 48 : size === "Large" ? 120 : Number(size) > 0 ? Number(size) : 80;
  return (
    <img src={url} alt="Workspace Logo" onError={() => setFailedUrl(url)}
      style={{ maxHeight: height, maxWidth: "100%", objectFit: "contain" }} />
  );
}

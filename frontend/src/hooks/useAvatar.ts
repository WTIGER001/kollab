import { useQuery } from "@tanstack/react-query";
import { fetchAvatar } from "../services/api";

export const avatarKey = (userId: string) => ["avatar", userId] as const;

export function useAvatar(userId: string) {
  return useQuery({
    queryKey: avatarKey(userId),
    queryFn: () => fetchAvatar(userId),
    refetchOnWindowFocus: true,
  });
}

export const avatarSrc = (png?: string | null) => png ? `data:image/png;base64,${png}` : undefined;

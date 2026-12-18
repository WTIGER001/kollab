import { useSession } from "../auth/SessionContext";
import { avatarSrc, useAvatar } from "../hooks/useAvatar";
import { Avatar } from "@mui/material";
import type { AvatarProps } from "@mui/material";

export const getInitials = (name: string): string => {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.charAt(0))
    .join("")
    .toUpperCase()
    .slice(0, 3); // limit to 3 letters to keep it visually clean in small layout items
};

interface UserAvatarProps extends Omit<AvatarProps, "children"> {
  displayName: string;
  userId?: string;
}

export function UserAvatar({ userId, ...props }: UserAvatarProps) {
  const { user } = useSession();
  if (user && userId && !props.src) {
    return <AccountAvatar {...props} userId={userId} />;
  }
  return <AvatarWithInitials {...props} />;
}

function AccountAvatar({ userId, ...props }: UserAvatarProps & { userId: string }) {
  const { data } = useAvatar(userId);
  return <AvatarWithInitials {...props} src={avatarSrc(data)} />;
}

function AvatarWithInitials({ displayName, sx, ...props }: UserAvatarProps) {
  return (
    <Avatar
      alt={displayName}
      sx={{
        fontFamily: "var(--font-sans)",
        fontWeight: 700,
        bgcolor: "var(--primary-color)",
        color: "var(--primary-contrast)",
        ...sx,
      }}
      {...props}
    >
      {getInitials(displayName)}
    </Avatar>
  );
}

import { Avatar } from "@heroui/react";

interface AppAvatarProps {
  name: string;
  imageUrl?: string;
  size?: "sm" | "md" | "lg";
  decorative?: boolean;
}

export function AppAvatar({ name, imageUrl, size = "md", decorative = false }: AppAvatarProps) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter((part) => /[A-Za-z]/.test(part))
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";

  return (
    <Avatar size={size} variant="soft" color="accent" aria-hidden={decorative || undefined}>
      {imageUrl && <Avatar.Image src={imageUrl} alt={decorative ? "" : name} />}
      <Avatar.Fallback>{initials}</Avatar.Fallback>
    </Avatar>
  );
}

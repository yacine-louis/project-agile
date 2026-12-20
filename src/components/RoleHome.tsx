import type { PublicUser } from "~/auth/roles";

export function RoleHome({
  title,
  description,
  user,
}: {
  title: string;
  description: string;
  user: PublicUser;
}) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
      <p className="mt-2 text-muted-foreground">
        Bienvenue, {user.name}. {description}
      </p>
    </div>
  );
}

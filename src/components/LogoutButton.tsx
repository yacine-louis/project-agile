import { useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { logoutFn } from "~/auth/auth.functions";

export function LogoutButton() {
  const navigate = useNavigate();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    setPending(true);
    try {
      await logoutFn();
      await router.invalidate();
      await navigate({ to: "/login", search: { redirect: undefined } });
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
    >
      <LogOut className="size-4" aria-hidden />
      {pending ? "Déconnexion…" : "Se déconnecter"}
    </button>
  );
}

import { useState, type FormEvent } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { GraduationCap, Loader2 } from "lucide-react";
import { getCurrentUser, loginFn } from "~/auth/auth.functions";
import { dashboardForRole } from "~/auth/roles";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect:
      typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  loader: async () => {
    const user = await getCurrentUser();
    if (user) throw redirect({ to: dashboardForRole(user.role) });
    return null;
  },
  head: () => ({ meta: [{ title: "Connexion — Gestion des PFE" }] }),
  component: LoginPage,
});

function safeRedirect(target: string | undefined): string | null {
  if (!target) return null;
  return target.startsWith("/") && !target.startsWith("//")
    ? target
    : null;
}

function LoginPage() {
  const { redirect: redirectParam } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await loginFn({ data: { email, password } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Full navigation so the new session cookie is sent on the
      // dashboard request (SSR guard included).
      window.location.assign(safeRedirect(redirectParam) ?? result.redirectTo);
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setPending(false);
    }
  }

  const inputClass =
    "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <GraduationCap className="size-10 text-primary" aria-hidden />
          <h1 className="text-xl font-semibold text-foreground">
            Gestion des PFE
          </h1>
          <p className="text-sm text-muted-foreground">
            Connectez-vous pour accéder à la plateforme.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
          noValidate={false}
        >
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium">
              Adresse email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@univ.edu"
              className={inputClass}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="password" className="text-sm font-medium">
              Mot de passe
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={inputClass}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {pending ? "Connexion…" : "Se connecter"}
          </button>
        </form>
      </div>
    </main>
  );
}

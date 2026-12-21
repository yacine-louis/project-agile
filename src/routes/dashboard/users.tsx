import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, Power, Search, X } from "lucide-react";
import { permissionsForRole } from "~/auth/permissions";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ROLES, ROLE_LABELS, type ManagedUser, type Role } from "~/auth/roles";
import {
  createUserFn,
  listUsersFn,
  setUserActiveFn,
  updateUserFn,
} from "~/users/userAccounts.functions";

export const Route = createFileRoute("/dashboard/users")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(location.href, "users:read");
    const users = await listUsersFn();
    return { user, users };
  },
  head: () => ({
    meta: [{ title: "Comptes utilisateurs — Gestion des PFE" }],
  }),
  component: UsersPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

interface FormState {
  id: string | null;
  name: string;
  email: string;
  role: Role;
  password: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  id: null,
  name: "",
  email: "",
  role: "student",
  password: "",
  isActive: true,
};

function UsersPage() {
  const { user: currentUser, users: initialUsers } = Route.useLoaderData();
  const [users, setUsers] = useState<ManagedUser[]>(initialUsers);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.isActive) return false;
      if (statusFilter === "inactive" && u.isActive) return false;
      if (q && !`${u.name} ${u.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  function openCreate() {
    setError(null);
    setNotice(null);
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(u: ManagedUser) {
    setError(null);
    setNotice(null);
    setForm({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      password: "",
      isActive: u.isActive,
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setError(null);
    setPending(true);
    try {
      const isCreate = form.id === null;
      const result = isCreate
        ? await createUserFn({
            data: {
              name: form.name,
              email: form.email,
              role: form.role,
              password: form.password,
              isActive: form.isActive,
            },
          })
        : await updateUserFn({
            data: {
              id: form.id!,
              name: form.name,
              email: form.email,
              role: form.role,
              isActive: form.isActive,
              password: form.password,
            },
          });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setUsers((prev) =>
        isCreate
          ? [...prev, result.user].sort((a, b) =>
              a.name.localeCompare(b.name, "fr"),
            )
          : prev.map((u) => (u.id === result.user.id ? result.user : u)),
      );
      setNotice(
        isCreate
          ? `Compte créé : ${result.user.email}`
          : `Compte mis à jour : ${result.user.email}`,
      );
      setForm(null);
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setPending(false);
    }
  }

  async function handleToggle(u: ManagedUser) {
    const nextActive = !u.isActive;
    if (
      !nextActive &&
      !window.confirm(
        `Désactiver le compte de ${u.name} (${u.email}) ?\nL'utilisateur ne pourra plus se connecter et ses sessions en cours seront fermées.`,
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setTogglingId(u.id);
    try {
      const result = await setUserActiveFn({
        data: { id: u.id, isActive: nextActive },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setUsers((prev) =>
        prev.map((x) => (x.id === result.user.id ? result.user : x)),
      );
      setNotice(
        nextActive
          ? `Compte activé : ${result.user.email}`
          : `Compte désactivé : ${result.user.email}`,
      );
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setTogglingId(null);
    }
  }

  const isEditing = form?.id !== null && form?.id !== undefined;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            Comptes utilisateurs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Créez, modifiez, activez ou désactivez les comptes des étudiants,
            enseignants et encadrants. ({users.length} compte
            {users.length > 1 ? "s" : ""})
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="size-4" aria-hidden />
          Nouveau compte
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-md border border-border bg-accent px-3 py-2 text-sm text-accent-foreground"
        >
          {notice}
        </p>
      )}

      {form && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-medium text-foreground">
              {isEditing ? "Modifier le compte" : "Créer un compte"}
            </h2>
            <button
              type="button"
              onClick={() => setForm(null)}
              aria-label="Fermer le formulaire"
              className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="name" className="text-sm font-medium">
                Nom complet
              </label>
              <input
                id="name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nom Prénom"
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium">
                Adresse email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="off"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="utilisateur@univ.edu"
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="role" className="text-sm font-medium">
                Rôle
              </label>
              <select
                id="role"
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as Role })
                }
                disabled={form.id === currentUser.id}
                className={inputClass}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              {form.id === currentUser.id && (
                <p className="text-xs text-muted-foreground">
                  Vous ne pouvez pas modifier votre propre rôle.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Ce rôle donne accès à {permissionsForRole(form.role).length}{" "}
                permissions (détail dans « Rôles et permissions »).
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                {isEditing
                  ? "Nouveau mot de passe (optionnel)"
                  : "Mot de passe"}
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required={!isEditing}
                minLength={8}
                value={form.password}
                onChange={(e) =>
                  setForm({ ...form, password: e.target.value })
                }
                placeholder={
                  isEditing
                    ? "Laisser vide pour ne pas changer"
                    : "8 caractères minimum"
                }
                className={inputClass}
              />
            </div>
            {isEditing && (
              <div className="space-y-2">
                <label htmlFor="isActive" className="text-sm font-medium">
                  Statut du compte
                </label>
                <select
                  id="isActive"
                  value={form.isActive ? "active" : "inactive"}
                  onChange={(e) =>
                    setForm({ ...form, isActive: e.target.value === "active" })
                  }
                  disabled={form.id === currentUser.id}
                  className={inputClass}
                >
                  <option value="active">Actif</option>
                  <option value="inactive">Désactivé</option>
                </select>
                {form.id === currentUser.id && (
                  <p className="text-xs text-muted-foreground">
                    Vous ne pouvez pas désactiver votre propre compte.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {pending && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              {isEditing ? "Enregistrer" : "Créer le compte"}
            </button>
            <button
              type="button"
              onClick={() => setForm(null)}
              className="inline-flex h-10 items-center rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <div className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou email…"
            aria-label="Rechercher un utilisateur"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as Role | "all")}
          aria-label="Filtrer par rôle"
          className={`${inputClass} w-auto`}
        >
          <option value="all">Tous les rôles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | "active" | "inactive")
          }
          aria-label="Filtrer par statut"
          className={`${inputClass} w-auto`}
        >
          <option value="all">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="inactive">Désactivés</option>
        </select>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-muted-foreground">
              <th className="px-4 py-3 font-medium">Utilisateur</th>
              <th className="px-4 py-3 font-medium">Rôle</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">
                Créé le
              </th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium text-foreground">
                    {u.name}
                    {u.id === currentUser.id && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        (vous)
                      </span>
                    )}
                  </p>
                  <p className="text-muted-foreground">{u.email}</p>
                </td>
                <td className="px-4 py-3 text-foreground">
                  {ROLE_LABELS[u.role]}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                      u.isActive
                        ? "bg-primary/10 text-primary"
                        : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {u.isActive ? "Actif" : "Désactivé"}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">
                  {new Date(u.createdAt).toLocaleDateString("fr-FR")}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggle(u)}
                      disabled={togglingId === u.id || u.id === currentUser.id}
                      title={
                        u.id === currentUser.id
                          ? "Vous ne pouvez pas désactiver votre propre compte"
                          : undefined
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
                    >
                      {togglingId === u.id ? (
                        <Loader2
                          className="size-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Power className="size-3.5" aria-hidden />
                      )}
                      {u.isActive ? "Désactiver" : "Activer"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  Aucun compte ne correspond à ces critères.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

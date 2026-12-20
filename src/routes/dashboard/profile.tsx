import { useState, type FormEvent } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import {
  PROFILE_EDITABLE_FIELDS,
  ROLE_LABELS,
  STUDENT_LEVELS,
  type StudentLevel,
  type UserProfile,
} from "~/auth/roles";
import {
  getMyProfileFn,
  updateMyProfileFn,
} from "~/profile/profile.functions";

export const Route = createFileRoute("/dashboard/profile")({
  loader: async ({ location }) => {
    await requireUser(location.href);
    const profile = await getMyProfileFn();
    return { profile };
  },
  head: () => ({ meta: [{ title: "Mon profil — Gestion des PFE" }] }),
  component: ProfilePage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

interface FormState {
  name: string;
  email: string;
  phone: string;
  studentNumber: string;
  program: string;
  level: string;
  department: string;
  specialty: string;
}

function toForm(p: UserProfile): FormState {
  return {
    name: p.name,
    email: p.email,
    phone: p.phone ?? "",
    studentNumber: p.studentNumber ?? "",
    program: p.program ?? "",
    level: p.level ?? "",
    department: p.department ?? "",
    specialty: p.specialty ?? "",
  };
}

function ProfilePage() {
  const { profile: initialProfile } = Route.useLoaderData();
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [form, setForm] = useState<FormState>(() => toForm(initialProfile));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const editable = PROFILE_EDITABLE_FIELDS[profile.role];
  const isStudent = profile.role === "student";
  const isStaff = profile.role !== "student";
  const canEditSpecialty =
    profile.role === "teacher" || profile.role === "supervisor";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const result = await updateMyProfileFn({
        data: {
          name: form.name,
          email: form.email,
          phone: form.phone,
          // Only the current role's fields are sent.
          studentNumber: editable.includes("studentNumber") ? form.studentNumber : "",
          program: editable.includes("program") ? form.program : "",
          level: editable.includes("level") ? form.level : "",
          department: editable.includes("department") ? form.department : "",
          specialty: editable.includes("specialty") ? form.specialty : "",
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setProfile(result.profile);
      setForm(toForm(result.profile));
      setNotice("Profil mis à jour.");
      // Refresh the header (name/email) from the parent loader.
      void router.invalidate();
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setPending(false);
    }
  }

  const set = (field: keyof FormState) => (value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold text-foreground">Mon profil</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Consultez et mettez à jour vos informations personnelles et
        académiques. Votre rôle et le statut du compte ne peuvent pas être
        modifiés ici.
      </p>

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

      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="name" className="text-sm font-medium">
              Nom complet
            </label>
            <input
              id="name"
              required
              maxLength={100}
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
              className={inputClass}
              autoComplete="name"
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
              value={form.email}
              onChange={(e) => set("email")(e.target.value)}
              placeholder="utilisateur@univ.edu"
              className={inputClass}
              autoComplete="email"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="phone" className="text-sm font-medium">
              Téléphone <span className="font-normal text-muted-foreground">(optionnel)</span>
            </label>
            <input
              id="phone"
              type="tel"
              maxLength={20}
              value={form.phone}
              onChange={(e) => set("phone")(e.target.value)}
              placeholder="+212 6 00 00 00 00"
              className={inputClass}
              autoComplete="tel"
            />
          </div>

          {isStudent && (
            <>
              <div className="space-y-2">
                <label htmlFor="studentNumber" className="text-sm font-medium">
                  Matricule (n° d&apos;apogée)
                </label>
                <input
                  id="studentNumber"
                  maxLength={30}
                  value={form.studentNumber}
                  onChange={(e) => set("studentNumber")(e.target.value)}
                  placeholder="Ex. 22012345"
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="program" className="text-sm font-medium">
                  Filière
                </label>
                <input
                  id="program"
                  maxLength={100}
                  value={form.program}
                  onChange={(e) => set("program")(e.target.value)}
                  placeholder="Ex. Informatique"
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="level" className="text-sm font-medium">
                  Niveau d&apos;études
                </label>
                <select
                  id="level"
                  value={form.level}
                  onChange={(e) => set("level")(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Non précisé —</option>
                  {STUDENT_LEVELS.map((level: StudentLevel) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {isStaff && (
            <>
              <div className="space-y-2">
                <label htmlFor="department" className="text-sm font-medium">
                  Département
                </label>
                <input
                  id="department"
                  maxLength={100}
                  value={form.department}
                  onChange={(e) => set("department")(e.target.value)}
                  placeholder="Ex. Informatique"
                  className={inputClass}
                />
              </div>
              {canEditSpecialty && (
                <div className="space-y-2">
                  <label htmlFor="specialty" className="text-sm font-medium">
                    Spécialité
                  </label>
                  <input
                    id="specialty"
                    maxLength={100}
                    value={form.specialty}
                    onChange={(e) => set("specialty")(e.target.value)}
                    placeholder="Ex. Intelligence artificielle"
                    className={inputClass}
                  />
                </div>
              )}
            </>
          )}
        </div>

        <dl className="grid gap-2 border-t border-border pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Rôle</dt>
            <dd className="font-medium text-foreground">
              {ROLE_LABELS[profile.role]}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Statut du compte</dt>
            <dd className="font-medium text-foreground">
              {profile.isActive ? "Actif" : "Désactivé"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Compte créé le</dt>
            <dd className="font-medium text-foreground">
              {new Date(profile.createdAt).toLocaleDateString("fr-FR")}
            </dd>
          </div>
        </dl>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Enregistrer
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setForm(toForm(profile));
              setError(null);
              setNotice(null);
            }}
            className="inline-flex h-10 items-center rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            Annuler
          </button>
        </div>
      </form>
    </div>
  );
}

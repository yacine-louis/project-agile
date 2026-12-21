import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, X } from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import {
  PublishedBadge,
  SubjectStatusBadge,
} from "~/components/SubjectStatusBadge";
import { SUBJECT_LIMITS, type SubjectProposalDTO } from "~/subjects/subject.constants";
import {
  createSubjectFn,
  listOwnSubjectsFn,
  updateOwnSubjectFn,
} from "~/subjects/subjects.functions";

export const Route = createFileRoute("/dashboard/my-subjects")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(location.href, "subjects:updateOwn");
    const proposals = await listOwnSubjectsFn();
    return { user, proposals };
  },
  head: () => ({ meta: [{ title: "Mes propositions de sujets — Gestion des PFE" }] }),
  component: MySubjectsPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const textareaClass =
  "flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

interface FormState {
  id: string | null;
  title: string;
  description: string;
  domain: string;
  specialization: string;
  keywords: string;
  supervisorName: string;
  supervisionInfo: string;
  availablePlaces: string;
}

function emptyForm(supervisorName: string): FormState {
  return {
    id: null,
    title: "",
    description: "",
    domain: "",
    specialization: "",
    keywords: "",
    supervisorName,
    supervisionInfo: "",
    availablePlaces: "1",
  };
}

function toForm(proposal: SubjectProposalDTO): FormState {
  return {
    id: proposal.id,
    title: proposal.title,
    description: proposal.description,
    domain: proposal.domain,
    specialization: proposal.specialization,
    keywords: proposal.keywords.join(", "),
    supervisorName: proposal.supervisorName,
    supervisionInfo: proposal.supervisionInfo,
    availablePlaces: String(proposal.availablePlaces),
  };
}

function MySubjectsPage() {
  const { user, proposals: initialProposals } = Route.useLoaderData();
  const [proposals, setProposals] =
    useState<SubjectProposalDTO[]>(initialProposals);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function openCreate() {
    setError(null);
    setNotice(null);
    setForm(emptyForm(user.name));
  }

  function openEdit(proposal: SubjectProposalDTO) {
    setError(null);
    setNotice(null);
    setForm(toForm(proposal));
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const isCreate = form.id === null;
      const payload = {
        title: form.title,
        description: form.description,
        domain: form.domain,
        specialization: form.specialization,
        keywords: form.keywords,
        supervisorName: form.supervisorName,
        supervisionInfo: form.supervisionInfo,
        availablePlaces: Number(form.availablePlaces),
      };
      const result = isCreate
        ? await createSubjectFn({ data: payload })
        : await updateOwnSubjectFn({
            data: { id: form.id!, ...payload },
          });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setProposals((prev) =>
        isCreate
          ? [result.subject, ...prev]
          : prev.map((p) => (p.id === result.subject.id ? result.subject : p)),
      );
      setNotice(
        isCreate
          ? "Proposition enregistrée avec le statut « En attente »."
          : "Proposition mise à jour. Son statut est repassé à « En attente » de validation.",
      );
      setForm(null);
    } catch {
      setError(
        "Une erreur est survenue. Vérifiez les champs obligatoires puis réessayez.",
      );
    } finally {
      setPending(false);
    }
  }

  const isEditing = form?.id !== null && form?.id !== undefined;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            Mes propositions de sujets
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Proposez de nouveaux sujets de PFE et suivez leur statut de
            validation. ({proposals.length} proposition
            {proposals.length > 1 ? "s" : ""})
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="size-4" aria-hidden />
          Nouvelle proposition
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
            <div>
              <h2 className="font-medium text-foreground">
                {isEditing ? "Modifier la proposition" : "Proposer un sujet"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Tous les champs sont obligatoires, sauf les mots-clés. Une
                proposition est enregistrée avec le statut « En attente ».
                {isEditing &&
                  " Toute modification la remet en attente de validation et la retire du catalogue."}
              </p>
            </div>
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
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="title" className="text-sm font-medium">
                Titre du sujet
              </label>
              <input
                id="title"
                required
                maxLength={SUBJECT_LIMITS.titleMax}
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="Ex. Plateforme de gestion des PFE"
                className={inputClass}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="description" className="text-sm font-medium">
                Description
              </label>
              <textarea
                id="description"
                required
                maxLength={SUBJECT_LIMITS.descriptionMax}
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="Objectifs, périmètre et résultats attendus du projet…"
                className={textareaClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="domain" className="text-sm font-medium">
                Domaine
              </label>
              <input
                id="domain"
                required
                maxLength={SUBJECT_LIMITS.domainMax}
                value={form.domain}
                onChange={(e) => setField("domain", e.target.value)}
                placeholder="Ex. Informatique"
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="specialization" className="text-sm font-medium">
                Spécialisation
              </label>
              <input
                id="specialization"
                required
                maxLength={SUBJECT_LIMITS.specializationMax}
                value={form.specialization}
                onChange={(e) => setField("specialization", e.target.value)}
                placeholder="Ex. Génie logiciel"
                className={inputClass}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="keywords" className="text-sm font-medium">
                Mots-clés{" "}
                <span className="font-normal text-muted-foreground">
                  (optionnel, séparés par des virgules)
                </span>
              </label>
              <input
                id="keywords"
                maxLength={SUBJECT_LIMITS.keywordsMax}
                value={form.keywords}
                onChange={(e) => setField("keywords", e.target.value)}
                placeholder="Ex. web, gestion, sql"
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="supervisorName" className="text-sm font-medium">
                Encadrant proposé
              </label>
              <input
                id="supervisorName"
                required
                maxLength={SUBJECT_LIMITS.supervisorNameMax}
                value={form.supervisorName}
                onChange={(e) => setField("supervisorName", e.target.value)}
                placeholder="Nom de l'encadrant"
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="availablePlaces" className="text-sm font-medium">
                Places disponibles
              </label>
              <input
                id="availablePlaces"
                type="number"
                required
                min={SUBJECT_LIMITS.placesMin}
                max={SUBJECT_LIMITS.placesMax}
                step={1}
                value={form.availablePlaces}
                onChange={(e) => setField("availablePlaces", e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="supervisionInfo" className="text-sm font-medium">
                Informations d&apos;encadrement
              </label>
              <textarea
                id="supervisionInfo"
                required
                maxLength={SUBJECT_LIMITS.supervisionInfoMax}
                value={form.supervisionInfo}
                onChange={(e) => setField("supervisionInfo", e.target.value)}
                placeholder="Modalités de suivi, rythme des réunions, ressources…"
                className={textareaClass}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {isEditing ? "Enregistrer les modifications" : "Soumettre la proposition"}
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

      <div className="mt-6 space-y-4">
        {proposals.map((proposal) => (
          <article
            key={proposal.id}
            className="rounded-xl border border-border bg-card p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-foreground">{proposal.title}</h2>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {proposal.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SubjectStatusBadge status={proposal.status} />
                <PublishedBadge published={proposal.published} />
              </div>
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Domaine</dt>
                <dd className="font-medium text-foreground">{proposal.domain}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Spécialisation</dt>
                <dd className="font-medium text-foreground">
                  {proposal.specialization}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Encadrant proposé</dt>
                <dd className="font-medium text-foreground">
                  {proposal.supervisorName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Places disponibles</dt>
                <dd className="font-medium text-foreground">
                  {proposal.availablePlaces}
                </dd>
              </div>
            </dl>

            <p className="mt-3 text-sm text-foreground">
              <span className="text-muted-foreground">Encadrement : </span>
              {proposal.supervisionInfo}
            </p>

            {proposal.keywords.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {proposal.keywords.map((keyword) => (
                  <span
                    key={keyword}
                    className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
                  >
                    {keyword}
                  </span>
                ))}
              </div>
            )}

            {proposal.status !== "pending" && (
              <div className="mt-4 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
                <p className="text-foreground">
                  <span className="text-muted-foreground">Décision : </span>
                  {proposal.status === "accepted" ? "Acceptée" : "Rejetée"}
                  {proposal.validatorName
                    ? ` par ${proposal.validatorName}`
                    : ""}
                  {proposal.validatedAt
                    ? ` le ${new Date(proposal.validatedAt).toLocaleDateString("fr-FR")}`
                    : ""}
                </p>
                {proposal.decisionComment && (
                  <p className="mt-1 text-muted-foreground">
                    Commentaire : {proposal.decisionComment}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Créée le {new Date(proposal.createdAt).toLocaleDateString("fr-FR")} ·
                Mise à jour le{" "}
                {new Date(proposal.updatedAt).toLocaleDateString("fr-FR")}
              </p>
              <button
                type="button"
                onClick={() => openEdit(proposal)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent"
              >
                <Pencil className="size-3.5" aria-hidden />
                Modifier
              </button>
            </div>
          </article>
        ))}
        {proposals.length === 0 && (
          <p className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
            Vous n&apos;avez encore proposé aucun sujet. Utilisez « Nouvelle
            proposition » pour en créer un.
          </p>
        )}
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RotateCcw, Search } from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import {
  EMPTY_CATALOG_FILTERS,
  type SubjectCatalogFilters,
} from "~/subjects/subject.constants";
import { listPublishedSubjectsFn } from "~/subjects/subjects.functions";
import {
  emptyCatalogFilters,
  filterCatalog,
  hasActiveFilters,
} from "~/subjects/subjects.logic";

export const Route = createFileRoute("/dashboard/catalogue")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(location.href, "subjects:readCatalog");
    const catalog = await listPublishedSubjectsFn();
    return { user, catalog };
  },
  head: () => ({ meta: [{ title: "Catalogue des sujets de PFE — Gestion des PFE" }] }),
  component: CataloguePage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function CataloguePage() {
  const { catalog } = Route.useLoaderData();
  const [filters, setFilters] = useState<SubjectCatalogFilters>(() =>
    emptyCatalogFilters(),
  );

  const subjects = useMemo(
    () => filterCatalog(catalog.subjects, filters),
    [catalog.subjects, filters],
  );
  const active = hasActiveFilters(filters);

  function resetFilters() {
    setFilters({ ...EMPTY_CATALOG_FILTERS });
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Catalogue des sujets de PFE
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Découvrez les sujets approuvés et publiés, puis affinez votre recherche
        par mots-clés, domaine, spécialisation ou encadrant. (
        {catalog.subjects.length} sujet{catalog.subjects.length > 1 ? "s" : ""}{" "}
        publié{catalog.subjects.length > 1 ? "s" : ""})
      </p>

      <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={filters.q}
              onChange={(e) =>
                setFilters({ ...filters, q: e.target.value })
              }
              placeholder="Rechercher par titre ou mots-clés…"
              aria-label="Rechercher un sujet par titre ou mots-clés"
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={filters.domain}
            onChange={(e) =>
              setFilters({ ...filters, domain: e.target.value })
            }
            aria-label="Filtrer par domaine"
            className={inputClass}
          >
            <option value="">Tous les domaines</option>
            {catalog.domains.map((domain) => (
              <option key={domain} value={domain}>
                {domain}
              </option>
            ))}
          </select>
          <select
            value={filters.specialization}
            onChange={(e) =>
              setFilters({ ...filters, specialization: e.target.value })
            }
            aria-label="Filtrer par spécialisation"
            className={inputClass}
          >
            <option value="">Toutes les spécialisations</option>
            {catalog.specializations.map((specialization) => (
              <option key={specialization} value={specialization}>
                {specialization}
              </option>
            ))}
          </select>
          <select
            value={filters.supervisor}
            onChange={(e) =>
              setFilters({ ...filters, supervisor: e.target.value })
            }
            aria-label="Filtrer par encadrant"
            className={inputClass}
          >
            <option value="">Tous les encadrants</option>
            {catalog.supervisors.map((supervisor) => (
              <option key={supervisor} value={supervisor}>
                {supervisor}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 lg:col-span-1">
            <button
              type="button"
              onClick={resetFilters}
              disabled={!active}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
            >
              <RotateCcw className="size-4" aria-hidden />
              Réinitialiser
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {subjects.length} résultat{subjects.length > 1 ? "s" : ""}
          {active ? " correspondant à vos critères" : ""}.
        </p>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {subjects.map((subject) => (
          <article
            key={subject.id}
            className="rounded-xl border border-border bg-card p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-lg font-semibold text-foreground">
                {subject.title}
              </h2>
              <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {subject.availablePlaces} place
                {subject.availablePlaces > 1 ? "s" : ""} disponible
                {subject.availablePlaces > 1 ? "s" : ""}
              </span>
            </div>

            <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
              {subject.description}
            </p>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Domaine</dt>
                <dd className="font-medium text-foreground">{subject.domain}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Spécialisation</dt>
                <dd className="font-medium text-foreground">
                  {subject.specialization}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Encadrant</dt>
                <dd className="font-medium text-foreground">
                  {subject.supervisorName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Publié le</dt>
                <dd className="font-medium text-foreground">
                  {subject.publishedAt
                    ? new Date(subject.publishedAt).toLocaleDateString("fr-FR")
                    : new Date(subject.createdAt).toLocaleDateString("fr-FR")}
                </dd>
              </div>
            </dl>

            <div className="mt-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              <span className="text-muted-foreground">
                Informations d&apos;encadrement :{" "}
              </span>
              {subject.supervisionInfo}
            </div>

            {subject.keywords.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {subject.keywords.map((keyword) => (
                  <span
                    key={keyword}
                    className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
                  >
                    {keyword}
                  </span>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      {catalog.subjects.length === 0 && (
        <p className="mt-6 rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          Aucun sujet n&apos;est publié pour le moment. Revenez plus tard.
        </p>
      )}
      {catalog.subjects.length > 0 && subjects.length === 0 && (
        <p className="mt-6 rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          Aucun sujet ne correspond à vos critères. Essayez de modifier votre
          recherche ou réinitialisez les filtres.
        </p>
      )}
    </div>
  );
}

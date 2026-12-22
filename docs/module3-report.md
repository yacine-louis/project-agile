# Module 3 — Équipes et affectations — Rapport d'implémentation

Projet : **UniPFE** — TanStack Start (SSR) + React 19 + TypeScript strict +
Drizzle ORM (SQLite / better-sqlite3) + Valibot + Tailwind CSS 4.

Ce rapport documente l'implémentation complète du **Module 3** (constitution
des équipes, candidatures, affectations) intégré aux Modules 1 (utilisateurs,
RBAC, authentification) et 2 (propositions et catalogue de sujets) **sans
modifier leur logique métier**.

---

## 1. Fonctionnalités implémentées

### A. Constitution des équipes (US7 / US8)

* Création d'une équipe (binôme) par un étudiant, qui en devient le chef
  (`role = leader`).
* Invitation d'un autre étudiant actif, sans équipe, par un membre de l'équipe.
* Acceptation / refus d'une invitation par l'invité, annulation par l'équipe.
* Affichage des membres (nom, email, matricule, filière, niveau, rôle) et du
  statut de chaque invitation (`En attente`, `Acceptée`, `Refusée`, `Annulée`).
* Interdictions garanties côté serveur **et** côté base de données :
  * un étudiant ne peut appartenir qu'à **une seule** équipe
    (`team_members.user_id` UNIQUE) ;
  * une équipe ne dépasse pas 2 membres (`TEAM_MAX_MEMBERS`) ;
  * pas de doublon d'invitation en attente (index unique partiel) ;
  * pas d'auto-invitation, pas d'invitation d'un non-étudiant, d'un compte
    désactivé, d'un étudiant déjà membre ou déjà en équipe ;
  * une seule des invitations en attente peut aboutir (le binôme se complète,
    les autres invitations en attente de l'invité sont automatiquement
    annulées).
* **Renommage de l'équipe** par son chef (`renameTeamFn` → `renameTeam`) :
  nom normalisé (espaces supprimés/réduits) et validé (2 à 80 caractères) ;
  un membre non-chef ou un étudiant extérieur reçoit un 403.
* **Suppression définitive de l'équipe** par son chef (`deleteTeamFn` →
  `deleteTeam`), précédée dans l'interface d'une confirmation explicite
  (« Confirmez-vous la suppression définitive de l'équipe « … » ? »).
  Les membres, invitations et candidatures de l'équipe sont supprimés dans
  la même transaction. La suppression est **refusée** si l'équipe est déjà
  affectée à un sujet (`checkTeamDeletion`), afin de ne jamais libérer
  silencieusement une place ou casser une affectation gérée par le
  responsable PFE.
* Autorisations : `teams:create` (créer / consulter / renommer / supprimer son équipe) et
  `teams:invite` (inviter, répondre, annuler), vérifiées dans la fonction
  serveur **et** dans le service (appartenance à l'équipe).

### B. Candidatures (US9 / US10)

* Le catalogue affiché est **celui du Module 2** : la page réutilise
  `listPublishedSubjectsFn` (permission `subjects:readCatalog`). Aucun système
  de sujets parallèle n'a été créé.
* Une équipe complète (binôme) dépose une candidature sur un sujet publié,
  avec un message facultatif (500 caractères max).
* Suivi des candidatures : `En attente`, `Acceptée`, `Rejetée`, avec auteur,
  date et commentaire de décision, filtres par statut et compteurs.
* Affichage de l'affectation de l'équipe (sujet, encadrant, statut).
* Règles vérifiées côté serveur (`checkApplicationEligibility`) :
  * équipe inexistante ou incomplète → refus ;
  * équipe déjà affectée à un sujet → candidatures closes ;
  * sujet inexistant, non publié, non accepté ou sans place disponible → refus ;
  * candidature en double sur le même sujet → refus (index unique
    `applications_team_subject_unique` en dernier rempart).
* Autorisations : `applications:create`, `applications:readOwn`.

### C. Affectations (US11 / US12)

* Le responsable PFE consulte **toutes** les candidatures avec les informations
  de l'équipe (nom, membres) et du sujet (titre, domaine, spécialisation,
  places restantes, encadrant proposé).
* Un enseignant / encadrant ne voit que les candidatures aux sujets qu'il a
  proposés (`applications:reviewOwnSubject`).
* Acceptation d'une candidature : dans **une seule transaction**, création de
  l'affectation (`awaiting_supervisor`), décrément de
  `subjects.available_places`, rejet automatique des autres candidatures en
  attente de la même équipe, mise à jour de la candidature (statut, décideur,
  date, commentaire).
* Rejet d'une candidature : statut `rejected`, le sujet reste disponible.
* Affectation d'un encadrant parmi les comptes actifs `teacher` / `supervisor`,
  retrait de l'encadrant (retour à `awaiting_supervisor`).
* Affichage du statut d'affectation (`Encadrant à affecter` /
  `Affectation complète`) avec équipe, membres, sujet, encadrant et dates.
* Conflits détectés et expliqués en français :
  * équipe déjà affectée à un autre sujet ;
  * sujet dépublié ou sans place disponible ;
  * candidature déjà traitée ;
  * affectation ayant déjà un encadrant (retrait explicite requis) ;
  * compte encadrant désactivé ou de rôle non éligible ;
  * retrait d'un encadrant inexistant.
* Autorisations : `assignments:manage` pour le responsable,
  `applications:reviewOwnSubject` pour les enseignants/encadrants.

---

## 2. Nouveaux fichiers

### Backend — Équipes (`src/teams/`)

| Fichier | Rôle |
| --- | --- |
| `team.constants.ts` | Constantes et DTOs client-safe (`TEAM_MAX_MEMBERS`, rôles, statuts, `TeamDTO`, `TeamInvitationDTO`, `TeamOverview`, `StudentCandidateDTO`, résultats de mutation). |
| `teams.logic.ts` | Règles métier pures : `normalizeTeamName`, `isTeamComplete`, `teamHasRoom`, `checkInvitationEligibility`, `checkInvitationResponse`, `checkTeamEligibleForApplication`. |
| `teams.schemas.ts` | Schémas Valibot stricts : `createTeamSchema`, `inviteStudentSchema`, `respondInvitationSchema`, `cancelInvitationSchema`. |
| `teams.service.server.ts` | Services : `createTeam`, `getTeamOverview`, `inviteStudent`, `respondToInvitation`, `cancelInvitation`, `listStudentCandidates` (transactions synchrones better-sqlite3). |
| `teams.functions.ts` | Server functions : `createTeamFn`, `getTeamOverviewFn`, `inviteStudentFn`, `respondInvitationFn`, `cancelInvitationFn`, `listStudentCandidatesFn`. |
| `teams.logic.test.ts` | 15 tests de règles pures. |
| `teams.service.test.ts` | 19 tests de service sur base SQLite en mémoire. |

### Backend — Candidatures (`src/applications/`)

| Fichier | Rôle |
| --- | --- |
| `application.constants.ts` | Statuts, libellés, limites, `ApplicationDTO`, `ApplicationMutationResult`. |
| `applications.logic.ts` | `normalizeApplicationMessage`, `checkApplicationEligibility`, `checkApplicationReview` (messages de conflit). |
| `applications.schemas.ts` | `applyToSubjectSchema`, `reviewApplicationSchema`. |
| `applications.service.server.ts` | `submitApplication`, `listOwnApplications`, `listApplicationsForReview`, `reviewApplication`. |
| `applications.functions.ts` | `submitApplicationFn`, `listOwnApplicationsFn`, `listApplicationsForReviewFn`, `reviewApplicationFn`. |
| `applications.service.test.ts` | 18 tests de service. |

### Backend — Affectations (`src/assignments/`)

| Fichier | Rôle |
| --- | --- |
| `assignment.constants.ts` | Statuts, rôles éligibles, `AssignmentDTO`, `SupervisorCandidateDTO`, `AssignmentMutationResult`. |
| `assignments.logic.ts` | `deriveAssignmentStatus`, `isSupervisorRole`, `checkSupervisorAssignment`, `checkSupervisorRemoval`. |
| `assignments.schemas.ts` | `assignSupervisorSchema`, `removeSupervisorSchema`. |
| `assignments.service.server.ts` | `listAssignments`, `getOwnAssignment`, `listSupervisorCandidates`, `assignSupervisor`, `removeSupervisor`. |
| `assignments.functions.ts` | `listAssignmentsFn`, `listSupervisorCandidatesFn`, `assignSupervisorFn`, `removeSupervisorFn`, `getOwnAssignmentFn`. |
| `assignments.service.test.ts` | 13 tests de service. |

### Base de données

| Fichier | Rôle |
| --- | --- |
| `drizzle/migrations/20261222124544_useful_whistler/migration.sql` | Migration additive : 5 tables + index (voir §4). |
| `drizzle/migrations/20261222124544_useful_whistler/snapshot.json` | Snapshot Drizzle associé. |

### Frontend

| Fichier | Rôle |
| --- | --- |
| `src/components/ApplicationStatusBadge.tsx` | Badges `ApplicationStatusBadge` et `InvitationStatusBadge`. |
| `src/components/AssignmentStatusBadge.tsx` | Badge `AssignmentStatusBadge`. |
| `src/routes/dashboard/my-team.tsx` | Page étudiant « Mon équipe » : création d'équipe, membres, invitations reçues (accepter/refuser), sélecteur d'invitation, invitations envoyées (annuler), historique. |
| `src/routes/dashboard/applications.tsx` | Page étudiant « Mes candidatures » : affectation de l'équipe, suivi filtrable des candidatures, catalogue Module 2 avec formulaire de candidature, états d'éligibilité (pas d'équipe / binôme incomplet / équipe déjà affectée). |
| `src/routes/dashboard/assignments.tsx` | Page responsable « Candidatures et affectations » : onglets À traiter / Traitées / Affectations, acceptation-refus avec commentaire, affectation et retrait d'encadrant, retours de conflit. |
| `src/routes/dashboard/application-reviews.tsx` | Page enseignant/encadrant « Candidatures à mes sujets » (sujets propres uniquement). |

### Documentation

| Fichier | Rôle |
| --- | --- |
| `docs/module3-report.md` | Le présent rapport. |

---

## 3. Fichiers existants modifiés (changements minimaux et rétro-compatibles)

| Fichier | Nature du changement | Justification |
| --- | --- | --- |
| `src/db/schema.ts` | **Ajout** de 5 tables (`teams`, `team_members`, `team_invitations`, `applications`, `assignments`), de leurs index et de leurs relations dans `defineRelations`. | Seul moyen d'ajouter les entités du Module 3. Aucune table, colonne, contrainte ou relation existante n'a été modifiée ou supprimée. |
| `src/components/AppHeader.tsx` | **Ajout** de 4 liens de navigation conditionnés par `hasPermission` : « Mon équipe », « Mes candidatures », « Candidatures à mes sujets », « Candidatures et affectations ». | Intégration dans la navigation existante. Les liens existants et leur ordre sont inchangés ; chaque nouveau lien est invisible pour les rôles non concernés. |
| `src/routes/dashboard/student.tsx` | **Ajout** de 2 cartes-liens (« Mon équipe », « Mes candidatures »). | Point d'entrée depuis le tableau de bord étudiant. Le contenu existant est conservé. |
| `src/routes/dashboard/responsable.tsx` | **Ajout** d'1 carte-lien (« Candidatures et affectations »). | Point d'entrée pour le responsable PFE. |
| `src/routes/dashboard/teacher.tsx`, `src/routes/dashboard/supervisor.tsx` | **Ajout** d'1 carte-lien (« Candidatures à mes sujets ») et de l'icône correspondante. | Point d'entrée pour les enseignants/encadrants. |
| `src/routeTree.gen.ts` | **Régénéré automatiquement** par le plugin TanStack Router lors du build (4 nouvelles routes). | Fichier généré : aucune édition manuelle. |
| `scripts/seed.ts` | **Ajout** d'un second compte étudiant (`student2@univ.edu`). | Un binôme exige deux étudiants ; sans ce compte, le Module 3 n'est pas testable avec le seed de développement. Changement purement additif. |
| `docs/features.md`, `docs/data-model.md`, `docs/api-model.md` | **Ajout** de sections « Module 3 » en fin de fichier. | Documentation. Les sections existantes (Modules 1 et 2) sont intactes. |

**Aucun fichier des Modules 1 et 2 relatif à la logique métier n'a été
modifié** : `src/auth/*` (permissions, rôles, autorisation, session),
`src/subjects/*` (service, fonctions, schémas, logique), `src/users/*`,
`src/profile/*` et les pages `catalogue.tsx`, `my-subjects.tsx`,
`subject-proposals.tsx`, `users.tsx`, `access-control.tsx` sont inchangés.

En particulier, `src/auth/permissions.ts` **n'a pas été touché** : les
permissions du Module 3 y étaient déjà définies par le Module 1.

---

## 4. Base de données — changements et migration

> **Mise à jour (renommage / suppression d'équipe)** : ces deux fonctions
> n'ajoutent **aucune table, colonne, index ni migration**. Elles réutilisent
> la colonne `teams.name` (déjà présente) et les clés étrangères
> `ON DELETE CASCADE` déjà déclarées sur `team_members`, `team_invitations`,
> `applications` et `assignments`. Aucun fichier de `drizzle/migrations/`
> n'a été modifié : aucun conflit de migration possible, y compris sur une
> base déjà migrée.

Migration générée par `pnpm db:generate` (Drizzle Kit) :
`drizzle/migrations/20261222124544_useful_whistler/migration.sql`.

Elle ne contient **que** des `CREATE TABLE` et `CREATE INDEX` : aucune
instruction `DROP`, `ALTER` ou `UPDATE` sur les tables existantes.

### `teams`
`id` PK, `name`, `created_by` → `users.id`, `created_at`, `updated_at`.

### `team_members`
`id` PK, `team_id` → `teams.id` (CASCADE), `user_id` → `users.id` (CASCADE),
`role` (`leader` | `member`), `joined_at`.
Index : `team_members_team_user_unique (team_id, user_id)` **UNIQUE** et
`user_id` **UNIQUE** → un étudiant appartient à une seule équipe.

### `team_invitations`
`id` PK, `team_id`, `inviter_id`, `invitee_id`, `status`
(`pending` | `accepted` | `rejected` | `cancelled`), `created_at`,
`responded_at`.
Index partiel : `team_invitations_pending_unique (team_id, invitee_id)
WHERE status = 'pending'` → pas de double invitation en attente.

### `applications`
`id` PK, `team_id`, `subject_id`, `submitted_by`, `status`
(`pending` | `accepted` | `rejected`), `message`, `decision_by`,
`decision_at`, `decision_comment`, `created_at`, `updated_at`.
Index : `applications_team_subject_unique (team_id, subject_id)` **UNIQUE**
→ une seule candidature par équipe et par sujet.

### `assignments`
`id` PK, `team_id` **UNIQUE**, `subject_id`, `application_id` **UNIQUE**,
`supervisor_id` (nullable), `status` (`awaiting_supervisor` | `active`),
`assigned_by`, `assigned_at`, `supervisor_assigned_at`, `created_at`,
`updated_at`.
Index : `assignments_subject_idx (subject_id)`.
`subject_id` n'est **volontairement pas unique** : un sujet offrant plusieurs
places (`available_places > 1`) peut accueillir plusieurs équipes. Chaque
acceptation consomme une place, donc un sujet entièrement alloué disparaît
naturellement du catalogue du Module 2.

### Intégrité et concurrence
* Toutes les opérations composées (création d'équipe, réponse à une
  invitation, dépôt de candidature, acceptation d'une candidature) s'exécutent
  dans une **transaction synchrone** `db.transaction(...)` : les vérifications
  et les écritures sont atomiques.
* Les index uniques constituent le dernier rempart contre les requêtes
  simultanées conflictuelles (double candidature, double appartenance, double
  affectation, double invitation).
* Les données existantes (`users`, `sessions`, `subjects`) ne sont ni
  modifiées ni supprimées ; les clés étrangères pointent vers elles avec
  `ON DELETE CASCADE` (ou `SET NULL` pour `decision_by` / `supervisor_id`).

---

## 5. Nouveaux endpoints (server functions)

Convention identique au Module 2 : `createServerFn` + validation Valibot +
résolution de l'utilisateur de session + contrôle RBAC dans la fonction
**et** dans le service.

### Équipes — `src/teams/teams.functions.ts`

| Fonction | HTTP | Permission | Entrée | Sortie |
| --- | --- | --- | --- | --- |
| `createTeamFn` | POST | `teams:create` | `createTeamSchema` | `TeamMutationResult` |
| `renameTeamFn` | POST | `teams:create` (chef d'équipe uniquement) | `renameTeamSchema` | `TeamMutationResult` |
| `deleteTeamFn` | POST | `teams:create` (chef d'équipe uniquement) | `deleteTeamSchema` | `TeamDeletionResult` |
| `getTeamOverviewFn` | GET | `teams:create` | — | `TeamOverview` |
| `listStudentCandidatesFn` | GET | `teams:invite` | — | `StudentCandidateDTO[]` |
| `inviteStudentFn` | POST | `teams:invite` | `inviteStudentSchema` | `InvitationMutationResult` |
| `respondInvitationFn` | POST | `teams:invite` | `respondInvitationSchema` | `InvitationMutationResult` |
| `cancelInvitationFn` | POST | `teams:invite` | `cancelInvitationSchema` | `InvitationMutationResult` |

### Candidatures — `src/applications/applications.functions.ts`

| Fonction | HTTP | Permission | Entrée | Sortie |
| --- | --- | --- | --- | --- |
| `submitApplicationFn` | POST | `applications:create` | `applyToSubjectSchema` | `ApplicationMutationResult` |
| `listOwnApplicationsFn` | GET | `applications:readOwn` | — | `ApplicationDTO[]` |
| `listApplicationsForReviewFn` | GET | `assignments:manage` **ou** `applications:reviewOwnSubject` | — | `ApplicationDTO[]` |
| `reviewApplicationFn` | POST | `assignments:manage` **ou** `applications:reviewOwnSubject` | `reviewApplicationSchema` | `ApplicationMutationResult` |

### Affectations — `src/assignments/assignments.functions.ts`

| Fonction | HTTP | Permission | Entrée | Sortie |
| --- | --- | --- | --- | --- |
| `listAssignmentsFn` | GET | `assignments:manage` | — | `AssignmentDTO[]` |
| `listSupervisorCandidatesFn` | GET | `assignments:manage` | — | `SupervisorCandidateDTO[]` |
| `assignSupervisorFn` | POST | `assignments:manage` | `assignSupervisorSchema` | `AssignmentMutationResult` |
| `removeSupervisorFn` | POST | `assignments:manage` | `removeSupervisorSchema` | `AssignmentMutationResult` |
| `getOwnAssignmentFn` | GET | `applications:readOwn` | — | `AssignmentDTO \| null` |

### Point d'attention : deux permissions pour l'examen des candidatures

Le responsable PFE possède `assignments:manage` mais **pas**
`applications:reviewOwnSubject` ; les enseignants/encadrants possèdent
l'inverse. Aucune permission unique ne couvre les deux rôles. Plutôt que de
modifier la matrice de `src/auth/permissions.ts` (interdit par la consigne de
préservation du Module 1), les endpoints d'examen acceptent **l'une ou
l'autre** de ces deux permissions (`requireReviewer()`), puis le service
restreint les enseignants/encadrants aux sujets qu'ils ont proposés. Le
contrôle n'est donc jamais affaibli.

### Sémantique d'erreur
* Conflit métier → `{ ok: false, error: "…" }` avec message français explicite
  (ex. « Conflit : cette équipe est déjà affectée à un autre sujet… »).
* Non authentifié → `UnauthorizedError` (401) ; non autorisé →
  `ForbiddenError` (403), gérés par le système d'autorisation existant.
* Entrée invalide → rejet par le validateur Valibot avant le handler
  (`v.strictObject` : les champs gérés par le serveur comme `status`,
  `decisionBy`, `submittedBy` sont refusés s'ils sont envoyés par le client).

---

## 6. Approche d'intégration

1. **Réutilisation stricte de l'existant** : le Module 3 consomme les rôles,
   permissions, gardes de route (`requireUser`, `requirePermissionRoute`),
   gestion de session, composants de style et le catalogue de sujets du
   Module 2. Aucune duplication de la logique de sujets ou d'authentification.
2. **Respect de l'architecture en couches** : `*.constants.ts` (client-safe) →
   `*.logic.ts` (règles pures, partagées client/serveur) → `*.schemas.ts`
   (Valibot) → `*.service.server.ts` (accès DB + transactions) →
   `*.functions.ts` (server functions + RBAC). Les imports serveur sont
   dynamiques dans les handlers, comme dans le Module 2.
3. **Frontend aligné sur l'identité visuelle existante** : mêmes tokens
   sémantiques Tailwind (`bg-card`, `text-foreground`, `bg-primary`,
   `border-border`, `bg-muted`, `bg-destructive/10`), mêmes classes de champs
   (`inputClass` / `textareaClass`), badges arrondis comme
   `SubjectStatusBadge`, états `role="alert"` / `role="status"`,
   indicateurs `Loader2`, états vides explicites, mise en page responsive.
4. **Navigation additive** : les liens sont filtrés par `hasPermission`, donc
   chaque rôle ne voit que ce qui le concerne ; aucun lien existant n'a été
   déplacé ou supprimé.
5. **Aucune donnée factice** : toutes les pages consomment les server
   functions réelles ; les états (chargement, succès, erreur, vide) sont gérés
   à partir des réponses du serveur.
6. **Conflits de fusion** : les nouveaux fichiers sont isolés dans
   `src/teams/`, `src/applications/`, `src/assignments/` et dans des fichiers
   de route nouveaux. Les modifications de fichiers existants sont purement
   additives (ajouts de lignes) et localisées (`schema.ts` en fin de fichier,
   `AppHeader.tsx`, pages de tableau de bord, fin des fichiers de doc). Aucun
   fichier partagé n'a été réordonné ou reformaté.

---

## 7. Tests effectués et résultats réels

### 7.1 Tests automatisés (Vitest)

Commande : `pnpm test` — résultat :

```
Test Files  14 passed (14)
     Tests  165 passed (165)
```

Dont **72 nouveaux tests** pour le Module 3 :

| Suite | Tests | Contenu |
| --- | --- | --- |
| `src/teams/teams.logic.test.ts` | 15 | Normalisation du nom, complétude du binôme, éligibilité d'invitation (auto-invitation, non-étudiant, compte inactif, déjà en équipe, déjà membre, équipe pleine, doublon en attente), réponse à une invitation, éligibilité d'une équipe à candidater. |
| `src/teams/teams.service.test.ts` | 26 | Création d'équipe (chef + premier membre), refus d'une 2ᵉ équipe, refus des non-étudiants/non authentifiés, invitation (succès, doublon, auto-invitation, non-étudiant, inactif, non-membre, étudiant déjà en équipe), acceptation (binôme complété) et refus, réponse par un tiers, double réponse, annulation des autres invitations en attente, refus d'un 3ᵉ membre (une seule des deux invitations aboutit), annulation d'invitation (succès et refus hors équipe), liste des candidats (exclut soi-même, non-étudiants, comptes inactifs), vue d'ensemble vide puis complète ; **renommage** (chef, normalisation, refus d'un membre/étranger, équipe inexistante, renommage possible même si l'équipe est affectée) et **suppression** (chef, cascade membres/invitations/candidatures, étudiants libérés, refus d'un membre/étranger, refus si l'équipe est affectée à un sujet). |
| `src/applications/applications.service.test.ts` | 18 | Candidature d'un binôme complet, refus sans équipe, équipe incomplète, doublon, sujet non publié/rejeté, sujet inexistant, non-étudiants ; suivi des candidatures propres ; visibilité manager vs enseignant ; acceptation → affectation créée + place décrémentée ; rejet → sujet toujours disponible ; refus de retraiter une candidature ; acceptation par l'enseignant propriétaire du sujet ; refus pour le sujet d'un autre enseignant ; refus pour un étudiant ; conflit « plus de place » ; rejet automatique des autres candidatures de l'équipe ; refus d'une 2ᵉ acceptation pour une équipe déjà affectée. |
| `src/assignments/assignments.service.test.ts` | 13 | Liste des affectations (équipe, membres, sujet, statut), refus des non-managers, affectation propre de l'étudiant, candidats encadrants (comptes actifs `teacher`/`supervisor` uniquement), affectation d'un encadrant → statut `active`, conflit si un encadrant est déjà affecté, refus d'un rôle non éligible et d'un compte inactif, affectation/encadrant inexistants, refus des non-managers, retrait de l'encadrant → `awaiting_supervisor`, refus si aucun encadrant. |

Les tests des Modules 1 et 2 (93 tests : permissions, rôles, autorisation,
schémas et service des sujets, profil, comptes utilisateurs, mots de passe)
restent **tous verts**, ce qui confirme l'absence de régression.

### 7.2 Build et vérification de types

Commande : `pnpm build` (= `vite build && tsc --noEmit`) — résultat :
build réussi (`✓ built in …`), **0 erreur TypeScript**, `src/routeTree.gen.ts`
régénéré avec les 4 nouvelles routes
(`/dashboard/my-team`, `/dashboard/applications`,
`/dashboard/assignments`, `/dashboard/application-reviews`).

### 7.3 Test manuel de bout en bout (navigateur réel)

Base neuve (`rm dev.db && pnpm db:migrate && pnpm script scripts/seed.ts`),
serveur `pnpm dev --port 3100`, parcours complet effectué dans Chromium :

1. **Connexion étudiant 1** (`student@univ.edu`) → `/dashboard/student` :
   les liens « Mon équipe » et « Mes candidatures » apparaissent.
2. `/dashboard/my-team` : création de l'équipe « Binôme Alpha » → message de
   succès, membre unique avec badge « Chef d'équipe », état « 1/2 membre »,
   « En attente d'un 2e membre ».
3. Sélecteur d'invitation : seul `Bob Étudiant` est proposé (Alice exclue) →
   invitation envoyée, statut « En attente », bouton « Annuler » disponible,
   message « Aucun étudiant disponible à inviter pour le moment ».
4. **Connexion étudiant 2** (`student2@univ.edu`) : l'invitation reçue
   s'affiche → « Accepter » → message « Vous avez rejoint l'équipe
   "Binôme Alpha" », équipe « 2/2 membres · Équipe complète », invitation
   passée à « Acceptée », formulaire d'invitation remplacé par « Votre équipe
   est complète (2 membres) ».
5. **Connexion enseignant** (`teacher@univ.edu`) : `/dashboard/my-subjects` →
   création d'une proposition « Plateforme de gestion des stages » (2 places) →
   statut « En attente » (Module 2 intact).
6. **Connexion responsable** (`responsable@univ.edu`) :
   `/dashboard/subject-proposals` → « Accepter » puis « Publier au catalogue »
   → « Sujet publié dans le catalogue des étudiants » (Module 2 intact).
7. **Retour étudiant 1** : `/dashboard/applications` affiche « Équipe : Binôme
   Alpha — binôme complet, vous pouvez candidater à un sujet », le catalogue
   avec 1 sujet, le formulaire de candidature (message) → envoi → message de
   succès, candidature « En attente » dans le suivi, compteurs « Toutes (1) /
   En attente (1) », et le sujet passe à « Déjà candidaté » (doublon empêché
   dans l'UI).
8. **Responsable** : `/dashboard/assignments` → onglet « À traiter (1) » avec
   sujet, places, équipe, membres, auteur, date et message → « Accepter et
   affecter le sujet » → message de succès, bascule sur l'onglet
   « Affectations (1) » : affectation « Encadrant à affecter », sélecteur
   listant `Karim Enseignant` et `Sara Encadrante` → « Affecter l'encadrant »
   → statut « Affectation complète », encadrant affiché avec son email, bouton
   « Retirer l'encadrant ».
9. **Étudiant 1** : `/dashboard/applications` affiche « Mon affectation —
   Affectation complète », sujet, équipe, encadrant ; la candidature est
   « Acceptée » ; le catalogue indique « 1 place disponible » (décrément de 2
   à 1) et « Votre équipe a déjà un sujet affecté : les candidatures sont
   closes ».
10. **Contrôle d'autorisation** : l'étudiant qui ouvre
    `/dashboard/assignments` est redirigé vers `/dashboard/student` (garde
    `requirePermissionRoute`), aucune donnée n'est exposée.
11. **Enseignant** : `/dashboard/application-reviews` affiche la candidature
    traitée de son propre sujet (« Traitées (1) ») et rien d'autre — le
    filtrage par propriétaire du sujet fonctionne.

12. **Renommage et suppression** (ajout demandé après la première livraison) :
    sur `/dashboard/my-team`, le chef d'équipe voit le formulaire
    « Modifier le nom de l'équipe » → passage de « Binôme Alpha » à
    « Binôme Beta » → message « Le nom de l'équipe a été modifié : « Binôme
    Beta » » et nom mis à jour partout. Le bouton « Supprimer l'équipe »
    ouvre une confirmation inline (« Confirmez-vous la suppression définitive
    de l'équipe « Binôme Beta » ? » + « Oui, supprimer définitivement » /
    « Annuler ») ; après confirmation : message « Votre équipe a été supprimée
    définitivement. Vous pouvez créer une nouvelle équipe. », retour au
    formulaire de création, et après rechargement de la page l'équipe a bien
    disparu (`teams` = 0 ligne, `team_members` = 0 ligne en base). Un membre
    non-chef ne voit ni le formulaire de renommage ni la zone de suppression
    (message « Seul le chef d'équipe (…) peut renommer ou supprimer
    l'équipe. ») et le service renvoie un 403 s'il tente l'appel.

Aucune erreur console ou serveur n'a été observée pendant ce parcours.

---

## 8. Limites connues

* **Pas de retrait d'un membre** : non demandé ; le binôme reste figé une
  fois complet (hors annulation d'invitation en attente). En revanche le chef
  d'équipe peut **renommer** l'équipe et la **supprimer définitivement**
  (avec confirmation côté interface). La suppression est refusée lorsque
  l'équipe est déjà affectée à un sujet : seul le responsable PFE gère ce
  cas.
* **Pas de réaffectation d'un sujet** : une affectation créée ne peut pas être
  supprimée depuis l'interface ; seule la gestion de l'encadrant (affecter /
  retirer) est exposée, conformément aux exigences. Un rejet de candidature
  reste possible tant que celle-ci est en attente.
* **Un seul encadrant par affectation** : le modèle prévoit un
  `supervisor_id` unique par affectation ; le co-encadrement n'est pas géré.
* **Les enseignants/encadrants qui acceptent une candidature** créent une
  affectation sans pouvoir affecter eux-mêmes l'encadrant (réservé au
  responsable, `assignments:manage`).
* **`git status` affiche des fichiers « M » sans différence de contenu** :
  artefact de cache de statistiques Git dans l'environnement (les fichiers
  concernés sont **byte-identiques** à `HEAD`, vérifié par
  `git cat-file blob HEAD:<fichier> | diff - <fichier>`). `git diff --stat`
  ne montre que les 8 fichiers réellement modifiés. Aucun impact sur les
  fusions.
* **Pas de notifications** (email ou in-app) lors des invitations ou des
  décisions : le suivi se fait dans les pages dédiées.

---

## 9. Instructions d'exécution

```bash
# 1. Se placer dans le projet
cd project/project-agile

# 2. Dépendances (si nécessaire)
corepack enable
pnpm install

# 3. Base de données : appliquer les migrations (dont celle du Module 3)
#    .env doit contenir : DATABASE_URL=./dev.db
pnpm db:migrate

# 4. (Optionnel) Jeu de données de développement
#    Comptes créés (mot de passe : password123) :
#    student@univ.edu, student2@univ.edu, teacher@univ.edu,
#    supervisor@univ.edu, responsable@univ.edu
pnpm script scripts/seed.ts

# 5. Lancer le serveur de développement
pnpm dev            # http://localhost:3000

# 6. Vérifications
pnpm test           # 158 tests (dont 65 pour le Module 3)
pnpm build          # vite build + tsc --noEmit

# 7. Production
pnpm build && pnpm start
```

### Parcours de démonstration conseillé

1. `student@univ.edu` → **Mon équipe** → créer une équipe → inviter
   `student2@univ.edu`.
2. `student2@univ.edu` → **Mon équipe** → accepter l'invitation.
3. `teacher@univ.edu` → **Mes propositions** → créer un sujet.
4. `responsable@univ.edu` → **Validation des sujets** → accepter puis publier.
5. `student@univ.edu` → **Mes candidatures** → candidater au sujet publié.
6. `responsable@univ.edu` → **Candidatures et affectations** → accepter la
   candidature, puis affecter un encadrant (`teacher` ou `supervisor`).
7. `student@univ.edu` → **Mes candidatures** → consulter l'affectation et
   l'encadrant.

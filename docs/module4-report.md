# Module 4 — Suivi et encadrement des PFE — Rapport d'implémentation

Projet : **UniPFE** — TanStack Start (SSR) + React 19 + TypeScript strict +
Drizzle ORM (SQLite / better-sqlite3) + Valibot + Tailwind CSS 4.

Ce rapport documente l'implémentation complète et vérifiée du **Module 4**
(suivi de l'avancement, gestion documentaire versionnée, rendez-vous,
commentaires et validation des livrables), intégré aux Modules 1, 2 et 3 **sans
modifier leur logique métier ni ajouter de nouvelle dépendance**.

Un **projet de PFE** correspond directement à une ligne de la table
`assignments` créée par le Module 3 (`projectId === assignments.id`).

---

## 1. Fonctionnalités implémentées

### A. Suivi de l'avancement (jalons et échéances)

* Liste des PFE accessibles selon le rôle (`/dashboard/projects`) :
  * étudiant (`projects:readOwn`) : uniquement le PFE de son équipe ;
  * encadrant (`projects:readSupervised`) : uniquement les PFE qui lui sont
    affectés ;
  * responsable PFE (`projects:readAll`) : tous les PFE.
* Calcul automatique de la progression (`computeProgress` dans
  `src/projects/projects.logic.ts`) : pourcentage de jalons `completed`, nombre
  de jalons en retard, prochaine échéance et état dérivé (`Non démarré`,
  `En cours`, `Terminé`, `Échéance dépassée`).
* Gestion des jalons par l'encadrant affecté ou le responsable PFE
  (`milestones:manageSupervised`) : création (titre, description optionnelle,
  échéance `YYYY-MM-DD`, max 30 jalons par projet), modification (titre,
  description, échéance) et suppression (les livrables liés conservent leur
  historique avec `milestone_id = NULL`).
* Mise à jour du statut d'avancement (`not_started` / `in_progress` /
  `completed`) par l'équipe étudiante (`progress:updateOwn`), l'encadrant
  affecté ou le responsable.

### B. Gestion documentaire (dépôt et téléchargement versionnés)

* Dépôt de versions intermédiaires par les membres de l'équipe étudiante
  (`documents:uploadOwn`), uniquement si un encadrant est déjà affecté au PFE.
* Types de livrables supportés : `report` (Rapport), `technical` (Document
  technique), `presentation` (Support de présentation), `other` (Autre
  livrable).
* Versionnement immuable automatique par couple `(assignment_id,
  deliverable_type)` (`v1`, `v2`, …), garanti côté service **et** par l'index
  unique `project_documents_version_unique`.
* Stockage local sans dépendance supplémentaire (`src/projects/documentStorage.server.ts`)
  sous `UPLOAD_DIR` (défaut `./uploads`, à ignorer dans Git) avec :
  * validation stricte des extensions autorisées (`.pdf`, `.doc`, `.docx`,
    `.odt`, `.md`, `.txt`, `.ppt`, `.pptx`, `.odp`, `.zip`, `.png`, `.jpg`,
    `.jpeg`) ;
  * taille maximale de 5 Mo et vérification `fileSize === bytes.length` ;
  * assainissement du nom de fichier et protection anti-path-traversal avant
    toute lecture/écriture disque ;
  * nettoyage automatique du fichier disque en cas d'échec de la transaction DB.
* Lien optionnel vers un jalon du même projet (rejet explicite si le jalon
  appartient à un autre projet).
* Téléchargement sécurisé (`downloadDocumentFn`) via charge utile base64
  convertie en `Blob` côté client, protégé par le contrôle d'accès projet.

### C. Validation des livrables

* Chaque version déposée démarre au statut `pending` (`En attente de retour`).
* L'encadrant affecté ou le responsable PFE (`documents:reviewSupervised`) peut
  **accepter** (`accepted`) ou **demander une révision**
  (`revision_requested`).
* Un commentaire non vide est **obligatoire** pour demander une révision
  (`checkDocumentReview`).
* La décision est immuable par version (une version déjà évaluée ne peut pas
  être réévaluée) ; les étudiants déposent une nouvelle version pour corriger.
* L'auteur, la date et le commentaire de décision sont affichés dans
  l'interface.

### D. Interactions (rendez-vous et commentaires)

* **Demandes de rendez-vous** :
  * l'équipe étudiante (`meetings:requestOwn`) propose une date/heure future
    (`YYYY-MM-DDTHH:mm` interprétée en UTC), un ordre du jour et un lieu
    optionnel ;
  * l'encadrant affecté ou le responsable (`meetings:manageSupervised`) peut
    **accepter** (`accepted`) ou **refuser** (`declined`) une demande en
    attente avec une note de réponse optionnelle, puis marquer un rendez-vous
    confirmé comme **terminé** (`completed`).
* **Commentaires et suivi des retours** :
  * l'encadrant affecté ou le responsable (`comments:createSupervised`) publie
    un commentaire général ou rattaché à une version précise de livrable ;
  * les membres de l'équipe (`comments:addressOwn`) marquent un retour comme
    **pris en compte** (transition à sens unique, avec auteur et horodatage) ;
  * un compteur de retours non traités (`unaddressedCommentCount`) est affiché
    sur les cartes et l'en-tête du projet.

---

## 2. Nouveaux fichiers

### Backend — Suivi des PFE (`src/projects/`)

| Fichier | Rôle |
| --- | --- |
| `project.constants.ts` | Constantes, libellés français, limites (`PROJECT_LIMITS`), extensions autorisées et DTOs client-safe (`ProjectSummaryDTO`, `ProjectDetailDTO`, `MilestoneDTO`, `ProjectDocumentDTO`, `ProjectMeetingDTO`, `ProjectCommentDTO`, `ProjectCapabilities`, `DownloadableDocumentDTO`). |
| `projects.logic.ts` | Règles métier pures (sans DB/serveur) : parsing UTC, `isMilestoneOverdue`, `computeProgress`, `sanitizeFileName`, `hasAllowedExtension`, `documentStorageKey`, `nextDocumentVersion`, `checkDocumentUpload`, `checkDocumentReview`, `checkMeetingDecision`, `checkMeetingCompletion`, `checkCommentAddressing`. |
| `projects.schemas.ts` | Schémas Valibot `v.strictObject` pour toutes les entrées (empêche l'injection de champs gérés par le serveur : `status`, `version`, `uploadedBy`, `reviewedAt`, `addressed`, etc.). |
| `documentStorage.server.ts` | Interface `DocumentStorage`, implémentation disque locale `diskDocumentStorage()` (résolution **paresseuse** de `serverEnv.UPLOAD_DIR` pour permettre l'exécution des tests sans `.env`), helpers `encodeBase64` / `decodeBase64`. |
| `projects.service.server.ts` | Services transactionnels et contrôles d'autorisation (`listProjects`, `getProject`, `downloadDocument`, `createMilestone`, `updateMilestone`, `updateMilestoneStatus`, `deleteMilestone`, `uploadDocument`, `reviewDocument`, `requestMeeting`, `decideMeeting`, `completeMeeting`, `createComment`, `addressComment`). |
| `projects.functions.ts` | Server functions TanStack Start exposant les 14 endpoints, dont `uploadDocumentFn` en `FormData` natif. |
| `projects.service.test.ts` | 11 tests unitaires et d'intégration (logique pure + chaîne réelle Modules 2 → 3 → 4 sur SQLite en mémoire avec stub de stockage). |

### Base de données

| Fichier | Rôle |
| --- | --- |
| `drizzle/migrations/20261222153000_silent_horizon/migration.sql` | Migration additive : 4 tables (`project_milestones`, `project_documents`, `project_meetings`, `project_comments`) et 5 index (dont l'index unique de versionnement). |

### Frontend

| Fichier | Rôle |
| --- | --- |
| `src/routes/dashboard/projects/index.tsx` | Liste des PFE accessibles avec barre de progression, état dérivé, prochaine échéance et compteurs (retours livrables, rendez-vous, commentaires à traiter). |
| `src/routes/dashboard/projects/$projectId.tsx` | Page de détail à 4 onglets (**Jalons et avancement**, **Livrables**, **Rendez-vous**, **Commentaires**), pilotée par `capabilities` renvoyées par le serveur. |

### Documentation

| Fichier | Rôle |
| --- | --- |
| `docs/module4-report.md` | Le présent rapport et le guide de reprise pour les Modules 5 et 6. |

---

## 3. Fichiers existants modifiés

| Fichier | Nature du changement | Justification |
| --- | --- | --- |
| `src/db/schema.ts` | **Ajout** de 4 tables (`projectMilestones`, `projectDocuments`, `projectMeetings`, `projectComments`), de leurs index et de leur enregistrement dans `defineRelations`. | Stockage persistant du Module 4 ; aucune table/colonne existante modifiée. |
| `src/utils/env.schema.ts` | **Ajout** de `UPLOAD_DIR: v.optional(v.string(), "./uploads")` dans `serverSchema`. | Rendre configurable le répertoire local des livrables sans rendre la variable obligatoire. |
| `src/auth/permissions.ts` | **Ajout** des helpers purs `canAccessProject`, `canSuperviseProject`, `isProjectMember` (matrice de rôles inchangée). | Contrôle de propriété projet partagé entre serveur et tests. |
| `src/auth/authorize.server.ts` | **Ajout** des gardes `assertCanAccessProject`, `assertCanSuperviseProject`, `assertIsProjectMember`. | Application serveur systématique des droits projet (403). |
| `src/auth/requireUser.ts` | **Ajout** de `requireAnyPermissionRoute`. | Garde UX des routes `/dashboard/projects` et `/dashboard/projects/$projectId` ouvertes aux étudiants, encadrants et responsable. |
| `src/components/AppHeader.tsx` | **Ajout** du lien « Suivi des PFE » conditionné aux permissions `projects:readOwn` / `projects:readSupervised` / `projects:readAll` ; ajout de `shrink-0 whitespace-nowrap` sur le nom « Gestion des PFE ». | Point d'entrée de navigation et correctif d'affichage du titre de l'application. |
| `src/routes/dashboard/student.tsx` | **Ajout** du lien « Suivi de mon PFE ». | Accès rapide étudiant. |
| `src/routes/dashboard/supervisor.tsx` | **Ajout** du lien « PFE encadrés ». | Accès rapide encadrant. |
| `src/routes/dashboard/responsable.tsx` | **Ajout** du lien « Suivi et encadrement des PFE ». | Accès rapide responsable PFE. |
| `src/routeTree.gen.ts` | **Régénéré automatiquement** par TanStack Router (`projects/` et `projects/$projectId`). | Fichier généré : aucune édition manuelle. |
| `docs/features.md`, `docs/data-model.md`, `docs/api-model.md`, `docs/README.md` | **Mise à jour** documentaire. | Ajout des sections Module 4 et liens vers les rapports Modules 3 et 4. |

Note : `teacher.tsx` n'a volontairement pas de lien vers `/dashboard/projects`,
car la matrice RBAC du Module 1 n'accorde pas `projects:readSupervised` au rôle
`teacher` (voir §7 Limites connues).

---

## 4. Base de données — changements et migration

Migration : `drizzle/migrations/20261222153000_silent_horizon/migration.sql`
(additive uniquement : uniquement `CREATE TABLE`, `CREATE INDEX`,
`CREATE UNIQUE INDEX`).

> **Important (journal Drizzle absent)** : le dépôt utilise `pnpm db:push`
> pour synchroniser `dev.db` (voir `docs/module4-report.md` §8). La migration
> SQL est conservée dans `drizzle/migrations/` et exécutée automatiquement par
> les tests Vitest sur SQLite en mémoire.

| Table | Rôle | Contraintes / index clés |
| --- | --- | --- |
| `project_milestones` | Jalons et échéances d'un PFE | `assignment_id` → `assignments.id` (CASCADE), `created_by` → `users.id` (CASCADE), index `project_milestones_assignment_idx` |
| `project_documents` | Versions immuables des livrables et leur évaluation | `assignment_id` → `assignments.id` (CASCADE), `milestone_id` → `project_milestones.id` (SET NULL), `reviewed_by` → `users.id` (SET NULL), index unique `project_documents_version_unique (assignment_id, deliverable_type, version)`, index `project_documents_assignment_idx` |
| `project_meetings` | Demandes et suivi des rendez-vous | `assignment_id` → `assignments.id` (CASCADE), `requested_by` → `users.id` (CASCADE), `decided_by` → `users.id` (SET NULL), index `project_meetings_assignment_idx` |
| `project_comments` | Retours de l'encadrant et statut de prise en compte | `assignment_id` → `assignments.id` (CASCADE), `author_id` → `users.id` (CASCADE), `document_id` → `project_documents.id` (SET NULL), `addressed_by_id` → `users.id` (SET NULL), index `project_comments_assignment_idx` |

---

## 5. Nouveaux endpoints (server functions)

Fichier : `src/projects/projects.functions.ts`.

| Fonction | HTTP | Permission (+ règle de propriété) | Entrée | Sortie |
| --- | --- | --- | --- | --- |
| `listProjectsFn` | GET | `projects:readOwn` \| `projects:readSupervised` \| `projects:readAll` | — | `ProjectSummaryDTO[]` |
| `getProjectFn` | GET | `canAccessProject` | `projectIdSchema` | `ProjectDetailDTO` |
| `createMilestoneFn` | POST | `milestones:manageSupervised` + `canSuperviseProject` | `createMilestoneSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `updateMilestoneFn` | POST | `milestones:manageSupervised` + `canSuperviseProject` | `updateMilestoneSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `updateMilestoneStatusFn` | POST | `progress:updateOwn` (membre) \| `milestones:manageSupervised` (encadrant/responsable) | `updateMilestoneStatusSchema` | `ProjectMutationResult<MilestoneDTO>` |
| `deleteMilestoneFn` | POST | `milestones:manageSupervised` + `canSuperviseProject` | `deleteMilestoneSchema` | `ProjectMutationResult<{ id: string }>` |
| `uploadDocumentFn` | POST | `documents:uploadOwn` + `isProjectMember` | `FormData` (`projectId`, `deliverableType`, `title`, `milestoneId?`, `file`) | `ProjectMutationResult<ProjectDocumentDTO>` |
| `reviewDocumentFn` | POST | `documents:reviewSupervised` + `canSuperviseProject` | `reviewDocumentSchema` | `ProjectMutationResult<ProjectDocumentDTO>` |
| `downloadDocumentFn` | GET | `canAccessProject` | `documentIdSchema` | `DownloadableDocumentDTO \| null` |
| `requestMeetingFn` | POST | `meetings:requestOwn` + `isProjectMember` | `requestMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `decideMeetingFn` | POST | `meetings:manageSupervised` + `canSuperviseProject` | `decideMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `completeMeetingFn` | POST | `meetings:manageSupervised` + `canSuperviseProject` | `completeMeetingSchema` | `ProjectMutationResult<ProjectMeetingDTO>` |
| `createCommentFn` | POST | `comments:createSupervised` + `canSuperviseProject` | `createCommentSchema` | `ProjectMutationResult<ProjectCommentDTO>` |
| `addressCommentFn` | POST | `comments:addressOwn` + `isProjectMember` | `addressCommentSchema` | `ProjectMutationResult<ProjectCommentDTO>` |

---

## 6. Vérifications effectuées et corrections apportées

### 6.1 Bogues détectés et corrigés lors de la vérification finale

1. **Routage imbriqué bloquant la page détail** :
   `src/routes/dashboard/projects.tsx` était traité par TanStack Router comme
   une route de layout parent de `projects/$projectId.tsx` sans `<Outlet />`,
   empêchant l'affichage de la page de suivi d'un PFE.
   **Correction** : déplacement vers `src/routes/dashboard/projects/index.tsx`
   (`createFileRoute("/dashboard/projects/")`), cohérent avec
   `src/routes/dashboard/index.tsx`.
2. **`projectId` manquant dans le formulaire de dépôt de livrable** :
   le formulaire HTML de `DocumentsPanel` dans
   `src/routes/dashboard/projects/$projectId.tsx` n'incluait pas de champ
   `projectId`, provoquant l'échec systématique de l'upload depuis le
   navigateur (`« Identifiant manquant. »`).
   **Correction** : ajout de `<input type="hidden" name="projectId" value={projectId} />`.
3. **Import avide de `env.server.ts` dans `documentStorage.server.ts`** :
   `pnpm test` échouait sur `src/projects/projects.service.test.ts` en l'absence
   de fichier `.env`, alors que le test utilise SQLite et un stockage en
   mémoire.
   **Correction** : chargement paresseux de `~/utils/env.server` dans
   `diskDocumentStorage()` uniquement lorsque `rootDir` n'est pas fourni.
4. **Césure du titre de marque dans l'en-tête** :
   ajout de `shrink-0 whitespace-nowrap` sur le lien « Gestion des PFE » dans
   `src/components/AppHeader.tsx`.

### 6.2 Tests automatisés, build et vérification navigateur

* **Vitest** (sans variable `DATABASE_URL` requise) :
  `15 passed (15)` — **176 tests passés** (dont 11 tests complets pour le
  Module 4 couvrant logique pure, visibilité/capabilities, jalons, dépôt/
  versionnement/téléchargement/révision, rendez-vous et commentaires).
* **Build & TypeScript** (`vite build && tsc --noEmit`) : build client/SSR
  réussi, **0 erreur TypeScript**, `src/routeTree.gen.ts` régénéré.
* **Vérification navigateur bout en bout (`http://localhost:3000/`)** :
  * **Encadrant** (`supervisor@univ.edu`) : liste des PFE, ouverture du
    détail, création d'un jalon (`« Jalon ajouté. »`), modification du titre
    (`« Jalon mis à jour. »`), publication d'un commentaire (`« Commentaire publié. »`).
  * **Étudiant** (`student@univ.edu`) : absence vérifiée des formulaires
    encadrant, mise à jour de l'avancement du jalon (`1 / 6 jalons · 17 %`),
    dépôt réel du fichier `rapport-test.txt` (`Rapport v1`, stocké sur disque
    sous `uploads/`), téléchargement vérifié (`« Téléchargement prêt. »`),
    demande de rendez-vous (`« En attente de réponse »`), marquage d'un retour
    comme pris en compte (`« Pris en compte »`).
  * **Revue encadrant** (`supervisor@univ.edu`) : refus vérifié d'une demande
    de révision sans commentaire (`« Un commentaire est requis pour demander une révision. »`),
    demande de révision avec commentaire (`« Révision demandée. »`),
    confirmation puis clôture du rendez-vous (`« Confirmé »` → `« Terminé »`),
    vérification du statut `« Pris en compte »` du commentaire.
  * **Responsable PFE** (`responsable@univ.edu`) : vue `/dashboard/projects`
    affichant les compteurs et la progression à jour (`1 / 6 jalons · 17 %`).
  * **Enseignant non encadrant** (`teacher@univ.edu`) : accès direct à
    `/dashboard/projects/<id>` redirigé proprement vers `/dashboard/teacher`.
  * **Erreurs console / hydratation / HTTP 4xx-5xx** : aucune.
* **Nettoyage effectué** : suppression des données temporaires `Smoke PFE`
  (sujet, équipe, candidature, affectation, jalons, document, rendez-vous,
  commentaires, sessions de test) de `dev.db` et suppression du répertoire
  `uploads/` généré par le test.

---

## 7. Limites connues

* **Incohérence RBAC héritée entre Module 1 et Module 3 pour le rôle `teacher`** :
  le Module 3 autorise l'affectation d'un compte `teacher` comme encadrant
  (`SUPERVISOR_ROLES = ["supervisor", "teacher"]`), mais la matrice RBAC du
  Module 1 (`src/auth/permissions.ts`) n'accorde pas `projects:readSupervised`,
  `milestones:manageSupervised`, `documents:reviewSupervised`,
  `meetings:manageSupervised` ni `comments:createSupervised` au rôle `teacher`.
  Un enseignant affecté comme encadrant ne peut donc pas accéder à la page
  `/dashboard/projects` tant qu'il n'a pas le rôle `supervisor` (ou que la
  matrice RBAC n'est pas révisée avec validation explicite).
* **Affichage horaire des rendez-vous** : le champ `<input type="datetime-local">`
  indique `Date et heure proposées (UTC)` et le serveur stocke l'instant en
  UTC, mais l'affichage dans les cartes utilise `toLocaleString("fr-FR")`
  (fuseau local du navigateur, ex. `+01:00` en Algérie).
* **Navigation en-tête sur écrans moyens (`~1015 px`)** : pour le rôle
  `responsable` (8 liens), la barre de navigation se replie sur 2 lignes.
* **Téléchargement via base64** : adapté à la limite de 5 Mo sans nouvelle
  dépendance ni route API binaire dédiée. Si des livrables plus volumineux sont
  requis au Module 5 (mémoire final PDF), envisager une route HTTP de streaming.
* **Pas de suppression ni de remplacement d'un livrable** : intentionnel
  (historique immuable) ; pour corriger une version, l'équipe dépose une
  nouvelle version.
* **Pas de modification inline de la description d'un jalon** : le titre et
  l'échéance sont éditables dans l'UI ; `updateMilestoneFn` accepte déjà
  `description`.
* **Pas de notifications ni d'emails** : couvert par le Module 6.
* **Un seul encadrant par PFE** : limite du modèle Module 3 (`assignments.supervisor_id`).

---

## 8. Instructions d'exécution

```bash
# 1. Dépendances (avec Node et pnpm installés)
pnpm install

# 2. Environnement : créer .env avec :
#    DATABASE_URL=./dev.db
#    UPLOAD_DIR=./uploads   # optionnel (défaut ./uploads)

# 3. Base de données (utiliser db:push car il n'y a pas de journal Drizzle)
pnpm db:push

# 4. Seed des comptes de test (mot de passe : password123)
#    student@, student2@, teacher@, supervisor@, responsable@univ.edu
pnpm script scripts/seed.ts

# 5. Développement
pnpm dev            # http://localhost:3000

# 6. Vérifications
pnpm test           # 15 fichiers, 176 tests (passe aussi sans .env)
pnpm build          # vite build && tsc --noEmit
```

---

## 9. Guide de reprise pour les agents suivants (Modules 5 et 6)

Les permissions RBAC des Modules 5 et 6 sont **déjà déclarées** dans
`src/auth/permissions.ts` ; conservez la même architecture en couches
(`*.constants.ts` → `*.logic.ts` → `*.schemas.ts` → `*.service.server.ts` →
`*.functions.ts`) et la même convention de routes sous `src/routes/dashboard/`.

### Module 5 — Gestion des soutenances

Permissions déjà existantes :
* `defenses:submitFinalOwn` (`student`)
* `defenses:manage` (`responsable`)
* `defenses:evaluate` (`teacher`, `supervisor`)
* `defenses:publishResults` (`responsable`)

À implémenter (dans un nouveau dossier `src/defenses/` + routes dédiées) :
1. **Dépôt final** :
   * transmettre le dossier final de soutenance (réutiliser `documentStorage.server.ts`
     ou les livrables `accepted` du Module 4 comme prérequis vérifié) ;
   * vérifier la complétude du dossier avant la planification (ex. rapport final
     accepté, présentation déposée, pas de verrou ouvert).
   * Note : si les mémoires finaux dépassent 5 Mo, remplacer ou compléter le
     téléchargement base64 par un endpoint de streaming (en vérifiant le droit
     d'accès projet/jury).
2. **Planification des soutenances** :
   * tables suggérées : `defenses` (`assignment_id` UNIQUE, `scheduled_at`,
     `room`, `status`, `final_dossier_verified_at`, `published_at`, …) et
     `defense_jury_members` (`defense_id`, `user_id`, `role` ex. président /
     examinateur / encadrant) ;
   * détection de conflits : chevauchement horaire de salle, de membre du jury
     ou d'équipe.
3. **Évaluation et publication des résultats** :
   * consultation du dossier final et des livrables acceptés par les membres du
     jury assignés uniquement (ajouter une règle de propriété `canEvaluateDefense`) ;
   * enregistrement des notes / appréciations / délibération ;
   * publication contrôlée par `defenses:publishResults` (les étudiants ne
     voient le résultat qu'une fois publié).

### Module 6 — Communication et pilotage

Permissions déjà existantes :
* `notifications:readOwn` (tous les rôles)
* `dashboard:readAll` (`responsable`)
* `statistics:read` (`responsable`)
* `statistics:readSupervised` (`supervisor`)
* `exports:generate` (`responsable`)

À implémenter (dans des dossiers dédiés `src/notifications/`, `src/analytics/`…) :
1. **Notifications in-app** :
   * table `notifications` (`user_id`, `type`, `title`, `body`, `link`,
     `read_at`, `created_at`) ;
   * déclencheurs côté service sur les événements clés des Modules 3–5 :
     invitations d'équipe, décisions de candidature, affectation d'encadrant,
     validation/rejet de sujet, jalons/échéances proches, dépôt/revue de
     livrable, demandes/décisions de rendez-vous, nouveaux commentaires,
     planification et publication de soutenance ;
   * badge non lu et centre de notifications dans `AppHeader.tsx`.
2. **Tableaux de bord enrichis par rôle** :
   * enrichir `student.tsx`, `teacher.tsx`, `supervisor.tsx`, `responsable.tsx`
     avec de vrais compteurs agrégés (sujets, candidatures, affectations, PFE
     en cours / en retard, livrables à valider, soutenances à venir).
3. **Statistiques et exports** :
   * synthèses filtrables par domaine, spécialité, encadrant, état d'avancement
     (requêtes SQL agrégées sur les tables existantes) ;
   * export CSV / JSON sécurisé (`exports:generate`) des listes autorisées
     (affectations, suivi des PFE, planning et résultats des soutenances).

### Points d'attention transversaux

* **Ne pas utiliser `pnpm db:migrate`** sans initialiser un journal Drizzle ;
  utiliser `pnpm db:push` en dev (et continuer d'écrire les fichiers SQL dans
  `drizzle/migrations/<timestamp>_<name>/migration.sql` pour que les tests en
  mémoire rejouent tout le schéma).
* **Routage TanStack Router** : si une route a des enfants (ex.
  `defenses/$defenseId.tsx`), placer la liste dans `defenses/index.tsx` et
  non dans `defenses.tsx` (sinon la liste bloque le rendu des enfants sans
  `<Outlet />`).
* **Trancher la question `teacher` encadrant** (voir §7) avant de livrer le
  système complet : soit accorder les permissions `*Supervised` aux enseignants
  uniquement pour les PFE où ils sont affectés, soit restreindre
  `SUPERVISOR_ROLES` du Module 3.
* **Tests** : toujours garder `pnpm test` vert sans nécessiter de `.env`, et
  ajouter des vérifications dans un vrai navigateur pour chaque nouvelle route.

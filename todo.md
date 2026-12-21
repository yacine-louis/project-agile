# Module 3 — Teams & Assignments (UniPFE)

## Phase 1 — Analyze project
- [x] Read specification PDF
- [x] Inspect stack, schema, auth/RBAC, server functions, routes, UI conventions
- [x] Identify integration points and existing files that would need changes

## Phase 2 — Present plan & obtain approval
- [x] Present implementation plan (reuse / create / modify)
- [x] Obtain approval for modifying existing files (schema.ts, permissions.ts, AppHeader.tsx)
- [x] Obtain decisions on business rules (team size, multi-team, team name)

## Phase 3 — Implement Create Team + View Team
- [x] Add teams + team_members tables and relations to schema, generate migration
- [x] Add team schemas + server functions (createTeamFn, getMyTeamFn)
- [x] Add /dashboard/team route (create + view UI)
- [x] Add navigation entry point
- [x] Add unit tests for team schemas/permissions

## Phase 4 — Test & verify (Create Team + View Team)
- [x] Run vitest suite (Module 1 tests still green) — 53 tests pass
- [x] Run build (tsc --noEmit) — build + typecheck green, routeTree regenerated
- [x] Manual end-to-end verification (create team, view team, no-team state, unauthorized access)
- [x] Produce final report (files created/modified, migration, run instructions, limitations)

## Phase 5 — Invitations between students + Team editing
- [x] Add team_invitations table + relations to schema, generate migration (20261221120302_nasty_aaron_stack)
- [x] Add permissions: teams:update, teams:removeMember, teams:respondInvitation
- [x] Add schemas: renameTeamSchema, inviteStudentSchema, respondInvitationSchema, removeMemberSchema, cancelInvitationSchema, searchStudentsSchema
- [x] Add server functions: renameTeamFn, inviteStudentFn, respondInvitationFn, cancelInvitationFn, removeMemberFn, getMyInvitationsFn, getSentInvitationsFn, searchStudentsFn
- [x] Update /dashboard/team UI: rename form, invite panel, received invitations, remove member with confirmation dialog
- [x] Add unit tests for new schemas + permissions
- [x] Run vitest + build, apply migration, end-to-end verification (2 students)
- [x] Produce final report

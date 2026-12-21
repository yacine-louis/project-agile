import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  cancelInvitationSchema,
  createTeamSchema,
  inviteStudentSchema,
  removeMemberSchema,
  renameTeamSchema,
  respondInvitationSchema,
  searchStudentsSchema,
  TEAM_MAX_MEMBERS,
  TEAM_NAME_MAX_LENGTH,
  TEAM_NAME_MIN_LENGTH,
} from "./team.schemas";
import { ROLES } from "~/auth/roles";
import { PERMISSIONS, hasPermission } from "~/auth/permissions";

function parse(name: unknown) {
  return v.safeParse(createTeamSchema, { name });
}

describe("createTeamSchema (Module 3 — Create Team)", () => {
  it("accepts a valid team name and trims surrounding whitespace", () => {
    const result = parse("  Équipe Alpha  ");
    expect(result.success).toBe(true);
    if (result.success) expect(result.output.name).toBe("Équipe Alpha");
  });

  it("accepts names at the boundaries of the allowed length", () => {
    expect(parse("a".repeat(TEAM_NAME_MIN_LENGTH)).success).toBe(true);
    expect(parse("a".repeat(TEAM_NAME_MAX_LENGTH)).success).toBe(true);
  });

  it("rejects an empty or whitespace-only name", () => {
    expect(parse("").success).toBe(false);
    expect(parse("   ").success).toBe(false);
  });

  it("rejects a name that is too short or too long", () => {
    expect(parse("a".repeat(TEAM_NAME_MIN_LENGTH - 1)).success).toBe(false);
    expect(parse("a".repeat(TEAM_NAME_MAX_LENGTH + 1)).success).toBe(false);
  });

  it("rejects a non-string name", () => {
    expect(v.safeParse(createTeamSchema, { name: 42 }).success).toBe(false);
    expect(v.safeParse(createTeamSchema, {}).success).toBe(false);
  });

  it("rejects unknown keys instead of silently ignoring them", () => {
    // e.g. a client trying to set the leader or the team id itself.
    const result = v.safeParse(createTeamSchema, {
      name: "Équipe Alpha",
      leaderId: "someone-else",
    });
    expect(result.success).toBe(false);
  });

  it("reports a readable French message on failure", () => {
    const result = parse("");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]?.message).toMatch(/nom de l'équipe/i);
    }
  });
});

describe("team permissions (Module 3 — RBAC boundaries)", () => {
  it("lets students create and view their own team", () => {
    expect(hasPermission("student", "teams:create")).toBe(true);
    expect(hasPermission("student", "teams:readOwn")).toBe(true);
  });

  it("does not grant team permissions to teachers, supervisors or the PFE manager", () => {
    for (const role of ROLES.filter((r) => r !== "student")) {
      expect(hasPermission(role, "teams:create"), role).toBe(false);
      expect(hasPermission(role, "teams:readOwn"), role).toBe(false);
    }
  });

  it("keeps team administration reserved to the PFE manager", () => {
    expect(hasPermission("responsable", "assignments:manage")).toBe(true);
    expect(hasPermission("student", "assignments:manage")).toBe(false);
  });
});

describe("team editing & invitation schemas (Module 3 \u2014 Phase 5)", () => {
  it("exposes a team size limit of 2 (bin\u00f4me) as a single constant", () => {
    expect(TEAM_MAX_MEMBERS).toBe(2);
  });

  it("validates the rename payload like the create payload", () => {
    expect(v.safeParse(renameTeamSchema, { name: "  \u00c9quipe Beta " }).success).toBe(true);
    expect(v.safeParse(renameTeamSchema, { name: "ab" }).success).toBe(false);
    expect(v.safeParse(renameTeamSchema, { name: "a".repeat(TEAM_NAME_MAX_LENGTH + 1) }).success).toBe(false);
    expect(v.safeParse(renameTeamSchema, { name: "\u00c9quipe Beta", leaderId: "x" }).success).toBe(false);
  });

  it("requires a non-empty user id to invite a student", () => {
    expect(v.safeParse(inviteStudentSchema, { userId: "user-1" }).success).toBe(true);
    expect(v.safeParse(inviteStudentSchema, { userId: "" }).success).toBe(false);
    expect(v.safeParse(inviteStudentSchema, { userId: "   " }).success).toBe(false);
    expect(v.safeParse(inviteStudentSchema, {}).success).toBe(false);
  });

  it("requires an invitation id and an explicit boolean answer", () => {
    expect(v.safeParse(respondInvitationSchema, { invitationId: "inv-1", accept: true }).success).toBe(true);
    expect(v.safeParse(respondInvitationSchema, { invitationId: "inv-1", accept: false }).success).toBe(true);
    expect(v.safeParse(respondInvitationSchema, { invitationId: "inv-1" }).success).toBe(false);
    expect(v.safeParse(respondInvitationSchema, { invitationId: "inv-1", accept: "yes" }).success).toBe(false);
    expect(v.safeParse(respondInvitationSchema, { invitationId: "", accept: true }).success).toBe(false);
  });

  it("requires a user id to cancel an invitation or remove a member", () => {
    expect(v.safeParse(cancelInvitationSchema, { invitationId: "inv-1" }).success).toBe(true);
    expect(v.safeParse(cancelInvitationSchema, { invitationId: "" }).success).toBe(false);
    expect(v.safeParse(removeMemberSchema, { userId: "user-2" }).success).toBe(true);
    expect(v.safeParse(removeMemberSchema, { userId: "  " }).success).toBe(false);
  });

  it("trims the student search query and accepts an empty one", () => {
    const result = v.safeParse(searchStudentsSchema, { query: "  dupont  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.output.query).toBe("dupont");
    expect(v.safeParse(searchStudentsSchema, { query: "" }).success).toBe(true);
    expect(v.safeParse(searchStudentsSchema, { query: "a".repeat(101) }).success).toBe(false);
  });
});

describe("team editing & invitation permissions (Module 3 \u2014 RBAC boundaries)", () => {
  const NEW_PERMISSIONS = [
    "teams:update",
    "teams:removeMember",
    "teams:respondInvitation",
    "teams:invite",
  ] as const;

  it("grants the new team management permissions to students only", () => {
    for (const permission of NEW_PERMISSIONS) {
      expect(hasPermission("student", permission), permission).toBe(true);
      for (const role of ROLES.filter((r) => r !== "student")) {
        expect(hasPermission(role, permission), `${role} / ${permission}`).toBe(false);
      }
    }
  });

  it("keeps every new permission in the Module 3 catalog with a label", () => {
    for (const permission of NEW_PERMISSIONS) {
      const entry = PERMISSIONS.find((p) => p.id === permission);
      expect(entry, permission).toBeDefined();
      expect(entry?.module).toBe("\u00c9quipes et affectations");
    }
  });
});

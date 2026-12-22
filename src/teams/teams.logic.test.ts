import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  checkInvitationEligibility,
  checkInvitationResponse,
  checkTeamEligibleForApplication,
  isTeamComplete,
  normalizeTeamName,
  teamHasRoom,
} from "./teams.logic";
import {
  createTeamSchema,
  inviteStudentSchema,
  respondInvitationSchema,
} from "./teams.schemas";

/** Module 3 — pure rules + validation schemas for team constitution. */

describe("Module 3 — team logic", () => {
  it("normalizes team names (trim + collapse whitespace)", () => {
    expect(normalizeTeamName("  Les   Innovateurs  ")).toBe("Les Innovateurs");
  });

  it("knows when a binôme is complete", () => {
    expect(isTeamComplete(0)).toBe(false);
    expect(isTeamComplete(1)).toBe(false);
    expect(isTeamComplete(2)).toBe(true);
    expect(teamHasRoom(1)).toBe(true);
    expect(teamHasRoom(2)).toBe(false);
  });

  const baseInvite = {
    memberCount: 1,
    inviteeIsSelf: false,
    inviteeIsStudent: true,
    inviteeIsActive: true,
    inviteeHasTeam: false,
    inviteeIsMember: false,
    pendingInvitationExists: false,
  };

  it("accepts a valid invitation", () => {
    expect(checkInvitationEligibility(baseInvite)).toEqual({ ok: true });
  });

  it("refuses self-invitation", () => {
    const res = checkInvitationEligibility({ ...baseInvite, inviteeIsSelf: true });
    expect(res.ok).toBe(false);
  });

  it("refuses inviting a non-student", () => {
    const res = checkInvitationEligibility({
      ...baseInvite,
      inviteeIsStudent: false,
    });
    expect(res.ok).toBe(false);
  });

  it("refuses inviting an inactive student", () => {
    const res = checkInvitationEligibility({
      ...baseInvite,
      inviteeIsActive: false,
    });
    expect(res.ok).toBe(false);
  });

  it("refuses inviting a student who already has a team", () => {
    const res = checkInvitationEligibility({
      ...baseInvite,
      inviteeHasTeam: true,
    });
    expect(res.ok).toBe(false);
  });

  it("refuses inviting a member of the same team", () => {
    const res = checkInvitationEligibility({
      ...baseInvite,
      inviteeIsMember: true,
      inviteeHasTeam: true,
    });
    expect(res.ok).toBe(false);
  });

  it("refuses when the team is full", () => {
    const res = checkInvitationEligibility({ ...baseInvite, memberCount: 2 });
    expect(res.ok).toBe(false);
  });

  it("refuses duplicate pending invitations", () => {
    const res = checkInvitationEligibility({
      ...baseInvite,
      pendingInvitationExists: true,
    });
    expect(res.ok).toBe(false);
  });

  it("validates an invitation response", () => {
    expect(
      checkInvitationResponse({
        status: "pending",
        inviteeHasTeam: false,
        teamMemberCount: 1,
      }),
    ).toEqual({ ok: true });
    expect(
      checkInvitationResponse({
        status: "accepted",
        inviteeHasTeam: false,
        teamMemberCount: 1,
      }).ok,
    ).toBe(false);
    expect(
      checkInvitationResponse({
        status: "pending",
        inviteeHasTeam: true,
        teamMemberCount: 1,
      }).ok,
    ).toBe(false);
    expect(
      checkInvitationResponse({
        status: "pending",
        inviteeHasTeam: false,
        teamMemberCount: 2,
      }).ok,
    ).toBe(false);
  });

  it("requires a complete team to apply", () => {
    expect(checkTeamEligibleForApplication(null).ok).toBe(false);
    expect(checkTeamEligibleForApplication(1).ok).toBe(false);
    expect(checkTeamEligibleForApplication(2)).toEqual({ ok: true });
  });
});

describe("Module 3 — team schemas", () => {
  it("validates team names", () => {
    expect(v.safeParse(createTeamSchema, { name: "  Binôme 1  " }).success).toBe(
      true,
    );
    expect(v.safeParse(createTeamSchema, { name: "A" }).success).toBe(false);
    expect(v.safeParse(createTeamSchema, { name: "x".repeat(81) }).success).toBe(
      false,
    );
  });

  it("rejects server-managed fields (strict objects)", () => {
    expect(
      v.safeParse(createTeamSchema, { name: "Binôme 1", leaderId: "u1" }).success,
    ).toBe(false);
    expect(
      v.safeParse(inviteStudentSchema, {
        teamId: "t1",
        inviteeId: "u2",
        status: "accepted",
      }).success,
    ).toBe(false);
  });

  it("validates invitation decisions", () => {
    expect(
      v.safeParse(respondInvitationSchema, {
        invitationId: "i1",
        decision: "accepted",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(respondInvitationSchema, {
        invitationId: "i1",
        decision: "cancelled",
      }).success,
    ).toBe(false);
  });
});

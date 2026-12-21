import { describe, expect, it } from "vitest";
import {
  PROFILE_EDITABLE_FIELDS,
  ROLE_LABELS,
  ROLES,
  STUDENT_LEVELS,
  dashboardForRole,
} from "./roles";

describe("roles", () => {
  it("supports exactly Student, Teacher, Supervisor and PFE Manager", () => {
    expect(ROLES).toEqual(["student", "teacher", "supervisor", "responsable"]);
    for (const role of ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
      expect(dashboardForRole(role)).toBe(`/dashboard/${role}`);
    }
  });
});

describe("PROFILE_EDITABLE_FIELDS (Module 1 profiles)", () => {
  it("never allows self-editing role, status or credentials, for any role", () => {
    const forbidden = ["role", "isActive", "password", "passwordHash", "id"];
    for (const role of ROLES) {
      for (const field of forbidden) {
        expect(PROFILE_EDITABLE_FIELDS[role], `${role}:${field}`).not.toContain(field);
      }
    }
  });

  it("scopes fields per role: student fields vs staff fields", () => {
    expect(PROFILE_EDITABLE_FIELDS.student).toEqual(
      expect.arrayContaining(["studentNumber", "program", "level"]),
    );
    expect(PROFILE_EDITABLE_FIELDS.student).not.toContain("department");
    expect(PROFILE_EDITABLE_FIELDS.student).not.toContain("specialty");

    for (const role of ["teacher", "supervisor"] as const) {
      expect(PROFILE_EDITABLE_FIELDS[role]).toEqual(
        expect.arrayContaining(["department", "specialty"]),
      );
      expect(PROFILE_EDITABLE_FIELDS[role]).not.toContain("studentNumber");
      expect(PROFILE_EDITABLE_FIELDS[role]).not.toContain("level");
    }

    expect(PROFILE_EDITABLE_FIELDS.responsable).toContain("department");
    expect(PROFILE_EDITABLE_FIELDS.responsable).not.toContain("specialty");
    expect(PROFILE_EDITABLE_FIELDS.responsable).not.toContain("studentNumber");
  });

  it("every role can edit its name, email and phone", () => {
    for (const role of ROLES) {
      expect(PROFILE_EDITABLE_FIELDS[role]).toEqual(
        expect.arrayContaining(["name", "email", "phone"]),
      );
    }
  });
});

describe("STUDENT_LEVELS", () => {
  it("lists the study levels accepted by the profile schema", () => {
    expect(STUDENT_LEVELS).toContain("Master 2");
    expect(new Set(STUDENT_LEVELS).size).toBe(STUDENT_LEVELS.length);
  });
});

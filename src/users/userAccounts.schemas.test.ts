import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  createUserSchema,
  setUserActiveSchema,
  updateUserSchema,
} from "./userAccounts.functions";

/** Module 1 — account management by the PFE manager (role assignment). */
const validCreate = {
  name: "Sara Etudiante",
  email: "sara@univ.edu",
  role: "student" as const,
  password: "password123",
};

describe("createUserSchema", () => {
  it("accepts a valid account for each of the four roles and defaults isActive", () => {
    for (const role of ["student", "teacher", "supervisor", "responsable"] as const) {
      const result = v.safeParse(createUserSchema, { ...validCreate, role });
      expect(result.success, role).toBe(true);
      if (result.success) expect(result.output.isActive).toBe(true);
    }
  });

  it("rejects unknown roles, short passwords, malformed emails and empty names", () => {
    expect(v.safeParse(createUserSchema, { ...validCreate, role: "admin" }).success).toBe(false);
    expect(v.safeParse(createUserSchema, { ...validCreate, password: "short" }).success).toBe(false);
    expect(v.safeParse(createUserSchema, { ...validCreate, email: "nope" }).success).toBe(false);
    expect(v.safeParse(createUserSchema, { ...validCreate, name: "  " }).success).toBe(false);
  });
});

describe("updateUserSchema", () => {
  const validUpdate = {
    id: "user-1",
    name: "Sara Etudiante",
    email: "sara@univ.edu",
    role: "teacher" as const,
    isActive: true,
  };

  it("accepts empty/omitted password (= unchanged) and a long new password", () => {
    expect(v.safeParse(updateUserSchema, validUpdate).success).toBe(true);
    expect(
      v.safeParse(updateUserSchema, { ...validUpdate, password: "" }).success,
    ).toBe(true);
    expect(
      v.safeParse(updateUserSchema, { ...validUpdate, password: "newpassword123" }).success,
    ).toBe(true);
  });

  it("rejects a short non-empty password, a missing id and an unknown role", () => {
    expect(
      v.safeParse(updateUserSchema, { ...validUpdate, password: "short" }).success,
    ).toBe(false);
    expect(v.safeParse(updateUserSchema, { ...validUpdate, id: "" }).success).toBe(false);
    expect(v.safeParse(updateUserSchema, { ...validUpdate, role: "admin" }).success).toBe(false);
  });
});

describe("setUserActiveSchema", () => {
  it("accepts only an id plus a boolean isActive", () => {
    expect(v.safeParse(setUserActiveSchema, { id: "u1", isActive: false }).success).toBe(true);
    expect(v.safeParse(setUserActiveSchema, { id: "u1" }).success).toBe(false);
    expect(v.safeParse(setUserActiveSchema, { id: "", isActive: true }).success).toBe(false);
    expect(
      v.safeParse(setUserActiveSchema, { id: "u1", isActive: "yes" }).success,
    ).toBe(false);
  });
});

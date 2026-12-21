import { describe, expect, it } from "vitest";
import * as v from "valibot";
import { updateMyProfileSchema } from "./profile.functions";

/** Module 1 — self-service profile validation. */
const base = { name: "Sara Etudiante", email: "sara@univ.edu" };

describe("updateMyProfileSchema", () => {
  it("accepts a minimal profile and defaults optional fields to empty strings", () => {
    const result = v.safeParse(updateMyProfileSchema, base);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output.studentNumber).toBe("");
      expect(result.output.level).toBe("");
      expect(result.output.phone).toBe("");
    }
  });

  it("accepts valid student and staff fields", () => {
    expect(
      v.safeParse(updateMyProfileSchema, {
        ...base,
        studentNumber: "22012345",
        program: "Informatique",
        level: "Master 2",
      }).success,
    ).toBe(true);
    expect(
      v.safeParse(updateMyProfileSchema, {
        ...base,
        department: "Informatique",
        specialty: "IA",
        phone: "+213 555 00 00 00",
      }).success,
    ).toBe(true);
  });

  it("rejects smuggled privileged fields (strict object: role, isActive, password, id)", () => {
    for (const extra of [
      { role: "responsable" },
      { isActive: false },
      { password: "newpassword123" },
      { passwordHash: "x" },
      { id: "someone-else" },
    ]) {
      expect(
        v.safeParse(updateMyProfileSchema, { ...base, ...extra }).success,
        JSON.stringify(extra),
      ).toBe(false);
    }
  });

  it("rejects invalid level, matricule, phone and email values", () => {
    expect(v.safeParse(updateMyProfileSchema, { ...base, level: "PhD" }).success).toBe(false);
    expect(
      v.safeParse(updateMyProfileSchema, { ...base, studentNumber: "bad number!" }).success,
    ).toBe(false);
    expect(v.safeParse(updateMyProfileSchema, { ...base, phone: "abc" }).success).toBe(false);
    expect(v.safeParse(updateMyProfileSchema, { ...base, email: "nope" }).success).toBe(false);
    expect(v.safeParse(updateMyProfileSchema, { ...base, name: " " }).success).toBe(false);
  });
});

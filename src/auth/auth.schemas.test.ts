import { describe, expect, it } from "vitest";
import * as v from "valibot";
import { loginSchema } from "./auth.functions";

/** Module 1 — authentication input validation (connexion). */
describe("loginSchema", () => {
  it("accepts valid credentials and normalizes the email (trim + lowercase)", () => {
    const result = v.safeParse(loginSchema, {
      email: "  Student@Univ.EDU ",
      password: "password123",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output.email).toBe("student@univ.edu");
      expect(result.output.password).toBe("password123");
    }
  });

  it("rejects empty and malformed emails and an empty password", () => {
    for (const input of [
      { email: "", password: "password123" },
      { email: "not-an-email", password: "password123" },
      { email: "student@univ.edu", password: "" },
      { email: "student@univ.edu" },
    ]) {
      expect(v.safeParse(loginSchema, input).success, JSON.stringify(input)).toBe(false);
    }
  });
});

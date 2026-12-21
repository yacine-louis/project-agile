import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.server";

describe("hashPassword / verifyPassword", () => {
  it("hashes in the scrypt:N:r:p:salt:hash format without the raw password", async () => {
    const hash = await hashPassword("password123");
    expect(hash).toMatch(/^scrypt:16384:8:1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(hash).not.toContain("password123");
  });

  it("verifies the correct password and rejects a wrong one", async () => {
    const hash = await hashPassword("password123");
    await expect(verifyPassword("password123", hash)).resolves.toBe(true);
    await expect(verifyPassword("password124", hash)).resolves.toBe(false);
    await expect(verifyPassword("", hash)).resolves.toBe(false);
  });

  it("uses a random salt — two hashes of the same password differ", async () => {
    const [a, b] = await Promise.all([
      hashPassword("password123"),
      hashPassword("password123"),
    ]);
    expect(a).not.toBe(b);
    await expect(verifyPassword("password123", a)).resolves.toBe(true);
    await expect(verifyPassword("password123", b)).resolves.toBe(true);
  });

  it("returns false for malformed stored hashes instead of throwing user-facing errors", async () => {
    await expect(verifyPassword("x", "")).resolves.toBe(false);
    await expect(verifyPassword("x", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("x", "bcrypt:16384:8:1:aaa:bbb")).resolves.toBe(false);
    await expect(verifyPassword("x", "scrypt:16384:8:1:onlyfive")).resolves.toBe(false);
  });
});

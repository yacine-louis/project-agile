import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicUser, Role } from "./roles";

// Mock the session module so `requirePermission` can be tested without a
// DB or cookies. `authorize.server` imports it dynamically.
const getSessionUser = vi.fn<() => Promise<PublicUser | null>>();
vi.mock("./session.server", () => ({ getSessionUser }));

const {
  assertPermission,
  assertRole,
  assertCanAccessGraduation,
  assertCanAccessProject,
  assertCanEvaluateGraduation,
  assertCanManageOwnSubject,
  requirePermission,
  ForbiddenError,
  UnauthorizedError,
} = await import("./authorize.server");

function user(role: Role, id = "u1"): PublicUser {
  return { id, email: `${id}@univ.edu`, name: id, role, isActive: true };
}

describe("assertPermission", () => {
  it("returns the user when the role holds the permission", () => {
    const boss = user("responsable");
    expect(assertPermission(boss, "users:assignRole")).toBe(boss);
    expect(assertPermission(user("student"), "profile:readOwn")).toBeDefined();
  });

  it("throws 401 UnauthorizedError when unauthenticated", () => {
    expect(() => assertPermission(null, "profile:readOwn")).toThrow(
      UnauthorizedError,
    );
    try {
      assertPermission(null, "profile:readOwn");
    } catch (e) {
      expect(e).toMatchObject({ status: 401 });
    }
  });

  it("throws 403 ForbiddenError naming the missing permission", () => {
    expect(() => assertPermission(user("student"), "users:read")).toThrow(
      ForbiddenError,
    );
    expect(() => assertPermission(user("student"), "users:read")).toThrow(
      /users:read|Lister les comptes/,
    );
    expect(() => assertPermission(user("teacher"), "assignments:manage")).toThrow(
      ForbiddenError,
    );
    try {
      assertPermission(user("supervisor"), "statistics:read");
    } catch (e) {
      expect(e).toMatchObject({ status: 403 });
    }
  });
});

describe("assertRole", () => {
  it("accepts any of the allowed roles and rejects others", () => {
    expect(assertRole(user("teacher"), "teacher", "supervisor").role).toBe("teacher");
    expect(() => assertRole(user("student"), "teacher")).toThrow(ForbiddenError);
    expect(() => assertRole(null, "teacher")).toThrow(UnauthorizedError);
  });
});

describe("ownership assertions", () => {
  it("assertCanManageOwnSubject rejects managing someone else's subject", () => {
    expect(() =>
      assertCanManageOwnSubject({ id: "t1", role: "teacher" }, "t1"),
    ).not.toThrow();
    expect(() =>
      assertCanManageOwnSubject({ id: "t1", role: "teacher" }, "t2"),
    ).toThrow(ForbiddenError);
  });

  it("assertCanAccessProject rejects unassigned supervisors and non-members", () => {
    const project = { supervisorId: "sup1", memberIds: ["stu1"] };
    expect(() =>
      assertCanAccessProject({ id: "sup1", role: "supervisor" }, project),
    ).not.toThrow();
    expect(() =>
      assertCanAccessProject({ id: "sup2", role: "supervisor" }, project),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanAccessProject({ id: "stu2", role: "student" }, project),
    ).toThrow(ForbiddenError);
  });

  it("assertCanAccessGraduation enforces graduation ownership", () => {
    const graduation = {
      teamMemberIds: ["stu1"],
      juryUserIds: ["t1"],
      supervisorId: "sup1",
    };
    expect(() =>
      assertCanAccessGraduation({ id: "stu1", role: "student" }, graduation),
    ).not.toThrow();
    expect(() =>
      assertCanAccessGraduation({ id: "t1", role: "teacher" }, graduation),
    ).not.toThrow();
    expect(() =>
      assertCanAccessGraduation({ id: "boss", role: "responsable" }, graduation),
    ).not.toThrow();
    expect(() =>
      assertCanAccessGraduation({ id: "stu2", role: "student" }, graduation),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanAccessGraduation({ id: "t2", role: "teacher" }, graduation),
    ).toThrow(ForbiddenError);
  });

  it("assertCanEvaluateGraduation requires jury membership", () => {
    expect(() =>
      assertCanEvaluateGraduation({ id: "t1", role: "teacher" }, ["t1", "sup1"]),
    ).not.toThrow();
    expect(() =>
      assertCanEvaluateGraduation({ id: "t2", role: "teacher" }, ["t1", "sup1"]),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanEvaluateGraduation({ id: "boss", role: "responsable" }, ["t1"]),
    ).toThrow(ForbiddenError);
  });
});

describe("requirePermission (server-side enforcement via session)", () => {
  beforeEach(() => getSessionUser.mockReset());

  it("resolves the session user when permitted", async () => {
    const boss = user("responsable");
    getSessionUser.mockResolvedValue(boss);
    await expect(requirePermission("users:read")).resolves.toBe(boss);
  });

  it("rejects an authenticated student calling an admin operation", async () => {
    getSessionUser.mockResolvedValue(user("student"));
    await expect(requirePermission("users:read")).rejects.toThrow(ForbiddenError);
    await expect(requirePermission("accessControl:read")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("rejects unauthenticated calls with 401", async () => {
    getSessionUser.mockResolvedValue(null);
    await expect(requirePermission("profile:readOwn")).rejects.toThrow(
      UnauthorizedError,
    );
  });
});

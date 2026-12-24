import { describe, expect, it } from "vitest";
import {
  PERMISSION_LABELS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  canAccessGraduation,
  canAccessProject,
  canEvaluateGraduation,
  canManageOwnSubject,
  hasPermission,
  permissionsForRole,
  type PermissionSubject,
} from "./permissions";
import { ROLES, type Role } from "./roles";

const ADMIN_PERMISSIONS = [
  "users:read",
  "users:create",
  "users:update",
  "users:assignRole",
  "users:setActive",
  "accessControl:read",
  "subjects:validate",
  "subjects:publish",
  "assignments:manage",
  "defenses:manage",
  "defenses:publishResults",
  "dashboard:readAll",
  "statistics:read",
  "exports:generate",
] as const;

describe("permission catalog integrity", () => {
  it("has unique ids with a label and module for every permission", () => {
    const ids = PERMISSIONS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const permission of PERMISSIONS) {
      expect(permission.module.length).toBeGreaterThan(0);
      expect(PERMISSION_LABELS[permission.id]).toBe(permission.label);
    }
  });

  it("assigns every catalog permission to at least one role, with no duplicates", () => {
    const assigned = ROLES.flatMap((role) => permissionsForRole(role));
    for (const permission of PERMISSIONS) {
      expect(assigned).toContain(permission.id);
    }
    for (const role of ROLES) {
      const own = permissionsForRole(role);
      expect(new Set(own).size).toBe(own.length);
      for (const permission of own) {
        expect(PERMISSIONS.map((p) => p.id)).toContain(permission);
      }
    }
  });

  it("defines permissions for exactly the four roles of Module 1", () => {
    expect(ROLES).toEqual(["student", "teacher", "supervisor", "responsable"]);
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([...ROLES].sort());
  });
});

describe("role matrix boundaries (acceptance criteria)", () => {
  it("students cannot access any administrative functionality", () => {
    for (const permission of ADMIN_PERMISSIONS) {
      expect(hasPermission("student", permission), permission).toBe(false);
    }
    expect(hasPermission("student", "projects:readAll")).toBe(false);
  });

  it("students keep their self-service and own-project permissions", () => {
    for (const permission of [
      "profile:readOwn",
      "profile:updateOwn",
      "subjects:readCatalog",
      "teams:create",
      "applications:create",
      "projects:readOwn",
      "documents:uploadOwn",
      "defenses:submitFinalOwn",
    ] as const) {
      expect(hasPermission("student", permission), permission).toBe(true);
    }
  });

  it("teachers can manage subject proposals but hold no admin permission", () => {
    expect(hasPermission("teacher", "subjects:create")).toBe(true);
    expect(hasPermission("teacher", "subjects:updateOwn")).toBe(true);
    expect(hasPermission("teacher", "subjects:deleteOwn")).toBe(true);
    for (const permission of ADMIN_PERMISSIONS) {
      expect(hasPermission("teacher", permission), permission).toBe(false);
    }
  });

  it("supervisors can access supervised projects and validate their deliverables", () => {
    expect(hasPermission("supervisor", "projects:readSupervised")).toBe(true);
    expect(hasPermission("supervisor", "documents:reviewSupervised")).toBe(true);
    expect(hasPermission("supervisor", "statistics:readSupervised")).toBe(true);
    // …but not another supervisor's scope or global admin:
    expect(hasPermission("supervisor", "projects:readAll")).toBe(false);
    expect(hasPermission("supervisor", "projects:readOwn")).toBe(false);
    expect(hasPermission("supervisor", "statistics:read")).toBe(false);
  });

  it("the PFE manager holds every administrative permission", () => {
    for (const permission of ADMIN_PERMISSIONS) {
      expect(hasPermission("responsable", permission), permission).toBe(true);
    }
    expect(hasPermission("responsable", "users:assignRole")).toBe(true);
  });

  it("only the PFE manager can assign roles (`users:assignRole`)", () => {
    const allowed: Role[] = ROLES.filter((role) =>
      hasPermission(role, "users:assignRole"),
    );
    expect(allowed).toEqual(["responsable"]);
  });
});

describe("canManageOwnSubject — teachers manage only their own proposals", () => {
  const teacher = (id: string): PermissionSubject => ({ id, role: "teacher" });

  it("allows the owning teacher/supervisor", () => {
    expect(canManageOwnSubject(teacher("t1"), "t1")).toBe(true);
    expect(canManageOwnSubject({ id: "s1", role: "supervisor" }, "s1")).toBe(true);
  });

  it("rejects another teacher's proposals and roles without the permission", () => {
    expect(canManageOwnSubject(teacher("t1"), "t2")).toBe(false);
    expect(canManageOwnSubject({ id: "stu", role: "student" }, "stu")).toBe(false);
    // Even the manager does not manage someone else's proposal via this rule
    // (validation is `subjects:validate`, a separate permission).
    expect(canManageOwnSubject({ id: "boss", role: "responsable" }, "t1")).toBe(false);
  });
});

describe("canAccessProject — assigned projects only", () => {
  const project = { supervisorId: "sup1", memberIds: ["stu1", "stu2"] };

  it("allows the assigned supervisor and student team members", () => {
    expect(canAccessProject({ id: "sup1", role: "supervisor" }, project)).toBe(true);
    expect(canAccessProject({ id: "stu1", role: "student" }, project)).toBe(true);
  });

  it("rejects other supervisors, non-member students and teachers", () => {
    expect(canAccessProject({ id: "sup2", role: "supervisor" }, project)).toBe(false);
    expect(canAccessProject({ id: "stu3", role: "student" }, project)).toBe(false);
    expect(canAccessProject({ id: "t1", role: "teacher" }, project)).toBe(false);
  });

  it("allows the PFE manager on any project, and nobody when unassigned", () => {
    expect(canAccessProject({ id: "boss", role: "responsable" }, project)).toBe(true);
    const unassigned = { supervisorId: null, memberIds: [] as string[] };
    expect(canAccessProject({ id: "sup1", role: "supervisor" }, unassigned)).toBe(false);
    expect(canAccessProject({ id: "boss", role: "responsable" }, unassigned)).toBe(true);
  });
});

describe("Module 5 graduation ownership", () => {
  const graduation = {
    teamMemberIds: ["stu1", "stu2"],
    juryUserIds: ["t1", "sup1"],
    supervisorId: "sup1",
  };

  it("canEvaluateGraduation allows only assigned teachers/supervisors", () => {
    expect(canEvaluateGraduation({ id: "t1", role: "teacher" }, graduation.juryUserIds)).toBe(true);
    expect(canEvaluateGraduation({ id: "sup1", role: "supervisor" }, graduation.juryUserIds)).toBe(true);
    expect(canEvaluateGraduation({ id: "t2", role: "teacher" }, graduation.juryUserIds)).toBe(false);
    expect(canEvaluateGraduation({ id: "stu1", role: "student" }, graduation.teamMemberIds)).toBe(false);
    expect(canEvaluateGraduation({ id: "boss", role: "responsable" }, graduation.juryUserIds)).toBe(false);
  });

  it("canAccessGraduation allows manager, team students, assigned jury and supervisor", () => {
    expect(canAccessGraduation({ id: "boss", role: "responsable" }, graduation)).toBe(true);
    expect(canAccessGraduation({ id: "stu1", role: "student" }, graduation)).toBe(true);
    expect(canAccessGraduation({ id: "t1", role: "teacher" }, graduation)).toBe(true);
    expect(canAccessGraduation({ id: "sup1", role: "supervisor" }, graduation)).toBe(true);
  });

  it("canAccessGraduation rejects unrelated users", () => {
    expect(canAccessGraduation({ id: "stu3", role: "student" }, graduation)).toBe(false);
    expect(canAccessGraduation({ id: "t2", role: "teacher" }, graduation)).toBe(false);
    expect(canAccessGraduation({ id: "sup2", role: "supervisor" }, graduation)).toBe(false);
    expect(
      canAccessGraduation(
        { id: "sup2", role: "supervisor" },
        { ...graduation, supervisorId: null },
      ),
    ).toBe(false);
  });
});

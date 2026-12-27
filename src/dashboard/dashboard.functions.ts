import { createServerFn } from "@tanstack/react-start";
import type { Role } from "~/auth/roles";
import type {
  ManagerDashboardDTO,
  StudentDashboardDTO,
  SupervisorDashboardDTO,
  TeacherDashboardDTO,
} from "./dashboard.constants";

/**
 * Module 6 — server functions for the role-based dashboards.
 *
 * Each endpoint resolves the session user and asserts the expected role;
 * the service layer re-checks the role + permission and calls the scoped
 * Module 2–5 read services. No endpoint accepts a role/user parameter, so a
 * caller cannot request another role's dashboard.
 */

async function requireRole(...roles: Role[]) {
  const { getSessionUser } = await import("~/auth/session.server");
  const { assertRole } = await import("~/auth/authorize.server");
  return assertRole(await getSessionUser(), ...roles);
}

export const getStudentDashboardFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<StudentDashboardDTO> => {
  const actor = await requireRole("student");
  const { db } = await import("~/db/client");
  const { getStudentDashboard } = await import("./dashboard.service.server");
  return getStudentDashboard(db, actor);
});

export const getTeacherDashboardFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<TeacherDashboardDTO> => {
  const actor = await requireRole("teacher");
  const { db } = await import("~/db/client");
  const { getTeacherDashboard } = await import("./dashboard.service.server");
  return getTeacherDashboard(db, actor);
});

export const getSupervisorDashboardFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<SupervisorDashboardDTO> => {
  const actor = await requireRole("supervisor");
  const { db } = await import("~/db/client");
  const { getSupervisorDashboard } = await import("./dashboard.service.server");
  return getSupervisorDashboard(db, actor);
});

export const getManagerDashboardFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<ManagerDashboardDTO> => {
  const actor = await requireRole("responsable");
  const { db } = await import("~/db/client");
  const { getManagerDashboard } = await import("./dashboard.service.server");
  return getManagerDashboard(db, actor);
});

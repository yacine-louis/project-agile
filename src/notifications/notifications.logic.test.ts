import { describe, expect, it } from "vitest";
import {
  classifyDeadline,
  deadlineDedupeKey,
  formatNotificationDate,
} from "./notifications.logic";

describe("Module 6 — notification logic", () => {
  const now = new Date("2026-12-24T12:00:00.000Z");
  const hour = 60 * 60 * 1000;

  it("classifies past deadlines as overdue", () => {
    expect(classifyDeadline(new Date(now.getTime() - hour), now)).toBe(
      "overdue",
    );
  });

  it("classifies deadlines within the reminder window as due soon", () => {
    expect(classifyDeadline(new Date(now.getTime() + hour), now)).toBe(
      "due_soon",
    );
    expect(classifyDeadline(new Date(now.getTime() + 3 * 24 * hour), now)).toBe(
      "due_soon",
    );
  });

  it("ignores deadlines beyond the reminder window", () => {
    expect(classifyDeadline(new Date(now.getTime() + 4 * 24 * hour), now)).toBe(
      null,
    );
  });

  it("builds stable dedupe keys", () => {
    expect(deadlineDedupeKey("milestone_due_soon", "m1")).toBe(
      "milestone_due_soon:m1",
    );
    expect(deadlineDedupeKey("graduation_upcoming", "g1")).toBe(
      "graduation_upcoming:g1",
    );
  });

  it("formats dates in French", () => {
    expect(formatNotificationDate(new Date("2027-06-15T09:00:00.000Z"))).toBe(
      "15/06/2027",
    );
  });
});

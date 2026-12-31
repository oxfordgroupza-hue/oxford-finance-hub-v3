import { describe, expect, it } from "vitest";
import {
  isAssignableOfficeStaff,
  type OfficeAssignmentCandidate,
} from "./office-assignment";

const now = new Date("2026-12-31T09:00:00.000Z");

function candidate(
  overrides: Partial<OfficeAssignmentCandidate> = {},
): OfficeAssignmentCandidate {
  return {
    roleKeys: new Set(["case_reviewer"]),
    permissionKeys: new Set(["applications.view", "applications.edit"]),
    deniedPermissionKeys: new Set(),
    suspensions: [],
    ...overrides,
  };
}

describe("Office application assignment eligibility", () => {
  it("allows active staff with both required permissions", () => {
    expect(isAssignableOfficeStaff(candidate(), now)).toBe(true);
  });

  it("rejects staff who are denied either required permission", () => {
    expect(
      isAssignableOfficeStaff(
        candidate({
          deniedPermissionKeys: new Set(["applications.view"]),
        }),
        now,
      ),
    ).toBe(false);
    expect(
      isAssignableOfficeStaff(
        candidate({
          deniedPermissionKeys: new Set(["applications.edit"]),
        }),
        now,
      ),
    ).toBe(false);
  });

  it("rejects an account whose active suspension blocks its workspace access", () => {
    expect(
      isAssignableOfficeStaff(
        candidate({
          suspensions: [{ suspendedAt: new Date("2026-12-30T09:00:00.000Z") }],
        }),
        now,
      ),
    ).toBe(false);
  });

  it("allows assignment after a suspension is lifted", () => {
    expect(
      isAssignableOfficeStaff(
        candidate({
          suspensions: [
            {
              suspendedAt: new Date("2026-12-30T09:00:00.000Z"),
              liftedAt: new Date("2026-12-31T08:00:00.000Z"),
            },
          ],
        }),
        now,
      ),
    ).toBe(true);
  });

  it("allows assignment after a time-limited suspension has expired", () => {
    expect(
      isAssignableOfficeStaff(
        candidate({
          suspensions: [
            {
              suspendedAt: new Date("2026-12-30T09:00:00.000Z"),
              endsAt: new Date("2026-12-31T08:00:00.000Z"),
            },
          ],
        }),
        now,
      ),
    ).toBe(true);
  });

  it("does not let the Super Administrator role bypass an active suspension", () => {
    expect(
      isAssignableOfficeStaff(
        candidate({
          roleKeys: new Set(["super_administrator"]),
          suspensions: [{ suspendedAt: new Date("2026-12-30T09:00:00.000Z") }],
        }),
        now,
      ),
    ).toBe(false);
  });
});

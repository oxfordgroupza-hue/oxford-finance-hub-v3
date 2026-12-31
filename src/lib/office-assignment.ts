import { isSuspended, type SubjectSuspension } from "./access-control";

export type OfficeAssignmentCandidate = {
  roleKeys: ReadonlySet<string>;
  permissionKeys: ReadonlySet<string>;
  deniedPermissionKeys: ReadonlySet<string>;
  suspensions: readonly SubjectSuspension[];
};

/**
 * Assignment eligibility must match effective Office access. A database account
 * can remain status=active while an unlifted, unexpired suspension blocks its
 * session; such a user must not receive work they cannot open or process.
 */
export function isAssignableOfficeStaff(
  candidate: OfficeAssignmentCandidate,
  now: Date,
): boolean {
  if (isSuspended(candidate.suspensions, now)) return false;

  if (candidate.roleKeys.has("super_administrator")) return true;

  return (
    candidate.permissionKeys.has("applications.view") &&
    candidate.permissionKeys.has("applications.edit") &&
    !candidate.deniedPermissionKeys.has("applications.view") &&
    !candidate.deniedPermissionKeys.has("applications.edit")
  );
}

/**
 * Company role hierarchy — keep in sync with Api/Utils/Security.js (the server enforces it).
 *   Admin   → creates/manages HR, Manager, User
 *   HR      → creates/manages Manager, User
 *   Manager → creates/manages HR, User
 *   User    → only their own profile
 * To add a new role later: add it to ROLES and list it under whoever manages it in MANAGES.
 */
export const ROLES = {
  1: { label: 'Admin', desc: 'Administration' },
  2: { label: 'HR', desc: 'Human Resources' },
  3: { label: 'Manager', desc: 'Operations Manager' },
  4: { label: 'Recruiter', desc: 'Staff' },
  5: { label: 'Candidate', desc: 'Signs in to see their own application' },
  6: { label: 'Calling', desc: 'Phone only, on one company number' },
  7: { label: 'Sub Admin', desc: 'Everything an Admin does, except Admin accounts' },
};
/** Sub Admin: an Admin account (type 1) marked sub_admin; shown as type 7 in user lists. */
export const SUB_ADMIN = 7;

export const MANAGES = {
  1: [2, 3, 4, 5, 6], // only an Admin creates Calling users (they get a company number)
  2: [3, 4, 5],
  3: [2, 4, 5], // Managers also create and manage HR accounts
};

export const getCurrentUserType = () =>
  parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0;

/** Roles the given user type can create, view and edit. */
export const manageableTypes = (actorType) => {
  // Sales staff bring candidates in, so they can create Candidate logins
  if (Number(actorType) === 4 && Number(actorType) === getCurrentUserType() && getCurrentUserTeam() === 'SALES') return [5];
  // only the main Admin adds and manages Sub Admins
  if (Number(actorType) === 1 && getCurrentUserType() === 1 && !isSubAdmin()) return [SUB_ADMIN, ...MANAGES[1]];
  return MANAGES[Number(actorType)] || [];
};
export const isCandidateUser = () => getCurrentUserType() === 5;
/** Calling users (type 6) only have the phone app, on the one number an Admin gave them. */
export const CALLING_TYPE = 6;
export const isCallingUser = () => getCurrentUserType() === CALLING_TYPE;

export const canManageType = (actorType, targetType) =>
  manageableTypes(actorType).includes(Number(targetType));

export const roleLabel = (type) => ROLES[Number(type)]?.label || `Type ${type}`;

// Departments a User (type 4) can belong to — each works one step of the candidate pipeline
export const TEAMS = [
  { id: 'SALES', label: 'Sales' },
  { id: 'COMPLIANCE', label: 'Compliance' },
  { id: 'RESUME', label: 'Resume' },
  { id: 'MARKETING', label: 'Marketing' },
  // office departments: no step of the candidate pipeline
  { id: 'IT', label: 'IT', office: true },
  { id: 'SUPPORT', label: 'Support', office: true },
  { id: 'SOCIAL', label: 'Social Media', office: true },
  { id: 'BGC', label: 'BGC', office: true }, // background checks
];
/** IT, Support and Social Media: staff who do not work with candidates. */
export const isOfficeTeam = (id) => !!TEAMS.find((t) => t.id === String(id || '').toUpperCase())?.office;
export const teamLabel = (id) => TEAMS.find((t) => t.id === String(id || '').toUpperCase())?.label || 'No department';

export const getCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem('userdata') || '{}') || {};
  } catch (e) {
    return {};
  }
};
export const getCurrentUserTeam = () => {
  const t = String(getCurrentUser().team || '').toUpperCase();
  return TEAMS.some((x) => x.id === t) ? t : null;
};
export const isManagementType = (type) => [1, 2, 3, 7].includes(Number(type));
/** Signed in as a Sub Admin (an Admin who cannot manage Admin accounts). */
export const isSubAdmin = () => getCurrentUserType() === 1 && Number(getCurrentUser().sub_admin) === 1;
/** My role's name, with Sub Admin told apart from Admin. */
/** Users → Login History: Admin and Sub Admin only (a Sub Admin is an Admin account, type 1). The server checks the same. */
export const canSeeLoginHistory = () => getCurrentUserType() === 1;
/** Auto Apply (Claude applies to jobs, the CV for Auto Apply): Admin and Sub Admin only. The server checks the same. */
export const canUseAutoApply = () => getCurrentUserType() === 1;
export const myRoleLabel = () => (isSubAdmin() ? 'Sub Admin' : roleLabel(getCurrentUserType()));
export const isSalesUser = () => getCurrentUserType() === 4 && getCurrentUserTeam() === 'SALES';

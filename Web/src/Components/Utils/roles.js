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
};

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
];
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
export const isManagementType = (type) => [1, 2, 3].includes(Number(type));
export const isSalesUser = () => getCurrentUserType() === 4 && getCurrentUserTeam() === 'SALES';

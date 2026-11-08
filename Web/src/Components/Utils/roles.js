/**
 * Company role hierarchy — keep in sync with Api/Utils/Security.js (the server enforces it).
 *   Admin   → creates/manages HR, Manager, User
 *   HR      → creates/manages Manager, User
 *   Manager → creates/manages User
 *   User    → only their own profile
 * To add a new role later: add it to ROLES and list it under whoever manages it in MANAGES.
 */
export const ROLES = {
  1: { label: 'Admin', icon: '🛡️', desc: 'Administration' },
  2: { label: 'HR', icon: '💼', desc: 'Human Resources' },
  3: { label: 'Manager', icon: '👔', desc: 'Operations Manager' },
  4: { label: 'User', icon: '👤', desc: 'Staff / Sales / Lead Gen' },
};

export const MANAGES = {
  1: [2, 3, 4],
  2: [3, 4],
  3: [4],
};

export const getCurrentUserType = () =>
  parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0;

/** Roles the given user type can create, view and edit. */
export const manageableTypes = (actorType) => MANAGES[Number(actorType)] || [];

export const canManageType = (actorType, targetType) =>
  manageableTypes(actorType).includes(Number(targetType));

export const roleLabel = (type) => ROLES[Number(type)]?.label || `Type ${type}`;

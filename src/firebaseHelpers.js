// src/utils/firebaseHelpers.js

export const normalizeUID = (uid) => {
  if (!uid) return "";
  return String(uid).trim().toLowerCase();
};

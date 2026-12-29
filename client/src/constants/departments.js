/**
 * Shared list of Sugam Hospital's 18 departments, sorted alphabetically.
 * Exact string spelling matches Supabase users.department and tokens.department.
 */
const RAW_DEPARTMENTS = [
  'ENT',
  'Paediatrics',
  'Orthopaedics',
  'Neurology',
  'Dentistry',
  'Nephrology',
  'Rheumatology',
  'General Medicine',
  'Robotic Surgery',
  'Psychiatry',
  'Dermatology',
  'Plastic Surgery',
  'Obstetrics & Gynaecology',
  'Neuro Surgery',
  'Surgical Oncology',
  'Diabetology',
  'Cardiology',
  'Family Medicine',
];

export const DEPARTMENTS = [...RAW_DEPARTMENTS].sort((a, b) => a.localeCompare(b));

export const DEPARTMENT_COUNT = DEPARTMENTS.length;

/**
 * Exact-match department validation (no case-insensitive guessing).
 */
export function isValidDepartment(department) {
  return typeof department === 'string' && DEPARTMENTS.includes(department);
}

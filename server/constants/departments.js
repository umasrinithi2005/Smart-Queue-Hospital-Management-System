/**
 * Authoritative list of Sugam Hospital's 18 departments, sorted alphabetically.
 * Must match client/src/constants/departments.js and Supabase department values exactly.
 */
const DEPARTMENTS = [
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
].sort((a, b) => a.localeCompare(b));

function isValidDepartment(department) {
  return typeof department === 'string' && DEPARTMENTS.includes(department);
}

module.exports = {
  DEPARTMENTS,
  DEPARTMENT_COUNT: DEPARTMENTS.length,
  isValidDepartment,
};

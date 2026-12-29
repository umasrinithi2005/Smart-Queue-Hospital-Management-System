/**
 * Single source of truth for hospital branding and public contact details.
 * Empty strings ("") are intentionally hidden throughout the UI until filled in.
 */
export const HOSPITAL = {
  name: 'Sugam Hospital',
  shortName: 'Sugam Hospital',
  tagline: 'Book your token online. Skip the queue.',
  caption: 'Online Queue and Appointments',
  address: '', // FILL IN
  phone: '', // FILL IN
  emergencyPhone: '', // FILL IN
  email: '', // FILL IN
  opdTimings: '', // FILL IN
  website: '', // FILL IN
  mapsUrl: '', // FILL IN
  logoPath: '/sugam-logo.png',
};

const PUBLIC_INFO_KEYS = [
  'name',
  'shortName',
  'tagline',
  'address',
  'phone',
  'emergencyPhone',
  'email',
  'opdTimings',
  'website',
  'mapsUrl',
];

/**
 * Returns only non-empty string values from HOSPITAL for passing to the AI assistant.
 */
export function getPublicHospitalInfo() {
  const info = {};
  for (const key of PUBLIC_INFO_KEYS) {
    const val = typeof HOSPITAL[key] === 'string' ? HOSPITAL[key].trim() : '';
    if (val) {
      info[key] = val;
    }
  }
  return info;
}

export function getEmergencyNoticeText() {
  const emergencyPhone = HOSPITAL.emergencyPhone.trim();
  return emergencyPhone
    ? `For emergencies, call ${emergencyPhone} or visit the Emergency Department.`
    : 'For emergencies, visit the Emergency Department immediately.';
}

export default HOSPITAL;

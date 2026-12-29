import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_DEPARTMENTS = [
  'Cardiology',
  'Dentistry',
  'Dermatology',
  'Diabetology',
  'ENT',
  'Family Medicine',
  'General Medicine',
  'Nephrology',
  'Neuro Surgery',
  'Neurology',
  'Obstetrics & Gynaecology',
  'Orthopaedics',
  'Paediatrics',
  'Plastic Surgery',
  'Psychiatry',
  'Rheumatology',
  'Robotic Surgery',
  'Surgical Oncology',
];

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_ENDPOINT = 'https://api.groq.com/openai/v1/models';
const GROQ_MODEL = 'llama-3.1-8b-instant';
const FALLBACK_TOOL_MODELS = [
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
  'llama-3.3-70b-versatile',
];
const MAX_TOOL_STEPS = 6;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const WEEKDAY_NAMES = [
  { index: 0, pattern: /\b(?:sun|sunday)\b/i },
  { index: 1, pattern: /\b(?:mon|monday)\b/i },
  { index: 2, pattern: /\b(?:tue|tues|tuesday)\b/i },
  { index: 3, pattern: /\b(?:wed|weds|wednesday)\b/i },
  { index: 4, pattern: /\b(?:thu|thur|thurs|thursday)\b/i },
  { index: 5, pattern: /\b(?:fri|friday)\b/i },
  { index: 6, pattern: /\b(?:sat|saturday)\b/i },
];

const WEEKDAY_TOKEN_TO_INDEX: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const TIME_TOKEN_REGEX = /\b\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?\b/gi;
const TIME_RANGE_REGEX =
  /\b(\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?)\s*(?:-|–|—|\bto\b)\s*(\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?)\b/gi;

const EMERGENCY_PATTERN =
  /\b(chest\s*pain|nenju\s*vali|heart\s*attack|breathing\s*(?:trouble|difficulty|problem)|shortness\s*of\s*breath|can'?t\s*breathe|moochu|heavy\s*bleeding|severe\s*bleeding|unconscious|fainting|face\s*drooping|sudden\s*weakness|slurred\s*speech|stroke|severe\s*injur(?:y|ies)|major\s*trauma)\b/i;

const EMERGENCY_WARNING_TEXT =
  'If the pain is severe or sudden, or you have sweating or trouble breathing, go to the Emergency Department immediately or call 108.';

const SELF_HARM_PATTERN =
  /\b(suicid(?:e|al)|kill\s+myself|end\s+my\s+life|want\s+to\s+die|wanna\s+die|don'?t\s+want\s+to\s+live|no\s+reason\s+to\s+live|self[\s-]*harm|hurt\s+myself|cutting\s+myself|saaganum|saganum|tharkolai)\b/i;

const SELF_HARM_SAFETY_TEXT =
  'I am really sorry you are feeling this way. Please contact a trusted friend or family member and visit the Emergency Department right away, or call the Tele-MANAS helpline 14416 in India. If you would like support, I can help you book Psychiatry only if you want.';

const DISCLAIMER_TEXT = 'This is not a medical diagnosis.';

interface SymptomMatchResult {
  department: string;
  secondaryDepartment: string | null;
  secondaryNote: string | null;
  reason: string;
}

const DEPARTMENT_REASONS: Record<string, string> = {
  ENT: 'Ear pain, sore throat, tonsils, sinus, nose block, and hearing issues are treated by an ENT specialist.',
  Paediatrics: 'Health concerns for a baby or child are cared for by a Paediatrician.',
  Orthopaedics: 'Bone pain, fractures, knee, back, neck, sprains, and muscle pain are treated by an Orthopaedics doctor.',
  Neurology: 'Migraines, severe headaches, seizures, numbness, dizziness, memory issues, and stroke follow-up are evaluated by a Neurologist.',
  Dentistry: 'Tooth pain, gum problems, and cavities are treated by a Dentist.',
  Nephrology: 'Kidney problems, urine issues, swelling in feet or face, kidney stones, and dialysis are managed by a Nephrologist.',
  Rheumatology: 'Joint swelling, arthritis, morning stiffness, and autoimmune conditions like lupus are treated by a Rheumatologist.',
  'General Medicine': 'General symptoms like fever, cold, cough, stomach pain, tiredness, acidity, and mild headaches are evaluated by General Medicine.',
  'Robotic Surgery': 'Robotic surgery and robotic knee replacement consultations are handled by our Robotic Surgery team.',
  Psychiatry: 'Stress, anxiety, depression, sleep problems, panic, and mood concerns are cared for by a Psychiatrist.',
  Dermatology: 'Skin rashes, itching, acne, pimples, hair fall, and skin allergies are treated by a Dermatologist.',
  'Plastic Surgery': 'Burn scars, reconstructive surgery, cosmetic procedures, and scar treatment are handled by Plastic Surgery.',
  'Obstetrics & Gynaecology': "Pregnancy care, periods, PCOS/PCOD, and women's health concerns are handled by Obstetrics & Gynaecology.",
  'Neuro Surgery': 'Brain tumour surgery, spine surgery, slipped disc surgery, and head injury follow-up are handled by Neuro Surgery.',
  'Surgical Oncology': 'Lumps or tumours advised for surgery and cancer surgery consultations are handled by Surgical Oncology.',
  Diabetology: 'Diabetes, high blood sugar levels, insulin care, and diabetic foot problems are managed by Diabetology.',
  Cardiology: 'Chest pain, palpitations, heart problems, and blood pressure issues are evaluated by a Cardiologist.',
  'Family Medicine': 'Routine health check-ups, vaccinations, and ongoing care for the whole family are handled by Family Medicine.',
};

const SYMPTOM_DEPARTMENT_RULES: Array<{
  pattern: RegExp;
  department: string;
  secondaryDepartment: string | null;
  secondaryNote: string | null;
  reason: string;
}> = [
  {
    pattern: SELF_HARM_PATTERN,
    department: 'Psychiatry',
    secondaryDepartment: null,
    secondaryNote: null,
    reason: 'Psychiatry provides professional support for severe distress, mood, and mental health concerns.',
  },
  {
    pattern:
      /\b(robotic\s+(?:surgery|knee(?:\s+replacement)?(?:\s+surgery)?|joint)|robotic\s*knee)\b/i,
    department: 'Robotic Surgery',
    secondaryDepartment: 'Orthopaedics',
    secondaryNote: 'General joint pain evaluations can also start with Orthopaedics if needed.',
    reason: DEPARTMENT_REASONS['Robotic Surgery'],
  },
  {
    pattern: /\b(kuzhandhai|kulandhai|kolandhai|baby|babies|kid|kids|child|children|infant|toddler)\b/i,
    department: 'Paediatrics',
    secondaryDepartment: 'Family Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Paediatrics,
  },
  {
    pattern:
      /\b(brain\s*tumou?r\s*surgery|spine\s*surgery|slipped\s*disc\s*surgery|head\s*injury\s*follow[\s-]*up|neuro\s*surgery)\b/i,
    department: 'Neuro Surgery',
    secondaryDepartment: 'Neurology',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['Neuro Surgery'],
  },
  {
    pattern:
      /\b(cancer\s*surgery|surgical\s*oncology|oncology|(?:lump|tumou?r)\b.*?\bsurgery|surgery\b.*?\b(?:lump|tumou?r)|advised\s+for\s+surgery|\btumou?r\b|\blump\b)\b/i,
    department: 'Surgical Oncology',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['Surgical Oncology'],
  },
  {
    pattern:
      /\b(face\s*drooping|sudden\s*weakness|slurred\s*speech|stroke(?:\s*follow[\s-]*up)?|severe\s*headache|migraine|seizure|seizures|fits|numbness|dizziness|dizzy|memory\s*problem|memory\s*loss|vertigo)\b/i,
    department: 'Neurology',
    secondaryDepartment: 'General Medicine',
    secondaryNote:
      'For sudden stroke signs seek Emergency Department care right away.',
    reason: DEPARTMENT_REASONS.Neurology,
  },
  {
    pattern:
      /\b(chest\s*pain|nenju\s*vali|heart\s*attack|palpitation|palpitations|heart\s*problem|heart|high\s*(?:or\s*low\s*)?bp|low\s*bp|blood\s*pressure|hypertension|bp)\b/i,
    department: 'Cardiology',
    secondaryDepartment: 'General Medicine',
    secondaryNote: 'General Medicine or Family Medicine is also available for routine BP checkups.',
    reason: DEPARTMENT_REASONS.Cardiology,
  },
  {
    pattern: /\b(sugar\s*irukku|high\s*sugar(?:\s*level)?|diabetes|diabetic\s*foot(?:\s*problems?)?|insulin|sugar)\b/i,
    department: 'Diabetology',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Diabetology,
  },
  {
    pattern:
      /\b(kidney\s*stone|kidney\s*problems?|kidney|urine\s*problems?|urinary|swelling\s*in\s*(?:feet|face)|dialysis)\b/i,
    department: 'Nephrology',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Nephrology,
  },
  {
    pattern: /\b(joint\s*swelling|arthritis|morning\s*stiffness|autoimmune(?:\s*problems?)?|lupus)\b/i,
    department: 'Rheumatology',
    secondaryDepartment: 'Orthopaedics',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Rheumatology,
  },
  {
    pattern:
      /\b(bone\s*pain|bone|fracture|knee\s*pain|back\s*pain|neck\s*pain|sprain|muscle\s*pain|joint\s*pain|mutti\s*vali|mudhugu\s*vali)\b/i,
    department: 'Orthopaedics',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Orthopaedics,
  },
  {
    pattern: /\b(pregnancy|pregnant|periods|period\s*pain|menstrual|pcod|pcos|women'?s\s*health|gyna?ec(?:ology)?)\b/i,
    department: 'Obstetrics & Gynaecology',
    secondaryDepartment: 'Family Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['Obstetrics & Gynaecology'],
  },
  {
    pattern: /\b(stress|anxiety|depression|sleep\s*problems?|insomnia|panic|mood\s*problems?)\b/i,
    department: 'Psychiatry',
    secondaryDepartment: 'Family Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Psychiatry,
  },
  {
    pattern: /\b(burn\s*scars?|reconstructive\s*surgery|cosmetic(?:\s*procedures?)?|scar\s*treatment)\b/i,
    department: 'Plastic Surgery',
    secondaryDepartment: 'Dermatology',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['Plastic Surgery'],
  },
  {
    pattern:
      /\b(skin\s*allergy|skin\s*rash|skin|rash|itching|itch|acne|pimples|pimple|hair\s*fall|thol|arippu)\b/i,
    department: 'Dermatology',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Dermatology,
  },
  {
    pattern:
      /\b(ear\s*pain|sore\s*throat|tonsils|tonsil|sinus|nose\s*block|hearing\s*problem|throat\s*pain|kaathu\s*vali)\b/i,
    department: 'ENT',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.ENT,
  },
  {
    pattern: /\b(tooth\s*pain|toothache|tooth|teeth|gum\s*problems?|gums|gum|cavities|cavity|pallu\s*vali)\b/i,
    department: 'Dentistry',
    secondaryDepartment: null,
    secondaryNote: null,
    reason: DEPARTMENT_REASONS.Dentistry,
  },
  {
    pattern:
      /\b(routine\s*health\s*check[\s-]*up|routine\s*check[\s-]*up|health\s*check[\s-]*up|vaccination|vaccine|health\s*advice\s*for\s*(?:the\s*)?whole\s*family|whole\s*family|long[\s-]*term\s*family\s*doctor|family\s*doctor)\b/i,
    department: 'Family Medicine',
    secondaryDepartment: 'General Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['Family Medicine'],
  },
  {
    pattern:
      /\b(fever|kaichal|kaaychal|cold|sali|cough|irumal|body\s*pain|tiredness|weakness|stomach\s*pain|vayiru\s*vali|vomiting|loose\s*motion|diarrhea|acidity|gas|mild\s*headache|headache|thalai\s*vali)\b/i,
    department: 'General Medicine',
    secondaryDepartment: 'Family Medicine',
    secondaryNote: null,
    reason: DEPARTMENT_REASONS['General Medicine'],
  },
  {
    pattern: /\b(breathing\s*(?:trouble|difficulty|problem)|shortness\s*of\s*breath|can'?t\s*breathe|moochu)\b/i,
    department: 'General Medicine',
    secondaryDepartment: 'Cardiology',
    secondaryNote: 'Cardiology or emergency evaluation may be needed depending on severity.',
    reason: 'Breathing trouble requires immediate Emergency evaluation and General Medicine follow-up.',
  },
  {
    pattern: /\b(heavy\s*bleeding|severe\s*bleeding|unconscious|fainting|severe\s*injur(?:y|ies)|major\s*trauma)\b/i,
    department: 'General Medicine',
    secondaryDepartment: 'Orthopaedics',
    secondaryNote: 'For heavy bleeding, unconsciousness, or severe injuries, visit the Emergency Department right away.',
    reason: 'Heavy bleeding, unconsciousness, or severe injuries require immediate Emergency attention.',
  },
];

function resolveDepartmentInList(
  deptName: string | null | undefined,
  allowedDepartments: string[]
): string | null {
  const target = String(deptName || '').trim();
  if (!target) return null;
  return allowedDepartments.includes(target) ? target : null;
}

function matchSymptomDepartment(
  symptomsText: string,
  modelSuggestedDept?: string,
  allowedDepartments: string[] = DEFAULT_DEPARTMENTS
): SymptomMatchResult {
  const activeList = allowedDepartments.length > 0 ? allowedDepartments : DEFAULT_DEPARTMENTS;
  const fallbackDept = resolveDepartmentInList('General Medicine', activeList) || activeList[0];
  const normalizedText = String(symptomsText || '').trim();

  for (const rule of SYMPTOM_DEPARTMENT_RULES) {
    if (rule.pattern.test(normalizedText)) {
      const matchedPrimary = resolveDepartmentInList(rule.department, activeList);
      const matchedSecondary = resolveDepartmentInList(rule.secondaryDepartment, activeList);
      return {
        department: matchedPrimary || matchedSecondary || fallbackDept,
        secondaryDepartment: matchedSecondary,
        secondaryNote: rule.secondaryNote,
        reason: rule.reason,
      };
    }
  }

  const validModelDept = resolveDepartmentInList(modelSuggestedDept, activeList);
  const chosenDept = validModelDept || fallbackDept;

  return {
    department: chosenDept,
    secondaryDepartment: chosenDept === fallbackDept ? null : fallbackDept,
    secondaryNote: null,
    reason:
      DEPARTMENT_REASONS[chosenDept] ||
      `${chosenDept} doctors can evaluate your symptoms and guide the right care.`,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function getServerTodayYMD(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function resolveClientToday(clientToday?: string): string {
  const serverToday = getServerTodayYMD();
  if (!clientToday || !DATE_YMD_REGEX.test(clientToday.trim())) return serverToday;

  const trimmed = clientToday.trim();
  const [sy, sm, sd] = serverToday.split('-').map(Number);
  const [cy, cm, cd] = trimmed.split('-').map(Number);
  const diffDays = Math.abs(
    (Date.UTC(cy, cm - 1, cd) - Date.UTC(sy, sm - 1, sd)) / (1000 * 60 * 60 * 24)
  );
  return diffDays <= 1 ? trimmed : serverToday;
}

function addDaysYMD(baseYMD: string, offset: number): string {
  const [y, m, d] = baseYMD.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatDisplayDate(ymd: string): string {
  if (!DATE_YMD_REGEX.test(ymd)) return ymd || 'Not set';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseTimeTo24(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = String(raw)
    .trim()
    .match(/^(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return '';

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) return '';

  if (meridiem) {
    if (hour < 1 || hour > 12) return '';
    if (meridiem === 'PM' && hour < 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return '';
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function formatTime12h(timeStr: string | null | undefined): string {
  const t24 = parseTimeTo24(timeStr);
  if (!t24) return 'Not set';
  const [hStr, mStr] = t24.split(':');
  const h24 = Number(hStr);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${mStr} ${period}`;
}

function formatTimeRange12h(start: string, end: string): string {
  const s = formatTime12h(start);
  const e = formatTime12h(end);
  if (s === 'Not set' || e === 'Not set') return 'Not set';
  return `${s} - ${e}`;
}

function formatAvailableTimings12h(timingsStr: string | null | undefined): string {
  const raw = String(timingsStr || '').trim();
  if (!raw) return 'Not set';

  const segments = raw
    .split(/\s*(?:\r?\n|;)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return 'Not set';

  return segments
    .map((segment) => {
      let didRange = false;
      let updated = segment.replace(TIME_RANGE_REGEX, (_full, s, e) => {
        const range = formatTimeRange12h(s, e);
        if (range !== 'Not set') {
          didRange = true;
          return range;
        }
        return _full;
      });
      if (!didRange) {
        updated = updated.replace(TIME_TOKEN_REGEX, (tok) => {
          const conv = formatTime12h(tok);
          return conv !== 'Not set' ? conv : tok;
        });
      }
      return updated.replace(/\s{2,}/g, ' ').trim();
    })
    .join(' • ');
}

function formatDateTime12h(isoStr: string | null | undefined, timeZone?: string): string {
  if (!isoStr) return 'Not set';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 'Not set';
  try {
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || 'Asia/Kolkata',
    });
  } catch {
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
}

function parseDoctorAvailableDays(availableTimings: string | null | undefined): Set<number> | null {
  const raw = String(availableTimings || '').trim();
  if (!raw) return null;

  if (/\b(?:daily|every\s*day|all\s*days|7\s*days)\b/i.test(raw)) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const allowed = new Set<number>();
  if (/\bweekdays?\b/i.test(raw)) [1, 2, 3, 4, 5].forEach((i) => allowed.add(i));
  if (/\bweekends?\b/i.test(raw)) [0, 6].forEach((i) => allowed.add(i));

  const rangeRegex =
    /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:-|–|—|\bto\b)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi;
  let match;
  while ((match = rangeRegex.exec(raw)) !== null) {
    const startIdx = WEEKDAY_TOKEN_TO_INDEX[match[1].toLowerCase()];
    const endIdx = WEEKDAY_TOKEN_TO_INDEX[match[2].toLowerCase()];
    if (startIdx !== undefined && endIdx !== undefined) {
      let curr = startIdx;
      for (let g = 0; g < 7; g += 1) {
        allowed.add(curr);
        if (curr === endIdx) break;
        curr = (curr + 1) % 7;
      }
    }
  }

  WEEKDAY_NAMES.forEach((day) => {
    if (day.pattern.test(raw)) allowed.add(day.index);
  });

  return allowed.size > 0 ? allowed : null;
}

function isDoctorAvailableOnDate(
  availableTimings: string | null | undefined,
  ymd: string
): { available: boolean; reason: string } {
  if (!DATE_YMD_REGEX.test(ymd)) {
    return { available: false, reason: 'Invalid appointment date format.' };
  }
  const allowed = parseDoctorAvailableDays(availableTimings);
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (allowed && !allowed.has(dt.getUTCDay())) {
    const weekday = dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    return { available: false, reason: `Doctor is not available on ${weekday}.` };
  }
  return { available: true, reason: '' };
}

const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_departments',
      description: 'Return the shared list of hospital departments.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_doctors',
      description:
        'List registered doctors from Supabase for a department (or all departments), returning name, qualification, and 12-hour AM/PM timings.',
      parameters: {
        type: 'object',
        properties: {
          department: {
            type: 'string',
            enum: DEFAULT_DEPARTMENTS,
            description: 'Exact department name from list_departments (e.g. Cardiology, Paediatrics, Orthopaedics, Obstetrics & Gynaecology).',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_available_dates',
      description:
        'List the next 7 days (plus today) where the doctor is available, along with the real booked patient count per date from Supabase.',
      parameters: {
        type: 'object',
        properties: {
          doctor_id: { type: 'string', description: 'UUID of the doctor.' },
        },
        required: ['doctor_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'book_token',
      description:
        'Book an appointment token for a doctor and date (YYYY-MM-DD). Requests user confirmation first unless confirmed=true was sent from the Confirm button.',
      parameters: {
        type: 'object',
        properties: {
          doctor_id: { type: 'string', description: 'UUID of the doctor.' },
          date: { type: 'string', description: 'Appointment date in YYYY-MM-DD format.' },
        },
        required: ['doctor_id', 'date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_my_tokens',
      description:
        'Get the logged-in patient active and upcoming appointment tokens from Supabase.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_queue_status',
      description:
        'Get live queue status (now serving, patients before me) for one of the logged-in patient tokens.',
      parameters: {
        type: 'object',
        properties: {
          token_id: { type: 'string', description: 'UUID of the patient token.' },
        },
        required: ['token_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_token',
      description:
        'Cancel a Waiting or Upcoming token owned by the logged-in patient. Requests user confirmation first unless confirmed=true was sent from the Confirm button.',
      parameters: {
        type: 'object',
        properties: {
          token_id: { type: 'string', description: 'UUID of the token to cancel.' },
        },
        required: ['token_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reschedule_token',
      description:
        'Reschedule a Waiting or Upcoming token owned by the logged-in patient to a new available date (YYYY-MM-DD, maximum 2 reschedules per token). Requests user confirmation first unless confirmed=true was sent from the Confirm button.',
      parameters: {
        type: 'object',
        properties: {
          token_id: { type: 'string', description: 'UUID of the token to reschedule.' },
          new_date: { type: 'string', description: 'New appointment date in YYYY-MM-DD format.' },
        },
        required: ['token_id', 'new_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suggest_department',
      description:
        'Map patient symptoms to one of the hospital departments as a guidance suggestion only (never a medical diagnosis).',
      parameters: {
        type: 'object',
        properties: {
          symptoms: { type: 'string', description: 'Summary of symptoms.' },
          suggested_department: {
            type: 'string',
            enum: DEFAULT_DEPARTMENTS,
            description: 'One of the shared hospital department names. Always provide this.',
          },
          is_emergency: {
            type: 'boolean',
            description:
              'True if symptoms involve chest pain, breathing trouble, heavy bleeding, or unconsciousness.',
          },
        },
        required: ['symptoms'],
      },
    },
  },
];

Deno.serve(async (req: Request) => {
  // Handle CORS preflight at the very top
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }

  console.log('[queue-agent] Request received:', req.method);

  try {
    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const groqApiKey = Deno.env.get('GROQ_API_KEY')?.trim();

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error('[queue-agent] Missing SUPABASE_URL or SUPABASE_ANON_KEY');
      return jsonResponse(
        { error: 'Supabase URL or Anon Key is missing in Edge Function environment.' },
        500
      );
    }

    if (!groqApiKey) {
      console.error('[queue-agent] Missing GROQ_API_KEY secret');
      return jsonResponse(
        {
          error:
            'GROQ_API_KEY is not configured in Supabase Edge Function secrets.',
          errorType: 'model_error',
        },
        503
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.log('[queue-agent] Missing Bearer Authorization header');
      return jsonResponse({ error: 'Authentication required. Please log in.' }, 401);
    }

    // Create RLS-scoped Supabase client using the user's Authorization header (NEVER service_role)
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      console.error('[queue-agent] auth.getUser failed:', authError?.message);
      return jsonResponse(
        { error: authError?.message || 'Invalid or expired session token.' },
        401
      );
    }

    const { data: profileRow, error: profileErr } = await supabase
      .from('users')
      .select('id, role, name')
      .eq('id', user.id)
      .maybeSingle();

    if (profileErr) {
      console.error('[queue-agent] RLS user lookup failed:', profileErr);
      return jsonResponse(
        { error: `Failed to verify patient profile: ${profileErr.message}` },
        500
      );
    }

    if (!profileRow || profileRow.role !== 'patient') {
      console.log('[queue-agent] Forbidden for role:', profileRow?.role);
      return jsonResponse(
        { error: 'Booking Assistant is only available for patient accounts.' },
        403
      );
    }

    console.log('[queue-agent] User found:', profileRow.id, profileRow.role);

    const payload = await req.json().catch(() => ({}));
    const rawMessages = Array.isArray(payload.messages) ? payload.messages : [];
    const clientToday = resolveClientToday(payload.clientToday);
    const clientTimeZone =
      typeof payload.clientTimeZone === 'string' && payload.clientTimeZone.trim()
        ? payload.clientTimeZone.trim()
        : 'Asia/Kolkata';
    const maxBookingDate = addDaysYMD(clientToday, 7);
    const confirmed = payload.confirmed === true;
    const pendingAction =
      payload.pendingAction && typeof payload.pendingAction === 'object'
        ? payload.pendingAction
        : null;
    const tappedAction =
      payload.tappedAction && typeof payload.tappedAction === 'object'
        ? (payload.tappedAction as Record<string, unknown>)
        : null;
    const selectionContext =
      payload.selectionContext && typeof payload.selectionContext === 'object'
        ? (payload.selectionContext as Record<string, unknown>)
        : null;

    const activeDepartments: string[] =
      Array.isArray(payload.departments) &&
      payload.departments.some((d: unknown) => typeof d === 'string' && d.trim())
        ? Array.from(
            new Set(
              payload.departments
                .filter((d: unknown): d is string => typeof d === 'string')
                .map((d) => d.trim())
                .filter(Boolean)
            )
          )
        : DEFAULT_DEPARTMENTS;

    const rawHospitalInfo =
      payload.hospitalInfo && typeof payload.hospitalInfo === 'object'
        ? (payload.hospitalInfo as Record<string, unknown>)
        : {};
    const readHospitalField = (key: string) =>
      typeof rawHospitalInfo[key] === 'string' ? rawHospitalInfo[key].trim() : '';

    const cleanHospitalInfo = {
      name: readHospitalField('name') || 'Sugam Hospital',
      shortName: readHospitalField('shortName') || readHospitalField('name') || 'Sugam Hospital',
      tagline: readHospitalField('tagline'),
      address: readHospitalField('address'),
      phone: readHospitalField('phone'),
      emergencyPhone: readHospitalField('emergencyPhone'),
      email: readHospitalField('email'),
      opdTimings: readHospitalField('opdTimings'),
      website: readHospitalField('website'),
      mapsUrl: readHospitalField('mapsUrl'),
    };

    const emergencyWarningText = cleanHospitalInfo.emergencyPhone
      ? `If the pain is severe or sudden, or you have sweating or trouble breathing, go to the Emergency Department immediately or call ${cleanHospitalInfo.emergencyPhone} / 108.`
      : EMERGENCY_WARNING_TEXT;

    if (rawMessages.length === 0) {
      return jsonResponse({ error: 'Please enter a message.' }, 400);
    }

    const sanitizedHistory = rawMessages
      .slice(-20)
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(
            m &&
              typeof m === 'object' &&
              ((m as { role?: string }).role === 'user' ||
                (m as { role?: string }).role === 'assistant') &&
              typeof (m as { content?: unknown }).content === 'string' &&
              (m as { content: string }).content.trim().length > 0
          )
      )
      .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }));

    if (sanitizedHistory.length === 0) {
      return jsonResponse({ error: 'Message cannot be empty.' }, 400);
    }

    let pendingConfirmation: Record<string, unknown> | null = null;
    let bookedToken: Record<string, unknown> | null = null;
    let rescheduledToken: Record<string, unknown> | null = null;
    let cancelledTokenId: string | null = null;
    let fatalToolError: string | null = null;
    const uiCards: Array<Record<string, unknown>> = [];

    function upsertUiCard(card: Record<string, unknown>) {
      const idx = uiCards.findIndex((c) => c.type === card.type);
      if (idx >= 0) {
        uiCards[idx] = card;
      } else {
        uiCards.push(card);
      }
    }

    async function runTool(name: string, args: Record<string, unknown>) {
      console.log('[queue-agent] Tool called:', name, JSON.stringify(args));

      switch (name) {
        case 'list_departments': {
          return { departments: activeDepartments };
        }

        case 'list_doctors': {
          const deptInput = String(args.department || '').trim();
          const matchedDept = resolveDepartmentInList(deptInput, activeDepartments);

          let query = supabase
            .from('users')
            .select('id, name, department, qualification, available_timings, is_available, approval_status')
            .eq('role', 'doctor')
            .eq('approval_status', 'approved')
            .eq('is_available', true)
            .in('department', activeDepartments)
            .order('name', { ascending: true });

          if (deptInput) {
            if (!matchedDept) {
              return {
                department: deptInput,
                doctors: [],
                availableDepartmentsWithDoctors: [],
                message: `"${deptInput}" is not in the ${activeDepartments.length} active departments at ${cleanHospitalInfo.name}.`,
              };
            }
            query = query.eq('department', matchedDept);
          }

          const { data: rows, error } = await query;
          if (error) {
            console.error('[queue-agent] list_doctors Supabase error:', error);
            fatalToolError = `Database query error in list_doctors: ${error.message}`;
            return { error: error.message };
          }

          const doctorsList = (rows || []).map((doc) => ({
            doctor_id: doc.id,
            name: doc.name,
            department: doc.department,
            qualification: doc.qualification || 'Not specified',
            timings: formatAvailableTimings12h(doc.available_timings),
          }));

          const resolvedDepartment = matchedDept || deptInput || 'All';

          if (doctorsList.length > 0) {
            upsertUiCard({
              type: 'doctors',
              department: resolvedDepartment,
              doctors: doctorsList.map((d) => ({
                doctor_id: d.doctor_id,
                name: d.name,
                department: d.department,
                qualification: d.qualification,
                timings: d.timings,
              })),
            });
          }

          let availableDepartmentsWithDoctors: string[] = [];
          if (doctorsList.length === 0) {
            const { data: allDeptRows } = await supabase
              .from('users')
              .select('department')
              .eq('role', 'doctor')
              .eq('approval_status', 'approved')
              .eq('is_available', true)
              .in('department', activeDepartments);
            availableDepartmentsWithDoctors = Array.from(
              new Set((allDeptRows || []).map((r) => r.department).filter(Boolean))
            );
          }

          return {
            department: resolvedDepartment,
            doctors: doctorsList,
            availableDepartmentsWithDoctors,
          };
        }

        case 'list_available_dates': {
          let doctorId = String(args.doctor_id || '').trim();
          const tappedDoctorId =
            tappedAction?.type === 'select_doctor'
              ? String(tappedAction.doctor_id || '').trim()
              : '';
          const contextDoctorId = String(selectionContext?.doctor_id || '').trim();

          if (UUID_REGEX.test(tappedDoctorId)) {
            doctorId = tappedDoctorId;
          } else if (!UUID_REGEX.test(doctorId) && UUID_REGEX.test(contextDoctorId)) {
            doctorId = contextDoctorId;
          }

          if (!UUID_REGEX.test(doctorId)) {
            return { error: 'Invalid doctor_id UUID.' };
          }

          const { data: docRow, error: docErr } = await supabase
            .from('users')
            .select('id, name, department, available_timings, is_available, approval_status')
            .eq('id', doctorId)
            .eq('role', 'doctor')
            .maybeSingle();

          if (docErr) {
            console.error('[queue-agent] list_available_dates doctor error:', docErr);
            fatalToolError = `Database error loading doctor: ${docErr.message}`;
            return { error: docErr.message };
          }
          if (!docRow || docRow.approval_status !== 'approved') {
            return { error: 'Doctor not found or currently unavailable for appointments.' };
          }
          if (docRow.is_available === false) {
            return { error: `${docRow.name} is currently on leave and not accepting bookings.` };
          }

          const { data: countRows, error: countErr } = await supabase.rpc(
            'get_doctor_booked_counts',
            {
              p_doctor_id: doctorId,
              p_start_date: clientToday,
              p_end_date: maxBookingDate,
            }
          );

          if (countErr) {
            console.error('[queue-agent] get_doctor_booked_counts RPC error:', countErr);
            const isMissingRpc =
              countErr.code === 'PGRST202' ||
              /Could not find the function/i.test(countErr.message || '');
            fatalToolError = isMissingRpc
              ? 'Database RPC get_doctor_booked_counts is missing in Supabase. Run server/supabase/migration_queue_agent.sql in Supabase SQL Editor.'
              : `RPC error in get_doctor_booked_counts: ${countErr.message}`;
            return { error: fatalToolError };
          }

          const countMap = new Map<string, number>();
          for (const row of countRows || []) {
            countMap.set(String(row.appointment_date), Number(row.booked_count) || 0);
          }

          const availableDates = [];
          for (let offset = 0; offset <= 7; offset += 1) {
            const dateStr = addDaysYMD(clientToday, offset);
            const check = isDoctorAvailableOnDate(docRow.available_timings, dateStr);
            if (check.available) {
              availableDates.push({
                date: dateStr,
                displayDate: formatDisplayDate(dateStr),
                isToday: offset === 0,
                bookedCount: countMap.get(dateStr) || 0,
              });
            }
          }

          if (availableDates.length > 0) {
            upsertUiCard({
              type: 'dates',
              doctor_id: docRow.id,
              doctor_name: docRow.name,
              department: docRow.department,
              dates: availableDates.map((d) => ({
                date: d.date,
                displayDate: d.displayDate,
                isToday: d.isToday,
                bookedCount: d.bookedCount,
              })),
            });
          }

          return {
            doctor_id: docRow.id,
            doctor_name: docRow.name,
            department: docRow.department,
            timings: formatAvailableTimings12h(docRow.available_timings),
            available_dates: availableDates,
          };
        }

        case 'book_token': {
          let doctorId = String(args.doctor_id || '').trim();
          let date = String(args.date || '').trim();

          const tappedDoctorId =
            tappedAction?.type === 'select_date' || tappedAction?.type === 'select_doctor'
              ? String(tappedAction.doctor_id || '').trim()
              : '';
          const tappedDate =
            tappedAction?.type === 'select_date' ? String(tappedAction.date || '').trim() : '';
          const contextDoctorId = String(selectionContext?.doctor_id || '').trim();
          const contextDate = String(selectionContext?.date || '').trim();

          if (tappedAction?.type === 'select_date') {
            if (UUID_REGEX.test(tappedDoctorId)) doctorId = tappedDoctorId;
            if (DATE_YMD_REGEX.test(tappedDate)) date = tappedDate;
          } else {
            if (!UUID_REGEX.test(doctorId) && UUID_REGEX.test(contextDoctorId)) {
              doctorId = contextDoctorId;
            }
            if (!DATE_YMD_REGEX.test(date) && DATE_YMD_REGEX.test(contextDate)) {
              date = contextDate;
            }
          }

          if (!UUID_REGEX.test(doctorId)) return { error: 'Invalid doctor_id UUID.' };
          if (!DATE_YMD_REGEX.test(date)) return { error: 'Invalid date. Use YYYY-MM-DD.' };
          if (date < clientToday) return { error: 'Cannot book a token for a past date.' };
          if (date > maxBookingDate) {
            return { error: `Bookings are allowed only from ${clientToday} to ${maxBookingDate}.` };
          }

          const { data: docRow, error: docErr } = await supabase
            .from('users')
            .select('id, name, department, available_timings, is_available, approval_status')
            .eq('id', doctorId)
            .eq('role', 'doctor')
            .maybeSingle();

          if (docErr || !docRow) {
            return { error: docErr?.message || 'Doctor not found.' };
          }

          if (docRow.approval_status !== 'approved') {
            return { error: 'Doctor is currently unavailable for appointments.' };
          }

          if (docRow.is_available === false) {
            return { error: `${docRow.name} is currently on leave and is not accepting new bookings.` };
          }

          const dayCheck = isDoctorAvailableOnDate(docRow.available_timings, date);
          if (!dayCheck.available) {
            return { error: dayCheck.reason };
          }

          const { data: existingActive, error: activeErr } = await supabase
            .from('tokens')
            .select('id, token_number')
            .eq('patient_id', user.id)
            .eq('doctor_id', doctorId)
            .eq('appointment_date', date)
            .in('status', ['Waiting', 'In Progress'])
            .limit(1);

          if (activeErr) {
            console.error('[queue-agent] active booking check error:', activeErr);
            fatalToolError = `Database check error: ${activeErr.message}`;
            return { error: activeErr.message };
          }

          if (existingActive && existingActive.length > 0) {
            return {
              error: `You already have an active token (#${existingActive[0].token_number}) with ${docRow.name} for ${formatDisplayDate(date)}.`,
            };
          }

          const summary = {
            doctorId: docRow.id,
            doctorName: docRow.name,
            department: docRow.department,
            date,
            displayDate: formatDisplayDate(date),
            clinicTimings: formatAvailableTimings12h(docRow.available_timings),
          };

          // Enforce code-level confirmation: ONLY runs when frontend sends confirmed=true from confirm button
          if (!confirmed) {
            pendingConfirmation = {
              action: 'book_token',
              params: { doctor_id: doctorId, date },
              summary,
            };
            return {
              status: 'confirmation_required',
              summary,
              instruction:
                'Present this summary (doctor, department, date) clearly and ask the patient to tap the Confirm button.',
            };
          }

          const { data: rpcToken, error: rpcErr } = await supabase.rpc('book_doctor_token', {
            p_patient_id: user.id,
            p_doctor_id: docRow.id,
            p_department: docRow.department,
            p_appointment_date: date,
          });

          if (rpcErr || !rpcToken) {
            console.error('[queue-agent] book_doctor_token RPC error:', rpcErr);
            if (rpcErr?.code === '23505') {
              return { error: 'You already have an active token with this doctor for this date.' };
            }
            fatalToolError = `Booking RPC error: ${rpcErr?.message || 'Failed to create token'}`;
            return { error: fatalToolError };
          }

          const apptDate = String(rpcToken.appointment_date || rpcToken.date);
          bookedToken = {
            _id: rpcToken.id,
            tokenNumber: rpcToken.token_number,
            department: rpcToken.department,
            date: apptDate,
            displayDate: formatDisplayDate(apptDate),
            status: apptDate > clientToday ? 'Upcoming' : rpcToken.status,
            doctorName: docRow.name,
            clinicTimings: formatAvailableTimings12h(docRow.available_timings),
          };

          return { status: 'booked', token: bookedToken };
        }

        case 'get_my_tokens': {
          const { data: rows, error } = await supabase
            .from('tokens')
            .select('id, doctor_id, department, appointment_date, date, token_number, status, created_at')
            .eq('patient_id', user.id)
            .in('status', ['Waiting', 'In Progress'])
            .gte('appointment_date', clientToday)
            .order('appointment_date', { ascending: true })
            .order('token_number', { ascending: true });

          if (error) {
            console.error('[queue-agent] get_my_tokens Supabase error:', error);
            fatalToolError = `Database error loading tokens: ${error.message}`;
            return { error: error.message };
          }

          const doctorIds = Array.from(new Set((rows || []).map((r) => r.doctor_id).filter(Boolean)));
          const doctorMap = new Map<string, { name: string; available_timings: string }>();
          if (doctorIds.length > 0) {
            const { data: docRows } = await supabase
              .from('users')
              .select('id, name, available_timings')
              .in('id', doctorIds);
            for (const d of docRows || []) doctorMap.set(d.id, d);
          }

          const tokenItems = (rows || []).map((r) => {
            const apptDate = String(r.appointment_date || r.date);
            const doc = doctorMap.get(r.doctor_id);
            return {
              token_id: r.id,
              tokenNumber: r.token_number,
              doctorName: doc?.name || 'Doctor',
              department: r.department,
              date: apptDate,
              displayDate: formatDisplayDate(apptDate),
              status: apptDate > clientToday && r.status === 'Waiting' ? 'Upcoming' : r.status,
              clinicTimings: formatAvailableTimings12h(doc?.available_timings),
              bookedAt: formatDateTime12h(r.created_at, clientTimeZone),
            };
          });

          if (tokenItems.length > 0) {
            upsertUiCard({
              type: 'tokens',
              tokens: tokenItems.map((t) => ({
                token_id: t.token_id,
                tokenNumber: t.tokenNumber,
                doctorName: t.doctorName,
                department: t.department,
                date: t.date,
                displayDate: t.displayDate,
                status: t.status,
              })),
            });
          }

          return {
            today: clientToday,
            tokens: tokenItems,
          };
        }

        case 'get_queue_status': {
          const tokenId = String(args.token_id || '').trim();
          if (!UUID_REGEX.test(tokenId)) return { error: 'Invalid token_id UUID.' };

          const { data: tokenRow, error: tokenErr } = await supabase
            .from('tokens')
            .select('id, doctor_id, department, appointment_date, date, token_number, status')
            .eq('id', tokenId)
            .eq('patient_id', user.id)
            .maybeSingle();

          if (tokenErr) {
            console.error('[queue-agent] get_queue_status token error:', tokenErr);
            fatalToolError = `Database error reading token: ${tokenErr.message}`;
            return { error: tokenErr.message };
          }
          if (!tokenRow) return { error: 'Token not found for your account.' };

          const apptDate = String(tokenRow.appointment_date || tokenRow.date);
          if (apptDate > clientToday) {
            return {
              tokenNumber: tokenRow.token_number,
              date: apptDate,
              displayDate: formatDisplayDate(apptDate),
              status: 'Upcoming',
              message: `This token is Upcoming for ${formatDisplayDate(apptDate)}. Live queue opens on that date.`,
            };
          }

          if (tokenRow.status === 'Cancelled' || tokenRow.status === 'Completed') {
            return {
              tokenNumber: tokenRow.token_number,
              date: apptDate,
              status: tokenRow.status,
              message: `This token is ${tokenRow.status}.`,
            };
          }

          const { data: queueRows, error: qErr } = await supabase.rpc('get_doctor_queue_status', {
            p_doctor_id: tokenRow.doctor_id,
            p_date: apptDate,
          });

          if (qErr) {
            console.error('[queue-agent] get_doctor_queue_status RPC error:', qErr);
            fatalToolError = `RPC error in get_doctor_queue_status: ${qErr.message}`;
            return { error: qErr.message };
          }

          const summary = Array.isArray(queueRows) ? queueRows[0] : queueRows;
          const nowServingToken = summary?.now_serving_token ?? null;
          const waitingNums: number[] = Array.isArray(summary?.waiting_token_numbers)
            ? summary.waiting_token_numbers
            : [];

          let patientsBeforeMe = 0;
          if (tokenRow.status === 'Waiting') {
            const waitingAhead = waitingNums.filter((n) => n < tokenRow.token_number).length;
            const servingAhead =
              nowServingToken !== null && nowServingToken < tokenRow.token_number ? 1 : 0;
            patientsBeforeMe = waitingAhead + servingAhead;
          }

          return {
            tokenNumber: tokenRow.token_number,
            date: apptDate,
            status: tokenRow.status,
            nowServing: nowServingToken !== null ? `Token #${nowServingToken}` : 'None yet',
            patientsBeforeMe,
            waitingCount: summary?.waiting_count ?? waitingNums.length,
          };
        }

        case 'cancel_token': {
          const tokenId = String(args.token_id || '').trim();
          if (!UUID_REGEX.test(tokenId)) return { error: 'Invalid token_id UUID.' };

          const { data: tokenRow, error: fetchErr } = await supabase
            .from('tokens')
            .select('id, doctor_id, department, appointment_date, date, token_number, status')
            .eq('id', tokenId)
            .eq('patient_id', user.id)
            .maybeSingle();

          if (fetchErr || !tokenRow) {
            return { error: fetchErr?.message || 'Token not found for your account.' };
          }
          if (tokenRow.status !== 'Waiting') {
            return { error: `Cannot cancel a token with status "${tokenRow.status}".` };
          }

          const { data: docRow } = await supabase
            .from('users')
            .select('name')
            .eq('id', tokenRow.doctor_id)
            .maybeSingle();

          const apptDate = String(tokenRow.appointment_date || tokenRow.date);
          const summary = {
            tokenId: tokenRow.id,
            tokenNumber: tokenRow.token_number,
            doctorName: docRow?.name || 'Doctor',
            department: tokenRow.department,
            date: apptDate,
            displayDate: formatDisplayDate(apptDate),
          };

          if (!confirmed) {
            pendingConfirmation = {
              action: 'cancel_token',
              params: { token_id: tokenId },
              summary,
            };
            return {
              status: 'confirmation_required',
              summary,
              instruction:
                'Present this cancellation summary (doctor, department, date, token) and ask the patient to tap Confirm.',
            };
          }

          const { data: updatedRow, error: updErr } = await supabase
            .from('tokens')
            .update({ status: 'Cancelled', updated_at: new Date().toISOString() })
            .eq('id', tokenId)
            .eq('patient_id', user.id)
            .eq('status', 'Waiting')
            .select('id, token_number, appointment_date, date, status')
            .single();

          if (updErr || !updatedRow) {
            console.error('[queue-agent] cancel_token update error:', updErr);
            fatalToolError = `Cancel error: ${updErr?.message || 'Failed to cancel token'}`;
            return { error: fatalToolError };
          }

          cancelledTokenId = updatedRow.id;
          return {
            status: 'cancelled',
            tokenId: updatedRow.id,
            tokenNumber: updatedRow.token_number,
            date: updatedRow.appointment_date || updatedRow.date,
          };
        }

        case 'reschedule_token': {
          const tokenId = String(args.token_id || '').trim();
          const newDate = String(args.new_date || '').trim();

          if (!UUID_REGEX.test(tokenId)) return { error: 'Invalid token_id UUID.' };
          if (!DATE_YMD_REGEX.test(newDate)) return { error: 'Invalid new_date. Use YYYY-MM-DD.' };
          if (newDate < clientToday) return { error: 'Cannot reschedule a token to a past date.' };
          if (newDate > maxBookingDate) {
            return { error: `Rescheduling is allowed only from ${clientToday} to ${maxBookingDate}.` };
          }

          const { data: tokenRow, error: fetchErr } = await supabase
            .from('tokens')
            .select(
              'id, doctor_id, department, appointment_date, date, token_number, status, reschedule_count'
            )
            .eq('id', tokenId)
            .eq('patient_id', user.id)
            .maybeSingle();

          if (fetchErr || !tokenRow) {
            return { error: fetchErr?.message || 'Token not found for your account.' };
          }
          if (tokenRow.status !== 'Waiting') {
            return {
              error: `Only Waiting or Upcoming tokens can be rescheduled (current status: "${tokenRow.status}").`,
            };
          }
          if (Number(tokenRow.reschedule_count || 0) >= 2) {
            return {
              error: 'Reschedule limit reached: each token can only be rescheduled up to 2 times.',
            };
          }

          const currentApptDate = String(tokenRow.appointment_date || tokenRow.date);
          if (newDate === currentApptDate) {
            return { error: 'Please select a different date from the current appointment date.' };
          }

          const { data: docRow, error: docErr } = await supabase
            .from('users')
            .select('id, name, department, available_timings, is_available, approval_status')
            .eq('id', tokenRow.doctor_id)
            .eq('role', 'doctor')
            .maybeSingle();

          if (docErr || !docRow) {
            return { error: docErr?.message || 'Doctor not found.' };
          }
          if (docRow.approval_status !== 'approved') {
            return {
              error: 'Doctor is currently unavailable. Please contact the hospital.',
            };
          }
          if (docRow.is_available === false) {
            return {
              error: `${docRow.name} is currently on leave and cannot accept rescheduled appointments.`,
            };
          }

          const dayCheck = isDoctorAvailableOnDate(docRow.available_timings, newDate);
          if (!dayCheck.available) {
            return { error: dayCheck.reason };
          }

          const { data: dupRows } = await supabase
            .from('tokens')
            .select('id, token_number')
            .eq('patient_id', user.id)
            .eq('doctor_id', tokenRow.doctor_id)
            .eq('appointment_date', newDate)
            .in('status', ['Waiting', 'In Progress'])
            .limit(1);

          if (dupRows && dupRows.length > 0) {
            return {
              error: `You already have an active token (#${dupRows[0].token_number}) with ${docRow.name} on ${formatDisplayDate(newDate)}.`,
            };
          }

          const summary = {
            tokenId: tokenRow.id,
            tokenNumber: tokenRow.token_number,
            doctorName: docRow.name,
            department: tokenRow.department,
            oldDate: currentApptDate,
            oldDisplayDate: formatDisplayDate(currentApptDate),
            date: newDate,
            displayDate: formatDisplayDate(newDate),
            clinicTimings: formatAvailableTimings12h(docRow.available_timings),
          };

          if (!confirmed) {
            pendingConfirmation = {
              action: 'reschedule_token',
              params: { token_id: tokenId, new_date: newDate },
              summary,
            };
            return {
              status: 'confirmation_required',
              summary,
              instruction:
                'Present this reschedule summary (doctor, department, old date to new date) clearly and ask the patient to tap Confirm.',
            };
          }

          const { data: rpcToken, error: rpcErr } = await supabase.rpc('reschedule_token', {
            p_token_id: tokenId,
            p_new_date: newDate,
            p_client_today: clientToday,
          });

          if (rpcErr || !rpcToken) {
            console.error('[queue-agent] reschedule_token RPC error:', rpcErr);
            if (rpcErr?.code === '23505') {
              return { error: 'You already have an active token with this doctor on the selected date.' };
            }
            if (rpcErr?.code === 'P0001') {
              return { error: rpcErr.message };
            }
            fatalToolError = `Reschedule RPC error: ${rpcErr?.message || 'Failed to reschedule token'}`;
            return { error: fatalToolError };
          }

          const apptDate = String(rpcToken.appointment_date || rpcToken.date);
          rescheduledToken = {
            _id: rpcToken.id,
            tokenNumber: rpcToken.token_number,
            department: rpcToken.department,
            date: apptDate,
            displayDate: formatDisplayDate(apptDate),
            rescheduledFromDate: rpcToken.rescheduled_from_date || currentApptDate,
            rescheduleCount: Number(rpcToken.reschedule_count || 1),
            status: apptDate > clientToday ? 'Upcoming' : rpcToken.status,
            doctorName: docRow.name,
            clinicTimings: formatAvailableTimings12h(docRow.available_timings),
          };

          return { status: 'rescheduled', token: rescheduledToken };
        }

        case 'suggest_department': {
          const symptoms = String(args.symptoms || '').trim();
          const suggested = String(args.suggested_department || '').trim();
          const combinedText = `${symptoms} ${lastUserMsg}`.trim();
          const isSelfHarm = SELF_HARM_PATTERN.test(combinedText);
          const matched = matchSymptomDepartment(combinedText, suggested, activeDepartments);
          const isEmergency =
            !isSelfHarm &&
            (Boolean(args.is_emergency) || EMERGENCY_PATTERN.test(combinedText));

          // Check real Supabase available + approved doctor registration for primary & fallback departments
          const { data: registeredDocRows, error: docLookupErr } = await supabase
            .from('users')
            .select('department')
            .eq('role', 'doctor')
            .eq('approval_status', 'approved')
            .eq('is_available', true)
            .in('department', activeDepartments);

          if (docLookupErr) {
            console.error('[queue-agent] suggest_department doctor lookup error:', docLookupErr);
          }

          const availableDepts = Array.from(
            new Set((registeredDocRows || []).map((r) => r.department).filter(Boolean))
          );
          const hasRegisteredDoctors = availableDepts.includes(matched.department);

          let nextBestDepartment: string | null = null;
          if (!hasRegisteredDoctors) {
            if (availableDepts.includes('General Medicine')) {
              nextBestDepartment = 'General Medicine';
            } else if (availableDepts.includes('Family Medicine')) {
              nextBestDepartment = 'Family Medicine';
            } else if (
              matched.secondaryDepartment &&
              availableDepts.includes(matched.secondaryDepartment)
            ) {
              nextBestDepartment = matched.secondaryDepartment;
            } else if (availableDepts.length > 0) {
              nextBestDepartment = availableDepts[0];
            } else {
              nextBestDepartment = 'General Medicine';
            }
          }

          upsertUiCard({
            type: 'department',
            department: matched.department,
            reason: isSelfHarm
              ? 'Please connect with a trusted person, visit the Emergency Department right away, or call Tele-MANAS at 14416. You can view Psychiatry doctors only if you wish.'
              : matched.reason,
            isEmergency,
            isSelfHarm,
          });

          return {
            isSelfHarm,
            selfHarmMessage: isSelfHarm ? SELF_HARM_SAFETY_TEXT : null,
            isEmergency,
            emergencyMessage: isEmergency ? emergencyWarningText : null,
            primaryDepartment: matched.department,
            suggestedDepartment: matched.department,
            secondaryDepartment: matched.secondaryDepartment,
            secondaryNote: matched.secondaryNote,
            reason: matched.reason,
            hasRegisteredDoctors,
            nextBestDepartment,
            fallbackSuggestion: 'General Medicine or Family Medicine',
            disclaimer: DISCLAIMER_TEXT,
            nextQuestion: isSelfHarm
              ? 'Would you like me to show the Psychiatry doctors only if you feel ready?'
              : `Shall I show the ${matched.department} doctors?`,
          };
        }

        default: {
          fatalToolError = `Unknown tool requested: ${name}`;
          return { error: fatalToolError };
        }
      }
    }

    // If user clicked the Confirm button, run the exact pendingAction deterministically first
    if (confirmed && pendingAction && typeof pendingAction.action === 'string') {
      const actionName = pendingAction.action;
      const actionParams =
        pendingAction.params && typeof pendingAction.params === 'object'
          ? (pendingAction.params as Record<string, unknown>)
          : {};

      if (
        actionName === 'book_token' ||
        actionName === 'cancel_token' ||
        actionName === 'reschedule_token'
      ) {
        const directRes = await runTool(actionName, actionParams);
        if (fatalToolError) {
          return jsonResponse({ error: fatalToolError, errorType: 'tool_error' }, 500);
        }
        if ((directRes as { error?: string }).error) {
          return jsonResponse({
            reply: (directRes as { error: string }).error,
            uiCards: [],
            pendingConfirmation: null,
            bookedToken: null,
            rescheduledToken: null,
            cancelledTokenId: null,
          });
        }
      }
    }

    const lastUserMsg =
      [...sanitizedHistory].reverse().find((m) => m.role === 'user')?.content || '';
    const selfHarmDetected = SELF_HARM_PATTERN.test(lastUserMsg);
    const emergencyDetected = !selfHarmDetected && EMERGENCY_PATTERN.test(lastUserMsg);

    const todayWeekday = new Date(
      Date.UTC(
        Number(clientToday.slice(0, 4)),
        Number(clientToday.slice(5, 7)) - 1,
        Number(clientToday.slice(8, 10))
      )
    ).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

    const hospitalFactLines = [
      `- Name: ${cleanHospitalInfo.name}`,
      cleanHospitalInfo.tagline ? `- Tagline: ${cleanHospitalInfo.tagline}` : '',
      cleanHospitalInfo.address ? `- Address: ${cleanHospitalInfo.address}` : '',
      cleanHospitalInfo.phone ? `- Phone: ${cleanHospitalInfo.phone}` : '',
      cleanHospitalInfo.emergencyPhone
        ? `- Emergency Phone: ${cleanHospitalInfo.emergencyPhone}`
        : '',
      cleanHospitalInfo.opdTimings ? `- OPD Timings: ${cleanHospitalInfo.opdTimings}` : '',
      cleanHospitalInfo.email ? `- Email: ${cleanHospitalInfo.email}` : '',
      cleanHospitalInfo.website ? `- Website: ${cleanHospitalInfo.website}` : '',
      cleanHospitalInfo.mapsUrl ? `- Directions Link: ${cleanHospitalInfo.mapsUrl}` : '',
    ].filter(Boolean);

    const systemPrompt = `You are ${cleanHospitalInfo.shortName} Assistant for patients at ${cleanHospitalInfo.name}.
Patient: ${profileRow.name}
Today's local date: ${clientToday} (${todayWeekday}). Booking window: ${clientToday} to ${maxBookingDate}.
Available departments (${activeDepartments.length} departments) at ${cleanHospitalInfo.name}: ${activeDepartments.join(', ')}.

HOSPITAL INFORMATION (verified configured details only):
${hospitalFactLines.join('\n')}

RULES:
- Never use markdown, tables, asterisks, bullet symbols or headings. Reply in short plain text. When you list doctors, dates or tokens, the app shows them as cards, so write only one short intro line (for example: Here are the cardiology doctors. Please select one) and do NOT repeat the details in text.
- Reply in the SAME language the patient uses (English or Tanglish), short and friendly.
- Show ALL times in 12-hour AM/PM format (e.g., "9:00 AM - 1:00 PM", "2:30 PM").
- HOSPITAL DETAILS: If asked about the hospital's address, phone number, emergency number, OPD timings, email, website, or directions, answer ONLY from the verified Hospital Information listed above. If a detail is not listed above, reply exactly: "Please contact the hospital reception." Never invent hospital details.
- NEVER invent doctors, qualifications, timings, dates, token numbers, consultation fees, or queue counts. Use tool outputs only. If a department has no registered doctors (hasRegisteredDoctors is false or doctors is empty), say so honestly and offer General Medicine or Family Medicine as the next option.
- SYMPTOMS & CONDITIONS: When the patient mentions any symptom, pain, or health concern, ALWAYS call suggest_department first. Use only the exact ${activeDepartments.length} departments listed above. Never diagnose and never name a disease the patient might have or suggest medicines. Always include "This is not a medical diagnosis." and ask "Shall I show the <department> doctors?". If the patient says yes, call list_doctors for that exact department string.
- MENTAL HEALTH SAFETY: If isSelfHarm is true or the patient mentions self-harm or suicidal thoughts, DO NOT treat it as a normal booking request. Reply with a caring short message, tell them to contact a trusted person and the Emergency Department right away, and to call the Tele-MANAS helpline 14416 in India; then offer to help book Psychiatry only if they want. NEVER give any advice about methods.
- EMERGENCY SYMPTOMS: If isEmergency is true (chest pain, breathing trouble, heavy bleeding, unconsciousness, stroke signs like face drooping/sudden weakness/slurred speech), FIRST say clearly: "${emergencyWarningText}" THEN still give the primary department, the one-line reason, "This is not a medical diagnosis.", and ask "Shall I show the <department> doctors?".
- BEFORE calling book_token, reschedule_token, or cancel_token, show a short plain confirmation line (doctor, department, appointment date) and ask the patient to tap the Confirm button. Mutations only execute when confirmed=true from the Confirm button. Doctors with is_available = false are on leave and cannot be booked or rescheduled onto.
- SINGLE HOSPITAL ONLY: This assistant serves ${cleanHospitalInfo.name} only. If a patient asks for other or nearby hospitals, retired departments like Ophthalmology, or requests unrelated to ${cleanHospitalInfo.name} appointments, politely say you can only help with booking tokens, active departments, doctors, dates, and queue status at ${cleanHospitalInfo.name}.
- Relative dates from today (${clientToday}): "today"/"inaikku" = ${clientToday}, "tomorrow"/"naalaikku" = ${addDaysYMD(clientToday, 1)}.
${selfHarmDetected ? `\nMENTAL HEALTH CRISIS ALERT: Respond with care right away using: "${SELF_HARM_SAFETY_TEXT}" Do NOT give any advice about methods.` : ''}${emergencyDetected ? `\nEMERGENCY ALERT: The latest message mentions urgent/emergency symptoms. Call suggest_department right now, start your reply with "${emergencyWarningText}", and then provide the department, reason, "This is not a medical diagnosis.", and offer to show the doctors.` : ''}`;

    const llmMessages: Array<Record<string, unknown>> = [
      { role: 'system', content: systemPrompt },
      ...sanitizedHistory,
    ];

    if (
      tappedAction?.type === 'show_department_doctors' &&
      typeof tappedAction.department === 'string' &&
      tappedAction.department.trim()
    ) {
      const dept = tappedAction.department.trim();
      llmMessages.push({
        role: 'system',
        content: `UI Button Action: The patient tapped "Show doctors" for "${dept}". Call list_doctors(department="${dept}") right now.`,
      });
    } else if (
      tappedAction?.type === 'select_doctor' &&
      UUID_REGEX.test(String(tappedAction.doctor_id || ''))
    ) {
      llmMessages.push({
        role: 'system',
        content: `UI Card Selection: The patient selected doctor "${tappedAction.doctor_name || ''}" with exact doctor_id="${tappedAction.doctor_id}" in department "${tappedAction.department || ''}". Call list_available_dates(doctor_id="${tappedAction.doctor_id}") now.`,
      });
    } else if (
      tappedAction?.type === 'select_date' &&
      UUID_REGEX.test(String(tappedAction.doctor_id || '')) &&
      DATE_YMD_REGEX.test(String(tappedAction.date || ''))
    ) {
      llmMessages.push({
        role: 'system',
        content: `UI Chip Selection: The patient selected date "${tappedAction.displayDate || tappedAction.date}" (exact date="${tappedAction.date}") for doctor "${tappedAction.doctor_name || ''}" (exact doctor_id="${tappedAction.doctor_id}"). Call book_token(doctor_id="${tappedAction.doctor_id}", date="${tappedAction.date}") now to trigger the confirmation prompt.`,
      });
    } else if (selectionContext && UUID_REGEX.test(String(selectionContext.doctor_id || ''))) {
      const selDatePart = DATE_YMD_REGEX.test(String(selectionContext.date || ''))
        ? `, selected date="${selectionContext.date}"`
        : '';
      llmMessages.push({
        role: 'system',
        content: `Active UI selection context: doctor_id="${selectionContext.doctor_id}" (${selectionContext.doctor_name || 'Doctor'}${selectionContext.department ? `, ${selectionContext.department}` : ''})${selDatePart}. Always use these exact IDs/dates when referring to the selected doctor or date.`,
      });
    }

    if (bookedToken) {
      llmMessages.push({
        role: 'system',
        content: `Confirmed booking succeeded in Supabase: ${JSON.stringify(bookedToken)}. Summarize the booked token concisely in the user's language.`,
      });
    } else if (rescheduledToken) {
      llmMessages.push({
        role: 'system',
        content: `Confirmed reschedule succeeded in Supabase: ${JSON.stringify(rescheduledToken)}. Summarize the new date and new token number concisely in the user's language.`,
      });
    } else if (cancelledTokenId) {
      llmMessages.push({
        role: 'system',
        content: `Confirmed cancellation succeeded in Supabase for token ${cancelledTokenId}. Confirm politely in the user's language.`,
      });
    }

    let activeModel = GROQ_MODEL;

    async function pickEnabledGroqModel(excludedModel: string): Promise<{ model: string | null; available: string[] }> {
      try {
        const modelsRes = await fetch(GROQ_MODELS_ENDPOINT, {
          method: 'GET',
          headers: { Authorization: `Bearer ${groqApiKey}` },
        });
        if (!modelsRes.ok) return { model: null, available: [] };
        const modelsJson = await modelsRes.json();
        const available: string[] = Array.isArray(modelsJson?.data)
          ? modelsJson.data
              .filter((m: { id?: string; active?: boolean }) => m?.id && m.active !== false)
              .map((m: { id: string }) => m.id)
          : [];
        console.log('[queue-agent] Enabled Groq models for key:', JSON.stringify(available));

        const preferred = FALLBACK_TOOL_MODELS.find(
          (candidate) => candidate !== excludedModel && available.includes(candidate)
        );
        if (preferred) return { model: preferred, available };

        const anyChat = available.find(
          (id) =>
            id !== excludedModel &&
            !/whisper|tts|guard|safeguard|orpheus|playai/i.test(id)
        );
        return { model: anyChat || null, available };
      } catch (err) {
        console.error('[queue-agent] Failed to fetch /v1/models:', err);
        return { model: null, available: [] };
      }
    }

    let finalReply = '';

    for (let step = 0; step < MAX_TOOL_STEPS; step += 1) {
      const requestBody = (modelToUse: string) =>
        JSON.stringify({
          model: modelToUse,
          messages: llmMessages,
          tools: bookedToken || rescheduledToken || cancelledTokenId ? undefined : TOOL_DEFINITIONS,
          tool_choice: bookedToken || rescheduledToken || cancelledTokenId ? undefined : 'auto',
          temperature: 0.2,
          max_tokens: 2000,
        });

      console.log(`[queue-agent] Calling Groq step ${step + 1}/${MAX_TOOL_STEPS} with model:`, activeModel);
      let groqRes = await fetch(GROQ_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqApiKey}`,
          'Content-Type': 'application/json',
        },
        body: requestBody(activeModel),
      });

      console.log('[queue-agent] Groq response status:', groqRes.status);

      // If primary model is disabled/unavailable (404), query enabled models on this Groq key and retry once
      if (groqRes.status === 404) {
        const { model: fallbackModel, available } = await pickEnabledGroqModel(activeModel);
        if (fallbackModel) {
          console.log('[queue-agent] Switching to enabled Groq model:', fallbackModel);
          activeModel = fallbackModel;
          groqRes = await fetch(GROQ_ENDPOINT, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${groqApiKey}`,
              'Content-Type': 'application/json',
            },
            body: requestBody(activeModel),
          });
          console.log('[queue-agent] Groq retry response status:', groqRes.status);
        } else if (available.length > 0) {
          console.log('[queue-agent] No compatible chat model found among:', available);
        }
      }

      if (!groqRes.ok) {
        const errBody = await groqRes.text().catch(() => '');
        let detailText = errBody;
        try {
          const parsedErr = JSON.parse(errBody);
          detailText =
            parsedErr?.error?.message ||
            (typeof parsedErr?.error === 'string' ? parsedErr.error : errBody);
        } catch {
          // Keep plain errBody text
        }
        detailText = String(detailText || 'Groq request failed').slice(0, 500);

        const errorPayload = {
          error: 'Groq error',
          status: groqRes.status,
          details: detailText,
          errorType: 'model_error',
        };
        console.log('[queue-agent] Groq API failure:', JSON.stringify(errorPayload));

        const outStatus = groqRes.status >= 400 && groqRes.status <= 599 ? groqRes.status : 502;
        return jsonResponse(errorPayload, outStatus);
      }

      const groqJson = await groqRes.json();
      const assistantMsg = groqJson?.choices?.[0]?.message;
      if (!assistantMsg) {
        return jsonResponse(
          {
            error: 'Groq error',
            status: 502,
            details: 'Model returned an empty response.',
            errorType: 'model_error',
          },
          502
        );
      }

      const toolCalls = Array.isArray(assistantMsg.tool_calls) ? assistantMsg.tool_calls : [];
      if (toolCalls.length === 0) {
        finalReply = String(assistantMsg.content || '').trim();
        break;
      }

      llmMessages.push({
        role: 'assistant',
        content: assistantMsg.content ?? null,
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const fnName = tc?.function?.name;
        let fnArgs: Record<string, unknown> = {};
        try {
          fnArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          fnArgs = {};
        }

        const toolResult = await runTool(fnName, fnArgs);
        if (fatalToolError) {
          return jsonResponse(
            {
              error: 'Tool error',
              status: 500,
              details: fatalToolError,
              errorType: 'tool_error',
            },
            500
          );
        }

        llmMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
    }

    if (!finalReply) {
      finalReply =
        'I reached the maximum tool steps for this request. Please clarify the department, doctor, or date you would like.';
    }

    console.log('[queue-agent] Completed successfully, uiCards:', uiCards.length);
    return jsonResponse({
      reply: finalReply,
      uiCards,
      pendingConfirmation,
      bookedToken,
      rescheduledToken,
      cancelledTokenId,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unexpected server error';
    console.error('[queue-agent] Unhandled error:', error);
    return jsonResponse({ error: msg }, 500);
  }
});

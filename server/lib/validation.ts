import { normalizePhoneToE164 } from './phone.js';

export interface TimezoneOption {
  value: string;
  label: string;
}

export const SUPPORTED_TIMEZONES: TimezoneOption[] = [
  { value: 'GMT', label: 'GMT — Greenwich Mean Time (UTC+00:00)' },
  { value: 'Africa/Lagos', label: 'Africa/Lagos — West Africa Time (UTC+01:00)' },
  { value: 'Africa/Accra', label: 'Africa/Accra — Ghana Time (GMT / UTC+00:00)' },
  { value: 'Africa/Abidjan', label: 'Africa/Abidjan — Côte d’Ivoire (UTC+00:00)' },
  { value: 'Africa/Casablanca', label: 'Africa/Casablanca — Morocco Time (UTC+01:00)' },
  { value: 'Africa/Cairo', label: 'Africa/Cairo — Egypt Time (UTC+02:00)' },
  { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg — South Africa Time (UTC+02:00)' },
  { value: 'Africa/Kigali', label: 'Africa/Kigali — Central Africa Time (UTC+02:00)' },
  { value: 'Africa/Nairobi', label: 'Africa/Nairobi — East Africa Time (UTC+03:00)' },
  { value: 'Africa/Addis_Ababa', label: 'Africa/Addis_Ababa — Ethiopia Time (UTC+03:00)' },
  { value: 'Europe/London', label: 'Europe/London — United Kingdom (GMT/BST)' },
  { value: 'Europe/Dublin', label: 'Europe/Dublin — Ireland (GMT/IST)' },
  { value: 'Europe/Paris', label: 'Europe/Paris — Central European Time (UTC+01:00)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin — Germany / CET (UTC+01:00)' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid — Spain / CET (UTC+01:00)' },
  { value: 'Europe/Istanbul', label: 'Europe/Istanbul — Turkey Time (UTC+03:00)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai — Gulf Standard Time (UTC+04:00)' },
  { value: 'Asia/Riyadh', label: 'Asia/Riyadh — Arabia Standard Time (UTC+03:00)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata — India Standard Time (UTC+05:30)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore — Singapore Time (UTC+08:00)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo — Japan Standard Time (UTC+09:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney — Eastern Australia Time (UTC+10:00)' },
  { value: 'America/New_York', label: 'America/New_York — Eastern Time (US & Canada)' },
  { value: 'America/Toronto', label: 'America/Toronto — Eastern Time (Canada)' },
  { value: 'America/Chicago', label: 'America/Chicago — Central Time (US & Canada)' },
  { value: 'America/Denver', label: 'America/Denver — Mountain Time (US & Canada)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles — Pacific Time (US & Canada)' },
  { value: 'America/Sao_Paulo', label: 'America/Sao_Paulo — Brasilia Time (UTC-03:00)' },
];

export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  const trimmed = tz.trim();
  if (trimmed === 'GMT' || trimmed === 'UTC' || trimmed === 'Etc/GMT') return true;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function validateEmail(email: unknown): { valid: boolean; normalized: string; error?: string } {
  if (typeof email !== 'string' || !email.trim()) {
    return { valid: false, normalized: '', error: 'Email address is required.' };
  }
  const normalized = email.trim().toLowerCase();
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!re.test(normalized)) {
    return { valid: false, normalized, error: 'Please enter a valid email address.' };
  }
  return { valid: true, normalized };
}

export function validatePhoneNumber(
  raw: unknown,
  options: { required: boolean; fieldLabel: string; countryCode?: string }
): { valid: boolean; formatted: string; error?: string } {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) {
    if (options.required) {
      return { valid: false, formatted: '', error: `${options.fieldLabel} is required.` };
    }
    return { valid: true, formatted: '' };
  }

  // When a country code is provided, use country-specific validation (E.164).
  if (options.countryCode) {
    return normalizePhoneToE164(str, options.countryCode);
  }

  // Allow leading +, digits, spaces, hyphens, parentheses
  if (!/^[+]?[\d\s\-()]+$/.test(str)) {
    return {
      valid: false,
      formatted: '',
      error: `${options.fieldLabel} may only contain numbers and an optional country code (+).`,
    };
  }

  const hasPlus = str.startsWith('+');
  const digits = str.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      formatted: '',
      error: `${options.fieldLabel} must be between 7 and 15 digits.`,
    };
  }

  // Normalize common Nigerian numbers (080..., 081..., 070..., 090..., 091...) to +234 format
  let formatted = hasPlus ? `+${digits}` : digits;
  if (!hasPlus && digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) {
    formatted = `+234${digits.slice(1)}`;
  } else if (!hasPlus && digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) {
    formatted = `+234${digits}`;
  } else if (!hasPlus && digits.startsWith('234') && digits.length === 13) {
    formatted = `+${digits}`;
  }

  return { valid: true, formatted };
}

export function buildWhatsAppOutreachUrl(rawPhone: string | null | undefined, memberDisplayName: string, podName?: string): string | null {
  if (!rawPhone || !rawPhone.trim()) return null;
  let digits = rawPhone.replace(/\D/g, '');
  if (!digits || digits.length < 7) return null;

  // Convert local Nigerian 11-digit (080...) or 10-digit (80...) numbers to 234...
  if (digits.length === 11 && /^0[789][01]\d{8}$/.test(digits)) {
    digits = `234${digits.slice(1)}`;
  } else if (digits.length === 10 && /^[789][01]\d{8}$/.test(digits)) {
    digits = `234${digits}`;
  }

  const greeting = podName
    ? `Hi ${memberDisplayName}, reaching out from ${podName} on GEN V. Your account is currently paused — let us know how we can help you resume your daily actions.`
    : `Hi ${memberDisplayName}, reaching out from your GEN V Pod Leader. Your account is currently paused — let us know how we can help you get back on track.`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}`;
}

// --- Country-aware international phone validation (libphonenumber-js) ---
export {
  COUNTRY_OPTIONS,
  COUNTRY_OPTIONS_UNIQUE,
  getCountryByCode,
  getDialCode,
  normalizePhoneToE164,
  validateE164Phone,
  type CountryOption,
} from './phone.js';

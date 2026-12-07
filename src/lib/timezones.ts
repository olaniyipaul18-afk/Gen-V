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

export function validateClientPhone(
  raw: string,
  required: boolean,
  label: string
): { valid: boolean; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? { valid: false, error: `${label} is required.` } : { valid: true };
  }
  if (!/^[+]?[\d\s\-()]+$/.test(trimmed)) {
    return { valid: false, error: `${label} may only contain numbers and an optional + country code.` };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, error: `${label} must be between 7 and 15 digits.` };
  }
  return { valid: true };
}

import { parsePhoneNumberFromString, AsYouType, CountryCode } from 'libphonenumber-js';

export interface CountryOption {
  code: string; // ISO 2-letter country code
  name: string;
  dialCode: string; // e.g. "+234"
}

/**
 * Curated country list for the phone/WhatsApp country selector.
 * Covers the most common regions plus a broad international set.
 */
export const COUNTRY_OPTIONS: CountryOption[] = [
  { code: 'NG', name: 'Nigeria', dialCode: '+234' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { code: 'US', name: 'United States', dialCode: '+1' },
  { code: 'CA', name: 'Canada', dialCode: '+1' },
  { code: 'GH', name: 'Ghana', dialCode: '+233' },
  { code: 'ZA', name: 'South Africa', dialCode: '+27' },
  { code: 'IT', name: 'Italy', dialCode: '+39' },
  { code: 'DE', name: 'Germany', dialCode: '+49' },
  { code: 'FR', name: 'France', dialCode: '+33' },
  { code: 'KE', name: 'Kenya', dialCode: '+254' },
  { code: 'UG', name: 'Uganda', dialCode: '+256' },
  { code: 'NG', name: 'Nigeria', dialCode: '+234' },
  // African
  { code: 'EG', name: 'Egypt', dialCode: '+20' },
  { code: 'MA', name: 'Morocco', dialCode: '+212' },
  { code: 'TN', name: 'Tunisia', dialCode: '+216' },
  { code: 'DZ', name: 'Algeria', dialCode: '+213' },
  { code: 'ET', name: 'Ethiopia', dialCode: '+251' },
  { code: 'TZ', name: 'Tanzania', dialCode: '+255' },
  { code: 'RW', name: 'Rwanda', dialCode: '+250' },
  { code: 'SN', name: 'Senegal', dialCode: '+221' },
  { code: 'CI', name: "Côte d'Ivoire", dialCode: '+225' },
  { code: 'CM', name: 'Cameroon', dialCode: '+237' },
  { code: 'NE', name: 'Niger', dialCode: '+227' },
  { code: 'BF', name: 'Burkina Faso', dialCode: '+226' },
  { code: 'ML', name: 'Mali', dialCode: '+223' },
  { code: 'GH', name: 'Ghana', dialCode: '+233' },
  // Europe
  { code: 'ES', name: 'Spain', dialCode: '+34' },
  { code: 'NL', name: 'Netherlands', dialCode: '+31' },
  { code: 'BE', name: 'Belgium', dialCode: '+32' },
  { code: 'SE', name: 'Sweden', dialCode: '+46' },
  { code: 'NO', name: 'Norway', dialCode: '+47' },
  { code: 'DK', name: 'Denmark', dialCode: '+45' },
  { code: 'FI', name: 'Finland', dialCode: '+358' },
  { code: 'PL', name: 'Poland', dialCode: '+48' },
  { code: 'PT', name: 'Portugal', dialCode: '+351' },
  { code: 'GR', name: 'Greece', dialCode: '+30' },
  { code: 'AT', name: 'Austria', dialCode: '+43' },
  { code: 'CH', name: 'Switzerland', dialCode: '+41' },
  { code: 'IE', name: 'Ireland', dialCode: '+353' },
  { code: 'CZ', name: 'Czech Republic', dialCode: '+420' },
  { code: 'RO', name: 'Romania', dialCode: '+40' },
  { code: 'UA', name: 'Ukraine', dialCode: '+380' },
  { code: 'RU', name: 'Russia', dialCode: '+7' },
  // Middle East
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966' },
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971' },
  { code: 'QA', name: 'Qatar', dialCode: '+974' },
  { code: 'KW', name: 'Kuwait', dialCode: '+965' },
  { code: 'BH', name: 'Bahrain', dialCode: '+973' },
  { code: 'JO', name: 'Jordan', dialCode: '+962' },
  { code: 'LB', name: 'Lebanon', dialCode: '+961' },
  { code: 'TR', name: 'Turkey', dialCode: '+90' },
  { code: 'IL', name: 'Israel', dialCode: '+972' },
  { code: 'IR', name: 'Iran', dialCode: '+98' },
  // Asia
  { code: 'PK', name: 'Pakistan', dialCode: '+92' },
  { code: 'IN', name: 'India', dialCode: '+91' },
  { code: 'BD', name: 'Bangladesh', dialCode: '+880' },
  { code: 'CN', name: 'China', dialCode: '+86' },
  { code: 'JP', name: 'Japan', dialCode: '+81' },
  { code: 'KR', name: 'South Korea', dialCode: '+82' },
  { code: 'SG', name: 'Singapore', dialCode: '+65' },
  { code: 'MY', name: 'Malaysia', dialCode: '+60' },
  { code: 'ID', name: 'Indonesia', dialCode: '+62' },
  { code: 'PH', name: 'Philippines', dialCode: '+63' },
  { code: 'VN', name: 'Vietnam', dialCode: '+84' },
  { code: 'TH', name: 'Thailand', dialCode: '+66' },
  // Americas
  { code: 'MX', name: 'Mexico', dialCode: '+52' },
  { code: 'BR', name: 'Brazil', dialCode: '+55' },
  { code: 'AR', name: 'Argentina', dialCode: '+54' },
  { code: 'CL', name: 'Chile', dialCode: '+56' },
  { code: 'CO', name: 'Colombia', dialCode: '+57' },
  { code: 'PE', name: 'Peru', dialCode: '+51' },
  { code: 'VE', name: 'Venezuela', dialCode: '+58' },
  { code: 'CR', name: 'Costa Rica', dialCode: '+506' },
  { code: 'PA', name: 'Panama', dialCode: '+507' },
  // Oceania
  { code: 'AU', name: 'Australia', dialCode: '+61' },
  { code: 'NZ', name: 'New Zealand', dialCode: '+64' },
  { code: 'FJ', name: 'Fiji', dialCode: '+679' },
];

/** Unique list (dedup by code, keep first occurrence). */
export const COUNTRY_OPTIONS_UNIQUE: CountryOption[] = (() => {
  const seen = new Set<string>();
  const result: CountryOption[] = [];
  for (const opt of COUNTRY_OPTIONS) {
    if (!seen.has(opt.code)) {
      seen.add(opt.code);
      result.push(opt);
    }
  }
  return result;
})();

export function getCountryByCode(code: string): CountryOption | undefined {
  return COUNTRY_OPTIONS_UNIQUE.find((c) => c.code === code);
}

export function getDialCode(code: string): string {
  return getCountryByCode(code)?.dialCode || '+';
}

export interface PhoneValidationResult {
  valid: boolean;
  formatted: string;
  error?: string;
}

/**
 * Validates a phone number using libphonenumber-js, country-specific.
 * Handles domestic trunk prefixes (e.g. 0 for Nigeria) by prepending the dial code.
 */
export function validateE164Phone(
  raw: string,
  countryCode: string,
  fieldLabel: string
): PhoneValidationResult {
  const str = raw.trim();
  if (!str) {
    return { valid: false, formatted: '', error: `${fieldLabel} is required.` };
  }

  const country = getCountryByCode(countryCode);
  if (!country) {
    return { valid: false, formatted: '', error: 'Select a valid country.' };
  }

  // Extract digits and strip a leading +.
  let digits = str.replace(/[^\d]/g, '');
  const hadPlus = str.startsWith('+');

  try {
    const cc = country.code as CountryCode;
    const formatter = new AsYouType(cc);
    let entered = '';
    if (hadPlus) {
      // Full international number.
      const parsed = parsePhoneNumberFromString(str, cc);
      if (parsed && parsed.isValid()) {
        return { valid: true, formatted: parsed.number };
      }
      entered = str;
    } else {
      // Domestic number: prepend the dial code for validation.
      entered = `${country.dialCode}${digits}`;
    }

    const formatted = formatter.input(entered);
    const parsed = parsePhoneNumberFromString(formatted || entered, cc);
    if (!parsed || !parsed.isValid()) {
      return {
        valid: false,
        formatted: '',
        error: `Please enter a valid ${country.name} phone number.`,
      };
    }
    return { valid: true, formatted: parsed.number };
  } catch {
    return { valid: false, formatted: '', error: `Please enter a valid ${country.name} phone number.` };
  }
}

/**
 * Client-side phone validation that accepts a country code.
 * Falls back to generic validation when no country code is provided.
 */
export function validateClientPhone(
  raw: string,
  required: boolean,
  label: string,
  countryCode?: string
): { valid: boolean; error?: string; formatted?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required ? { valid: false, error: `${label} is required.` } : { valid: true };
  }
  if (countryCode) {
    const result = validateE164Phone(trimmed, countryCode, label);
    if (!result.valid) return { valid: false, error: result.error };
    return { valid: true, formatted: result.formatted };
  }
  // Fallback generic validation.
  if (!/^[+]?[\d\s\-()]+$/.test(trimmed)) {
    return { valid: false, error: `${label} may only contain numbers and an optional + country code.` };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, error: `${label} must be between 7 and 15 digits.` };
  }
  return { valid: true };
}

import { parsePhoneNumberFromString, AsYouType, getCountryCallingCode, CountryCode } from 'libphonenumber-js';

export interface CountryOption {
  code: string; // ISO 2-letter country code
  name: string;
  dialCode: string; // e.g. "+234"
}

/**
 * Broad international country list with dialing codes.
 * Particular attention to African, European, UK, US and major international markets.
 * Ordered so the most relevant markets appear first.
 */
export const COUNTRY_OPTIONS: CountryOption[] = [
  // Africa
  { code: 'NG', name: 'Nigeria', dialCode: '+234' },
  { code: 'GH', name: 'Ghana', dialCode: '+233' },
  { code: 'ZA', name: 'South Africa', dialCode: '+27' },
  { code: 'KE', name: 'Kenya', dialCode: '+254' },
  { code: 'UG', name: 'Uganda', dialCode: '+256' },
  { code: 'TZ', name: 'Tanzania', dialCode: '+255' },
  { code: 'RW', name: 'Rwanda', dialCode: '+250' },
  { code: 'ET', name: 'Ethiopia', dialCode: '+251' },
  { code: 'CI', name: 'Côte d’Ivoire', dialCode: '+225' },
  { code: 'CM', name: 'Cameroon', dialCode: '+237' },
  { code: 'MA', name: 'Morocco', dialCode: '+212' },
  { code: 'EG', name: 'Egypt', dialCode: '+20' },
  { code: 'TN', name: 'Tunisia', dialCode: '+216' },
  { code: 'DZ', name: 'Algeria', dialCode: '+213' },
  { code: 'SN', name: 'Senegal', dialCode: '+221' },
  { code: 'MG', name: 'Madagascar', dialCode: '+261' },
  { code: 'ZW', name: 'Zimbabwe', dialCode: '+263' },
  { code: 'ZM', name: 'Zambia', dialCode: '+260' },
  { code: 'MZ', name: 'Mozambique', dialCode: '+258' },
  { code: 'NA', name: 'Namibia', dialCode: '+264' },
  { code: 'BF', name: 'Burkina Faso', dialCode: '+226' },
  { code: 'ML', name: 'Mali', dialCode: '+223' },
  { code: 'BJ', name: 'Benin', dialCode: '+229' },
  { code: 'TG', name: 'Togo', dialCode: '+228' },
  { code: 'NE', name: 'Niger', dialCode: '+227' },
  { code: 'ML', name: 'Mali', dialCode: '+223' },
  { code: 'CV', name: 'Cape Verde', dialCode: '+238' },
  { code: 'GM', name: 'Gambia', dialCode: '+220' },
  { code: 'SL', name: 'Sierra Leone', dialCode: '+232' },
  { code: 'LR', name: 'Liberia', dialCode: '+231' },
  { code: 'GW', name: 'Guinea-Bissau', dialCode: '+245' },
  { code: 'GA', name: 'Gabon', dialCode: '+241' },
  { code: 'CG', name: 'Congo', dialCode: '+242' },
  { code: 'CD', name: 'DR Congo', dialCode: '+243' },
  { code: 'AO', name: 'Angola', dialCode: '+244' },
  { code: 'RW', name: 'Rwanda', dialCode: '+250' },
  { code: 'MW', name: 'Malawi', dialCode: '+265' },
  // Europe
  { code: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { code: 'IE', name: 'Ireland', dialCode: '+353' },
  { code: 'DE', name: 'Germany', dialCode: '+49' },
  { code: 'FR', name: 'France', dialCode: '+33' },
  { code: 'IT', name: 'Italy', dialCode: '+39' },
  { code: 'ES', name: 'Spain', dialCode: '+34' },
  { code: 'PT', name: 'Portugal', dialCode: '+351' },
  { code: 'NL', name: 'Netherlands', dialCode: '+31' },
  { code: 'BE', name: 'Belgium', dialCode: '+32' },
  { code: 'SE', name: 'Sweden', dialCode: '+46' },
  { code: 'NO', name: 'Norway', dialCode: '+47' },
  { code: 'DK', name: 'Denmark', dialCode: '+45' },
  { code: 'FI', name: 'Finland', dialCode: '+358' },
  { code: 'PL', name: 'Poland', dialCode: '+48' },
  { code: 'CZ', name: 'Czechia', dialCode: '+420' },
  { code: 'AT', name: 'Austria', dialCode: '+43' },
  { code: 'CH', name: 'Switzerland', dialCode: '+41' },
  { code: 'GR', name: 'Greece', dialCode: '+30' },
  { code: 'RO', name: 'Romania', dialCode: '+40' },
  { code: 'HU', name: 'Hungary', dialCode: '+36' },
  { code: 'UA', name: 'Ukraine', dialCode: '+380' },
  { code: 'RU', name: 'Russia', dialCode: '+7' },
  { code: 'TR', name: 'Turkey', dialCode: '+90' },
  // Middle East
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971' },
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966' },
  { code: 'QA', name: 'Qatar', dialCode: '+974' },
  { code: 'KW', name: 'Kuwait', dialCode: '+965' },
  { code: 'BH', name: 'Bahrain', dialCode: '+973' },
  { code: 'OM', name: 'Oman', dialCode: '+968' },
  { code: 'IL', name: 'Israel', dialCode: '+972' },
  { code: 'JO', name: 'Jordan', dialCode: '+962' },
  { code: 'LB', name: 'Lebanon', dialCode: '+961' },
  // Asia
  { code: 'IN', name: 'India', dialCode: '+91' },
  { code: 'PK', name: 'Pakistan', dialCode: '+92' },
  { code: 'BD', name: 'Bangladesh', dialCode: '+880' },
  { code: 'SG', name: 'Singapore', dialCode: '+65' },
  { code: 'MY', name: 'Malaysia', dialCode: '+60' },
  { code: 'ID', name: 'Indonesia', dialCode: '+62' },
  { code: 'PH', name: 'Philippines', dialCode: '+63' },
  { code: 'VN', name: 'Vietnam', dialCode: '+84' },
  { code: 'TH', name: 'Thailand', dialCode: '+66' },
  { code: 'JP', name: 'Japan', dialCode: '+81' },
  { code: 'KR', name: 'South Korea', dialCode: '+82' },
  { code: 'CN', name: 'China', dialCode: '+86' },
  { code: 'HK', name: 'Hong Kong', dialCode: '+852' },
  { code: 'TW', name: 'Taiwan', dialCode: '+886' },
  // Americas
  { code: 'US', name: 'United States', dialCode: '+1' },
  { code: 'CA', name: 'Canada', dialCode: '+1' },
  { code: 'MX', name: 'Mexico', dialCode: '+52' },
  { code: 'BR', name: 'Brazil', dialCode: '+55' },
  { code: 'AR', name: 'Argentina', dialCode: '+54' },
  { code: 'CO', name: 'Colombia', dialCode: '+57' },
  { code: 'CL', name: 'Chile', dialCode: '+56' },
  { code: 'PE', name: 'Peru', dialCode: '+51' },
  { code: 'VE', name: 'Venezuela', dialCode: '+58' },
  { code: 'EC', name: 'Ecuador', dialCode: '+593' },
  { code: 'CR', name: 'Costa Rica', dialCode: '+506' },
  { code: 'PA', name: 'Panama', dialCode: '+507' },
  { code: 'DO', name: 'Dominican Republic', dialCode: '+1' },
  { code: 'CU', name: 'Cuba', dialCode: '+53' },
  // Oceania
  { code: 'AU', name: 'Australia', dialCode: '+61' },
  { code: 'NZ', name: 'New Zealand', dialCode: '+64' },
  { code: 'FJ', name: 'Fiji', dialCode: '+679' },
];

/** Deduplicated, ordered country list (by code) */
export const COUNTRY_OPTIONS_UNIQUE: CountryOption[] = Array.from(
  new Map(COUNTRY_OPTIONS.map((c) => [c.code, c])).values()
);

export function getCountryByCode(code: string): CountryOption | undefined {
  return COUNTRY_OPTIONS_UNIQUE.find((c) => c.code.toLowerCase() === String(code || '').toLowerCase());
}

/**
 * Normalize a raw phone entry into an international E.164 string using the
 * selected country code. Handles domestic trunk prefixes per the country's
 * numbering plan via libphonenumber-js (AsYouType formatter).
 */
export function normalizePhoneToE164(
  raw: unknown,
  countryCode: string
): { valid: boolean; formatted: string; error?: string } {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) {
    return { valid: false, formatted: '', error: 'Phone number is required.' };
  }

  // Only digits, spaces, hyphens, parentheses and a leading + are allowed.
  if (!/^[+]?[\d\s\-()]+$/.test(str)) {
    return {
      valid: false,
      formatted: '',
      error: 'Phone number may only contain numbers, spaces, dashes and an optional leading +.',
    };
  }

  const country = getCountryByCode(countryCode);
  if (!country) {
    return { valid: false, formatted: '', error: 'Select a valid country.' };
  }

  // Extract digits and strip a leading +.
  let digits = str.replace(/[^\d]/g, '');
  const hadPlus = str.startsWith('+');

  try {
    const countryCodeTyped = country.code as CountryCode;
    const formatter = new AsYouType(countryCodeTyped);
    let entered = '';
    if (hadPlus) {
      // If the user typed the full international number, parse it directly.
      const parsed = parsePhoneNumberFromString(str, countryCodeTyped);
      if (parsed && parsed.isValid()) {
        return { valid: true, formatted: parsed.number };
      }
      // Fall through to reformat.
      entered = str;
    } else {
      // Domestic number: prepend the country dial code for validation.
      entered = `${country.dialCode}${digits}`;
    }

    const formatted = formatter.input(entered);
    const parsed = parsePhoneNumberFromString(formatted || entered, countryCodeTyped);
    if (!parsed || !parsed.isValid()) {
      return {
        valid: false,
        formatted: '',
        error: `Please enter a valid ${country.name} phone number.`,
      };
    }
    return { valid: true, formatted: parsed.number };
  } catch {
    return {
      valid: false,
      formatted: '',
      error: `Please check the number of digits for ${country.name}.`,
    };
  }
}

/**
 * Validate a phone number for display/feedback purposes. Accepts an already
 * E.164-formatted number and confirms it parses for the given country.
 */
export function validateE164Phone(
  raw: unknown,
  countryCode: string,
  fieldLabel: string
): { valid: boolean; formatted: string; error?: string } {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) {
    return { valid: false, formatted: '', error: `${fieldLabel} is required.` };
  }
  try {
    const parsed = parsePhoneNumberFromString(str, countryCode as CountryCode);
    if (!parsed || !parsed.isValid()) {
      const country = getCountryByCode(countryCode);
      return {
        valid: false,
        formatted: '',
        error: `Please enter a valid ${country?.name || 'phone'} number.`,
      };
    }
    return { valid: true, formatted: parsed.number };
  } catch {
    return {
      valid: false,
      formatted: '',
      error: `${fieldLabel} appears to be incomplete or invalid.`,
    };
  }
}

/** Get the dial code for a country code (falls back to libphonenumber). */
export function getDialCode(code: string): string {
  const country = getCountryByCode(code);
  if (country) return country.dialCode;
  try {
    return `+${getCountryCallingCode(code as CountryCode)}`;
  } catch {
    return '+0';
  }
}

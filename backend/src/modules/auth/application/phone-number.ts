export const canonicalPhonePattern = /^\+[1-9][0-9]{7,14}$/;

export function normalizePhoneNumber(value: unknown): unknown {
  if (typeof value !== 'string' || value.length > 40) return value;
  const phone = normalizeDigits(value).replace(/[\s()-]/g, '');
  if (/^09[0-9]{9}$/.test(phone)) return '+98' + phone.slice(1);
  if (phone.startsWith('00')) return '+' + phone.slice(2);
  return phone;
}

export function normalizeDigits(value: string) {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

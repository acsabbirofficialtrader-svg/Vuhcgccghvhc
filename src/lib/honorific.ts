import type { HonorificStyle, UserGender, UserSettings } from '../types';

export function resolveHonorificWord(
  userGender: UserGender | undefined,
  honorificStyle: HonorificStyle | undefined,
  isBn: boolean
): string | null {
  const gender = userGender || 'auto';
  const style = honorificStyle || 'friendly';
  if (gender === 'male') {
    if (style === 'formal') return isBn ? 'স্যার' : 'Sir';
    return isBn ? 'ভাইয়া' : 'Bhaiya';
  }
  if (gender === 'female') {
    if (style === 'formal') return isBn ? 'ম্যাম' : "Ma'am";
    return isBn ? 'আপু' : 'Apu';
  }
  return null;
}

export function getHonorificOptionLabels(
  userGender: UserGender | undefined,
  isBn: boolean
): { friendlyLabel: string; formalLabel: string } {
  const gender = userGender || 'auto';
  if (gender === 'male') {
    return isBn
      ? { friendlyLabel: 'ভাইয়া', formalLabel: 'স্যার' }
      : { friendlyLabel: 'Bhaiya', formalLabel: 'Sir' };
  }
  if (gender === 'female') {
    return isBn
      ? { friendlyLabel: 'আপু', formalLabel: 'ম্যাম' }
      : { friendlyLabel: 'Apu', formalLabel: "Ma'am" };
  }
  return isBn
    ? { friendlyLabel: 'ভাইয়া / আপু', formalLabel: 'স্যার / ম্যাম' }
    : { friendlyLabel: 'Bhaiya / Apu', formalLabel: "Sir / Ma'am" };
}

export function formatRespectfulName(
  rawName: string,
  settings: UserSettings,
  isBn: boolean
): string {
  const cleanName = rawName.trim() || (isBn ? 'বন্ধু' : 'Friend');
  const title = resolveHonorificWord(
    settings.general.userGender,
    settings.general.honorificStyle,
    isBn
  );
  if (!title) return cleanName;

  // Avoid duplicating if the user's display name already ends with the title
  const normalized = cleanName.toLowerCase();
  if (
    normalized.endsWith('ভাইয়া') ||
    normalized.endsWith('ভাইয়া') ||
    normalized.endsWith('ভাই') ||
    normalized.endsWith('স্যার') ||
    normalized.endsWith('আপু') ||
    normalized.endsWith('ম্যাম') ||
    normalized.endsWith(' sir') ||
    normalized.endsWith(' bhaiya') ||
    normalized.endsWith(' apu') ||
    normalized.endsWith(" ma'am") ||
    normalized.endsWith(' maam')
  ) {
    return cleanName;
  }

  return `${cleanName} ${title}`;
}

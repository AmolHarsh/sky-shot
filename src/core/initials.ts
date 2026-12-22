/** Letters a player can pick for their three initials. Digits too, so "C9" fans can be "C9X". */
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');

/**
 * Initials go up on a public screen at a family event, so a few well-known offensive
 * three-letter combinations are replaced. Kept short on purpose: initials, not free text.
 */
const BLOCKED = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'FKU', 'CUM', 'DIK', 'DIC', 'KKK', 'NIG', 'NGR', 'FAG', 'SEX', 'TIT', 'XXX', 'WTF', 'STF', 'KYS']);

export function cleanInitials(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3).padEnd(3, 'A');
  return BLOCKED.has(s) ? 'C9F' : s;
}

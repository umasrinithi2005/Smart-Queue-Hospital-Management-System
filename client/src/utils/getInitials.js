/**
 * Compute up to 2 uppercase initials from a person's name for neutral avatars.
 * Strips common clinical prefixes like "Dr." before extracting initials.
 */
export function getInitials(name) {
  const cleaned = String(name || '')
    .replace(/^dr\.?\s+/i, '')
    .trim();

  if (!cleaned) return '?';

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

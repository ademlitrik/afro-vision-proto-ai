import { mobileBackend } from '../services/mobileBackend';

/**
 * Resolves a stored photo/thumbnail/preview path into an image URL usable in <img> tags.
 * Supports:
 * - Browser / Mobile PWA / Capacitor: data: URLs, blob: URLs, and idb://blob/... IndexedDB URIs
 * - Electron Desktop: local file paths converted to custom media:/// protocol
 */
export function resolveMediaUrl(absPath: string | null | undefined): string {
  if (!absPath) return '';
  if (
    absPath.startsWith('data:') ||
    absPath.startsWith('blob:') ||
    absPath.startsWith('http://') ||
    absPath.startsWith('https://')
  ) {
    return absPath;
  }
  if (absPath.startsWith('idb://')) {
    return mobileBackend.getObjectUrl(absPath);
  }
  const normalized = absPath.replace(/\\/g, '/');
  return `media:///${normalized}`;
}

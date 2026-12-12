import type { DisplayScreenMode, DisplayStationParam } from '../types/cafe';

export type ShareScreenKey = 'customer' | 'staff' | 'cfd' | 'kds_kitchen' | 'kds_bar' | 'tables_tv';

export const PERMANENT_HOSTING_URL = 'https://restau-coffees-shop-tld.web.app';
const CUSTOM_DISPLAY_BASE_KEY = 'tld_custom_display_base_url_v1';

export function isAiStudioDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('ais-dev-');
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getCustomDisplayBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(CUSTOM_DISPLAY_BASE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setCustomDisplayBaseUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (typeof window === 'undefined') return cleaned;
  try {
    if (!cleaned) {
      window.localStorage.removeItem(CUSTOM_DISPLAY_BASE_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_DISPLAY_BASE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

/**
 * Returns a URL safe for scanning via QR or opening on external tablets/TVs/phones.
 * Never returns an internal `ais-dev-...` developer preview URL (which redirects to Google AI Studio and errors).
 */
export function getShareableBaseUrl(overrideCustom?: string): string {
  const custom = (overrideCustom ?? getCustomDisplayBaseUrl()).trim().replace(/\/+$/, '');
  if (custom && /^https?:\/\//i.test(custom)) {
    return custom;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const { protocol, host, hostname, origin } = window.location;
    if (hostname.startsWith('ais-dev-')) {
      return `${protocol}//${host.replace(/^ais-dev-/, 'ais-pre-')}`;
    }
    return origin.replace(/\/+$/, '');
  }
  return PERMANENT_HOSTING_URL;
}

export function canOpenSameOriginNewTab(): boolean {
  return !isAiStudioDevHost();
}

export function supportsDocumentPip(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    documentPictureInPicture?: {
      requestWindow?: (opts?: { width?: number; height?: number }) => Promise<Window>;
    };
  };
  return Boolean(w.documentPictureInPicture && typeof w.documentPictureInPicture.requestWindow === 'function');
}

export function buildDisplayPath(key: ShareScreenKey, branchId?: string): string {
  const brParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
  switch (key) {
    case 'customer':
      return '/?order=1';
    case 'staff':
      return '/?mode=staff';
    case 'cfd':
      return `/?display=customer${brParam}`;
    case 'kds_kitchen':
      return `/?display=kds&station=kitchen${brParam}`;
    case 'kds_bar':
      return `/?display=kds&station=bar_dessert${brParam}`;
    case 'tables_tv':
      return `/?display=tables${brParam}`;
  }
}

export function shareKeyToDisplayParams(key: ShareScreenKey): {
  mode: DisplayScreenMode;
  station: DisplayStationParam;
} {
  switch (key) {
    case 'cfd':
      return { mode: 'customer', station: 'all' };
    case 'kds_kitchen':
      return { mode: 'kds', station: 'kitchen' };
    case 'kds_bar':
      return { mode: 'kds', station: 'bar_dessert' };
    case 'tables_tv':
      return { mode: 'tables', station: 'all' };
    default:
      return { mode: 'none', station: 'all' };
  }
}

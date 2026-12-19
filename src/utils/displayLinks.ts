import type { DisplayScreenMode, DisplayStationParam } from '../types/cafe';

export type ShareScreenKey =
  | 'customer'
  | 'staff'
  | 'cfd'
  | 'kds_kitchen'
  | 'kds_bar'
  | 'tables_tv'
  | 'bank_transfers'
  | 'menu_board';

export const AI_STUDIO_PUBLISHED_URL =
  'https://ais-pre-t64ymhg6s4ypp2nk6xfuvu-1023301330923.asia-southeast1.run.app';
export const PERMANENT_HOSTING_URL = 'https://restau-coffees-shop-tld.firebaseapp.com';
export const ALT_HOSTING_URL = 'https://restau-coffees-shop-tld.web.app';
const CUSTOM_DISPLAY_BASE_KEY = 'tld_custom_display_base_url_v2';

export function isAiStudioDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.startsWith('ais-dev-');
}

export function isCloudFirebaseHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h.endsWith('.web.app') || h.endsWith('.firebaseapp.com');
}

export function isLocalLoopbackHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1';
}

export function isPrivateLanHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return (
    h.startsWith('192.168.') ||
    h.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.endsWith('.local')
  );
}

export function canUseLocalServerBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return !isAiStudioDevHost() && !isCloudFirebaseHost() && (isLocalLoopbackHost() || isPrivateLanHost());
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isUnreachableQrBaseUrl(rawUrl: string): boolean {
  const val = rawUrl.trim().toLowerCase();
  if (!val) return false;
  if (val.includes('ais-dev-')) return true;
  try {
    const parsed = new URL(/^https?:\/\//i.test(val) ? val : `http://${val}`);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1';
  } catch {
    return false;
  }
}

export function getCustomDisplayBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const val = (window.localStorage.getItem(CUSTOM_DISPLAY_BASE_KEY) || '').trim().replace(/\/+$/, '');
    if (!val || isUnreachableQrBaseUrl(val)) {
      if (val) window.localStorage.removeItem(CUSTOM_DISPLAY_BASE_KEY);
      return '';
    }
    return val;
  } catch {
    return '';
  }
}

export function setCustomDisplayBaseUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (cleaned && !/^https?:\/\//i.test(cleaned)) {
    cleaned = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/i.test(cleaned) ? `http://${cleaned}` : `https://${cleaned}`;
  }
  if (isUnreachableQrBaseUrl(cleaned)) {
    cleaned = '';
  }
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
 * - Never returns `localhost` / `127.0.0.1` or internal `ais-dev-...` (which redirects to AI Studio).
 * - Uses `.firebaseapp.com` as default cloud URL (avoids `.web.app` ISP resets & matches Firebase authDomain).
 * - When running on Windows `localhost`, automatically prefers a detected Shop Wi-Fi / USB LAN IP if available.
 */
export function getShareableBaseUrl(overrideCustom?: string, preferredLanOrigin?: string): string {
  const custom = (overrideCustom ?? getCustomDisplayBaseUrl()).trim().replace(/\/+$/, '');
  if (custom && /^https?:\/\//i.test(custom) && !isUnreachableQrBaseUrl(custom)) {
    return custom;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const { hostname, origin } = window.location;
    if (hostname.startsWith('ais-dev-')) {
      return AI_STUDIO_PUBLISHED_URL;
    }
    if (hostname.startsWith('ais-pre-')) {
      return origin.replace(/\/+$/, '');
    }
    if (isLocalLoopbackHost()) {
      const cleanLan = (preferredLanOrigin || '').trim().replace(/\/+$/, '');
      if (cleanLan && /^https?:\/\//i.test(cleanLan) && !isUnreachableQrBaseUrl(cleanLan)) {
        return cleanLan;
      }
      return PERMANENT_HOSTING_URL;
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
  const cleanBranch = branchId && branchId !== 'all' ? branchId : '';
  const brParam = cleanBranch ? `&branch=${encodeURIComponent(cleanBranch)}` : '';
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
    case 'bank_transfers':
      return `/?display=bank_transfers${brParam}`;
    case 'menu_board':
      return `/?display=menu_board${brParam}`;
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
    case 'bank_transfers':
      return { mode: 'bank_transfers', station: 'all' };
    case 'menu_board':
      return { mode: 'menu_board', station: 'all' };
    default:
      return { mode: 'none', station: 'all' };
  }
}

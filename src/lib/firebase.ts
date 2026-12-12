import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function initDb(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return getFirestore(app, dbId);
}

export const db = initDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const quotaListeners = new Set<() => void>();

export function onQuotaExceeded(listener: () => void): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

export function notifyQuotaExceeded(): void {
  quotaListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
}

export function isQuotaExceededError(err: unknown): boolean {
  const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code.toLowerCase() : '';
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('resource_exhausted') ||
    msg.includes('resource-exhausted')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (isQuotaExceededError(error)) {
    notifyQuotaExceeded();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorMessage(err: unknown, lang: 'lo' | 'en' = 'lo'): string {
  if (isQuotaExceededError(err)) {
    return lang === 'lo'
      ? 'ໂຄຕ້າອ່ານ/ຂຽນຂໍ້ມູນຟຣີ Firestore ປະຈຳວັນເຕັມແລ້ວ — ກະລຸນາລໍຖ້າ Reset ຫຼື ອັບເກຣດແຜນ Blaze'
      : 'Firestore daily free-tier quota exceeded — wait for daily reset or upgrade to Blaze';
  }
  const raw = err instanceof Error ? err.message : String(err || '');
  if (raw.startsWith('{"error":')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      const inner = String(parsed.error || '');
      const op = String(parsed.operationType || '');
      const path = String(parsed.path || '');
      if (isQuotaExceededError(inner)) {
        return lang === 'lo'
          ? 'ໂຄຕ້າອ່ານ/ຂຽນຂໍ້ມູນຟຣີ Firestore ປະຈຳວັນເຕັມແລ້ວ'
          : 'Firestore daily free-tier quota exceeded';
      }
      if (/missing or insufficient permissions/i.test(inner)) {
        return lang === 'lo'
          ? `ບໍ່ມີສິດອະນຸຍາດໃນ Firestore (${op}${path ? ` · ${path}` : ''}) — ກະລຸນາກວດສອບສິດບັນຊີ ຫຼື ອັບເດດ Firestore Rules`
          : `Missing or insufficient Firestore permissions (${op}${path ? ` · ${path}` : ''})`;
      }
      if (inner) {
        return path ? `${inner} (${path})` : inner;
      }
    } catch {
      // fall back to raw message
    }
  }
  if (/missing or insufficient permissions/i.test(raw)) {
    return lang === 'lo'
      ? 'ບໍ່ມີສິດອະນຸຍາດໃນ Firestore — ກະລຸນາກວດສອບສິດບັນຊີ ຫຼື ອັບເດດ Firestore Rules'
      : 'Missing or insufficient Firestore permissions';
  }
  return raw || (lang === 'lo' ? 'ເກີດຂໍ້ຜິດພາດທີ່ບໍ່ຄາດຄິດ' : 'Unexpected error');
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      notifyQuotaExceeded();
      console.warn('Firestore daily free-tier quota exceeded during connection check.');
      return false;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is offline, using cached data.');
    }
    return false;
  }
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

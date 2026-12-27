import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import localFallbackFirebaseConfig from '../../firebase-applet-config.json';
import { resolveFrontendFirebaseConfig } from './firebaseConfig.ts';

const resolvedFirebaseConfig = resolveFrontendFirebaseConfig(
  import.meta.env,
  localFallbackFirebaseConfig
);

export const activeFirebaseEnv = Object.freeze({
  environment: resolvedFirebaseConfig.environment,
  projectId: resolvedFirebaseConfig.projectId,
  firestoreDatabaseId: resolvedFirebaseConfig.firestoreDatabaseId,
  source: resolvedFirebaseConfig.source,
});

const app = initializeApp({
  apiKey: resolvedFirebaseConfig.apiKey,
  authDomain: resolvedFirebaseConfig.authDomain,
  projectId: resolvedFirebaseConfig.projectId,
  storageBucket: resolvedFirebaseConfig.storageBucket,
  messagingSenderId: resolvedFirebaseConfig.messagingSenderId,
  appId: resolvedFirebaseConfig.appId,
  ...(resolvedFirebaseConfig.measurementId
    ? { measurementId: resolvedFirebaseConfig.measurementId }
    : {}),
});
export const db = getFirestore(app, resolvedFirebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // ignore in environments blocking local persistence
});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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

export function extractFriendlyError(error: unknown): string {
  if (!error) return 'An unexpected error occurred.';
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily Firestore quota exceeded. Please try again tomorrow after reset or upgrade the database plan.';
      }
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `Permission denied (${parsed.operationType} on ${parsed.path || 'record'}). Ensure your account is email-verified and your role allows this action.`;
      }
      return parsed.error;
    }
  } catch {
    // plain message
  }
  return raw;
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

/**
 * Environment-driven Firebase configuration & fail-closed isolation helpers.
 *
 * Pure module (zero Node-only or browser-only imports) shared by:
 * - Frontend: src/lib/firebase.ts
 * - Backend: server.ts
 * - Automated tests: tests/run-security-tests.ts
 *
 * Security guarantees:
 * 1. Staging and production require explicit, complete environment variables.
 * 2. Missing or partial staging/production config fails closed (never falls back to production).
 * 3. Frontend and backend projectId / firestoreDatabaseId mismatches fail closed.
 * 4. Staging is hard-blocked from pointing at production project or database IDs.
 * 5. Both environments are hard-blocked from pointing at either unrelated ai-studio-* database.
 * 6. Firebase ID token claims (aud/iss/exp/iat/sub) are strictly validated against the active projectId.
 */

export type FirebaseEnvironmentName = 'development' | 'staging' | 'production';

export const PRODUCTION_FIREBASE_PROJECT_ID = 'careful-hold-93zd3';
export const PRODUCTION_FIRESTORE_DATABASE_ID =
  'ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c';

/**
 * Unrelated Firestore databases observed in careful-hold-93zd3 that do NOT belong
 * to ServicePilot AI. Blocked explicitly to prevent accidental cross-app access.
 */
export const FORBIDDEN_FIRESTORE_DATABASE_IDS: ReadonlySet<string> = new Set([
  'ai-studio-235e9676-f7fd-45cb-b9ab-7074c6ec6854',
  'ai-studio-e43f8a8e-81eb-4725-b9ab-779dc6206e0a',
]);

export const REQUIRED_FRONTEND_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIRESTORE_DATABASE_ID',
] as const;

export const REQUIRED_BACKEND_FIREBASE_ENV_KEYS = [
  'FIREBASE_PROJECT_ID',
  'FIRESTORE_DATABASE_ID',
] as const;

export interface FrontendFirebaseConfig {
  environment: FirebaseEnvironmentName;
  source: 'env' | 'local-fallback';
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  measurementId?: string;
}

export interface BackendFirebaseConfig {
  environment: FirebaseEnvironmentName;
  source: 'env' | 'local-fallback';
  projectId: string;
  firestoreDatabaseId: string;
}

export interface FallbackFirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
  measurementId?: string;
}

export interface FirebaseEnvMap {
  APP_ENV?: string;
  VITE_APP_ENV?: string;
  VERCEL_ENV?: string;
  NODE_ENV?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIRESTORE_DATABASE_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
  FIREBASE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
  [key: string]: unknown;
}

function readTrimmed(env: FirebaseEnvMap, key: string): string {
  const val = env[key];
  return typeof val === 'string' ? val.trim() : '';
}

const VALID_PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,62}$/;
const VALID_DATABASE_ID_RE = /^(\(default\)|[a-z][a-z0-9-]{2,62})$/;

export function resolveAppEnvironment(env: FirebaseEnvMap): FirebaseEnvironmentName {
  const explicit = readTrimmed(env, 'APP_ENV') || readTrimmed(env, 'VITE_APP_ENV');
  if (explicit) {
    const normalized = explicit.toLowerCase();
    if (normalized === 'development' || normalized === 'staging' || normalized === 'production') {
      return normalized;
    }
    throw new Error(
      `Invalid APP_ENV / VITE_APP_ENV value "${explicit}". Expected "development", "staging", or "production".`
    );
  }

  const vercelEnv = readTrimmed(env, 'VERCEL_ENV').toLowerCase();
  if (vercelEnv === 'preview') {
    return 'staging';
  }
  if (vercelEnv === 'production') {
    return 'production';
  }

  return 'development';
}

export function assertValidFirebaseTarget(
  environment: FirebaseEnvironmentName,
  projectId: string,
  databaseId: string,
  authDomain?: string
): void {
  if (!VALID_PROJECT_ID_RE.test(projectId)) {
    throw new Error(`Invalid Firebase projectId "${projectId}".`);
  }
  if (!VALID_DATABASE_ID_RE.test(databaseId)) {
    throw new Error(`Invalid Firestore databaseId "${databaseId}".`);
  }
  if (FORBIDDEN_FIRESTORE_DATABASE_IDS.has(databaseId)) {
    throw new Error(
      `Forbidden Firestore databaseId "${databaseId}": this database does not belong to ServicePilot AI.`
    );
  }

  if (environment === 'staging') {
    if (projectId === PRODUCTION_FIREBASE_PROJECT_ID) {
      throw new Error(
        `Staging environment isolation violation: staging must not use production Firebase project "${PRODUCTION_FIREBASE_PROJECT_ID}".`
      );
    }
    if (databaseId === PRODUCTION_FIRESTORE_DATABASE_ID) {
      throw new Error(
        `Staging environment isolation violation: staging must not use production Firestore database "${PRODUCTION_FIRESTORE_DATABASE_ID}".`
      );
    }
    if (authDomain && authDomain.toLowerCase().includes(PRODUCTION_FIREBASE_PROJECT_ID)) {
      throw new Error(
        `Staging environment isolation violation: staging authDomain must not reference production project "${PRODUCTION_FIREBASE_PROJECT_ID}".`
      );
    }
  }

  if (environment === 'production') {
    if (projectId !== PRODUCTION_FIREBASE_PROJECT_ID) {
      throw new Error(
        `Production environment configuration mismatch: expected projectId "${PRODUCTION_FIREBASE_PROJECT_ID}", received "${projectId}".`
      );
    }
    if (databaseId !== PRODUCTION_FIRESTORE_DATABASE_ID) {
      throw new Error(
        `Production environment configuration mismatch: expected firestoreDatabaseId "${PRODUCTION_FIRESTORE_DATABASE_ID}", received "${databaseId}".`
      );
    }
  }
}

export function resolveFrontendFirebaseConfig(
  viteEnv: FirebaseEnvMap,
  localFallback?: FallbackFirebaseAppletConfig
): FrontendFirebaseConfig {
  const environment = resolveAppEnvironment(viteEnv);
  const values: Record<(typeof REQUIRED_FRONTEND_FIREBASE_ENV_KEYS)[number], string> = {
    VITE_FIREBASE_API_KEY: readTrimmed(viteEnv, 'VITE_FIREBASE_API_KEY'),
    VITE_FIREBASE_AUTH_DOMAIN: readTrimmed(viteEnv, 'VITE_FIREBASE_AUTH_DOMAIN'),
    VITE_FIREBASE_PROJECT_ID: readTrimmed(viteEnv, 'VITE_FIREBASE_PROJECT_ID'),
    VITE_FIREBASE_STORAGE_BUCKET: readTrimmed(viteEnv, 'VITE_FIREBASE_STORAGE_BUCKET'),
    VITE_FIREBASE_MESSAGING_SENDER_ID: readTrimmed(viteEnv, 'VITE_FIREBASE_MESSAGING_SENDER_ID'),
    VITE_FIREBASE_APP_ID: readTrimmed(viteEnv, 'VITE_FIREBASE_APP_ID'),
    VITE_FIRESTORE_DATABASE_ID: readTrimmed(viteEnv, 'VITE_FIRESTORE_DATABASE_ID'),
  };

  const missingKeys = REQUIRED_FRONTEND_FIREBASE_ENV_KEYS.filter((k) => !values[k]);
  const providedCount = REQUIRED_FRONTEND_FIREBASE_ENV_KEYS.length - missingKeys.length;

  if (providedCount === REQUIRED_FRONTEND_FIREBASE_ENV_KEYS.length) {
    assertValidFirebaseTarget(
      environment,
      values.VITE_FIREBASE_PROJECT_ID,
      values.VITE_FIRESTORE_DATABASE_ID,
      values.VITE_FIREBASE_AUTH_DOMAIN
    );
    const measurementId = readTrimmed(viteEnv, 'VITE_FIREBASE_MEASUREMENT_ID');
    return {
      environment,
      source: 'env',
      apiKey: values.VITE_FIREBASE_API_KEY,
      authDomain: values.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: values.VITE_FIREBASE_PROJECT_ID,
      storageBucket: values.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: values.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: values.VITE_FIREBASE_APP_ID,
      firestoreDatabaseId: values.VITE_FIRESTORE_DATABASE_ID,
      ...(measurementId ? { measurementId } : {}),
    };
  }

  // Partial configuration or non-development environment MUST fail closed (never fall back)
  if (providedCount > 0 || environment !== 'development') {
    throw new Error(
      `Incomplete frontend Firebase configuration for "${environment}" environment. Missing: ${missingKeys.join(', ')}. Refusing to fall back to production.`
    );
  }

  if (
    !localFallback?.apiKey ||
    !localFallback.authDomain ||
    !localFallback.projectId ||
    !localFallback.storageBucket ||
    !localFallback.messagingSenderId ||
    !localFallback.appId ||
    !localFallback.firestoreDatabaseId
  ) {
    throw new Error(
      'Missing frontend Firebase configuration. Set all VITE_FIREBASE_* and VITE_FIRESTORE_DATABASE_ID environment variables.'
    );
  }

  assertValidFirebaseTarget(
    environment,
    localFallback.projectId,
    localFallback.firestoreDatabaseId,
    localFallback.authDomain
  );

  return {
    environment,
    source: 'local-fallback',
    apiKey: localFallback.apiKey,
    authDomain: localFallback.authDomain,
    projectId: localFallback.projectId,
    storageBucket: localFallback.storageBucket,
    messagingSenderId: localFallback.messagingSenderId,
    appId: localFallback.appId,
    firestoreDatabaseId: localFallback.firestoreDatabaseId,
    ...(localFallback.measurementId ? { measurementId: localFallback.measurementId } : {}),
  };
}

export function resolveBackendFirebaseConfig(
  serverEnv: FirebaseEnvMap,
  localFallback?: FallbackFirebaseAppletConfig
): BackendFirebaseConfig {
  const environment = resolveAppEnvironment(serverEnv);
  const projectId = readTrimmed(serverEnv, 'FIREBASE_PROJECT_ID');
  const databaseId = readTrimmed(serverEnv, 'FIRESTORE_DATABASE_ID');
  const viteProjectId = readTrimmed(serverEnv, 'VITE_FIREBASE_PROJECT_ID');
  const viteDatabaseId = readTrimmed(serverEnv, 'VITE_FIRESTORE_DATABASE_ID');

  const missingKeys: string[] = [];
  if (!projectId) missingKeys.push('FIREBASE_PROJECT_ID');
  if (!databaseId) missingKeys.push('FIRESTORE_DATABASE_ID');

  // If frontend env vars are present in the same environment, enforce strict parity
  if (viteProjectId && projectId && viteProjectId !== projectId) {
    throw new Error(
      `Firebase project ID mismatch between frontend VITE_FIREBASE_PROJECT_ID ("${viteProjectId}") and backend FIREBASE_PROJECT_ID ("${projectId}").`
    );
  }
  if (viteDatabaseId && databaseId && viteDatabaseId !== databaseId) {
    throw new Error(
      `Firestore database ID mismatch between frontend VITE_FIRESTORE_DATABASE_ID ("${viteDatabaseId}") and backend FIRESTORE_DATABASE_ID ("${databaseId}").`
    );
  }

  if (missingKeys.length === 0) {
    assertValidFirebaseTarget(environment, projectId, databaseId);
    return {
      environment,
      source: 'env',
      projectId,
      firestoreDatabaseId: databaseId,
    };
  }

  // Partial config, frontend-only env vars without backend match, or staging/production MUST fail closed
  if (
    missingKeys.length < REQUIRED_BACKEND_FIREBASE_ENV_KEYS.length ||
    viteProjectId ||
    viteDatabaseId ||
    environment !== 'development'
  ) {
    throw new Error(
      `Incomplete backend Firebase configuration for "${environment}" environment. Missing: ${missingKeys.join(', ')}. Refusing to fall back to production.`
    );
  }

  const fallbackProjectId = localFallback?.projectId?.trim() || '';
  const fallbackDatabaseId = localFallback?.firestoreDatabaseId?.trim() || '';
  if (!fallbackProjectId || !fallbackDatabaseId) {
    throw new Error(
      'Missing backend Firebase configuration. Set FIREBASE_PROJECT_ID and FIRESTORE_DATABASE_ID environment variables.'
    );
  }

  assertValidFirebaseTarget(environment, fallbackProjectId, fallbackDatabaseId);

  return {
    environment,
    source: 'local-fallback',
    projectId: fallbackProjectId,
    firestoreDatabaseId: fallbackDatabaseId,
  };
}

export interface FirebaseTokenClaims {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export interface ValidatedTokenIdentity {
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

/**
 * Strictly validates decoded Firebase ID token claims against the active
 * environment's project ID, blocking cross-environment (staging <-> production)
 * token reuse.
 */
export function validateFirebaseTokenClaims(
  payload: FirebaseTokenClaims,
  expectedProjectId: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): ValidatedTokenIdentity {
  if (!expectedProjectId || !VALID_PROJECT_ID_RE.test(expectedProjectId)) {
    throw new Error('Firebase project configuration is missing on the server.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token missing user subject.');
  }
  if (!payload.exp || payload.exp < nowSec) {
    throw new Error('Session token has expired. Please sign in again.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue timestamp.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: payload.email_verified === true,
    name: payload.name,
  };
}

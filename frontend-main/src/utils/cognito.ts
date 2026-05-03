/**
 * AWS Cognito helpers — thin wrappers over amazon-cognito-identity-js.
 * All credentials are read from Vite env vars; nothing is hard-coded.
 */
import {
  CognitoUserPool,
  CognitoUser,
  AuthenticationDetails,
  CognitoUserAttribute,
  CognitoUserSession,
} from 'amazon-cognito-identity-js';

// ── Pool config ───────────────────────────────────────────────────────────────
const USER_POOL_ID = import.meta.env.VITE_COGNITO_USER_POOL_ID as string;
const CLIENT_ID    = import.meta.env.VITE_COGNITO_CLIENT_ID    as string;

if (!USER_POOL_ID || !CLIENT_ID) {
  throw new Error(
    '[Cognito] VITE_COGNITO_USER_POOL_ID and VITE_COGNITO_CLIENT_ID must be set in .env',
  );
}

const userPool = new CognitoUserPool({ UserPoolId: USER_POOL_ID, ClientId: CLIENT_ID });

// ── Types ─────────────────────────────────────────────────────────────────────
export interface CognitoTokens {
  idToken:      string;
  accessToken:  string;
  refreshToken: string;
}

// ── Sign In ───────────────────────────────────────────────────────────────────
export function cognitoSignIn(email: string, password: string): Promise<CognitoTokens> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: email.trim(), Pool: userPool });
    user.authenticateUser(
      new AuthenticationDetails({ Username: email.trim(), Password: password }),
      {
        onSuccess(session: CognitoUserSession) {
          resolve({
            idToken:      session.getIdToken().getJwtToken(),
            accessToken:  session.getAccessToken().getJwtToken(),
            refreshToken: session.getRefreshToken().getToken(),
          });
        },
        onFailure(err: Error) { reject(err); },
        newPasswordRequired() {
          reject({ code: 'NewPasswordRequired', message: 'A new password is required.' });
        },
      },
    );
  });
}

// ── Silent token refresh (called by API client on 401) ────────────────────────
export function cognitoRefreshSession(): Promise<CognitoTokens | null> {
  return new Promise((resolve) => {
    const user = userPool.getCurrentUser();
    if (!user) { resolve(null); return; }
    user.getSession((err: Error | null, session: CognitoUserSession | null) => {
      if (err || !session || !session.isValid()) { resolve(null); return; }
      resolve({
        idToken:      session.getIdToken().getJwtToken(),
        accessToken:  session.getAccessToken().getJwtToken(),
        refreshToken: session.getRefreshToken().getToken(),
      });
    });
  });
}

// ── Sign Up ───────────────────────────────────────────────────────────────────
export function cognitoSignUp(
  email: string,
  password: string,
  attributes: Record<string, string>,
): Promise<void> {
  const attrList = Object.entries(attributes)
    .filter(([, v]) => v !== '' && v !== undefined)
    .map(([Name, Value]) => new CognitoUserAttribute({ Name, Value }));

  return new Promise((resolve, reject) => {
    userPool.signUp(email.trim(), password, attrList, [], (err: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

// ── Confirm Sign Up ───────────────────────────────────────────────────────────
export function cognitoConfirmSignUp(email: string, code: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: email.trim(), Pool: userPool });
    user.confirmRegistration(code.trim(), true, (err: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

// ── Forgot Password ───────────────────────────────────────────────────────────
export function cognitoForgotPassword(email: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: email.trim(), Pool: userPool });
    user.forgotPassword({
      onSuccess: () => resolve(),
      onFailure:  (err: Error) => reject(err),
    });
  });
}

// ── Confirm Password Reset ────────────────────────────────────────────────────
export function cognitoConfirmPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const user = new CognitoUser({ Username: email.trim(), Pool: userPool });
    user.confirmPassword(code.trim(), newPassword, {
      onSuccess: () => resolve(),
      onFailure:  (err: Error) => reject(err),
    });
  });
}

// ── Global Sign Out ───────────────────────────────────────────────────────────
export function cognitoSignOut(): void {
  userPool.getCurrentUser()?.signOut();
}

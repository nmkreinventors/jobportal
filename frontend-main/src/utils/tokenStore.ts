/**
 * In-memory token store.
 *
 * JWTs are intentionally NOT written to localStorage — keeping them in memory
 * means they cannot be stolen by XSS scripts that exfiltrate storage keys.
 * Cognito's own SDK still uses localStorage internally for its session state,
 * which is what powers the silent refresh on page reload via cognitoRefreshSession().
 */

let _idToken: string | null = null;
let _accessToken: string | null = null;

export const tokenStore = {
  getIdToken:     () => _idToken,
  getAccessToken: () => _accessToken,

  set(idToken: string, accessToken: string) {
    _idToken     = idToken;
    _accessToken = accessToken;
  },

  clear() {
    _idToken     = null;
    _accessToken = null;
  },
};

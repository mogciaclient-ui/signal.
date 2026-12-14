// Both Firebase email/password and explicitly enabled kagimo OIDC are supported.
export const EMAIL_PASSWORD_ONLY = false;
export function kagimoLoginEnabled(env:Record<string,string|undefined>=process.env){return env.KAGIMO_PILOT_ENABLED==='1';}

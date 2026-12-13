// Signal currently accepts Firebase email/password login only.
// Keep the OIDC implementation for a future deliberate reactivation.
export const EMAIL_PASSWORD_ONLY = true;
export function kagimoLoginEnabled(env:Record<string,string|undefined>=process.env){
 return !EMAIL_PASSWORD_ONLY && env.KAGIMO_PILOT_ENABLED==='1';
}

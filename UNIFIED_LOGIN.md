# Instagram / Facebook login rollout

Status: optional implementation added locally; not enabled or deployed. Meta App Dashboard availability and a real authorization have not been verified. Existing Facebook Page login remains available.

## Meta prerequisites

In the existing Meta app (2016527482332037), confirm:

1. The app belongs to a business portfolio and uses Facebook Login for Business.
2. Under Manage messaging & content on Instagram → Customize, API setup with Unified login is available.
3. Create/select a configuration labelled Instagram Login Compatible. Request only needed assets and permissions. Signal needs instagram_basic, instagram_content_publish, instagram_manage_insights. Do not enable ads, comments or messaging solely to follow a default template.
4. IMPORTANT: Meta's current setup guide says its default configuration requires instagram_manage_messages (which is not among Signal's five approved permissions). Check whether it can be omitted in this app's compatible configuration. If mandatory, additional implementation and App Review for that permission are needed before public rollout; existing approvals alone are insufficient.
5. Set the redirect URL to the existing worker /oauth/callback URL. Check the token type is Business Integration System User and inspect its expiration.
6. Configure and verify required webhooks before rollout. This change does not implement a webhook receiver or automatic BISU token refresh. Respect the configured token expiry and reconnect when necessary.
7. Confirm Advanced Access and Live mode for every permission in the selected configuration. Existing Advanced Access to the same permissions does not need to be requested again.

Do these steps on the usual trusted PC. No Facebook login on a new PC is necessary for source changes.

## Enable after preparation

Set the worker environment variable INSTAGRAM_UNIFIED_CONFIG_ID to the compatible configuration ID. It is not a secret. Deploy the worker and frontend only after the above checks. Missing configuration keeps the additional login button hidden and rejects attempts to start the new flow. Existing /review Facebook login is retained.

The new path uses Meta's v27.0 OAuth, token diagnostics and assigned_instagram_accounts endpoints. Existing sync/publish requests still use INSTAGRAM_API_VERSION (currently default v24.0); verify BISU access to those endpoints in the test app before rollout and choose a tested version if needed.

## Acceptance checks before calling this supported

- Test first in a test app with app-role accounts, using a test configuration and matching app credentials.
- Settings shows Connect with Instagram / Facebook; Meta shows both choices (prompt=login).
- Test a creator professional account without a linked Page using Instagram login, and a Page-linked account using Facebook login.
- Select an account on return; verify identity, sync actual posts and insights, then explicitly authorize a test publish.
- Reconnect the same account and verify records are retained. Different-account migration is rejected while an existing account is connected.
- Test cancellation, expired state, expired/revoked tokens, omitted permissions, empty assigned accounts and tampered account selection. A failed new authorization must not replace the saved account.
- Verify required webhook delivery and decide token expiration/refresh operations before enabling for clients.

## Local checks

npm --prefix cloud-run run check
npm --prefix cloud-run run build
node --test cloud-run/tests/unified.test.mjs
npx tsc --noEmit
npm run build

Unit tests use mocked Meta responses. They do not establish actual Meta app eligibility or real API compatibility.

## Official references

- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/migration

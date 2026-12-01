# Data safety worksheet

Draft based on source inspection, not an importable Play Console CSV. Complete the actual Console questionnaire using the final Android build and deployed services. Do not submit unresolved fields as “No”.

## Top-level answers

| Question | Prepared answer |
| --- | --- |
| Does the app collect user data? | Yes. Account, KYC, listing, chat, push token (if enabled), and activity data leave the device over HTTPS. |
| Is all user data encrypted in transit? | Yes for API traffic in release builds (`https://server.malikse.com` enforced by `app/src/services/authService.ts` + `verify-production-config.cjs`). Ensure any third-party CDN/tile/media URLs remain HTTPS-only. |
| Can users request account deletion? | Yes. Implemented in-app (`Profile → Delete account` at `/delete-account`) and on the web at `https://malikse.com/delete-account`. |
| Account creation methods | Email/mobile identifier and password with OTP verification; Google Sign-In on supported platforms. Select matching options in Play Console based on enabled release providers. |
| Independent security review | No third-party MASA security review completed; mark "No" in Console unless certified. |

## Data types and purposes

“Optional” below means guests can use public browsing without providing that data, or can decline the related feature. It does not mean KYC is optional when making an offer. Confirm the Console definitions and final behavior. Persistent records below are not processed only ephemerally.

| Play data category/type | Evidence and collection | Purpose | Optionality / remaining verification |
| --- | --- | --- | --- |
| Personal info: name | User.name | Account management; app functionality | Optional for browsing; required for registration |
| Personal info: email address | User.email and registration/reset flows | Account management; developer communications | Depends on selected sign-in method |
| Personal info: phone number | User.mobile | Account management; verification | Depends on selected sign-in method |
| Personal info: user IDs | User IDs, account links on offers/chats/devices | Account management; app functionality | Optional for guest browsing |
| Personal info: address | Uploaded KYC/property ownership documents may contain a personal address | App functionality; fraud prevention, security and compliance where actually used | Optional feature; review accepted documents |
| Personal info: other info | KYC identity numbers, verification records and document contents | App functionality; identity verification/fraud prevention | Required for protected features; confirm exact document fields |
| Photos and videos: photos | Property photos and image KYC uploads | App functionality | User-initiated uploads |
| Photos and videos: videos | Property model has videos[] | App functionality | Confirm actual Android video upload/use before declaring collected |
| Files and docs | Identity and property PDFs/documents | App functionality; verification | User-initiated, necessary for review features |
| Messages: other in-app messages | Inquiry.message and messages[] | App functionality | Optional conversations; persisted on server |
| App activity: in-app search history | SearchPreference.searches | Personalization; app functionality | Confirm whether logged-out searches also leave device |
| App activity: app interactions | Engagement view/search/save events, wishlists | Personalization; app functionality; analytics for aggregate trending | Some guest events may be automatic; inspect actor generation before choosing optional |
| App activity: other user-generated content | Listing descriptions, review submissions and offer terms | App functionality | User-initiated |
| Financial info: other financial info | Offer amounts and negotiated deal terms | App functionality | User-initiated; no payment-card collection established |
| Financial info: purchase history | Completed Deal records | App functionality | Confirm actual completed-transaction records and category applicability |
| Location: precise location | Foreground location acquisition and persisted property latitude/longitude | App functionality | Device permission optional; determine personal location versus non-personal property coordinates and all map transmissions |
| Location: approximate location | Search areas, address and possible provider IP-derived location | App functionality; personalization where used | Confirm provider behavior; do not assume IP always means collected location |
| App info/performance: diagnostics/crash logs | Request/error logs and app version diagnostics | App functionality; security & fraud prevention | Confirm SDK and infrastructure telemetry; do not mark “not collected” from absence of explicit app calls alone |
| Device or other IDs | FCM push notification tokens (`PushDevice.token` via `POST /push/devices` when `GOOGLE_SERVICES_JSON` is configured) | App functionality (optional notifications) | Required in Data Safety whenever Android release builds include Firebase Messaging (`GOOGLE_SERVICES_JSON`) |

No evidence was established for contacts, microphone/audio recordings, health data, payment-card/bank details, advertising IDs, SMS inbox access or installed-app inventory. Confirm the merged Android manifest and SDK behavior before marking those absent.

## Sharing decisions

- Public property listing content is disclosed to browsing users. Determine whether the specific user-initiated sharing exception applies and ensure the upload/publication flow makes disclosure clear.
- Offers and messages are routed to assigned Advisors or Verifiers. Determine whether each recipient acts solely on behalf of the operator under appropriate terms; independent recipients may require a sharing declaration.
- Authorized administrators review KYC. Do not describe KYC as visible to every advisor or buyer.
- Expo Push Services / Firebase Cloud Messaging (`firebase-admin` on server, `expo-notifications` FCM token registration via `POST /push/devices` when `GOOGLE_SERVICES_JSON` is configured at build time), hosting/database, Twilio SMS, SMTP email, Google OAuth, and map/tile providers act as infrastructure/service providers. Disclose Device or other IDs (FCM push notification tokens) in Data Safety whenever push builds include `GOOGLE_SERVICES_JSON`.
- Map-related code references Google Maps/Places, OpenStreetMap, Indian Open Maps (`indianopenmaps.com`), and Survey of India attribution links. Verify final merged release manifest and Data Safety questionnaire match all active SDKs before submitting.
- Do not answer “No data shared” until these recipient relationships and exemptions are resolved for each data type.

## Source evidence

`server/src/models/{User,Property,Document,Inquiry,Deal,Engagement,SearchPreference,PushDevice}.model.ts`; `server/src/routes/{auth,user,kyc,document,push,accountDeletion}.routes.ts`; `server/src/services/{deviceAlerts,firebasePush}.ts`; `app/src/services/pushNotifications.ts`; `app/components/MalikseMarketplace.tsx`; `app/components/AccountAuthScreen.tsx`; `app/app/delete-account.tsx`; `app/src/services/mapAssets.ts`; `app/src/utils/{googlePlacesScript,regionBoundaryLayer}.ts`.

Official definitions: https://support.google.com/googleplay/android-developer/answer/10787469

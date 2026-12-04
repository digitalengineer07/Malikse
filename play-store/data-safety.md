# Data safety worksheet

Verified against `app/`, `website/`, and `server/` release code (4 December 2026). Complete the Google Play Console Data safety form to match the exact production AAB (`GOOGLE_SERVICES_JSON` and `GOOGLE_MAPS_ANDROID_API_KEY`). Do not mark collected items below as “No”.

## Top-level answers

| Question | Play Console Answer |
| --- | --- |
| Does the app collect user data? | **Yes.** Account credentials/OTP contact, KYC identity details/files, property listings/documents, in-app chats/reports, foreground location & coordinates, search/interaction activity, and Android FCM push tokens (when built with `GOOGLE_SERVICES_JSON`) leave the device over HTTPS. |
| Is all user data encrypted in transit? | **Yes** (`https://server.malikse.com` enforced by `app/src/services/authService.ts` and verified for release map/API tiles). |
| Can users request account deletion? | **Yes.** In-app at `Profile → Delete account` (`/delete-account`) and web at `https://malikse.com/delete-account`. Supports password AND one-time 6-digit OTP verification (`POST /account-deletion/challenge`) so passwordless / Google-signed accounts can delete cleanly. |
| Account creation methods | **Android mobile app:** Email/phone + password with OTP verification (`app/components/AccountAuthScreen.tsx`). *(Note: Google Sign-In `/auth/google` is enabled on `malikse.com` web; declare Google Sign-In in Play Console only if a Google login provider is enabled in the shipped Android APK/AAB.)* |
| Independent security review | **No** (mark "No" unless a MASA audit has been completed). |

## Data types and purposes

“Optional” means guests can browse public listings without providing that data, or users can decline that optional feature/permission. Required user-initiated submissions (such as KYC for posting/chatting) are marked clearly below.

| Play data category/type | Code evidence & collection | Purpose | Play Console flags (Collected / Shared / Optional) |
| --- | --- | --- | --- |
| Personal info: name | `User.name` and KYC full name | Account management; app functionality | **Collected: Yes** · Shared: Service providers/participants only · Required when registering |
| Personal info: email address | `User.email` (`POST /auth/register`, login, reset, deletion OTP) | Account management; OTP & security notices | **Collected: Yes** · Shared: No (SMTP provider only) · Optional if registering with phone only |
| Personal info: phone number | `User.mobile` | Account management; SMS OTP verification | **Collected: Yes** · Shared: No (Twilio SMS only) · Optional if registering with email only |
| Personal info: user IDs | `User._id`, `blockedUsers`, `termsAcceptedAt`, inquiry/deal/device links | Account management; app functionality; safety blocking | **Collected: Yes** · Shared: No · Required for signed-in features |
| Personal info: address | Residential address in `User.kycDetails` (`app/components/MalikseMarketplace.tsx`) and listing addresses | App functionality; internal identity check | **Collected: Yes** · Shared: No (restricted staff review only) · Optional (only when submitting KYC/listing) |
| Personal info: other info | Masked ID ref (last 4 digits), DOB, father/spouse name (`User.kycDetails`) | App functionality; internal KYC screening (does not confirm legal title) | **Collected: Yes** · Shared: No (restricted reviewer staff) · Required only if submitting KYC |
| Photos and videos: photos | Property photos (`uploadQueue.ts` via `expo-document-picker`) and KYC ID images (`POST /users/kyc`) | App functionality | **Collected: Yes** · Shared: Listing photos public when published; KYC images private · User-initiated |
| Photos and videos: videos | `Property.media.videos[]` stores video URL strings (`ListingEditorScreen.tsx` / `Property` model); no native mobile video file uploader in release bundle (`uploadQueue.ts`) | App functionality | **Collected: Conditional** (mark Yes if video links are submitted) · Shared: Public if listing published · Optional |
| Files and docs | Private KYC PDFs (`POST /users/kyc` in GridFS) and owner property deeds (`POST /documents` in GridFS) | App functionality; internal screening | **Collected: Yes** · Shared: Restricted staff access via signed download tickets; deleted on account deletion · User-initiated |
| Messages: other in-app messages | `Inquiry.message`, `messages[]`, and moderation/support tickets (`SupportTicket`) | App functionality; moderation & user safety | **Collected: Yes** · Shared: Counterparties, assigned staff, and Admins on report · Optional (user-initiated; supports Block & Report) |
| App activity: in-app search history | Signed-in searches persisted in `SearchPreference.searches` (`POST /recommendations/preferences`, max 30); live queries sent to `GET /properties/search` and Google Places/Nominatim | Personalization; app functionality | **Collected: Yes** · Shared: Place query sent to Google Places / Nominatim on autocomplete · Optional (account history deleted on deletion) |
| App activity: app interactions | `Engagement` `view`/`search`/`save` (`POST /recommendations/:id/activity`, SHA-256 actor hash, **30-day TTL**), `User.wishlist`, `blockedUsers`, `termsAcceptedAt` | Personalization; app functionality; aggregate trending analytics | **Collected: Yes** · Shared: No · Automatic on listing views/searches; wishlist/blocking user-initiated |
| App activity: other user-generated content | Listing titles/descriptions, moderation reports (`SupportTicket`), offer amounts/terms | App functionality; moderation | **Collected: Yes** · Shared: Published listing text public; reports/offers private to staff · User-initiated (Terms gate enforced) |
| Financial info: other financial info | Offer amounts and counter-offers (`Deal`) | App functionality | **Collected: Yes** · Shared: Counterparties & assigned staff only · Optional (user-initiated; no card/bank collection) |
| Location: precise location | Optional foreground GPS (`expo-location` via `currentMapLocation.ts` & `PropertyWorkspaceScreen.tsx`, never background) and owner-submitted `Property.location` `lat`/`lng` | App functionality | **Collected: Yes** · Shared: Published listing pin public; user GPS search pin transient · Optional (user can decline permission) |
| Location: approximate location | District/area/pincode search queries, listing area fields, and Google Places / Nominatim requests | App functionality; personalization | **Collected: Yes** · Shared: Search query transmitted to map/place APIs · User-initiated / transient |
| App info/performance: diagnostics/crash logs | Server HTTP request/error logs, rate-limiting metadata, and `PushReceipt` delivery status (**2-day TTL**) | App functionality; security & abuse prevention | **Collected: Yes** · Shared: Hosting provider only · Automatic |
| Device or other IDs | Android Firebase Cloud Messaging (FCM) push tokens (`PushDevice.token` via `expo-notifications` `getDevicePushTokenAsync()` + `POST /push/devices` when built with `GOOGLE_SERVICES_JSON`) | App functionality (optional push alerts) | **Collected: Yes (for FCM release builds)** · Shared: Firebase Cloud Messaging / Expo relay · Optional (requires sign-in + notification permission; removed on logout & deletion) |

No evidence was established for contacts, microphone/audio recordings, health data, payment-card/bank credentials, advertising IDs (`AD_ID`), SMS inbox access (`READ_SMS`), or installed-app inventory. Confirm merged release `AndroidManifest.xml` in the final AAB matches all permissions above before submitting.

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

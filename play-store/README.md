# MalikSe Google Play publication pack

Updated 1 December 2026 from the current `app/` (v3.1.4), `website/`, and `server/` source. Package: `com.devoxa.malikse`. Operator: **AgHomesIndia**.

| File | Purpose | Status |
| --- | --- | --- |
| privacy-policy.md | Public privacy policy record | Live implementation at `website/routes/privacy-policy.tsx` (`https://malikse.com/privacy-policy`) |
| account-deletion.md | Public deletion & in-app deletion details | Implemented in-app (`Profile → Delete account`) and web (`https://malikse.com/delete-account`) |
| data-safety.md | Evidence-based Play Console worksheet | Updated for v3.1.4 (FCM Android alerts, Twilio SMS/SMTP OTP, HTTPS transit, deletion implemented) |
| store-listing.md | Title, short/full descriptions, release notes | Updated with non-government disclaimer & official `.gov.in` sources |
| support-contact.md | Public support fields and templates | Configured with `support@malikse.com` and `https://malikse.com/support` |
| reviewer-access.md | App access instructions and fixture checklist | Provision dedicated review accounts privately in Play Console |
| screenshots/README.md | Screenshot sequence, captions and capture status | Preview captures must be replaced with final v3.1.4 Android release captures |

## Operator & published URLs

- **Legal entity / operator:** AgHomesIndia (`4th Floor, Om Ganga Complex, Saguna Danapur Station Road, Patna 801503, Bihar, India`)
- **Support & privacy email:** `support@malikse.com`
- **Website:** `https://malikse.com`
- **Privacy Policy URL:** `https://malikse.com/privacy-policy`
- **Terms & Conditions URL:** `https://malikse.com/terms-and-conditions`
- **Account Deletion URL:** `https://malikse.com/delete-account`

## Remaining pre-submission checks

1. Provision dedicated reviewer accounts (`User` with pre-approved KYC, `Advisor`, `Verifier`) privately in Play Console → App access so reviewers do not need OTP/phone verification or personal KYC docs.
2. Ensure Android release screenshots (`screenshots/README.md`) come from the final v3.1.4 Android build without exposing real customer data.
3. Verify Play Console Developer Profile & app category declarations accurately match a **private real-estate marketplace** (not affiliated with any government agency).

## Official references checked

- User data and privacy policy: https://support.google.com/googleplay/android-developer/answer/10144311
- Account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Data safety definitions: https://support.google.com/googleplay/android-developer/answer/10787469
- Listing assets: https://support.google.com/googleplay/android-developer/answer/9866151
- Reviewer access: https://support.google.com/googleplay/android-developer/answer/15748846

Recheck the final Android release and all versions still distributed on Play against the declarations before submitting.

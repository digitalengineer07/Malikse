# Account deletion implementation

Updated 4 December 2026. Backend routes, in-app screen, and web route are implemented.

Operator: **AgHomesIndia (MalikSe)**.

Public URL: https://malikse.com/delete-account

In-app paths:
- Signed-in users: `Profile → Delete account` (`/delete-account`) or `About MalikSe → Account & data deletion`
- Public web form (no app required): `https://malikse.com/delete-account`

Users authenticate with the active signed-in session and verify ownership either using their account password OR via a one-time 6-digit OTP verification challenge (`POST /account-deletion/challenge`) sent to their verified email or mobile number (enabling Google-only / passwordless accounts to delete cleanly, or via fresh `googleIdToken` reauthentication), and type `DELETE`. Staff accounts require administrative removal. Password recovery remains available through the forgot-password flow.

Account access is revoked immediately after the durable request (`POST /account-deletion`). A private status receipt permits status checks (`POST /account-deletion/status`). Accepted/token-paid deals defer cleanup until staff close the deal. Eligible profile, KYC GridFS files, owned listings, photos/documents, saved wishlists, search preferences, push device tokens (`PushDevice`), and open offers are removed; limited anonymized transaction records and a 90-day non-personal deletion receipt (MongoDB TTL with user/email/mobile stripped) remain. Live records and files are deleted upon completion; any infrastructure-level snapshots overwrite according to the hosting provider's rotation schedule rather than an application-enforced window (see [server/ACCOUNT_DELETION.md](../server/ACCOUNT_DELETION.md)).

Canonical user-facing copy: `website/routes/delete-account.tsx`, `app/app/delete-account.tsx`, and `website/routes/privacy-policy.tsx#deletion`. Operational contract: [server/ACCOUNT_DELETION.md](../server/ACCOUNT_DELETION.md).

Support contact: `support@malikse.com`. Verify the live hosted `https://malikse.com/delete-account` endpoint responds HTTP 200 before submitting in Play Console.

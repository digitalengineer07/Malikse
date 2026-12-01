# Account deletion implementation

Updated 1 December 2026. Backend routes, in-app screen, and web route are implemented.

Operator: **AgHomesIndia (MalikSe)**.

Public URL: https://malikse.com/delete-account

In-app paths:
- Signed-in users: `Profile → Delete account` (`/delete-account`) or `About MalikSe → Account & data deletion`
- Public web form (no app required): `https://malikse.com/delete-account`

Users reauthenticate using their registered mobile/email and password and type `DELETE`. Staff accounts require administrative removal. Password recovery remains available through the forgot-password flow.

Account access is revoked immediately after the durable request (`POST /account-deletion`). A private status receipt permits status checks (`POST /account-deletion/status`). Accepted/token-paid deals defer cleanup until staff close the deal. Eligible profile, KYC GridFS files, owned listings, photos/documents, saved wishlists, search preferences, push device tokens, and open offers are removed; limited anonymized transaction records and a 90-day non-personal deletion receipt remain, and encrypted backups expire on a rolling 30–90 day cycle.

Canonical user-facing copy: `website/routes/delete-account.tsx`, `app/app/delete-account.tsx`, and `website/routes/privacy-policy.tsx#deletion`. Operational contract: [server/ACCOUNT_DELETION.md](../server/ACCOUNT_DELETION.md).

Support contact: `support@malikse.com`. Verify the live hosted `https://malikse.com/delete-account` endpoint responds HTTP 200 before submitting in Play Console.

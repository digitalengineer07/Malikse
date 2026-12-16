# MalikSe · India and Google Play release review

16 December 2026 · Android 3.2.0 candidate · com.devoxa.malikse

**Recommendation — hold resubmission pending the checks below.** Google identified the English store description. The other findings are independent release risks from this review. They do not imply that Google cited additional violations.

## 1. Resolve the rejection

The public India [English listing](https://play.google.com/store/apps/details?id=com.devoxa.malikse&hl=en_US&gl=IN) still advertised government MVR comparisons when retrieved. The English and [Hindi](https://play.google.com/store/apps/details?id=com.devoxa.malikse&hl=hi&gl=IN) descriptions returned the company website and no official government URLs. Published pages can differ from a pending draft. Check the actual en-US field, active translations, country-specific listings, experiments, short descriptions and screenshots in Play Console.

Use the revised [English](full-description-en-US.txt) and [Hindi](full-description-hi-IN.txt) descriptions after verifying the operator's legal identity. Both lead with private status, identify the sources and explain staff review. The app's [disclosure card](../app/components/GovernmentDisclaimerCard.tsx) keeps source links visible with the longer explanation collapsed. The [calculator](../app/app/insights.tsx) uses the asking rate the user enters. Preserve the map caveat and avoid claims of certified title, guaranteed document review or government price comparisons.

Google requires unaffiliated publishers communicating government information to identify sources visibly in the listing and make their independence clear. Complete the Government apps declaration truthfully. Check all promotional surfaces under [Google's government information requirements](https://support.google.com/googleplay/android-developer/answer/9514050?hl=en) and [Misleading Claims policy](https://support.google.com/googleplay/android-developer/answer/9888077?hl=en).

| Subject | Appropriate reference and scope |
| --- | --- |
| Land records, Jamabandi, mutation and LPC | [Bihar Revenue and Land Reforms](https://land.bihar.gov.in/landbihar/Default.aspx) |
| Registration, certified copies and encumbrance certificates | [Bihar eNibandhan](https://enibandhan.bihar.gov.in/). Avoid representing this link as a verified MVR price feed. |
| Registered projects and agents | [Bihar RERA](https://rera.bihar.gov.in/). A portal link does not verify a particular listing. |
| General administrative maps | [Survey of India](https://surveyofindia.gov.in/). The [map layer](../app/src/utils/regionBoundaryLayer.ts#L89) uses Indian Open Maps. Preserve this attribution and distinguish owner pins from legal parcel boundaries. |

**Remaining source check.** The [corridor cards](../app/app/insights.tsx#L41) still mention Bihta airport, Patna Metro alignment and the ring road. The four links above do not establish route, proximity or completion status. Replace unsupported infrastructure assertions with neutral location prompts or verify each specific assertion with the responsible agency and link the source. This is a precaution beyond the cited MVR issue.

## 2. Release risks beyond the rejection

### High · Aadhaar and identity documents

- The [Android form](../app/components/MalikseMarketplace.tsx#L2279) and [website](../website/routes/kyc.tsx#L76) default to Aadhaar. The [mobile service](../app/src/services/kycService.ts#L145) asks for 12 digits and [transmits the number](../app/src/services/kycService.ts#L361). The [server](../server/src/services/kycWorkflow.ts#L126) checks the format and masks the structured value after receipt. The [upload handler](../server/src/routes/kyc.routes.ts#L211) stores files outside demo mode. Resizing an image leaves printed numbers readable. I found no automatic Aadhaar redaction or UIDAI digital signature verification in this path. A manual procedure outside the repository was not verified.
- [Aadhaar Act §8A](https://uidai.gov.in/en/aadhaar-act) restricts collection, use and storage of Aadhaar numbers by offline verification seeking entities and addresses consent and notice. [UIDAI regulations 16B and 16C](https://uidai.gov.in/images/The_Aadhaar_Authentication_and_Offline_Verifications_Regulations_2021-_Clean_copy-30122025.pdf#page=17) address verification of UIDAI's digital signature when accepting Aadhaar offline as proof. A declaration that the documents belong to the uploader does not establish that process.
- **Recommended action.** Pause Aadhaar intake in both clients and the API pending a qualified review of the actual process. Keep appropriate alternative IDs available. Cover older clients and uploads under other categories. Restrict access to existing files and review retention obligations before any deletion. Confirm any required UIDAI arrangements before re-enabling. Do not send real ID documents to Play reviewers.
- Update the [privacy notice](../website/routes/privacy-policy.tsx#L208) and [Data safety worksheet](data-safety.md) to distinguish the full number transmitted, masked reference stored and potentially unmasked files. Compare with the [public Data safety page](https://play.google.com/store/apps/datasafety?id=com.devoxa.malikse&hl=en_US&gl=IN). It already lists personal information, files, photos, messages and location. Check the actual SDKs, recipients, purposes and exemptions before accepting the declaration of no third-party sharing. See [Google User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) and [Data safety definitions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).

### Commission disclosure updated locally · Admin reporting remains open

The operator confirmed a seller-only commission of 1.18%. The original website advertised deals without commission. The revised English and Hindi store descriptions, FAQ, terms, listing review, [offer form](../app/components/MalikseMarketplace.tsx#L3343) and deal view now identify the seller as the payer. The estimate uses the displayed price. Check the live short description, screenshots and any custom listings before submission.

The [deal workflow](../server/src/services/dealWorkflow.ts#L93) computes 1.18%. The [admin report](../server/src/routes/admin.routes.ts#L266) still doubles completed-deal commission. Backend code was left unchanged. Do not use that doubled figure to infer customer charges. Confirm invoicing and tax treatment against the actual agreements. See [Consumer Protection Act 2019 §2(28)](https://consumeraffairs.gov.in/public/upload/files/CP%20Act%202019_1732700731.pdf#page=5) and [Google Misleading Claims](https://support.google.com/googleplay/android-developer/answer/9888077?hl=en).

### High if applicable · Bihar real estate registration

Assigned staff facilitate offers and visits, and the code computes transaction-based compensation. Verify what AgHomesIndia and individual advisors actually do and who receives remuneration. The [Real Estate (Regulation and Development) Act 2016](https://rera.bihar.gov.in/resources/staticpage/Real_Estate_Act.pdf) addresses agent status, covered projects, agent registration and promoter advertising in §§2(zm), 3, 9–10 and 11(2). [Bihar RERA's compliance guidance](https://rera.bihar.gov.in/RERAAwarenessAlert.aspx) explains the registration and advertising checks.

I found no dedicated RERA number or exemption field in the [property model](../server/src/models/Property.model.ts). Separate individual resales from promoter/project inventory. For covered project ads, verify the project and show its registration number and Authority website prominently. Record the reason for any exemption. Check applicable operator and agent registrations with Bihar counsel before facilitating covered transactions. The code cannot establish whether a registration exists.

### High · Deletion scope

The app has a Profile deletion entry and the [web deletion route](https://malikse.com/delete-account) responded over HTTPS. The [worker](../server/src/services/accountDeletion.ts#L78) handles KYC, listings, inquiries, devices and other records, and defers certain open deals. I found no corresponding cleanup in the worker for [site visits](../server/src/models/SiteVisit.model.ts#L57) or [support tickets](../server/src/models/SupportTicket.model.ts#L6). Those models may retain account references, GPS check-ins, notes and message text.

Test with synthetic accounts and a completed visit, support ticket and chat. After deletion, verify remaining personal fields and files, including recipients' copies where applicable. Delete or anonymize unnecessary data. Document legal or security exceptions, access limits and retention periods for anything retained. Check the external request link in Play Console from a signed-out browser. See [Google account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).

## 3. Operational and legal checks

| Area | Evidence and required follow-up |
| --- | --- |
| Publisher and operator | Google Play identifies Devoxa Technologies. The [privacy page](../website/routes/privacy-policy.tsx#L167) names AgHomesIndia. Confirm the legal relationship, authorization, data responsibilities and contact details. Different names alone do not establish a violation. |
| Grievances | [Support](../website/routes/support.tsx#L699) lists the operator, email and address. I did not find a named grievance officer there. Review applicability of [IT Rules, rule 3(2)](https://www.meity.gov.in/static/uploads/2026/03/0b576f2071694b52e4cd6bb1b6dfab1e.pdf#page=11) and [Consumer Protection (E-Commerce) Rules, rule 4](https://consumeraffairs.gov.in/public/upload/files/E%20commerce%20rules_1732703966.pdf#page=8). If applicable, publish the responsible person's details and complaint process. The support promise of 24–48 business hours would not assure a 24-hour acknowledgment under the intermediary rules. Check special complaint deadlines separately. |
| Public listings and chat | [Listing reports](../app/components/MalikseMarketplace.tsx#L3111), [chat blocking and reporting](../app/src/features/chat/ChatConversationScreen.tsx#L730) and registration terms exist. Test whether users can report and block a public listing's author even without starting a chat, and verify moderator response. Chat peer blocking alone may reach only an assigned advisor. See [Google UGC policy](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en). |
| Privacy readiness | Map purposes, consent, retention, processors, user rights and incident handling. [MeitY's commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf#page=2) phases in the DPDP Act. Many core provisions start 18 months after publication. Check current commencement and applicable rules before launch. |
| Reviewer access | The [local instructions](reviewer-access.md) contain placeholders. Verify private App access settings with reusable test credentials and synthetic data that allow review of KYC-gated features without receiving an OTP from a real user. See [Google reviewer access requirements](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en). |

## 4. Evidence needed to close the review

1. Compare each saved Play description and all screenshots with the release candidate, including the specific English listing Google cited.
2. Obtain the operator's approved fee terms, registration evidence or applicability assessment, KYC process and retention schedule.
3. Test a signed Android release using synthetic data. Cover guest source navigation, identity alternatives, fee presentation, abuse reporting, deletion and handling of retained records. Test the public website after deployment.
4. Verify App content, Data safety, privacy and deletion URLs and reviewer access in Play Console. Submit the corrected metadata with the tested release.

**Scope.** This was a source and public-page review. The public website returned a JavaScript shell for the privacy and deletion URLs. HTTP success does not prove the forms work. No private Console settings, signed AAB, production personal data, contracts, licenses or reviewer accounts were inspected. No live changes were made. This is an engineering assessment for review with Indian counsel, not a legal opinion or approval guarantee.

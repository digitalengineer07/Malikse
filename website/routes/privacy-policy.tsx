import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PrivacyLayout, { placeholderContact, privacyContact } from "../components/PrivacyLayout";

const TOC_ITEMS = [
  { id: "overview", num: "01", label: "App overview & scope", tag: "IDENTITY" },
  { id: "information", num: "02", label: "Information we collect", tag: "DATA COLLECTED" },
  { id: "permissions", num: "03", label: "Device permissions (iOS & Android)", tag: "PERMISSIONS" },
  { id: "use", num: "04", label: "How we use information", tag: "PURPOSE" },
  { id: "sharing", num: "05", label: "Sharing & third-party services", tag: "DISCLOSURES" },
  { id: "storage", num: "06", label: "Storage, retention & security", tag: "SECURITY" },
  { id: "choices", num: "07", label: "Your rights & choices", tag: "USER RIGHTS" },
  { id: "deletion", num: "08", label: "Account & data deletion", tag: "DELETION" },
  { id: "children", num: "09", label: "Children's privacy", tag: "MINOR PRIVACY" },
  { id: "contact", num: "10", label: "Contact & policy updates", tag: "SUPPORT" },
];

export default function PrivacyPolicy() {
  const [activeId, setActiveId] = useState<string>("overview");
  const [tocOpen, setTocOpen] = useState(false);

  useEffect(() => {
    const elements = TOC_ITEMS.map((t) => document.getElementById(t.id)).filter(Boolean) as HTMLElement[];
    if (!elements.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible?.target?.id) setActiveId(visible.target.id);
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0.05 }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <PrivacyLayout
      title="Your information. Your choices."
      eyebrow="MALIKSE · PRIVACY POLICY"
      lead="This Privacy Policy explains how MalikSe (mobile apps for Android & iOS and our website) collects, uses, protects, and deletes personal data for verified direct property transactions."
      meta="Effective & Updated: 4 December 2026 · Operator: AgHomesIndia (MalikSe)"
    >
      {placeholderContact && (
        <aside className="privacy-notice">
          Notice: Set VITE_PRIVACY_CONTACT_EMAIL to override the contact address.
        </aside>
      )}

      {/* Store Reviewer & User At-a-Glance Summary Card */}
      <section className="policy-summary-card" aria-label="App Privacy and Data Safety Summary">
        <div className="policy-summary-top">
          <h2>Data Practices Overview</h2>
        </div>

        <div className="policy-highlights-grid">
          <div className="policy-highlight-box">
            <span>Purpose</span>
            <strong>Verified Real Estate</strong>
            <p>Direct owner-to-buyer property discovery, revenue record verification, and advisor-guided chat.</p>
          </div>
          <div className="policy-highlight-box">
            <span>Advertising</span>
            <strong>No Ad Tracking</strong>
            <p>Zero third-party ad networks, zero cross-app tracking, and no sale of personal data.</p>
          </div>
          <div className="policy-highlight-box">
            <span>Security</span>
            <strong>Encrypted in Transit</strong>
            <p>HTTPS/TLS encryption, hashed passwords, role-based access, and secure mobile token storage.</p>
          </div>
          <div className="policy-highlight-box">
            <span>Control</span>
            <strong>In-App &amp; Web Deletion</strong>
            <p>Self-service account &amp; data deletion inside the app and on our dedicated web form.</p>
          </div>
        </div>

        <div className="policy-table-wrap">
          <table className="policy-table">
            <thead>
              <tr>
                <th>Data Category</th>
                <th>Examples Collected</th>
                <th>Core App Purpose</th>
                <th>Sold or Used for Ads?</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="Data Category"><strong>Contact &amp; Account Info</strong></td>
                <td data-label="Examples Collected">Full name, 10-digit mobile number, email address (per sign-up method), password hash, account role</td>
                <td data-label="Core App Purpose">OTP registration, password login, recovery, and advisor/verifier workflow access</td>
                <td data-label="Sold or Used for Ads?">No</td>
              </tr>
              <tr>
                <td data-label="Data Category"><strong>Voluntary KYC &amp; Ownership Docs</strong></td>
                <td data-label="Examples Collected">KYC form details &amp; masked ID reference, uploaded government ID PDF/image files, Jamabandi / deed files</td>
                <td data-label="Core App Purpose">Optional KYC identity check &amp; internal listing document screening to help reduce platform fraud (not a legal title guarantee)</td>
                <td data-label="Sold or Used for Ads?">No</td>
              </tr>
              <tr>
                <td data-label="Data Category"><strong>Location &amp; Property Coordinates</strong></td>
                <td data-label="Examples Collected">Approximate/precise device location (optional), map parcel coordinates</td>
                <td data-label="Core App Purpose">Centering property map search &amp; pinning verified listing boundaries</td>
                <td data-label="Sold or Used for Ads?">No</td>
              </tr>
              <tr>
                <td data-label="Data Category"><strong>User-Generated Content</strong></td>
                <td data-label="Examples Collected">Property listings, photos/videos, offers, deal updates, advisor/buyer messages, support requests</td>
                <td data-label="Core App Purpose">Publishing verified listings, negotiation, deal tracking &amp; user support</td>
                <td data-label="Sold or Used for Ads?">No</td>
              </tr>
              <tr>
                <td data-label="Data Category"><strong>Diagnostics &amp; App Activity</strong></td>
                <td data-label="Examples Collected">Saved properties/parcel notes, search filters, Android push token, basic IP/request logs</td>
                <td data-label="Core App Purpose">Wishlist &amp; preferences sync, Android alert delivery, rate-limiting &amp; security</td>
                <td data-label="Sold or Used for Ads?">No</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="privacy-grid">
        <aside className="privacy-toc" aria-label="On this page">
          <strong className="privacy-toc-desktop-title">On this page</strong>
          <button
            type="button"
            className="privacy-toc-toggle"
            aria-expanded={tocOpen}
            onClick={() => setTocOpen((prev) => !prev)}
          >
            <span>Jump to section · 01–10</span>
            <span className="privacy-toc-toggle-arrow" aria-hidden="true">{tocOpen ? "▲" : "▼"}</span>
          </button>

          <div className={`privacy-toc-links ${tocOpen ? "is-open" : ""}`}>
            {TOC_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`toc-link ${activeId === item.id ? "is-active" : ""}`}
                onClick={() => {
                  setActiveId(item.id);
                  setTocOpen(false);
                }}
              >
                <span className="toc-num">{item.num}</span>
                <span>{item.label}</span>
              </a>
            ))}

            <div className="policy-toc-actions">
              <Link to="/delete-account" className="policy-toc-btn">
                Delete Account &amp; Data →
              </Link>
            </div>
          </div>
        </aside>

        <article className="privacy-article">
          <section id="overview">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">01</span>
                <h2>App overview &amp; scope</h2>
              </div>
              <span className="policy-sec-tag">IDENTITY</span>
            </div>
            <p>
              <strong>MalikSe</strong> (available on Android, iOS, and the web) is operated by{" "}
              <strong>AgHomesIndia</strong>. MalikSe is a verified owner-to-buyer real estate marketplace serving buyers,
              property owners, field verifiers, and advisors across Bihar, India.
            </p>
            <p>
              This Privacy Policy applies across the MalikSe Android application, iOS application, and website,
              and explains exactly what data is processed when you browse listings, verify your identity, post properties,
              communicate with assigned staff, or delete your account.
            </p>
            <p>
              <strong>Non-Government Affiliation Disclaimer:</strong> MalikSe (operated by AgHomesIndia) is a private
              real estate platform and <strong>does not represent a government entity</strong>. It is not affiliated
              with, endorsed by, or authorized by the Government of Bihar, Government of India, or any government
              department. Official land and registration records should always be verified directly at{" "}
              <a href="https://land.bihar.gov.in/landbihar/Default.aspx" target="_blank" rel="noopener noreferrer">
                land.bihar.gov.in (Bihar land-record services)
              </a>{" "}
              and{" "}
              <a href="https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx" target="_blank" rel="noopener noreferrer">
                bhumijankari.bihar.gov.in (Bihar registration records &amp; MVR)
              </a>
              .
            </p>
          </section>

          <section id="information">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">02</span>
                <h2>Information we collect</h2>
              </div>
              <span className="policy-sec-tag">DATA COLLECTED</span>
            </div>
            <p>
              <strong>Account &amp; profile details:</strong> your full name, 10-digit mobile number and/or email
              address (depending on sign-up method and verified contact updates), hashed password, account role
              (user — shared by buyers and property owners — plus staff roles: advisor, verifier, and admin),
              email/mobile verification status, user block-list references, Terms acceptance timestamps, and profile contact details visible to assigned advisors, verifiers,
              and administrators when coordinating enquiries. Sign-up, login, password recovery, and verified email
              changes use your mobile number or email address with password and temporary one-time passcodes (OTP) sent
              via SMS or email; Google Sign-In / OAuth is supported on the website, and accounts created with Google can confirm deletion via a one-time code sent to their verified email without needing a password.
            </p>
            <p>
              <strong>Voluntary KYC &amp; identity verification documents:</strong> if you choose to verify your identity
              to list properties or unlock verified features, we collect your KYC form details (legal full name,
              selected ID type — Aadhaar, PAN, Voter ID, Passport, or Driving License — a masked ID reference retaining
              only the last four characters alongside the masked display format, date of birth, father&apos;s or
              spouse&apos;s name, residential address, district, pincode, and self-declaration confirmation) together with
              the 1–3 identity document files (PDF, JPG, or PNG; no selfie or camera capture) you select and upload,
              plus staff review outcomes, checklists, notes, and timestamps. Sensitive KYC files are stored in
              access-restricted storage and are never displayed publicly.
            </p>
            <p>
              <strong>Property listings &amp; supporting records:</strong> property type, listing titles, descriptions,
              asking prices, negotiability, total and sellable area measurements, boundary and road-width details,
              loan/dispute/possession disclosures, state/district/pincode/block/mouza/police-station location details,
              map pin and GPS parcel polygon coordinates, uploaded photographs (and videos when attached), requested or
              assigned advisor details, and supporting revenue/title records (such as Jamabandi, Khatiyan, LPC, sale
              deed, or tax receipt documents) submitted for staff review.
            </p>
            <p>
              <strong>Messages, offers, deal tracking &amp; support requests:</strong> enquiries, price offers,
              counter-offers, deal stage milestones (including deal-closed and sold status updates), advisor and
              verifier assignment IDs, chat messages exchanged inside property threads (including automated
              deal-closure notices), and support or verifier-help requests/reports (category, subject, messages, and
              referenced property or enquiry IDs).
            </p>
            <p>
              <strong>Activity &amp; technical storage:</strong> saved wishlist items, recent search filters, property
              view/interaction history for discovery ranking, local app preferences (language choice, saved parcel
              notes/drafts, and navigation resume state), Android push notification tokens (FCM device tokens when
              alerts are enabled on Android), and standard network diagnostics (such as IP address and request metadata
              for rate-limiting, security, and abuse defense). On mobile devices, authentication tokens are stored in
              encrypted native device storage (<code>expo-secure-store</code>), while non-sensitive app preferences,
              cached map assets, recent filters, and local parcel drafts use <code>AsyncStorage</code>. On the web,
              refresh sessions use secure <code>HttpOnly</code> cookies alongside browser session storage.
            </p>
          </section>

          <section id="permissions">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">03</span>
                <h2>Device permissions (iOS &amp; Android)</h2>
              </div>
              <span className="policy-sec-tag">PERMISSIONS</span>
            </div>
            <p>
              MalikSe requests system permissions only when needed for an active user feature, and you can revoke any
              permission at any time from your iOS or Android system settings:
            </p>
            <div className="policy-perm-grid">
              <div className="policy-perm-card">
                <span>Optional · When In Use</span>
                <strong>Location Services</strong>
                <p>
                  Centers map searches on nearby verified properties and helps owners drop accurate land pins. Never
                  tracked in the background.
                </p>
              </div>
              <div className="policy-perm-card">
                <span>Optional · On Action</span>
                <strong>Photos &amp; Documents</strong>
                <p>
                  Used solely when you pick property photos, ownership deeds, or voluntary KYC documents to upload. No
                  background scanning.
                </p>
              </div>
              <div className="policy-perm-card">
                <span>Optional · Alerts</span>
                <strong>Push Notifications</strong>
                <p>
                  Sends real-time updates for property approvals, client inquiries, advisor assignments, and deal
                  messages.
                </p>
              </div>
            </div>
          </section>

          <section id="use">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">04</span>
                <h2>How we use information</h2>
              </div>
              <span className="policy-sec-tag">PURPOSE</span>
            </div>
            <p>We process your personal information strictly for legitimate service operations:</p>
            <ul>
              <li>Authenticating accounts, issuing OTPs, and preventing unauthorized access or spam accounts.</li>
              <li>Performing internal review (optional KYC identity checks and screening of owner-submitted land/property records) before listings go live — noting that a Verified badge does not guarantee legal title.</li>
              <li>Connecting property owners, buyers, and their assigned MalikSe advisor for guided, zero-brokerage deals.</li>
              <li>Operating interactive property maps, district/budget filters, saved wishlists, and personal recommendations.</li>
              <li>Sending essential transactional alerts (verification status, enquiry notifications, offer updates).</li>
              <li>Maintaining audit trails required for active property negotiations, security monitoring, and dispute resolution.</li>
            </ul>
            <p>
              <strong>No sale of data &amp; no third-party ad tracking:</strong> MalikSe never sells, rents, or trades
              personal data, and never uses your data for cross-app behavioral advertising.
            </p>
          </section>

          <section id="sharing">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">05</span>
                <h2>Sharing &amp; third-party services</h2>
              </div>
              <span className="policy-sec-tag">DISCLOSURES</span>
            </div>
            <p>
              <strong>Public vs. private visibility:</strong> Verified and published property details (photos, price,
              property specs, general district/map pin) are visible to marketplace visitors. Your personal contact
              details, private KYC files, draft listings, and supporting title PDFs are strictly gated by server-side
              authentication and role-based access control.
            </p>
            <p>
              <strong>Assigned staff &amp; transaction participants:</strong> Authorized MalikSe administrators,
              verifiers, and the advisor assigned to a property can review submitted documents and coordinate deal
              messages. Direct offers and chats are visible only to participating parties and assigned staff.
            </p>
            <p>
              <strong>Service &amp; infrastructure processors:</strong> We rely on trusted providers solely to run core
              functionality: cloud hosting &amp; encrypted database/document storage (including GridFS storage for
              private KYC and deed files), SMS/OTP delivery (Twilio / Twilio Verify when enabled), transactional SMTP
              email delivery, Google Sign-In / OAuth (when chosen for Sign-In on the website), push notification relays (Firebase Cloud Messaging and Expo Push Services for Android
              device alerts when enabled), interactive map &amp; place services (Google Maps / Google Places,
              OpenStreetMap Nominatim search &amp; Leaflet map assets, and Indian Open Maps vector boundary tiles),
              India Post pincode lookup (web pincode autofill), and font assets (Google Fonts on web). Requests to
              map, place, or font providers transmit technical request metadata such as your IP address and requested
              map viewport or search query solely to deliver the requested feature.
            </p>
            <p>
              <strong>Legal compliance:</strong> Information may be disclosed if required by applicable Indian law,
              court order, or law enforcement request, or to investigate fraud and enforce our terms.
            </p>
          </section>

          <section id="storage">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">06</span>
                <h2>Storage, retention &amp; security</h2>
              </div>
              <span className="policy-sec-tag">SECURITY</span>
            </div>
            <p>
              We protect data using HTTPS/TLS encryption in transit, salted bcrypt/cryptographic password hashing,
              short-lived access tokens, <code>HttpOnly</code> refresh cookies on web, hardware-backed secure storage on
              mobile, and strict server-side role checks on all private media/document routes. While no internet service
              can guarantee 100% immunity from every risk, we continuously audit access controls and upload limits.
            </p>
            <p>
              <strong>Data retention schedule (verified application &amp; database rules):</strong>
            </p>
            <ul>
              <li>
                <strong>Active accounts, KYC files, listings &amp; messages:</strong> retained in access-restricted
                storage while your account remains active or until you update, delete, or submit an Account Deletion
                request. Up to your latest <strong>30</strong> signed-in search preference entries are stored per account
                until overwritten or deleted with your account.
              </li>
              <li>
                <strong>Discovery engagement logs:</strong> automated discovery/interaction records (hashed actor
                views, searches, and saves) automatically expire via database TTL after <strong>30 days</strong>.
              </li>
              <li>
                <strong>Push notification delivery receipts:</strong> temporary delivery tracking logs automatically
                expire via database TTL after <strong>2 days</strong> (48 hours).
              </li>
              <li>
                <strong>OTP, contact-change &amp; deletion challenges:</strong> one-time verification codes expire
                within <strong>minutes</strong> of issuance (2 minutes for deletion challenge codes; short-lived
                challenge records clean up automatically).
              </li>
              <li>
                <strong>Deletion audit receipts:</strong> completed deletion records strip user ID, email, and mobile
                details immediately upon completion and retain a non-personal status receipt for <strong>90 days</strong>
                via database TTL solely for status checks.
              </li>
              <li>
                <strong>Infrastructure &amp; database snapshots:</strong> Account Deletion permanently removes active
                records and GridFS files from the live database. If automated hosting or database snapshots are enabled
                by our infrastructure provider, deleted data cannot be edited inside historical snapshots and drops off
                under the provider&apos;s snapshot rotation schedule rather than a fixed self-managed day count.
              </li>
            </ul>
          </section>

          <section id="choices">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">07</span>
                <h2>Your rights &amp; choices</h2>
              </div>
              <span className="policy-sec-tag">USER RIGHTS</span>
            </div>
            <p>
              Under applicable data-protection principles (including India&apos;s Digital Personal Data Protection Act,
              2023), you have the right to:
            </p>
            <ul>
              <li>Browse public verified property listings without creating an account.</li>
              <li>Review and update your profile details and saved properties inside your account settings.</li>
              <li>Enable or revoke device location, media access, or push notification permissions anytime.</li>
              <li>Sign out on any device or permanently delete your account and associated personal data.</li>
              <li>Raise privacy questions, correction requests, or grievances with our support team.</li>
            </ul>
          </section>

          <section id="deletion">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">08</span>
                <h2>Account &amp; data deletion</h2>
              </div>
              <span className="policy-sec-tag">SELF-SERVICE DELETION</span>
            </div>
            <p>
              You can permanently delete your MalikSe account and associated data directly from{" "}
              <strong>Profile → Delete account</strong> inside the mobile app, or anytime from our web{" "}
              <Link to="/delete-account">Account Deletion Portal</Link> (no app install required). Verify ownership
              with your account password or a one-time 6-digit verification code sent to your verified email or mobile
              (including for Google-signed accounts that do not have a password).
            </p>

            <div className="policy-del-grid">
              <div className="policy-del-box is-clean">
                <strong>Permanently Deleted</strong>
                <ul>
                  <li>Account profile, mobile/email &amp; password/Google credentials</li>
                  <li>Submitted KYC identity documents &amp; review history</li>
                  <li>Owned property listings, photos &amp; PDF files</li>
                  <li>Saved wishlists, preferences, FCM push tokens &amp; chats</li>
                  <li>Open, unaccepted buyer/seller offers</li>
                </ul>
              </div>
              <div className="policy-del-box is-retained">
                <strong>Narrow Statutory / Deal Exceptions</strong>
                <ul>
                  <li>Active accepted or token-paid deals wait for staff closure while account login stays disabled</li>
                  <li>Counterparty deal amounts/dates remain with your identity stripped &amp; anonymized</li>
                  <li>90-day anonymized status receipt with user ID, email &amp; mobile stripped</li>
                  <li>Provider-managed hosting/database snapshots overwrite per provider rotation schedule</li>
                </ul>
              </div>
            </div>

            <Link to="/delete-account" className="policy-del-cta">
              Open Account Deletion Form →
            </Link>
          </section>

          <section id="children">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">09</span>
                <h2>Children&apos;s privacy</h2>
              </div>
              <span className="policy-sec-tag">MINOR PRIVACY</span>
            </div>
            <p>
              MalikSe provides general real-estate discovery features with no mature or adult-restricted content and is
              not directed specifically toward children under 13 years of age. Account registration, KYC identity
              verification, property posting, and binding transactions carry legal capacity requirements under Indian
              law and should be completed only by eligible individuals or with the supervision and consent of a parent
              or legal guardian. We do not knowingly collect KYC files or personal transaction records from children
              without verifiable parental or guardian consent. If you believe a minor has submitted personal data
              without appropriate consent, please email{" "}
              <a href={`mailto:${privacyContact}`}>{privacyContact}</a> so we can promptly review and remove the
              information.
            </p>
          </section>

          <section id="contact" className="policy-contact-banner">
            <div className="policy-sec-head">
              <div className="policy-sec-title-wrap">
                <span className="policy-sec-num">10</span>
                <h2>Contact &amp; policy updates</h2>
              </div>
              <span className="policy-sec-tag">PRIVACY SUPPORT</span>
            </div>
            <p>
              <strong>Data Controller / Operator:</strong> MalikSe powered by AgHomesIndia
            </p>
            <p>
              For privacy questions, data-access requests, grievance redressal, or app store verification inquiries,
              contact our dedicated privacy team at <strong>{privacyContact}</strong>. We target initial acknowledgement
              within 48 hours. Never send passwords, verification OTPs, or KYC files over unencrypted email.
            </p>
            <p>
              We update this page whenever platform practices change and display the latest effective date above.
            </p>
            <a href={`mailto:${privacyContact}`} className="policy-contact-cta">
              Contact Privacy Team ({privacyContact}) →
            </a>
          </section>
        </article>
      </div>
    </PrivacyLayout>
  );
}

import AppHeader from "./AppHeader";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import WebFooter from "./WebFooter";
import { authService } from "../src/services/authService";
import { userService } from "../src/services/userService";
import type { UserProfile } from "../src/types/auth.types";
import type { Property } from "../src/types/property.types";
import "./AdminProfile.css";

const paths = {
  heart: "M12 21 3.5 12.4C-2 6.6 6 0 12 6c6-6 14 1 8.5 6.4Z",
  chat: "M21 5v12a2 2 0 0 1-2 2H8l-5 3V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2ZM8 9h8M8 13h5",
  camera: "M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  shield: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6",
  grid: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2q0-5 8-5t8 5v2",
  users:
    "M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-2q0-5 7-5t7 5v2M17 4q6 3 0 7M18 15q4 1 4 6",
  home: "M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9",
  building: "M2 21h20M4 21V3h11v18M15 9h5v12M8 7h3M8 11h3M8 15h3",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 15v2",
  arrow: "m9 6 6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  exit: "M10 3H4v18h6M9 12h12m-5-5 5 5-5 5",
  edit: "m4 16 13-13 4 4L8 20l-5 1Zm10-10 4 4",
  mail: "M2 5h20v14H2Zm0 0 10 8L22 5",
  phone: "M4 3h5l1 5-3 2q2 5 7 7l2-3 5 1v5Q6 23 3 5Z",
  chart: "M3 3v18h18M7 16l5-6 3 3 6-8",
};

function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function PasswordField({ name, label, current = false }: { name: string; label: string; current?: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = "admin-" + name;
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="field">
        <Icon name="lock" />
        <input id={id} name={name} type={visible ? "text" : "password"}
          autoComplete={current ? "current-password" : "new-password"}
          required minLength={current ? undefined : 6} />
        <button type="button" className="password-eye"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
            <circle cx="12" cy="12" r="2.5" />
            {visible && <path d="m3 3 18 18" />}
          </svg>
        </button>
      </div>
    </div>
  );
}

const titles = {
  personal: "Personal information",
  security: "Security & password",
  listings: "My posted properties",
  verification: "Identity verification",
  tools: "Admin tools",
};

type Panel = keyof typeof titles;
type Props = {
  user: UserProfile;
  listings: (Property & { status?: string })[] | null;
  listingError: string;
  retry: () => void;
  saved: number | undefined;
  chats: number | undefined;
};

export default function AdminProfile({
  user,
  listings,
  listingError,
  retry,
  saved,
  chats,
}: Props) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState("");
  const [section, setSection] = useState("overview");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const hasPassword =
    user.isGoogleUser || ("googleId" in user && Boolean(user.googleId))
      ? !!user.hasPassword
      : user.hasPassword !== false;
  const status = user.isVerifiedIdentity ? "Approved" : "Pending";
  const mobile = user.mobile ? "+91 " + user.mobile : "No mobile";
  const avatar = photo ? (
    <img src={photo} alt="" />
  ) : (
    user.name?.[0]?.toUpperCase() || "M"
  );

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );

  function open(next: Panel) {
    setError("");
    setSuccess("");
    setPanel(next);
    dialog.current?.showModal();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "");
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      if (panel === "personal") {
        const name = value("name").trim();
        if (!name) throw new Error("Enter your name.");
        await userService.updateProfile({ name, email: value("email").trim() });
        await authService.getMe();
        setSuccess("Profile updated.");
      } else {
        const oldPassword = value("oldPassword");
        const newPassword = value("newPassword");
        const confirmPassword = value("confirmPassword");
        if (hasPassword && !oldPassword.trim())
          throw new Error("Enter your current password.");
        if (new TextEncoder().encode(newPassword).length > 72)
          throw new Error("New password must be at most 72 UTF-8 bytes.");
        if (hasPassword && newPassword === oldPassword)
          throw new Error("Choose a different password.");
        if (newPassword !== confirmPassword)
          throw new Error("Passwords do not match.");
        const result = await authService.changePassword({
          ...(hasPassword ? { oldPassword } : {}),
          newPassword,
          confirmPassword,
        });
        setSuccess(
          (result.message || "Password updated.") +
            (result.emailSent
              ? " Confirmation sent to " + (result.email || user.email) + "."
              : ""),
        );
      }
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader />
      <div className="admin-profile-scroll" data-testid="marketplace-page-scroll">
      <div className="admin-profile">
        <div id="overview" className="hero">
          <div className="wrap">
            <h1>Admin profile</h1>
            <p>
              Welcome back, <span>{user.name}</span>! Manage your account,
              properties, team and preferences here.
            </p>
          </div>
        </div>
        <main className="wrap">
          <aside>
            <div className="card identity">
              <div className="portrait">
                <div className="avatar">{avatar}</div>
                <button
                  className="camera"
                  aria-label="Preview a profile photo"
                  title="Preview a profile photo"
                  onClick={() => photoInput.current?.click()}
                >
                  <Icon name="camera" />
                </button>
                <input
                  hidden
                  ref={photoInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) setPhoto(URL.createObjectURL(file));
                  }}
                />
              </div>
              <small hidden={!photo}>Photo preview for this page only</small>
              <h2>{user.name}</h2>
              <p>{user.email}</p>
              <p>{mobile}</p>
              <div className="badges">
                <span
                  className={
                    user.isVerifiedIdentity ? "badge verified" : "badge"
                  }
                >
                  <Icon name="shield" />
                  <span id="identity">
                    {user.isVerifiedIdentity
                      ? "Identity approved"
                      : "Verification pending"}
                  </span>
                </span>
                <span className="badge">ADMIN</span>
              </div>
            </div>
            <nav className="card side" aria-label="Dashboard">
              <a
                href="#overview"
                onClick={() => setSection("overview")}
                aria-current={section === "overview" ? "location" : undefined}
              >
                <Icon name="grid" />
                Overview
              </a>
              <a
                href="#account"
                onClick={() => setSection("account")}
                aria-current={section === "account" ? "location" : undefined}
              >
                <Icon name="user" />
                Account management
              </a>
              <a
                href="#property"
                onClick={() => setSection("property")}
                aria-current={section === "property" ? "location" : undefined}
              >
                <Icon name="home" />
                Property activity
              </a>
              <a
                href="#team"
                onClick={() => setSection("team")}
                aria-current={section === "team" ? "location" : undefined}
              >
                <Icon name="users" />
                Team &amp; support
              </a>
              <button
                className="danger"
                onClick={async () => {
                  await authService.logout();
                  navigate("/home", { replace: true });
                }}
              >
                <Icon name="exit" />
                Sign out
              </button>
            </nav>
          </aside>
          <div className="content">
            <nav className="stats" aria-label="Account overview">
              <button className="card" onClick={() => open("listings")}>
                <span className="icon">
                  <Icon name="building" />
                </span>
                <strong>{listings?.length ?? "—"}</strong>
                <small>Properties</small>
              </button>
              <Link className="card" to="/saved">
                <span className="icon">
                  <Icon name="heart" />
                </span>
                <strong>{saved ?? "—"}</strong>
                <small>Wishlist</small>
              </Link>
              <Link className="card" to="/messages">
                <span className="icon">
                  <Icon name="chat" />
                </span>
                <strong>{chats ?? "—"}</strong>
                <small>Conversations</small>
              </Link>
              <button className="card" onClick={() => open("verification")}>
                <span className="icon">
                  <Icon name="shield" />
                </span>
                <strong>{status}</strong>
                <small>Verification status</small>
              </button>
            </nav>
            <section id="account">
              <div className="section-title">
                <div>
                  <h2>Account management</h2>
                  <p>Personal details, password and staff tools</p>
                </div>
                <button className="btn" onClick={() => open("personal")}>
                  <Icon name="edit" />
                  Edit profile
                </button>
              </div>
              <div className="grid">
                <button className="card row" onClick={() => open("personal")}>
                  <span className="icon">
                    <Icon name="user" />
                  </span>
                  <span>
                    Personal information
                    <small>Update your name, email and contact details</small>
                  </span>
                  <Icon name="arrow" />
                </button>
                <button className="card row" onClick={() => open("security")}>
                  <span className="icon">
                    <Icon name="lock" />
                  </span>
                  <span>
                    Security &amp; password
                    <small>Change your password and secure your account</small>
                  </span>
                  <Icon name="arrow" />
                </button>
                <Link className="card row" to="/admin/dashboard">
                  <span className="icon">
                    <Icon name="users" />
                  </span>
                  <span>
                    Staff dashboard
                    <small>Manage reviews and assigned work</small>
                  </span>
                  <Icon name="arrow" />
                </Link>
                <button className="card row" onClick={() => open("tools")}>
                  <span className="icon">
                    <Icon name="grid" />
                  </span>
                  <span>
                    Admin tools
                    <small>Staff, accounts, reviews and website insights</small>
                  </span>
                  <Icon name="arrow" />
                </button>
              </div>
            </section>
            <section id="property">
              <div className="section-title">
                <div>
                  <h2>Property activity</h2>
                  <p>Your posted properties and saved listings</p>
                </div>
              </div>
              <div className="grid">
                <button className="card row" onClick={() => open("listings")}>
                  <span className="icon">
                    <Icon name="home" />
                  </span>
                  <span>
                    My posted properties
                    <small>Manage listings and track reviews</small>
                  </span>
                  <span className="count">{listings?.length ?? "—"}</span>
                  <Icon name="arrow" />
                </button>
                <Link className="card row" to="/saved">
                  <span className="icon">
                    <Icon name="heart" />
                  </span>
                  <span>
                    Wishlist
                    <small>
                      Your saved properties and inspection shortlist
                    </small>
                  </span>
                  <span className="count">{saved ?? "—"}</span>
                  <Icon name="arrow" />
                </Link>
              </div>
            </section>
            <section id="team">
              <div className="section-title">
                <div>
                  <h2>Team &amp; support</h2>
                  <p>Staff conversations, inspections and reviews</p>
                </div>
              </div>
              <div className="grid">
                <Link className="card row" to="/visits">
                  <span className="icon">
                    <Icon name="home" />
                  </span>
                  <span>
                    Site visits<small>Manage pending requests &amp; advisor assignments</small>
                  </span>
                  <Icon name="arrow" />
                </Link>
                <Link className="card row" to="/messages">
                  <span className="icon">
                    <Icon name="chat" />
                  </span>
                  <span>
                    Conversations<small>Open your staff inbox</small>
                  </span>
                  <Icon name="arrow" />
                </Link>
              </div>
            </section>
          </div>
        </main>
        <dialog
          className={panel === "security" ? "password-dialog" : panel === "tools" ? "admin-tools-dialog" : undefined}
          ref={dialog}
          aria-labelledby="admin-panel-title"
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
          onClose={(event) => {
            if (!event.currentTarget.open) setPanel(null);
          }}
        >
          <div className="heading">
            <h2 id="admin-panel-title">{panel && titles[panel]}</h2>
            <button
              disabled={busy}
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" />
            </button>
          </div>
          {(panel === "personal" || panel === "security") && !success && (
            <form onSubmit={save}>
              {panel === "personal" ? (
                <>
                  <label>
                    Full name
                    <span className="field">
                      <Icon name="user" />
                      <input
                        name="name"
                        autoComplete="name"
                        required
                        defaultValue={user.name}
                      />
                    </span>
                  </label>
                  <label>
                    Email address
                    <span className="field">
                      <Icon name="mail" />
                      <input
                        type="email"
                        name="email"
                        autoComplete="email"
                        defaultValue={user.email}
                      />
                    </span>
                  </label>
                  <label>
                    Registered mobile number
                    <span className="field">
                      <Icon name="phone" />
                      <input readOnly value={mobile} />
                    </span>
                  </label>
                </>
              ) : (
                <>
                  {hasPassword && <PasswordField name="oldPassword" label="Current password" current />}
                  <PasswordField name="newPassword" label="New password" />
                  <PasswordField name="confirmPassword" label="Confirm new password" />
                </>
              )}
              <div className="actions">
                <button className="btn" disabled={busy}>
                  {busy
                    ? "Saving…"
                    : panel === "personal"
                      ? "Save changes"
                      : hasPassword ? "Change password" : "Set password"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="btn ghost"
                  onClick={() => dialog.current?.close()}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="success" role="status">
              {success}
            </p>
          )}
          {panel === "verification" && (
            <div className="stack">
              <p>
                {user.isVerifiedIdentity
                  ? "Your submitted KYC documents have been approved by MalikSe reviewers. MalikSe is a private platform and does not represent a government entity."
                  : "Please submit your verification documents for review before posting listings or submitting offers."}
              </p>
              <Link className="btn secondary" to="/kyc">
                Open KYC document center
              </Link>
            </div>
          )}
          {panel === "tools" && (
            <nav className="admin-tools-grid" aria-label="Admin tools">
              <Link to="/admin/staff">
                <span className="icon"><Icon name="users" /></span><span>
                Staff directory
              </span></Link>
              <Link to="/admin/users">
                <span className="icon"><Icon name="user" /></span><span>
                User accounts
              </span></Link>
              <Link to="/admin/properties">
                <span className="icon"><Icon name="home" /></span><span>
                Property reviews
              </span></Link>
              <Link to="/admin/website-insights">
                <span className="icon"><Icon name="chart" /></span><span>
                Website insights
              </span></Link>
            </nav>
          )}
          {panel === "listings" &&
            (listingError ? (
              <div role="alert">
                {listingError}
                <button className="btn" onClick={retry}>
                  Retry
                </button>
              </div>
            ) : !listings ? (
              <p role="status">Loading properties…</p>
            ) : !listings.length ? (
              <div className="empty">
                <b>No properties listed yet</b>
                <p>Manage your listings and track their review status here.</p>
                <Link className="btn" to="/post">
                  Post property
                </Link>
              </div>
            ) : (
              listings.map((item) => {
                const id = item._id || item.id;
                return (
                  <article className="listing" key={id}>
                    <strong>{item.title || item.type}</strong>
                    <p>
                      {[
                        item.location?.district || "Bihar",
                        item.totalArea && item.totalArea + " sq ft",
                        item.price && "₹" + item.price.toLocaleString("en-IN"),
                        item.status?.replaceAll("_", " "),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <div className="actions">
                      <Link className="btn ghost" to={"/verification/" + id}>
                        Track
                      </Link>
                      {(item.status === "draft" ||
                        item.status === "correction_required") && (
                        <Link className="btn ghost" to={"/post?id=" + id}>
                          Edit
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })
            ))}
        </dialog>
      </div>
      <WebFooter />
      </div>
    </>
  );
}

import React from "react";
import { Link, useLocation } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../AppHeader";
import WebFooter from "../WebFooter";
import { useAuthStore } from "../../src/store/authStore";
import "../SavedProperties.css";
import "../../routes/admin/staff.css";

export function StaffShell({
  children, pageTitle = "Advisors and verifiers",
  accessDescription = "Use your admin account to view staff profiles, property assignments, and review history.",
  showPostPropertyBtn,
}: React.PropsWithChildren<{ pageTitle?: string; accessDescription?: string; showPostPropertyBtn?: boolean }>) {
  const { user, authState } = useAuthStore();
  const location = useLocation();
  const hasAdminAccess = authState === "AUTHENTICATED" && user?.role === "admin";
  const returnTo = location.pathname + location.search + location.hash;

  return <div style={{ background: "#f7f4ec", minHeight: "100%" }}>
    <AppHeader showBack={false} showPostPropertyBtn={showPostPropertyBtn} />
    <main className="staff-page">
      {hasAdminAccess ? children : authState === "LOADING" ? <p className="page-status" role="status">Loading your account…</p> :
        <div className="wrap staff-access">
          <section className="saved-page" aria-labelledby="staff-access-title">
            <header className="saved-page-header">
              <h1 id="staff-access-title" className="disp">{pageTitle}</h1>
            </header>
            <div className="saved-page-intro">
              <div className="saved-page-intro-copy">
                <span className="saved-page-illustration" aria-hidden="true">
                  <span className="saved-page-illustration-sheet"><MaterialIcons name="people" size={28} color="#14263E" /></span>
                  <span className="saved-page-illustration-heart"><MaterialIcons name="lock" size={15} color="#14263E" /></span>
                </span>
                <h2 className="disp">Sign in as an admin</h2>
                <p>{accessDescription}</p>
                <div className="saved-page-actions">
                  <Link to={"/login?returnTo=" + encodeURIComponent(returnTo)}>Sign in</Link>
                  <Link to="/search" className="saved-page-secondary">Explore properties <span aria-hidden="true">→</span></Link>
                </div>
              </div>
            </div>
          </section>
        </div>}
    </main>
    <WebFooter />
  </div>;
}

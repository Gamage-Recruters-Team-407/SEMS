import { ArrowLeft, CalendarCheck2, UserRound, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import "./AuthLayout.css";

function BrandLogo() {
  return (
    <Link className="auth-brand-logo" to="/" aria-label="SEMS home">
      <img src="/branding/sems-logo.png" alt="SEMS" width="148" />
    </Link>
  );
}

function HomeLink() {
  return (
    <Link className="auth-back-home" to="/">
      <ArrowLeft size={16} aria-hidden="true" />
      Back to Home
    </Link>
  );
}

export default function AuthLayout({ children, variant = "split" }) {
  if (variant === "recovery") {
    return (
      <main className="auth-shell auth-shell-recovery">
        <section className="auth-recovery-card">
          <div className="auth-recovery-top">
            <BrandLogo />
            <HomeLink />
          </div>
          {children}
        </section>
      </main>
    );
  }

  return (
    <main className="auth-shell auth-shell-split">
      <aside className="auth-brand-panel">
        <BrandLogo />
        <div className="auth-brand-art" aria-hidden="true">
          <svg className="auth-art-network" viewBox="0 0 350 210" focusable="false">
            <path d="M76 49C108 70 137 116 174 158" />
            <path className="auth-art-connection-blue" d="M276 36C245 71 215 116 178 158" />
            <circle cx="76" cy="49" r="3" />
            <circle cx="276" cy="36" r="3" />
            <circle cx="176" cy="158" r="3" />
          </svg>
          <div className="auth-art-card auth-art-profile-one">
            <span className="auth-art-symbol"><UserRound size={17} /></span>
            <span className="auth-art-lines">
              <i />
              <i />
            </span>
            <span className="auth-art-status" />
          </div>
          <div className="auth-art-card auth-art-profile-two">
            <span className="auth-art-symbol"><UsersRound size={17} /></span>
            <span className="auth-art-lines">
              <i />
              <i />
            </span>
            <span className="auth-art-status" />
          </div>
          <div className="auth-art-card auth-art-attendance">
            <span className="auth-art-symbol"><CalendarCheck2 size={17} /></span>
            <span className="auth-art-lines">
              <i />
              <i />
            </span>
            <span className="auth-art-status" />
          </div>
        </div>
        <div className="auth-brand-copy">
          <h1>
            Your workspace.
            <br />
            <span>Simplified.</span>
          </h1>
          <p>Access your attendance, tasks, leave and workforce services in one place.</p>
        </div>
        <p className="auth-brand-copyright">
          © {new Date().getFullYear()} SEMS. All rights reserved.
        </p>
      </aside>

      <section className="auth-main">
        <div className="auth-main-content">
          <div className="auth-main-top">
            <div className="auth-mobile-brand">
              <BrandLogo />
            </div>
            <HomeLink />
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

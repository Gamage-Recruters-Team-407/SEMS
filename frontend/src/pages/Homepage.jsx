import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  CheckCircle,
  Clock3,
  ClipboardList,
  CreditCard,
  Menu,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import "./Homepage.css";

const features = [
  {
    title: "Smart Attendance",
    description: "Keep attendance records clear and easy to manage.",
    Icon: CheckCircle,
  },
  {
    title: "Realtime Employee Presence",
    description: "See who is available across your workspace.",
    Icon: Users,
  },
  {
    title: "Payroll Management",
    description: "Keep payroll records and pay periods organized.",
    Icon: CreditCard,
  },
  {
    title: "Leave Management",
    description: "Coordinate leave requests and approvals in one place.",
    Icon: Calendar,
  },
  {
    title: "Task Management",
    description: "Keep assignments and progress visible to your team.",
    Icon: ClipboardList,
  },
  {
    title: "Performance Management",
    description: "Support thoughtful, ongoing performance conversations.",
    Icon: TrendingUp,
  },
];

const sampleAttendance = {
  totalEmployees: 128,
  presentToday: 86,
  lateArrivals: 6,
  onLeave: 4,
};
const sampleAttendancePercent = Math.round(
  (sampleAttendance.presentToday / sampleAttendance.totalEmployees) * 100
);
const activityDays = [
  { day: "Mon", attendance: 68 },
  { day: "Tue", attendance: 74 },
  { day: "Wed", attendance: 72 },
  { day: "Thu", attendance: 82 },
  { day: "Fri", attendance: 76 },
  { day: "Sat", attendance: 48 },
  { day: "Sun", attendance: 36 },
];
const sampleTeams = [
  { name: "Product", status: "Available", tone: "blue" },
  { name: "Operations", status: "In a meeting", tone: "navy" },
  { name: "People", status: "Available", tone: "cyan" },
];

function DashboardPreview() {
  return (
    <div
      className="home-preview"
      role="img"
      aria-label="Illustrative workforce dashboard with synthetic sample data"
    >
      <div className="preview-window">
        <div className="preview-topbar">
          <span className="preview-brand-mark" aria-hidden="true">
            <img src="/branding/sems-icon.png" alt="" />
          </span>
          <span className="preview-workspace">Workspace overview</span>
          <span className="preview-sample-label">Sample data</span>
        </div>

        <div className="preview-content">
          <div className="preview-heading-row">
            <div>
              <p className="preview-eyebrow">MONDAY, MAY 20</p>
              <h2>Good morning</h2>
            </div>
            <span className="preview-date">Today <span aria-hidden="true">·</span> 9:30 AM</span>
          </div>

          <div className="preview-metrics">
            <div className="preview-metric">
              <span className="preview-metric-icon metric-blue">
                <Users size={15} aria-hidden="true" />
              </span>
              <span className="preview-metric-value">{sampleAttendance.totalEmployees}</span>
              <span className="preview-metric-label">Total employees</span>
            </div>
            <div className="preview-metric">
              <span className="preview-metric-icon metric-cyan">
                <CheckCircle size={15} aria-hidden="true" />
              </span>
              <span className="preview-metric-value">{sampleAttendance.presentToday}</span>
              <span className="preview-metric-label">Present today</span>
            </div>
            <div className="preview-metric">
              <span className="preview-metric-icon metric-slate">
                <Clock3 size={15} aria-hidden="true" />
              </span>
              <span className="preview-metric-value">
                {String(sampleAttendance.lateArrivals).padStart(2, "0")}
              </span>
              <span className="preview-metric-label">Late arrivals</span>
            </div>
            <div className="preview-metric">
              <span className="preview-metric-icon metric-navy">
                <Calendar size={15} aria-hidden="true" />
              </span>
              <span className="preview-metric-value">
                {String(sampleAttendance.onLeave).padStart(2, "0")}
              </span>
              <span className="preview-metric-label">On leave</span>
            </div>
          </div>

          <div className="preview-panels">
            <section className="preview-panel preview-activity">
              <div className="preview-panel-heading">
                <h3>Weekly attendance</h3>
                <span>Mon–Sun</span>
              </div>
              <div className="preview-chart" aria-hidden="true">
                {activityDays.map((item, index) => (
                  <span
                    className={index === 3 ? "chart-bar chart-bar-highlight" : "chart-bar"}
                    key={item.day}
                    style={{
                      "--chart-height": `${item.attendance}%`,
                      "--chart-delay": `${index * 65}ms`,
                    }}
                  />
                ))}
              </div>
              <div className="preview-chart-labels" aria-hidden="true">
                {activityDays.map(({ day }) => <span key={day}>{day}</span>)}
              </div>
            </section>

            <section className="preview-panel preview-team">
              <div className="preview-panel-heading">
                <h3>Team presence</h3>
                <span>{sampleAttendancePercent}% present</span>
              </div>
              <div className="preview-team-list">
                {sampleTeams.map((team) => (
                  <div className="preview-team-row" key={team.name}>
                    <span className={`team-avatar team-avatar-${team.tone}`} aria-hidden="true">
                      {team.name.charAt(0)}
                    </span>
                    <span className="team-name">{team.name}</span>
                    <span className={`team-status team-status-${team.tone}`}>
                      {team.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Homepage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    const cards = document.querySelectorAll(".home-feature-card");
    if (!("IntersectionObserver" in window)) {
      cards.forEach((card) => card.classList.add("home-feature-card-visible"));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("home-feature-card-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    cards.forEach((card, index) => {
      card.style.setProperty("--card-delay", `${index * 55}ms`);
      observer.observe(card);
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const header = document.querySelector(".home-header");
    const updateShadow = () => {
      header?.classList.toggle("home-header-scrolled", window.scrollY > 8);
    };

    window.addEventListener("scroll", updateShadow, { passive: true });
    updateShadow();
    return () => window.removeEventListener("scroll", updateShadow);
  }, []);

  const scrollToFeatures = (event) => {
    event.preventDefault();
    closeMenu();
    window.history.pushState(null, "", "#features");
    document.getElementById("features")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  };

  return (
    <div className="home-page">
      <header className="home-header">
        <div className="home-container home-header-inner">
          <Link className="home-logo-link" to="/" aria-label="SEMS home" onClick={closeMenu}>
            <img
              className="home-logo"
              src="/branding/sems-logo.png"
              alt="SEMS"
              width="174"
              height="52"
            />
          </Link>

          <button
            className="home-menu-toggle"
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="home-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>

          <nav
            className={`home-navigation${menuOpen ? " home-navigation-open" : ""}`}
            id="home-navigation"
            aria-label="Main navigation"
          >
            <Link className="home-sign-up" to="/login?mode=signup" onClick={closeMenu}>
              Sign Up
            </Link>
            <Link className="home-sign-in" to="/login" onClick={closeMenu}>
              Sign In
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="home-hero">
          <div className="home-container home-hero-grid">
            <div className="home-hero-copy">
              <h1>
                Smart workforce
                <br />
                management. <span>Simplified.</span>
              </h1>
              <p className="home-hero-description">
                Manage attendance, payroll, leave and daily team operations
                in one connected workspace.
              </p>
              <div className="home-hero-actions">
                <Link className="home-primary-button" to="/login">
                  Access Workspace
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <a className="home-secondary-button" href="#features" onClick={scrollToFeatures}>
                  Explore Features
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
              </div>
            </div>
            <DashboardPreview />
          </div>
        </section>

        <section className="home-features" id="features" aria-labelledby="features-heading">
          <div className="home-container">
            <div className="home-section-heading">
              <p>CORE WORKFORCE FEATURES</p>
              <h2 id="features-heading">Everything your team needs.</h2>
            </div>
            <div className="home-feature-grid">
              {features.map(({ title, description, Icon }) => (
                <article className="home-feature-card" key={title}>
                  <span className="home-feature-icon">
                    <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <div className="home-container home-footer-inner">
          <Link className="home-footer-brand" to="/" aria-label="SEMS home">
            <span className="home-footer-logo-wrap">
              <img src="/branding/sems-logo.png" alt="" width="112" height="34" />
            </span>
          </Link>
          <p>© {new Date().getFullYear()} SEMS. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

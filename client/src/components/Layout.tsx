import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuthed } from "../session";
import ModeToggle from "./ModeToggle";
import FingerprintOffer from "./FingerprintOffer";

export default function Layout() {
  const { profile } = useAuthed();
  const food = profile.mode === "food";
  const { pathname } = useLocation();
  // Both coach screens (recommendations and chat) light up the Coach tab.
  const cls = (to: string) => ({ isActive }: { isActive: boolean }) =>
    isActive || (to.startsWith("/coach") && pathname.startsWith("/coach")) ? "active" : "";

  // The primary log tab follows the mode; the other one is still reachable.
  const links = [
    { to: "/", label: "Today", icon: "◎", end: true },
    food ? { to: "/food", label: "Food", icon: "🍽" } : { to: "/workouts", label: "Workouts", icon: "🏋" },
    { to: "/coach/recommend", label: "Coach", icon: "✦" },
    food ? { to: "/workouts", label: "Workouts", icon: "🏋" } : { to: "/food", label: "Food", icon: "🍽" },
    { to: "/progress", label: "Progress", icon: "📈" },
  ];

  return (
    <div className={`shell mode-${profile.mode}`}>
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="FitForge home">
          <span className="brand-mark" aria-hidden>▮▬▮</span> FitForge
        </NavLink>
        <nav className="topnav" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={cls(l.to)}>
              {l.label}
            </NavLink>
          ))}
          <NavLink to="/plans">Plans</NavLink>
        </nav>
        <div className="topbar-right">
          <ModeToggle />
          <NavLink to="/settings" className="icon-btn" aria-label="Settings" title="Settings">
            ⚙
          </NavLink>
        </div>
      </header>
      <main className="content">
        <FingerprintOffer />
        <Outlet />
      </main>
      <nav className="bottomnav" aria-label="Main">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={cls(l.to)}>
            <span aria-hidden>{l.icon}</span>
            {l.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

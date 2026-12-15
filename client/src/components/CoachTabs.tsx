import { NavLink } from "react-router-dom";

/** Switches between the coach's two tools: recommendations and chat. */
export default function CoachTabs() {
  return (
    <nav className="coach-tabs" aria-label="Coach">
      <NavLink to="/coach/recommend">✦ Recommendations</NavLink>
      <NavLink to="/coach" end>💬 Chat</NavLink>
    </nav>
  );
}

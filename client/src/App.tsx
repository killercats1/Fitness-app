import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { SessionProvider, useSession } from "./session";
import Layout from "./components/Layout";
import AuthPage from "./pages/AuthPage";
import Onboarding from "./pages/Onboarding";
import Dashboard from "./pages/Dashboard";
import FoodPage from "./pages/FoodPage";
import WorkoutsPage from "./pages/WorkoutsPage";
import CoachPage from "./pages/CoachPage";
import RecommendPage from "./pages/RecommendPage";
import PlansPage from "./pages/PlansPage";
import ProgressPage from "./pages/ProgressPage";
import SettingsPage from "./pages/SettingsPage";
import UpdateBanner from "./components/UpdateBanner";

function Routed() {
  const { loading, user, profile } = useSession();
  const location = useLocation();

  if (loading) return <div className="splash">Loading FitForge…</div>;

  if (!user) {
    return (
      <Routes>
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="*" element={<Navigate to="/signin" replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }

  if (!profile) {
    return (
      <Routes>
        <Route path="/welcome" element={<Onboarding />} />
        <Route path="*" element={<Navigate to="/welcome" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="food" element={<FoodPage />} />
        <Route path="workouts" element={<WorkoutsPage />} />
        <Route path="coach" element={<CoachPage />} />
        <Route path="coach/recommend" element={<RecommendPage />} />
        <Route path="plans" element={<PlansPage />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <UpdateBanner />
      <Routed />
    </SessionProvider>
  );
}

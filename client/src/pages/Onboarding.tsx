import { useNavigate } from "react-router-dom";
import ProfileForm, { DEFAULT_PROFILE } from "../components/ProfileForm";
import { useSession } from "../session";
import FingerprintOffer from "../components/FingerprintOffer";

export default function Onboarding() {
  const { user, setProfile, signOut } = useSession();
  const navigate = useNavigate();
  return (
    <div className="onboarding">
      <FingerprintOffer />
      <div className="card">
        <h1>Hi {user?.name}, let's set you up</h1>
        <p className="muted">
          We use this to calculate a safe calorie target and to personalise your AI coach. Everything stays in your account.
        </p>
        <ProfileForm
          initial={DEFAULT_PROFILE}
          submitLabel="Start my plan"
          onSaved={(p, t) => {
            setProfile(p, t);
            navigate("/", { replace: true });
          }}
        />
        <button className="btn link" onClick={() => void signOut()}>Sign out</button>
      </div>
    </div>
  );
}

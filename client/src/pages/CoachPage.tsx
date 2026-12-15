import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, localDate, streamChat } from "../api";
import { useAuthed } from "../session";
import Markdown from "../components/Markdown";
import CoachTabs from "../components/CoachTabs";
import type { ChatMessage } from "../types";

const SUGGESTIONS = {
  food: [
    "Plan my meals for tomorrow within my calorie target",
    "What are filling, low-calorie foods I can eat more of?",
    "I'm always hungry in the afternoon. What can I do?",
    "How do I eat out at restaurants without blowing my target?",
  ],
  teenFood: [
    "What's a good breakfast before school?",
    "What should I eat before and after practice?",
    "Healthy snacks I can make after school",
    "How do I cut back on soda and junk food?",
  ],
  workout: [
    "Build me a 30-minute workout I can do today",
    "How do I know when to increase the weight?",
    "I'm sore after yesterday. Should I train today?",
    "How much protein do I need, and from what foods?",
  ],
};

export default function CoachPage() {
  const { profile, user, targets } = useAuthed();
  const location = useLocation();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sentInitial = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api.get<ChatMessage[]>("/coach/chat").then((m) => {
      if (cancelled) return;
      setMessages(m);
      const prompt = (location.state as { prompt?: string } | null)?.prompt;
      if (prompt && !sentInitial.current) {
        sentInitial.current = true;
        navigate(".", { replace: true, state: null });
        void send(prompt, m);
      }
    });
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(text: string, base = messages) {
    text = text.trim();
    if (!text || busy) return;
    setError("");
    setInput("");
    setBusy(true);
    const next: ChatMessage[] = [...base, { role: "user", content: text }, { role: "assistant", content: "" }];
    setMessages(next);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat(
        text,
        localDate(),
        (delta) =>
          setMessages((ms) => {
            const copy = ms.slice();
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + delta };
            return copy;
          }),
        ctrl.signal,
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError((e as Error).message);
        // Drop the empty assistant bubble on failure.
        setMessages((ms) => (ms[ms.length - 1]?.content ? ms : ms.slice(0, -1)));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function clear() {
    if (!confirm("Clear your conversation with the coach?")) return;
    await api.del("/coach/chat");
    setMessages([]);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <div className="page coach-page">
      <CoachTabs />
      <div className="page-head">
        <div>
          <h1>✦ AI Coach</h1>
          <p className="muted small">Forge knows your goals, targets and today's logs. Not medical advice.</p>
        </div>
        <div className="row gap">
          <Link to="/plans" className="btn small">Plans</Link>
          {messages.length > 0 && <button className="btn small" onClick={clear} disabled={busy}>Clear chat</button>}
        </div>
      </div>

      <div className="chat" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>
              Hi {user.name.split(" ")[0]}! I'm Forge, your coach. You're in <strong>{profile.mode === "food" ? "Food" : "Workout"} mode</strong>. Ask me anything, or try one of these:
            </p>
            <div className="chips">
              {SUGGESTIONS[profile.mode === "food" && targets.teen && !targets.teen_weight_loss ? "teenFood" : profile.mode].map((s) => (
                <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.role === "assistant" ? (
              m.content ? <Markdown text={m.content} /> : <span className="typing" aria-label="Coach is typing"><i /><i /><i /></span>
            ) : (
              <p>{m.content}</p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <form className="composer" onSubmit={onSubmit}>
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          placeholder={profile.mode === "food" ? "Ask about meals, cravings, calories…" : "Ask about workouts, form, recovery…"}
          maxLength={4000}
          aria-label="Message the coach"
        />
        {busy ? (
          <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>Stop</button>
        ) : (
          <button className="btn primary" disabled={!input.trim()}>Send</button>
        )}
      </form>
    </div>
  );
}

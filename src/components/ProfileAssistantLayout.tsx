import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { questionContext } from "../services/profileAssistantContext";
import type { ProfileAssistantContext, ProfileChatConnector, ProfileAnswerKind, ProfileFact } from "../services/profileAssistantContext";
import { profileSourceCitations, revealProfileSession } from "../services/profileChatSources";
import { profileChatConsent, setProfileChatConsent, subscribeProfileChatConsent, useProfileChatConsent } from "../services/profileChatConsent";
import ProfileChatAnswer from "./ProfileChatAnswer";
import ProfileChatPrivacy from "./ProfileChatPrivacy";
import { ProfileIcon } from "./ProfileVisuals";
import { localProfileChatConnector, profileChatSessionAccess, profileChatBase, educationalProfileChat, mockProfileChat, productionProfileChat, profileChatRecordsWithheld, ProfileChatConnectionError, ProfileRecordContextError, ProfileChatRequestError, getProfileChatRecordContext, fact } from "../services/profileChat";
import type { ProfileChatSession, ProfileRecordContext } from "../services/profileChat";
import { useProfileChatResize } from "../hooks/useProfileChatResize";
import { auth } from "../firebase";
import "./ProfileExperience.scss";

const ChatContext = createContext<((checkpoint: string, label: string) => void) | null>(null);
export const useProfileChat = () => useContext(ChatContext);
type Message = { role: "user" | "assistant"; text: string; citations?: ProfileFact[]; answerKind?: ProfileAnswerKind; simulated?: boolean };
const kindLabels: Record<Exclude<ProfileAnswerKind, "profile-evidence">, string> = { "general-explanation": "General explanation", "curriculum-guidance": "General study guidance", "missing-profile-evidence": "Requested evidence unavailable" };

/** Native calls require verified account access and separate sharing consent. */
export default function ProfileAssistantLayout({ context, connector, children }: {
  context: ProfileAssistantContext; connector?: ProfileChatConnector; children: ReactNode;
}) {
  const ownerSession = useMemo(() => ({ account: auth.currentUser, uid: context.ownerUid }), [auth.currentUser, context.ownerUid]);
  const connectionContext = useMemo(() => context, [ownerSession]);
  const historyScope = JSON.stringify(context.loadedHistory ?? null);
  const recordSource = useMemo(() => context, [ownerSession, historyScope]);
  const [open, setOpen] = useState(false), [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const [errorText, setErrorText] = useState("Couldn't get a reply. Please try again.");
  const [checkpoint, setCheckpoint] = useState<string>(), [scope, setScope] = useState(ownerSession);
  const current = useRef(context); current.current = context;
  const failedSubmission = useRef<{ context: ProfileAssistantContext; text: string; prior: Message[]; id: string; checkpoint?: string; loadedHistory?: ProfileAssistantContext["loadedHistory"] } | null>(null);
  const request = useRef<AbortController | null>(null), panel = useRef<HTMLDivElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false), log = useRef<HTMLDivElement>(null);
  const id = useId(), media = () => window.matchMedia?.("(max-width: 960px)").matches ?? false;
  const [mobile, setMobile] = useState(media);
  const resize = useProfileChatResize(open && !mobile);
  const [access, setAccess] = useState<ProfileAssistantContext | null>(null), [checking, setChecking] = useState(false);
  const accessRequest = useRef<AbortController | null>(null), queuedCreditRefresh = useRef(false);
  const [checkVersion, setCheckVersion] = useState(0);
  const [unavailable, setUnavailable] = useState<{ context: ProfileAssistantContext; reason: string } | null>(null);
  const [session, setSession] = useState<{ context: ProfileAssistantContext; value: ProfileChatSession } | null>(null);
  const [clock, setClock] = useState(Date.now);
  const consented = useProfileChatConsent(context.ownerUid);
  const [consentError, setConsentError] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const pendingReveal = useRef<{ owner: typeof ownerSession; facts: ProfileFact[] } | null>(null);
  const highlight = useRef<{ target: HTMLElement; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);
  const [recordContext, setRecordContext] = useState<{ context: ProfileAssistantContext; data?: ProfileRecordContext; loading?: boolean; error?: string } | null>(null);
  const [recordReload, setRecordReload] = useState(0);
  const local = Boolean(profileChatBase());
  const educational = educationalProfileChat();
  const sessionState = session?.context === connectionContext ? session.value : null;
  const trialLive = mockProfileChat() && sessionState?.mode === "live";
  const production = productionProfileChat(),liveRecords = production || trialLive;
  const mock = mockProfileChat() && !trialLive;
  const recordsWithheld = profileChatRecordsWithheld();
  const useRecords = (mockProfileChat() || production && sessionState?.available===true) && local && !connector && Boolean(context.ownerUid && auth.currentUser?.uid === context.ownerUid && !auth.currentUser.isAnonymous);
  const recordData = useRecords && recordContext?.context === recordSource ? recordContext.data : null;
  const storageKey = context.ownerUid && auth.currentUser?.uid === context.ownerUid ? `edulience-profile-chat-v1:${auth.app?.options.projectId ?? "configured"}:${context.ownerUid}:${useRecords ? "shared" : "unshared"}` : null;
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const recordsReady = !useRecords || Boolean(recordData);
  const expiresAt = sessionState?.expiresAt ?? null;
  const expired = expiresAt !== null && clock >= expiresAt;
  const recovering = failedSubmission.current?.context.ownerUid === context.ownerUid && failedSubmission.current?.text === question.trim();
  const activeConnector = connector ?? (local && (access === connectionContext || recovering && sessionState) ? localProfileChatConnector : undefined);
  const available = Boolean(activeConnector && context.ownerUid) && (recovering || !expired && sessionState?.messageAllowance?.remaining !== 0 && (mock || sessionState?.sharedCredits?.remaining !== 0)) && (!liveRecords || consented), fresh = scope === ownerSession;
  useEffect(() => {
    const refresh = (event: Event) => {
      if (event.type !== "focus" && (event as CustomEvent).detail?.uid !== context.ownerUid) return;
      if (accessRequest.current) { if (event.type !== "focus") queuedCreditRefresh.current = true; return; }
      setCheckVersion(v => v + 1);
    };
    window.addEventListener("edulience-ai-credits-changed", refresh); window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("edulience-ai-credits-changed", refresh); window.removeEventListener("focus", refresh); };
  }, [context.ownerUid]);
  useEffect(() => {
    setAccess(null); setUnavailable(null);
    if (connector || !local || !open || !connectionContext.ownerUid) { setChecking(false); return; }
    const controller = new AbortController(); accessRequest.current = controller; setChecking(true);
    void profileChatSessionAccess(connectionContext.ownerUid, controller.signal).then(state => {
      if (controller.signal.aborted) return;
      setSession({ context:connectionContext, value: state }); setClock(Date.now());
      if (state.available) setAccess(connectionContext); else setUnavailable({ context:connectionContext, reason: state.reason });
    }).catch(error => { if (!controller.signal.aborted) setUnavailable({ context:connectionContext, reason: error instanceof ProfileChatConnectionError ? error.reason : "unconfirmed" }); })
      .finally(() => { if (accessRequest.current === controller) accessRequest.current = null; if (!controller.signal.aborted) { setChecking(false); if (queuedCreditRefresh.current) { queuedCreditRefresh.current = false; setCheckVersion(v => v + 1); } } });
    return () => { controller.abort(); if (accessRequest.current === controller) accessRequest.current = null; queuedCreditRefresh.current = false; };
  }, [connector, local, open, connectionContext, checkVersion]);
  useEffect(() => {
    setRecordContext(null);
    if (!useRecords || !open || !recordSource.ownerUid) return;
    const controller = new AbortController(); setRecordContext({ context:recordSource, loading: true });
    void getProfileChatRecordContext(recordSource.ownerUid, controller.signal, recordSource.loadedHistory).then(data => {
      if (!controller.signal.aborted) setRecordContext({ context:recordSource, data });
    }).catch(error => { if (!controller.signal.aborted) setRecordContext({ context:recordSource, error: error instanceof ProfileRecordContextError ? error.message : "Your saved results could not be loaded safely. Please try again." }); });
    return () => controller.abort();
  }, [useRecords, open, recordSource, recordReload]);
  useEffect(() => {
    if (!local || !open || connector || busy || checking || unavailable?.context !== connectionContext || unavailable.reason !== "disconnected") return;
    const retry = () => setCheckVersion(v => v + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [local, open, connector, busy, checking, unavailable, connectionContext]);
  useEffect(() => {
    if (!open || expiresAt === null) return;
    setClock(Date.now()); const timer = setTimeout(() => setClock(Date.now()), Math.max(0, expiresAt-Date.now()));
    return () => clearTimeout(timer);
  }, [open, expiresAt]);
  const unavailableReason = !mock && sessionState?.sharedCredits?.remaining === 0 ? "credits-exhausted" : sessionState?.messageAllowance?.remaining === 0 ? "trial-limit" : expired ? "expired" : unavailable?.context === connectionContext ? unavailable.reason : liveRecords && !consented ? "consent" : null;
  const unavailableText = !context.ownerUid || unavailableReason === "authentication" ? "Sign in to use AI chat."
    : unavailableReason === "credits-exhausted" ? "No AI credits remain today. Your balance resets daily at 00:00 UTC."
      : unavailableReason === "credits" || unavailableReason === "credits-unavailable" ? "AI credits are unavailable right now. Please try again later."
      : unavailableReason === "credits-read-only" ? "Your balance is connected. Chat is unavailable until shared credit charging is connected."
      : unavailableReason === "release-disabled" ? "AI chat is not available yet."
      : unavailableReason === "provider-limit" || unavailableReason === "provider-unavailable" ? "AI chat is unavailable right now. Please try again later."
      : unavailableReason === "trial-limit" ? "Your currently authorized chat allowance is used."
      : unavailableReason === "expired" || unavailableReason === "closed" ? "This chat session has ended."
        : unavailableReason === "limit" ? "Chat is unavailable for this session."
          : unavailableReason === "busy" ? "Please wait for your current reply."
            : unavailableReason === "consent" ? "Read the introduction and choose whether to use Learning Profile AI."
            : unavailableReason === "disconnected" ? "Chat can't connect right now. Please try again."
              : "AI chat is unavailable right now.";
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 960px)"); if (!query) return;
    const change = () => setMobile(query.matches); query.addEventListener?.("change", change);
    return () => query.removeEventListener?.("change", change);
  }, []);
  useEffect(() => {
    failedSubmission.current = null;
    request.current?.abort(); request.current = null;
    setScope(ownerSession); setMessages([]); setQuestion(""); setCheckpoint(undefined); setBusy(false); setError(false);
    return () => { request.current?.abort(); request.current = null; };
  }, [ownerSession, connector]);
  useEffect(() => subscribeProfileChatConsent(() => {
    if (liveRecords && !profileChatConsent(context.ownerUid)) {
      request.current?.abort(); request.current = null; setBusy(false);
    }
  }), [ownerSession, liveRecords]);
  useEffect(() => {
    setConsentError(false); setSourceNotice(null); pendingReveal.current = null;
    return () => {
      if (highlight.current) { clearTimeout(highlight.current.timer); highlight.current.target.classList.remove("profile-source-highlight"); highlight.current = null; }
    };
  }, [ownerSession]);
  function reveal(checkpoint: string) {
    if (highlight.current) { clearTimeout(highlight.current.timer); highlight.current.target.classList.remove("profile-source-highlight"); highlight.current = null; }
    const target = content.current && revealProfileSession(content.current, checkpoint);
    setSourceNotice(target ? null : "This source is not available in the loaded history.");
    if (!target) return;
    void target.offsetWidth; // Restart a pulse when a new reply cites the same record.
    target.classList.add("profile-source-highlight");
    const timer = setTimeout(() => { target.classList.remove("profile-source-highlight"); highlight.current = null; }, 2500);
    highlight.current = { target, timer };
  }
  useEffect(() => {
    const pending = pendingReveal.current; pendingReveal.current = null;
    if (!pending || pending.owner !== ownerSession) return;
    const primary = profileSourceCitations(pending.facts).find(c => c.sessionKey);
    if (primary?.sessionKey) reveal(primary.sessionKey);
  }, [messages]);
  useEffect(() => {
    setRestoredFor(null);
    if (!storageKey) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      const validMessage = (m: Message) => m && ["user","assistant"].includes(m.role) && typeof m.text === "string" && m.text.length <= 5000 && (!m.citations || Array.isArray(m.citations) && m.citations.length <= 12 && m.citations.every(fact));
      const restored = saved?.version === 1 && Array.isArray(saved.messages) && saved.messages.length <= 20 && saved.messages.every(validMessage) ? saved.messages : [];
      setMessages(restored); setQuestion(typeof saved?.draft === "string" ? saved.draft.slice(0,1200) : "");
      const pending = saved?.pending;
      failedSubmission.current = pending && typeof pending.id === "string" && /^chat-\d{4}-\d{2}-\d{2}-[a-zA-Z0-9_-]{16,80}$/.test(pending.id) && typeof pending.text === "string" && pending.text.length <= 1200 && Array.isArray(pending.prior) && pending.prior.length <= 18 && pending.prior.every(validMessage)
        ? { ...pending, context } : null;
    } catch { setMessages([]); }
    setScope(ownerSession); setRestoredFor(storageKey);
  }, [storageKey, ownerSession]);
  useEffect(() => {
    if (!storageKey || restoredFor !== storageKey || scope !== ownerSession) return;
    const pending = failedSubmission.current;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ version:1, messages:messages.slice(-20), draft:question, pending:pending ? { id:pending.id,text:pending.text,prior:pending.prior,checkpoint:pending.checkpoint,loadedHistory:pending.loadedHistory } : null })); } catch { /* Chat stays usable if browser storage is unavailable. */ }
  }, [storageKey, restoredFor, scope, ownerSession, messages, question, busy]);
  useEffect(() => {
    // Refresh owner data without erasing the same account's conversation.
    // In-flight replies still require the exact current context object.
    if (failedSubmission.current?.context.ownerUid === context.ownerUid) failedSubmission.current.context = context;
    else failedSubmission.current = null;
    request.current?.abort(); request.current = null; setBusy(false);
  }, [ownerSession, historyScope]);
  function close() { if (failedSubmission.current) setQuestion(failedSubmission.current.text); request.current?.abort(); request.current = null; setBusy(false); setOpen(false); toggle.current?.focus(); }
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages, busy]);
  useEffect(() => {
    if (!open || !mobile) return;
    const previous = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open, mobile]);
  async function send() {
    const text = question.trim();
    if (!text || text.length > 1200 || busy || request.current || !available || !activeConnector || !fresh || !recordsReady || liveRecords && !profileChatConsent(context.ownerUid)) return;
    const controller = new AbortController(), source = context;
    request.current = controller; setBusy(true); setError(false);
    const payload = recordsWithheld ? { ...source, scope: "records-withheld", facts: [], limitations: ["Learning records are not shared with chat."] } : questionContext(source, text, checkpoint);
    const retry = failedSubmission.current?.context === source && failedSubmission.current.text === text ? failedSubmission.current : null;
    const prior = retry?.prior ?? messages.slice(educational ? -18 : -6);
    const submission = retry ?? { context: source, text, prior, id: `chat-${sessionState?.sharedCredits?.dayKey ?? new Date().toISOString().slice(0,10)}-${crypto.randomUUID()}`, checkpoint, loadedHistory: payload.loadedHistory };
    failedSubmission.current = submission;
    const conversation = [...prior, { role: "user" as const, text }];
    setMessages(conversation); setQuestion("");
    try {
      const answer = await activeConnector.send({ question: text, messages: (educational ? prior : conversation).map(({ role, text }) => ({ role, text })), context: { ...payload, loadedHistory: submission.loadedHistory }, checkpoint: submission.checkpoint, requestId: submission.id, ...(useRecords ? { useProfileContext: true } : {}) }, controller.signal);
      if (controller.signal.aborted || current.current !== source || request.current !== controller) return;
      if (!answer || typeof answer.text !== "string" || !answer.text.trim() || answer.text.length > 5000 ||
        !Array.isArray(answer.factIds) || answer.factIds.some(id => !(answer.facts ?? payload.facts).some(f => f.id === id))) throw new Error("Unusable response");
      const citations = answer.factIds.map(id => (answer.facts ?? payload.facts).find(f => f.id === id)!);
      pendingReveal.current = { owner: ownerSession, facts: citations };
      setSourceNotice(null);
      setMessages([...conversation, { role: "assistant", text: answer.text, answerKind: answer.answerKind, simulated: mock, citations }]);
      failedSubmission.current = null;
      if (answer.messageAllowance) setSession(previous => previous?.context === connectionContext ? { context: connectionContext, value: { ...previous.value, messageAllowance: answer.messageAllowance } } : previous);
      if (answer.sharedCredits !== undefined) setSession(previous => previous?.context === connectionContext ? { context: connectionContext, value: { ...previous.value, sharedCredits: answer.sharedCredits } } : previous);
    } catch (failure) { if (!controller.signal.aborted && current.current === source) { setError(true); setQuestion(text); setErrorText(failure instanceof ProfileChatRequestError ? failure.message : "Couldn't get a reply. Your draft is saved; retry the same message.");
      if (failure instanceof ProfileChatRequestError && failure.credits) setSession(previous => previous?.context === connectionContext ? { context: connectionContext, value: { ...previous.value, sharedCredits: failure.credits } } : previous);
    } }
    finally { if (current.current === source && request.current === controller) {
      setBusy(false); request.current = null;
    } }
  }
  const ask = useCallback((key: string, label: string) => { setCheckpoint(recordsWithheld ? undefined : key); setQuestion(recordsWithheld && !useRecords ? "What can you explain without accessing my saved learning records?" : `Explain this result: ${label}`); setOpen(true); }, [recordsWithheld, useRecords]);
  return <ChatContext.Provider value={ask}>
    <div className={`profile-layout profile-assistant-layout${open ? " chat-open" : ""}`}
      style={resize.width === undefined ? undefined : { "--profile-chat-width": `${resize.width}px` } as CSSProperties}>
      <aside ref={resize.slot} className="profile-chat-slot" aria-label="Learning Profile AI assistant">
        {!open && <button ref={toggle} type="button" className="profile-chat-tab" aria-expanded={false} aria-controls={id} onClick={() => setOpen(true)}><ProfileIcon name="chat" /><span>AI chat</span></button>}
        {open && <>
          {mobile && <button type="button" className="profile-chat-backdrop" aria-label="Close profile chat" onClick={close} />}
          <div ref={panel} id={id} className="profile-chat-panel" role={mobile ? "dialog" : "region"} aria-modal={mobile || undefined} aria-label="Ask about your learning profile"
            onKeyDown={event => {
              if (event.key === "Escape") { event.preventDefault(); close(); }
              if (event.key === "Tab" && mobile) {
                const controls = [...panel.current!.querySelectorAll<HTMLElement>("button:not(:disabled), textarea:not(:disabled), a[href]")];
                const first = controls[0], last = controls.at(-1);
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
              }
            }}>
            <header><div><ProfileIcon name="chat" /><div><h2>Learning Profile AI</h2></div></div><button className="profile-chat-collapse" type="button" onClick={close} aria-label="Collapse profile chat">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button></header>
            {mock && sessionState?.mode === "mock" && context.ownerUid && <small className="profile-chat-preview" aria-label="Preview — simulated replies">Preview</small>}
            <div ref={log} className="profile-chat-log" role="log" aria-label="Profile conversation" aria-live="polite">
              {sessionState?.sharedCredits ? <p role="status">{`AI credits remaining: ${sessionState.sharedCredits.remaining}`}</p> : context.ownerUid && <p role="status">AI credits: balance unavailable</p>}
              {liveRecords && (sessionState?.available || recovering) && !consented && <section className="profile-chat-introduction" aria-label="Welcome to Learning Profile AI">
                <strong>Your Edulience learning assistant</strong>
                <p>Ask about your learning or study strategies. Your messages and relevant saved Learning Profile details will be processed by OpenAI to personalize replies.</p>
                <p>Your choice is saved for this account in this browser. Withdraw anytime in Chat's Privacy information.</p>
                <button type="button" className="profile-chat-consent" onClick={() => setConsentError(!setProfileChatConsent(context.ownerUid!, true))}>Agree and continue</button>
                {consentError && <p role="alert">Could not save consent. Please allow browser storage before continuing.</p>}
              </section>}
              {useRecords && recordContext?.context === recordSource && recordContext.error && <div role="alert"><p>{recordContext.error}</p><button type="button" onClick={() => setRecordReload(v => v + 1)}>Retry loading results</button></div>}
              {checking ? <p role="status">Connecting…</p> : !available && unavailableReason !== "consent" && <div className="profile-chat-unavailable" role="status"><strong>Chat unavailable</strong><p>{unavailableText}</p>
                {local && context.ownerUid && unavailableReason && <button type="button" onClick={() => setCheckVersion(v => v + 1)}>{unavailableReason === "credits-read-only" ? "Check availability" : "Retry connection"}</button>}</div>}
              {(!context.ownerUid || unavailableReason === "authentication") && <a href={`${import.meta.env.BASE_URL}#/`}>Sign Up / Log In</a>}

              {available && fresh && messages.length === 0 && <p>Ask me about your learning progress, study strategies, or results.</p>}
              {fresh && messages.map((m, i) => <article className={`profile-chat-message ${m.role}`} key={i} aria-label={m.role === "user" ? "Your question" : (m.simulated ?? mock) ? "Preview response" : "AI response"}><strong>{m.role === "user" ? "You" : m.simulated && !mock ? "Assistant · Preview" : "Assistant"}</strong>{m.role === "assistant" ? <ProfileChatAnswer text={m.text} /> : <p>{m.text}</p>}
                {m.answerKind && m.answerKind !== "profile-evidence" && <small className="profile-chat-answer-kind">{kindLabels[m.answerKind]}</small>}
                {Boolean(m.citations?.length) && <div className="profile-chat-sources" role="note" aria-label="Sources"><p>Sources</p><ul>{profileSourceCitations(m.citations!).map(c => <li key={c.key}>{c.href ? <a href={c.href} onClick={event => {
                  if (c.sessionKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); reveal(c.sessionKey); }
                }}>{c.label}</a> : c.label}</li>)}</ul></div>}</article>)}
              {sourceNotice && <p role="status">{sourceNotice}</p>}
              {fresh && busy && <p role="status">Thinking…</p>}
              {fresh && error && <div role="alert"><p>{errorText}</p><button type="button" onClick={() => setQuestion([...messages].reverse().find(m => m.role === "user")?.text ?? "")}>Retry last question</button></div>}
              {liveRecords && context.ownerUid && <ProfileChatPrivacy ownerUid={context.ownerUid} />}
            </div>
            <details className="profile-chat-starters"><summary>Suggested questions</summary>{["How has my learning progressed?", "Which study methods should I try next?", "What should I focus on improving?", "Explain my latest Test Me results."].map(q => <button key={q} type="button" disabled={!available || busy || !recordsReady} onClick={() => { setQuestion(q); setCheckpoint(undefined); }}>{q}</button>)}</details>
            <form onSubmit={e => { e.preventDefault(); void send(); }}><label htmlFor={`${id}-question`}>Ask about your profile</label><textarea id={`${id}-question`} maxLength={1200} disabled={!available || busy} value={fresh ? question : ""} onChange={e => setQuestion(e.target.value)} />
              <button type="submit" disabled={!available || busy || !question.trim() || !recordsReady}>Send</button></form>
          </div>
          {!mobile && <><span id={`${id}-resize-help`} className="profile-chat-resize-help">Drag to resize, or use Left and Right arrow keys. Home selects the minimum width; End selects the maximum.</span>
            <div className="profile-chat-resize" role="separator" tabIndex={0} aria-label="Resize profile assistant" aria-orientation="vertical"
              aria-controls={id} aria-describedby={`${id}-resize-help`} aria-valuemin={resize.minimum} aria-valuemax={resize.maximum}
              aria-valuenow={resize.measured} aria-valuetext={`${resize.measured} pixels`}
              onPointerDown={resize.onPointerDown} onPointerMove={resize.onPointerMove} onPointerUp={resize.onPointerUp}
              onPointerCancel={resize.onPointerCancel} onLostPointerCapture={resize.onLostPointerCapture} onKeyDown={resize.onKeyDown} />
          </>}
        </>}
      </aside>
      <div ref={content} className="profile-content">{children}</div>
    </div>
  </ChatContext.Provider>;
}

import { useEffect, useRef, useState } from "react";
import { auth } from "../firebase";
import { subscribeToAuth } from "../services/auth";
import {
  loadAIRecommendationAccess,
  validateAIRecommendationAccess
} from "../services/aiRecommendationAccess";
import {
  loadAIRecommendation,
  saveAIRecommendation,
  validateRecommendationResult
} from "../services/aiRecommendationPersistence";
import './AISTYLE.scss';
import { getReviewedHowTo, getReviewedMethodPresentation } from "../../recommendationHowTo.js";
import { resolveRecommendationApiBase } from "../services/recommendationApi";
import StudyStrategyGift from "../components/StudyStrategyGift";
import { beginAISuggestionGift, revealAISuggestionGift } from "../services/aiSuggestionGift";

import {
  NavLink,
  Link,
  useNavigate
} from "react-router-dom";

function MethodHowTo({ name }) {
  const steps = getReviewedHowTo(name);
  return <div className="method-how-to">
    <strong>How to use it</strong>
    {steps ? <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
      : <p>Practical steps are unavailable for this saved method.</p>}
  </div>;
}

// A retry uses the original daily receipt, even after refresh or UTC rollover.
// Store only this owner's existing questionnaire, never Profile records.
export function recommendationReceipt(owner, body, dayKey, create = false) {
  try {
    const key = `edulience-ai-request-v1:${auth.app?.options.projectId ?? "configured"}:${resolveRecommendationApiBase()}:${owner?.kind === "user" ? owner.uid : "guest"}`;
    const previous = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (create === "discard") { if (previous?.body === body) sessionStorage.removeItem(key); return null; }
    if (previous?.body === body && /^recommend-\d{4}-\d{2}-\d{2}-[a-zA-Z0-9_-]{16,80}$/.test(previous.id)) return previous.id;
    if (!create) return null;
    const id = `recommend-${dayKey ?? new Date().toISOString().slice(0, 10)}-${crypto.randomUUID()}`;
    sessionStorage.setItem(key, JSON.stringify({ id, body }));
    return id;
  } catch {
    if (create === true) throw new Error("Could not safely save the recommendation request. Please check API configuration and local browser storage.");
    return null;
  }
}

export default function AIRecommendation() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  const [biggestProblem, setBiggestProblem] = useState("");
  const [methodQuestion, setMethodQuestion] = useState("");
  const [extraContext, setExtraContext] = useState("");

  const [result, setResult] = useState(null);
  const [giftDelivery, setGiftDelivery] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quotaAccess, setQuotaAccess] = useState(null);
  const [mode, setMode] = useState("standard");

  const ownerRef = useRef(null);
  const userRef = useRef(null);
  const identityVersionRef = useRef(0);
  const restoreVersionRef = useRef(0);
  const retryingSavedRequest = Boolean(ownerRef.current && recommendationReceipt(ownerRef.current, JSON.stringify({ biggestProblem, methodQuestion, extraContext, mode })));
  useEffect(() => {
    let mounted = true, pending = false;
    const refresh = async event => {
      const user = userRef.current, version = identityVersionRef.current;
      if (pending || event.type !== "focus" && event.detail?.uid !== user?.uid) return;
      pending = true;
      try { const access = await loadAIRecommendationAccess(user); if (mounted && userRef.current === user && identityVersionRef.current === version) setQuotaAccess(access); }
      catch { /* Keep the last confirmed balance; normal request handling reports errors. */ }
      finally { pending = false; }
    };
    window.addEventListener("edulience-ai-credits-changed", refresh); window.addEventListener("focus", refresh);
    return () => { mounted = false; window.removeEventListener("edulience-ai-credits-changed", refresh); window.removeEventListener("focus", refresh); };
  }, []);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = subscribeToAuth((user) => {
      const owner = user
        ? { kind: "user", uid: user.uid }
        : { kind: "guest" };
      const identityVersion =
        identityVersionRef.current + 1;
      const restoreVersion =
        restoreVersionRef.current + 1;

      identityVersionRef.current = identityVersion;
      restoreVersionRef.current = restoreVersion;
      ownerRef.current = owner;
      userRef.current = user;

      setBiggestProblem("");
      setMethodQuestion("");
      setExtraContext("");
      setResult(null);
      setGiftDelivery(null);
      setError("");
      setLoading(false);
      setQuotaAccess(null);
      setMode("standard");
      setStep(0);

      void loadAIRecommendationAccess(user)
        .then((access) => {
          if (
            mounted
            && identityVersionRef.current
              === identityVersion
          ) {
            setQuotaAccess(access);
          }
        })
        .catch((accessError) => {
          if (
            mounted
            && identityVersionRef.current
              === identityVersion
            && import.meta.env.DEV
          ) {
            console.error(
              "Could not load AI recommendation access.",
              accessError
            );
          }
        });

      void loadAIRecommendation(owner)
        .then((saved) => {
          if (
            !mounted
            || identityVersionRef.current
              !== identityVersion
            || restoreVersionRef.current
              !== restoreVersion
            || !saved
          ) {
            return;
          }

          setBiggestProblem(
            saved.inputs.biggestProblem
          );
          setMethodQuestion(
            saved.inputs.methodQuestion
          );
          setExtraContext(
            saved.inputs.extraContext
          );
          setMode(saved.mode);
          setResult(saved.result);
          setGiftDelivery(null); // Restoration is never a first AI delivery.
          setStep(4);
        })
        .catch((loadError) => {
          if (
            mounted
            && identityVersionRef.current
              === identityVersion
            && import.meta.env.DEV
          ) {
            console.error(
              "Could not restore the saved AI recommendation.",
              loadError
            );
          }
        });
    });

    return () => {
      mounted = false;
      identityVersionRef.current += 1;
      restoreVersionRef.current += 1;
      ownerRef.current = null;
      userRef.current = null;
      unsubscribe();
    };
  }, []);

  function markInteraction() {
    restoreVersionRef.current += 1;
  }

  async function handleAskAI() {
    const owner = ownerRef.current;

    if (!owner) {
      setError("Could not get an AI recommendation.");
      return;
    }

    const requestIdentityVersion =
      identityVersionRef.current;
    const inputs = {
      biggestProblem,
      methodQuestion,
      extraContext
    };
    try {
      setLoading(true);
      setError("");
      const body = JSON.stringify({ biggestProblem, methodQuestion, extraContext, mode });
      const requestId = recommendationReceipt(owner, body, quotaAccess?.dayKey, true);

      const authenticatedUser =
        owner.kind === "user"
        && auth.currentUser?.uid === owner.uid
          ? auth.currentUser
          : null;
      const idToken = authenticatedUser
        ? await authenticatedUser.getIdToken()
        : null;

      const response = await fetch(
        `${resolveRecommendationApiBase()}/api/recommend`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Edulience-Recommendation-Request-Id": requestId,
            ...(idToken
              ? { Authorization: `Bearer ${idToken}` }
              : {}),
          },
          body,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        const isAccessRejection = new Set([
          "ai_daily_quota_exceeded",
          "ai_deep_requires_premium",
          "ai_deep_daily_quota_exceeded"
        ]).has(data?.code);
        const rejectedAccess =
          isAccessRejection
            ? validateAIRecommendationAccess(data)
            : null;
        if (isAccessRejection) recommendationReceipt(owner, body, undefined, "discard");

        if (
          rejectedAccess
          && identityVersionRef.current
            === requestIdentityVersion
        ) {
          setQuotaAccess(rejectedAccess);

          if (data?.code === "ai_deep_requires_premium") {
            setMode("standard");
          }
        }

        const safeMessage =
          data?.code === "ai_deep_requires_premium"
          || data?.code
            === "ai_deep_daily_quota_exceeded"
          || data?.code === "ai_daily_quota_exceeded"
            ? data.error
            : "Could not get an AI recommendation.";

        throw new Error(safeMessage);
      }

      const validatedResult =
        validateRecommendationResult(data);

      if (!validatedResult) {
        throw new Error(
          "The recommendation response was malformed."
        );
      }

      if (
        identityVersionRef.current
          !== requestIdentityVersion
      ) {
        return;
      }

      setResult(validatedResult);
      window.dispatchEvent(new CustomEvent("edulience-ai-credits-changed", { detail: { uid: userRef.current?.uid } }));
      const giftId = beginAISuggestionGift(owner, requestId, data.replayed === true);
      setGiftDelivery(giftId ? { owner, id: giftId } : null);
      setStep(4);

      void loadAIRecommendationAccess(userRef.current)
        .then((access) => {
          if (
            identityVersionRef.current
              === requestIdentityVersion
          ) {
            setQuotaAccess(access);
          }
        })
        .catch((accessError) => {
          if (import.meta.env.DEV) {
            console.error(
              "Could not refresh AI recommendation access.",
              accessError
            );
          }
        });

      try {
        await saveAIRecommendation(
          owner,
          inputs,
          validatedResult,
          mode
        );
      } catch (saveError) {
        if (import.meta.env.DEV) {
          console.error(
            "Could not save the AI recommendation.",
            saveError
          );
        }
      }
    } catch (err) {
      console.error(err);
      const serverMessage = err instanceof Error
        ? err.message
        : "";
      const safeServerMessages = new Set([
        "Deep Recommendation requires Premium",
        "Daily Deep Recommendation limit reached",
        "Daily recommendation limit reached"
      ]);
      setError(
        safeServerMessages.has(serverMessage)
          ? serverMessage
          : "Could not get an AI recommendation."
      );
    } finally {
      setLoading(false);
    }
  }

  function restart() {
    markInteraction();
    setBiggestProblem("");
    setMethodQuestion("");
    setExtraContext("");
    setResult(null);
    setGiftDelivery(null);
    setError("");
    setMode("standard");
    setStep(0);
  }

  return (
    <section className="ai-adviser" id="AI-recommendation">
      <div className="ai-container" id="aiinner">
        <h1>Edulience's suggestion</h1>

        {!result && (
          <div className="progress">
            <span className={step >= 1 ? "active" : ""}></span>
            <span className={step >= 2 ? "active" : ""}></span>
            <span className={step >= 3 ? "active" : ""}></span>
          </div>
        )}

        <div className="ai-card">

          {step === 0 && (
            <div className="question">
              <span className="question-number">
                  Introduction
              </span>

              <h2>
                Find your study methods
              </h2>
              <p>
                Tell Edulience what you're studying, want to improve, your current study situation. Get 3 suitable study-method suggestions and a practical study plan in 1–2 minutes.
              </p>

              <div className="button-area">
                <button
                  className="primary-button"
                  onClick={() => {
                    markInteraction();
                    setStep(1);
                  }}
                >
                  Start →
                </button>
              </div>
            </div>
          )}


          {/* QUESTION 1 */}

          {step === 1 && (
            <div className="question">
              <span className="question-number">
                Question 1 of 3
              </span>

              <h2>
                What is your biggest study problem?
              </h2>

              <textarea
                value={biggestProblem}
                onChange={(e) => {
                  markInteraction();
                  setBiggestProblem(e.target.value);
                }}
                placeholder="I get distracted easily and forget what I study..."
              />

              <div className="button-area">
                <button
                  className="secondary-button"
                  onClick={() => {
                    markInteraction();
                    setStep(0);
                  }}
                >
                  ← Back
                </button>

                <button
                  className="primary-button"
                  disabled={!biggestProblem.trim() || biggestProblem.length < 16 || biggestProblem.length > 300}
                  onClick={() => {
                    markInteraction();
                    setStep(2);
                  }}
                >
                  Continue →
                </button>
              </div>
            </div>
          )}


          {/* QUESTION 2 */}

          {step === 2 && (
            <div className="question">
              <span className="question-number">
                Question 2 of 3
              </span>

              <h2>
                What do you need from Edulience's SSS or study hack?
              </h2>

              <textarea
                minLength="10" 
                maxlength="300" 
                value={methodQuestion}
                onChange={(e) => {
                  markInteraction();
                  setMethodQuestion(e.target.value);
                }}
                placeholder="Which study methods would work best for me?"
              />

              <div className="button-area">
                <button
                  className="secondary-button"
                  onClick={() => {
                    markInteraction();
                    setStep(1);
                  }}
                >
                  ← Back
                </button>

                <button
                  className="primary-button"
                  disabled={!methodQuestion.trim() || methodQuestion.length < 16 || methodQuestion.length > 300}
                  onClick={() => {
                    markInteraction();
                    setStep(3);
                  }}
                >
                  Continue →
                </button>
              </div>
            </div>
          )}


          {/* QUESTION 3 */}

          {step === 3 && (
            <div className="question">
              <span className="question-number">
                Question 3 of 3
              </span>

              <h2>
                Tell us a little more about how you study
              </h2>

              <textarea
            
                value={extraContext}
                onChange={(e) => {
                  markInteraction();
                  setExtraContext(e.target.value);
                }}
                placeholder="I mainly study from textbooks and videos..."
              />

              {quotaAccess?.plan === "premium" && (
                <fieldset className="recommendation-mode-selector">
                  <legend>Recommendation mode</legend>

                  <label
                    className={
                      mode === "standard"
                        ? "mode-option selected"
                        : "mode-option"
                    }
                  >
                    <input
                      type="radio"
                      name="recommendation-mode"
                      value="standard"
                      checked={mode === "standard"}
                      onChange={() => setMode("standard")}
                    />
                    <span>
                      <strong>Standard Recommendation</strong>
                      Fast, personalized study methods.
                    </span>
                  </label>

                  <label
                    className={
                      `mode-option${
                        mode === "deep" ? " selected premium" : ""
                      }${
                        quotaAccess.deep.available
                          ? ""
                          : " unavailable"
                      }`
                      
                    }
                  >
                    <input
                      type="radio"
                      name="recommendation-mode"
                      value="deep"
                      checked={mode === "deep"}
                      disabled={!quotaAccess.deep.available}
                      onChange={() => setMode("deep")}
                    />
                    <span>
                      <strong>PREMIUM Recommendation</strong>
                      More detailed reasoning and personalized planning.
                      <small>
                        {quotaAccess.deep.available
                          ? `${quotaAccess.deep.remaining} Deep Recommendation${
                              quotaAccess.deep.remaining === 1
                                ? ""
                                : "s"
                            } remaining today`
                          : "0 Deep Recommendations remaining today"}
                        {!quotaAccess.deep.available && (
                          <>
                            {" "}
                            {quotaAccess.remaining === 0
                              ? "Unavailable because today's total recommendation limit is reached."
                              : "Unavailable because today's Deep Recommendation has been used."}
                          </>
                        )}
                      </small>
                    </span>
                  </label>
                </fieldset>
              )}

              <div className="button-area">
                <button
                  className="secondary-button"
                  onClick={() => {
                    markInteraction();
                    setStep(2);
                  }}
                >
                  ← Back
                </button>

                <button
                  className="primary-button ai-submit"
                  onClick={handleAskAI}
                  disabled={
                    loading
                    || quotaAccess?.remaining === 0 && !retryingSavedRequest
                    || (
                      mode === "deep"
                      && quotaAccess?.deep.available === false && !retryingSavedRequest
                    )
                  }
                >
                  {loading
                    ? "Finding your methods..."
                    : mode === "deep"
                      ? "Get my Deep Recommendation"
                      : "Get my Recommendation"}
                </button>
              </div>
            </div>
          )}


          {/* ERROR */}

          {error && (
            <p className="error-message">
              {error}
            </p>
          )}


          {/* AI RESULT */}

          {step === 4 && result && (
            <StudyStrategyGift owner={ownerRef.current} identity={giftDelivery?.id ?? "restored"}
              active={Boolean(giftDelivery && giftDelivery.owner === ownerRef.current)}
              methodName={result.recommended_methods.map(method => method.name).join(", ")}
              onReveal={() => {
                if (!giftDelivery || giftDelivery.owner !== ownerRef.current ||
                  (giftDelivery.owner.kind === "user" ? auth.currentUser?.uid !== giftDelivery.owner.uid : auth.currentUser !== null)) return false;
                revealAISuggestionGift(giftDelivery.owner, giftDelivery.id);
                return true;
              }}>
            <div className="ai-results">

              <span className="result-label">
                {mode === "deep"
                  ? "YOUR DEEP EDULIENCE PLAN"
                  : "YOUR EDULIENCE PLAN"}
              </span>

              <h2>Your Study Situation</h2>

              <p className="problem-summary">
                {result.user_problem}
              </p>


              <h2>Recommended Methods</h2>

              <div className="recommendations">
                {result.recommended_methods.map(
                  (savedMethod, index) => {
                    const method = getReviewedMethodPresentation(savedMethod);
                    return (
                    <article
                      className="method-card"
                      key={method.name}
                    >
                      <span className="method-number">
                        0{index + 1}
                      </span>

                      <div>
                        <h3>{method.name}</h3>

                        <span className="method-branch">
                          {method.branch}
                        </span>

                        <p>
                          <strong>Why this fits you</strong>
                          {method.reason}
                        </p>

                        <MethodHowTo name={method.name} />

                        <p className="warning">
                          <strong>Keep in mind</strong>
                          {method.warning}
                        </p>
                      </div>
                    </article>
                    );
                  }
                )}
              </div>


              <div className="study-plan">
                <h2>Your Study Plan</h2>
                <p>{result.study_plan}</p>
              </div>


              <div className="final-note">
                <p>{result.final_note}</p>
              </div>
              
              <button
                type="button"
                className="restart-button"
                onClick={() => navigate("/training/assessment")}
              >
                Apply Methods →
              </button>

              <button
                className="restart-button"
                onClick={restart}
              >
                Start Again
              </button>

            </div>
            </StudyStrategyGift>
          )}

        </div>
      </div>
    </section>
  );
}

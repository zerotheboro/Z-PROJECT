import { auth } from "../firebase";
import { resolveRecommendationApiBase } from "./recommendationApi";

export type PreviewQuestion = { id: string; question: string; options: readonly string[]; diagram?: unknown };
export type PreviewTopic = {
  id: string; title: string; passages: import("../quiz/economics9708/learningPassages").EconomicsLearningPassage[];
  methods: string[];
  suggestion: { status: string; recommendation?: { methodId: string; objectiveLabel: string; explanation: string }; researchExplanation?: string } | null;
  forms: { initial: PreviewQuestion[]; mini: PreviewQuestion[][]; immediate: PreviewQuestion[]; delayed: PreviewQuestion[] };
  practice: PreviewQuestion[];
};
export type PreviewJourney = { previewOnly: true; protocolVersion: string; assessmentReview: string; group: "A" | "B";
  schedule: { slot: number; topicId: string; encounter: number; opensDay: number; closesDay: number }[];
  topics: PreviewTopic[] };

async function previewRequest<T>(uid: string, path: string, body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid || user.isAnonymous) throw new Error("Sign in to open this private preview.");
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error("Account changed. Reload the preview.");
  const response = await fetch(`${resolveRecommendationApiBase()}/api/experiment-preview/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    credentials: "omit"
  });
  if (auth.currentUser !== user) throw new Error("Account changed. Reload the preview.");
  if (!response.ok) throw new Error(response.status === 404 ? "Private preview is unavailable for this account." :
    response.status === 401 ? "Please sign in again." : "Private preview could not be loaded.");
  return response.json() as Promise<T>;
}

export const ownerPreviewAccess = (uid: string) => previewRequest<{ available: true; previewOnly: true }>(uid, "access");
export const ownerPreviewJourney = (uid: string, group: "A" | "B") => previewRequest<PreviewJourney>(uid, `journey?group=${group}`);
export const ownerPreviewCheck = (uid: string, topicId: string, phase: string, answers: Record<string, string>) =>
  previewRequest<{ previewOnly: true; correct: number; total: number; acceptedEvidence: false; normalTrainingWrites: 0 }>(
    uid, "check", { topicId, phase, answers });

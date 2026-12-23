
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

async function previewRequest<T>(path: string, body?: unknown): Promise<T> {
  if (!import.meta.env.DEV || import.meta.env.PROD || !["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    throw new Error("The experiment preview is available only on local development.");
  }
  const response = await fetch(`/api/experiment-preview/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    credentials: "same-origin"
  });
  if (!response.ok) throw new Error(response.status === 404 ? "Local preview is unavailable." :
    "Local preview could not be loaded.");
  return response.json() as Promise<T>;
}

export const ownerPreviewAccess = () => previewRequest<{ available: true; previewOnly: true }>("access");
export const ownerPreviewJourney = (group: "A" | "B") => previewRequest<PreviewJourney>(`journey?group=${group}`);
export const ownerPreviewCheck = (topicId: string, phase: string, answers: Record<string, string>) =>
  previewRequest<{ previewOnly: true; correct: number; total: number; acceptedEvidence: false; normalTrainingWrites: 0 }>(
    "check", { topicId, phase, answers });

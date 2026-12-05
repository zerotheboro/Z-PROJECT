import ActiveRecallExperiment from "../src/quiz/experiments/ActiveRecallExperiment";
import FeynmanExperiment from "../src/quiz/experiments/FeynmanExperiment";
import OneSentenceExperiment from "../src/quiz/experiments/OneSentenceExperiment";
import DivideStepsExperiment from "../src/quiz/experiments/DivideStepsExperiment";
import CaptureCreateExperiment from "../src/quiz/experiments/CaptureCreateExperiment";
import { getMethodDefinition } from "../src/quiz/methodRegistry";
import type { EconomicsLearningPassage } from "../src/quiz/economics9708/learningPassages";
import type { MultipleChoiceQuestion } from "../src/quiz/methodEngineTypes";
import type { MethodExperimentResult, TrainingMethodId } from "../src/quiz/type";

// Reuse the actual procedures, question renderer, reflection and result contract.
// Only the private content adapter differs: outcome items never enter a Lab.
// Optional study timers are omitted in this protocol; normal Training is intact.
export default function ResearchLab({ method, title, passages, questions, referenceSteps, onComplete }: {
  method: TrainingMethodId; title: string; passages: EconomicsLearningPassage[];
  questions: MultipleChoiceQuestion[]; referenceSteps: string[]; onComplete: (result: MethodExperimentResult) => void;
}) {
  const definition = getMethodDefinition(method);
  const props = { method, category: definition.category, name: definition.name, onComplete };
  const common = { title, topic: title, questions };
  const content = passages.map(p => `${p.heading ?? p.title}: ${p.text}`).join("\n\n");
  switch (method) {
    case "active-recall": return <ActiveRecallExperiment {...props} data={{ ...common, facts: passages.map(p => p.text) }} />;
    case "feynman": return <FeynmanExperiment {...props} data={{ ...common, explanation: content }} />;
    case "one-sentence": return <OneSentenceExperiment {...props} data={{ ...common, explanation: content }} />;
    case "divide-steps": return <DivideStepsExperiment {...props} data={{ ...common, overview: content, referenceSteps }} />;
    case "capture-create": return <CaptureCreateExperiment {...props} data={{ ...common, content }} />;
    default: return <p role="alert">No reviewed compatible procedure is available. Please decline this activity.</p>;
  }
}

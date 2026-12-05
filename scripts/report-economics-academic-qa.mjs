import {build} from 'esbuild';
import {writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
if(process.env.NODE_ENV!=='test'||!process.env.NODE_OPTIONS?.includes('no-dotenv.cjs')) throw new Error('Use the sanitized offline runner.');
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:
  'export * from "./src/quiz/economics9708/packs"; export * from "./src/quiz/economics9708/questionTasks"; export * from "./src/quiz/economics9708/learningPillars";'},bundle:true,packages:'external',platform:'node',format:'esm',write:false});
await mkdir('dist-stage2',{recursive:true}); await writeFile('dist-stage2/academic-report-api.mjs',bundle.outputFiles[0].text);
const api=await import('../dist-stage2/academic-report-api.mjs');
const groups=[
 ['classification-boundary', 'Classifying a contextual example or contrasting two categories may be Understand, Apply or Compare; retain the current operation pending independent review.',
  ['1.3-lab-9','1.3-lab-19','1.3-lab-23','1.3-verification-6','1.3-verification-9','1.3-verification-13','1.5-understanding-1','1.5-lab-7','1.5-lab-11','1.5-lab-20','1.6-lab-13','1.6-verification-14','2.3-lab-3','2.3-lab-15']],
 ['composite-answer-cueing', 'The intended answer combines arithmetic and interpretation. Some distractors permit elimination by sign/category before completing the arithmetic; a correct selection does not independently prove both operations.',
  ['2.2-lab-2','2.2-verification-2','2.2-verification-10','2.3-lab-12']],
 ['geometry-secondary', 'Text supplies intercepts and quantity, not a displayed figure. Calculate is primary; review how much independent interpretation is demonstrated by the geometric setup. Do not call this a separate diagram-interpretation score.',
  ['2.5-lab-2','2.5-lab-3','2.5-lab-13','2.5-lab-14','2.5-lab-25','2.5-lab-26','2.5-verification-2','2.5-verification-3','2.5-verification-11','2.5-verification-12','2.5-verification-15']],
 ['zero-surplus-operation', 'The equality of willingness and payment implies zero surplus. Understand, interpretation of equality, or trivial calculation are plausible; keep the current label pending rubric review.', ['2.5-lab-8','2.5-lab-20']],
 ['joint-objective-scope', 'The correct key and the distractors address different concepts. Review whether every retained joint objective is actually assessed; no isolated objective marks may be inferred.', ['1.6-verification-2','1.6-verification-5','2.2-lab-8']],
 ['public-good-assumptions', 'National defence is a standard pure-public-good example in the stated simplified model, but non-rivalry alone would not establish non-excludability.', ['1.6-verification-1']]
];
const notes=new Map();
for(const [category,reason,ids] of groups) for(const short of ids){ const id=`ec9708-${short}-v1`; const list=notes.get(id)??[]; list.push({category,reason}); notes.set(id,list); }
const questions=api.economicsPacks.flatMap(p=>[
  ['memory',p.baselineMemory],['understanding',p.baselineUnderstanding],['lab',p.lab],['verification',p.verification]
].flatMap(([phase,qs])=>qs.map(q=>{
  const original=api.classifyEconomicsQuestion(q.id,p.version,api.LEGACY_PILLAR_TAXONOMY_VERSION), current=api.classifyEconomicsQuestion(q.id,p.version);
  const oldObjectives=api.assessedQuestionObjectives(q,api.LEGACY_PILLAR_TAXONOMY_VERSION), objectives=api.assessedQuestionObjectives(q,api.PILLAR_TAXONOMY_VERSION);
  const {version:_old,...oldTask}=original,{version:_new,...newTask}=current;
  const taskChanged=JSON.stringify(oldTask)!==JSON.stringify(newTask), objectivesChanged=JSON.stringify(oldObjectives)!==JSON.stringify(objectives);
  return {questionId:q.id,topicId:p.topicId,phase,question:q.question,options:q.options,correctAnswer:q.correct,
    diagram:q.diagram??null,originalObjectives:oldObjectives,assessedObjectives:objectives,originalClassification:original,classification:current,
    taskChanged,objectivesChanged,reviewStatus:notes.has(q.id)?'HUMAN_REVIEW_REQUIRED':'REVIEWED_BY_ASSISTANT_NOT_INDEPENDENT_APPROVAL',
    findings:notes.get(q.id)??[],correctionReason:api.ACADEMIC_TASK_CORRECTIONS[q.id]?.reason??(objectivesChanged?'Remove an objective not required to obtain the keyed answer.':taskChanged?'The composite key requires interpreting the calculated coefficient as well as calculating it.':null)};
})));
const resolutions={
 '1.3.1':'Existing examples classify resources. Add a reviewed resource-choice/consequence task if standalone Apply evidence is required.',
 '1.3.2':'Examples distinguish human/physical capital but do not test a resource-investment decision. New applied assessment needed.',
 '1.4.1':'System recognition is not by itself a policy-outcome application. Add a reviewed decision/consequence scenario.',
 '1.5.2':'Trade-off ratios and shape explanations do not independently assess an applied production decision. New applied material needed.',
 '1.6.1':'Examples classify scarce/private goods or reject invalid claims. Add a decision/consequence task for standalone Apply evidence.',
 '2.1.2':'Common-price aggregation is calculated and the rule recalled. Conceptual understanding is embedded in market-entry examples, not separately scored. Add an explanatory item only if isolated Understand evidence is needed.',
 '2.1.6':'ec9708-2.1-verification-4-v1 actually shows a supply shift and assesses its cause: Apply primary, Interpret secondary. Integrated interpretation already exists; add a direct diagram-reading item only for a separate primary Interpret observation.',
 '2.2.1':'Definitions/formula identification are recalled; no standalone explanation of the measures is assessed. Add a conceptual distinction/explanation item.',
 '2.2.2':'Contextual percentage-ratio arithmetic remains Calculate. Add a justified choice of estimate/procedure in a decision context for standalone Apply.',
 '2.2.3':'Interpret questions embed Understand; corrected composite keys also retain Interpret secondary. Application to a new market outcome still needs material. Separate conceptual explanation is needed only for isolated Understand evidence.',
 '2.2.4':'Recall/classification of elasticity values does not directly explain responsiveness. Add a conceptual explanation item.',
 '2.2.7':'Existing questions compute price times quantity; they do not directly connect a PED coefficient to expenditure direction. Recall is embedded in calculation, but conceptual and applied PED-revenue questions are genuinely missing.',
 '2.3.1':'PES definition is recalled and coefficient meaning interpreted, with Understand secondary. Add a conceptual explanation/distinction item for standalone Understand evidence.',
 '2.3.2':'PES calculations and rearrangements are not automatically Apply. New decision-oriented material needed for isolated Apply.',
 '2.4.3':'Existing linked-market examples ask students to name the relationship after its effect is given. A new task predicting the second-market consequence is needed for standalone Apply.'
};
const coverage=api.economicsPillarCoverage();
const hash=createHash('sha256').update(JSON.stringify(api.economicsPacks)).digest('hex');
if(hash!=='9a51db05abba373ec8482905c9e980d08c2809cc3649ba6d3c5350d1b77db7a2'||questions.length!==432||new Set(questions.map(q=>q.questionId)).size!==432||coverage.orphanQuestionIds.length) throw new Error('Source changed or incomplete review.');
const report={schemaVersion:1,reviewDate:'2026-11-20',reviewAuthority:'Assistant academic/technical review; independent human academic approval NOT established',
 syllabusReference:'https://www.cambridgeinternational.org/Images/697423-2026-2028-syllabus.pdf',classificationVersion:api.PILLAR_TAXONOMY_VERSION,
 sourceCatalogSha256:hash,questionCount:questions.length,correctedQuestions:questions.filter(q=>q.taskChanged||q.objectivesChanged).map(q=>q.questionId),
 ambiguousQuestions:questions.filter(q=>q.findings.length).map(q=>q.questionId),
 originalCoverageGapReview:Object.entries(resolutions).map(([id,resolution])=>({objectiveId:`ec9708-objective-${id}`,resolution})),
 currentPrimaryCoverageGaps:coverage.objectives.filter(o=>o.missingAssessmentPillars.length).map(o=>({objectiveId:o.objectiveId,missing:o.missingAssessmentPillars})),
 suitability:{incorrectExecutableMappingsFound:0,limits:['Method suitability is reviewed curriculum compatibility, not evidence of individual effectiveness.',
 'Calculate currently has only Divide Steps as an eligible reviewed procedure; adding another method requires real mapped content.',
 'Recall alone does not establish interpretation or application; the existing explanation identifies additional objective tasks.',
 'Compare/Evaluate selected-choice questions do not demonstrate a constructed justified evaluation.',
 'Frozen v1 pins reproduce v1 classification; mixed classification versions cannot drive exploratory cross-topic transfer.']},questions};
await writeFile('ECONOMICS_SIX_PILLAR_ACADEMIC_QA.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({reviewed:questions.length,corrections:report.correctedQuestions.length,ambiguous:report.ambiguousQuestions.length,gaps:report.currentPrimaryCoverageGaps.length,sourceHash:hash}));

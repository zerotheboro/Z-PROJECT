> Later reading and Memory Palace refinements, current list counts and validation results are recorded in [ECONOMICS_UNIVERSAL_READING_MEMORY_PALACE.md](ECONOMICS_UNIVERSAL_READING_MEMORY_PALACE.md). This document retains the earlier visual-coverage audit.

# Economics mobile reading and complementary-visual audit

Updated 14 November 2026. This report supersedes the earlier 20-visual / 23-text-only coverage result.

## Scope and result

- 43 existing objective IDs and exact registry titles individually reviewed; 43 passages structurally improved.
- Complete original factual text retained in the original order. Semantic block text reconstructs the exact complete original-plus-reviewed-context string; a runtime assertion and per-objective tests enforce this.
- 14 objectives use genuine lists for definitions/classifications/determinants; 29 retain prose. Short headings and selective bold terminology support scanning without turning causal explanations into bullet lists.
- 41 objectives now have complementary instructional visuals; two remain text-only for the documented reasons below.
- Seven suitable original PNGs are reused, and 13 original plotted/process SVG diagrams added. The 32 rejected paragraph/definition-card SVGs remain removed; none was restored.

## Actual causes and corrections

The existing presentation still concatenated each original note and its context into one uninterrupted paragraph. It also placed the whole set of diagrams at the beginning of a source pane, rather than by the paragraph that explained each image. These problems remained even after the earlier page-level mobile spacing fixes.

`passageStructure.ts` explicitly reviews all 43 objectives and chooses prose or list structure per concept. `EconomicsReadingPassage.tsx` renders ordinary selectable HTML paragraphs, lists, short headings and selective strong text. Source sentences and punctuation retain their order; formatting does not become evidence or change assessment data.

`EconomicsStudyLayout.tsx` places a figure with its corresponding instructional block. Shared figures appear once within a reading pane, including panes split across flashcards. Each figure stays in the same float context as its text; later lines use the full width below it. No Topic Reference, duplicate source summary, supplementary panel or new activity step is introduced.

Mobile source panes now use a smaller fluid reading inset (0.375rem to 0.75rem), rather than adding the full panel inset again. Body text remains approximately 16-17px at the normal root size with 1.55 line-height. Paragraph/list spacing and new reading subheadings are compact. Existing 5.5rem navbar clearance remains. CSS calculations leave over 80% of a 320px screen for the common two-level reading path; these are calculations, not measured browser widths.

The previously approved selector/internal-scrollbar rules are unchanged. Desktop general styles retain the same 263-rule hash as before this reading task. New desktop rules are scoped to the instructional hierarchy and per-objective figure flow. Small-screen figures stack above their own explanation, retain aspect ratio, and have attached captions.

## Original complementary diagrams

| Asset | What the geometry teaches |
|---|---|
| `demerit-information.svg` | The reversed perceived/informed quantity relationship shows underestimated private costs. |
| `enterprise-outcomes.svg` | Paired revenue/cost bars show illustrative profit +20 and loss -30 without assigning probabilities. |
| `factor-flows.svg` | Opposing resource/reward arrows between four factors and a productive firm; not a list of definitions. |
| `goods-matrix.svg` | Rivalry/excludability cells with bread, pay TV, open-sea fish and national-defence visual examples. |
| `linked-markets.svg` | Together/alternative links, a derived-input arrow, and a joint-output branch. |
| `market-demand-sum.svg` | Three plotted demand curves show 2 + 3 = 5 units at the SAME price 4. |
| `merit-information.svg` | Perceived/informed demand and quantities at a common price show underestimated benefits. |
| `ped-along-demand.svg` | A, B and C on Q = 100 - P illustrate changing point |PED| (4, 1, 0.25) at constant slope. |
| `ped-expenditure.svg` | Demand points and actual P x Q rectangles show 10 x 100 versus 11 x 80. |
| `pes-responses.svg` | Three correctly intercepted supply curves meet at A. Their PES values AT A are 2, 1, 0.5; only the unit-elastic line passes through the origin. |
| `ppc-capacity.svg` | Two actual PPC frontiers and an outward arrow on Wine/Apples axes. |
| `specialisation-chain.svg` | Mixing -> baking -> packing, including the downstream consequence of an interrupted stage. |
| `surplus-calculation.svg` | Straight D/S curves and shaded triangles support exact base-20/height-4 area calculations. |

All numerical charts are clearly illustrative teaching examples, not student records or reviewed equivalent assessment forms. Their labels are not paragraphs copied into images. New figures contain geometric primitives and concise labels, are self-contained, and have title/description/alt text. Label bounds were checked locally; asset previews were inspected separately from browser QA.

## Objective-by-objective review

?Preserved? means the complete existing factual note remains in its original order. ?HTML? is the actual main reading surface, not a separate visual explanation. Each row is tested independently; real-browser acceptance is not inferred from these tests.

| Exact objective ID and title | HTML structure | Complementary visual | Complete content | Result / limitation |
|---|---|---|---|---|
| `ec9708-objective-1.3.1` Identify the factors of production | 2 paragraphs, 1 list | `1-3-factors-of-production.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.3.2` Distinguish human and physical capital | 1 paragraph, 1 list | `1-3-factors-of-production.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.3.3` Associate factors with their rewards | 3 paragraphs, 1 list | `factor-flows.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.3.4` Explain division of labour and specialisation | 2 paragraphs | `specialisation-chain.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.3.5` Explain entrepreneurship and uncertainty | 2 paragraphs | `enterprise-outcomes.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.4.1` Distinguish allocation decisions in economic systems | 1 paragraph, 1 list | `1-4-economic-systems.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.4.2` Explain allocation through prices and planning | 3 paragraphs | `1-4-economic-systems.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.5.1` Define and interpret the PPC boundary | 2 paragraphs | `1-5-ppc.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.5.2` Explain opportunity cost and PPC shape | 2 paragraphs | `1-5-ppc.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.5.3` Explain changes in productive capacity | 2 paragraphs | `ppc-capacity.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.5.4` Distinguish utilisation from capacity | 2 paragraphs | `1-5-ppc.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.6.1` Distinguish free and private goods | 1 paragraph, 1 list | `goods-matrix.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.6.2` Explain public-good characteristics | 1 paragraph, 1 list | `goods-matrix.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.6.3` Explain merit-good under-consumption | 2 paragraphs | `merit-information.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-1.6.4` Explain demerit-good over-consumption | 2 paragraphs | `demerit-information.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.1` Define effective demand | 2 paragraphs | `2-1-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.2` Aggregate individual quantities | 2 paragraphs | `market-demand-sum.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.3` Explain determinants of demand | 3 paragraphs, 1 list | `2-4-interaction-of-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.4` Explain determinants of supply | 3 paragraphs, 1 list | `2-4-interaction-of-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.5` Interpret demand shifts | 2 paragraphs | `2-4-interaction-of-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.6` Interpret supply shifts | 2 paragraphs | `2-4-interaction-of-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.1.7` Distinguish shifts from movements | 2 paragraphs | `2-1-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.1` Define PED, YED and XED | 1 paragraph, 1 list | `2-2-yed-xed.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.2` Calculate elasticity with consistent percentage bases | 2 paragraphs | `ped-expenditure.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.3` Interpret elasticity signs and magnitudes | 1 paragraph, 1 list | `2-2-yed-xed.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.4` Classify responsiveness | 1 paragraph, 1 list | `ped-along-demand.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.5` Distinguish slope from elasticity | 3 paragraphs | `ped-along-demand.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.6` Explain determinants of elasticity | 1 paragraph, 1 list | `2-2-yed-xed.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.7` Relate PED to expenditure | 2 paragraphs | `ped-expenditure.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.2.8` Apply elasticity estimates with limitations | 2 paragraphs | Text-only | Preserved | The objective concerns transfer and limitations of estimates. No comparable estimates or forecast data are supplied; a plotted forecast would imply unsupported numbers. Case-based prose and the existing elasticity diagrams give context without that implication. |
| `ec9708-objective-2.3.1` Define PES | 2 paragraphs | `pes-responses.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.3.2` Calculate PES | 2 paragraphs | `pes-responses.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.3.3` Interpret PES coefficients | 1 paragraph, 1 list | `pes-responses.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.3.4` Explain supply responsiveness constraints | 2 paragraphs | `pes-responses.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.3.5` Apply PES to capacity and time | 2 paragraphs | `pes-responses.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.4.1` Explain equilibrium and disequilibrium | 2 paragraphs | `2-1-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.4.2` Explain adjustment after demand and supply changes | 2 paragraphs | `2-4-interaction-of-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.4.3` Distinguish linked markets | 1 paragraph, 1 list | `linked-markets.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.4.4` Explain the functions of prices | 2 paragraphs | `2-1-demand-and-supply.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.5.1` Define and interpret consumer surplus | 2 paragraphs | `2-5-consumer-producer-surplus.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.5.2` Define and interpret producer surplus | 2 paragraphs | `2-5-consumer-producer-surplus.png` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.5.3` Calculate and explain changes in surplus | 2 paragraphs | `surplus-calculation.svg` | Preserved | Content/DOM reviewed; browser NOT VERIFIED |
| `ec9708-objective-2.5.4` Explain elasticity and surplus relationships | 2 paragraphs | Text-only | Preserved | This cautions that elasticity alone cannot rank surplus changes. No common starting curves, intercepts and shock sizes are supplied for a comparative chart. Reusing one diagram as a general ranking would undermine that caution; existing CS/PS and numerical-area illustrations remain available in the same topic. |

## Text-only decisions

- `ec9708-objective-2.2.8`: The objective concerns transfer and limitations of estimates. No comparable estimates or forecast data are supplied; a plotted forecast would imply unsupported numbers. Case-based prose and the existing elasticity diagrams give context without that implication.
- `ec9708-objective-2.5.4`: This cautions that elasticity alone cannot rank surplus changes. No common starting curves, intercepts and shock sizes are supplied for a comparative chart. Reusing one diagram as a general ranking would undermine that caution; existing CS/PS and numerical-area illustrations remain available in the same topic.

## Method restrictions and evidence boundaries

- All existing whole-topic choices, supported method allocations, question counts/answers, scores, quotas, timers, interruptions, stored drafts and evidence interfaces remain unchanged.
- Actual mapped reading panes are exercised across all nine topics for 20 ordinary methods. Five-Minute Delay is covered separately through its full lifecycle. This does not imply one short session covers every objective.
- 2x Video Lab and Match remain video-only. No images or instructional passage blocks are mounted there.
- Doodling retains its original two-column desktop reading/canvas workspace and single-column mobile stack. Existing PNG illustrations remain compact; detailed vector diagrams stack INSIDE the reading column so their labels are not squeezed into a tiny cell. The drawing canvas and its event handling are unchanged.
- Five-Minute Delay removes the whole reading surface before the wait. Wall Stare remains rest-first, with no injected teaching during active rest.
- Baseline and independent question/verification surfaces receive no new teaching material. Existing assessed SVGs and original question banks are unchanged.
- Canonical source notes and content IDs/versions remain unchanged. Formatting preserves source text for the existing presentation capture. New illustrations do not create accepted performance evidence, and historical records do not prove exposure to these new diagrams.
- The original misleading PES PNG is retained on its pre-existing legacy Baseline path because Baseline changes are outside scope. Eligible Method Lab reading uses the new correct PES plot; this report does not endorse that older image.

## Automated and visual verification

- Initial structure run: 159/159 checks passed.
- Broader reading/responsive/evidence run: 374/374 passed, including 48 new complementary-visual checks.
- Diagram-specific checks derive the actual plotted PES coefficients, demand addition and surplus triangle areas from SVG coordinates.
- Additional Economics pack, mapping and Interleaving compatibility suites: 145/145 passed. The broader and compatibility runs cover 519 unique tests in total.
- Frontend typecheck: zero errors.
- Frontend production build: passed (433 modules, 27.73 seconds). Vite retains its large-chunk warning; no build failure.
- Changed-file whitespace check: passed.
- CSS/DOM matrix: 320x568, 360x640, 390x844, 430x932, 568x320, 844x390, 960x540. Desktop contracts: 1024x768, 1280x800, 1440x900. These are explicitly not browser reflow/screenshot tests.
- Real browser/mobile/desktop visual QA: **NOT VERIFIED**. Automatic approval review rejected another browser-availability check because the host had already been unavailable and repeated unsafe browser-control retries were prohibited. No workaround or retry followed.
- No owner comparison screenshots were included in this attachment directory (only the instruction text was present), so direct visual comparison with Save My Exams screenshots was not performed. No screenshots of the running app are claimed.

## Exact remaining manual checks

1. On small, typical and large phones, open the existing Training selector and normal Economics Lab: check navbar clearance, reading width, font size, caption/axis legibility and horizontal overflow.
2. Compare 1.3 factor definitions/rewards, 1.6 goods classification, PPC growth, PED/expenditure and PES against the provided visual direction; verify image-first order beside the correct explanation.
3. In landscape, scroll through long passages and return to the selector actions. Confirm the approved slim internal method scrollbar remains usable.
4. On desktop, check genuine right/left float wrapping and full-width continuation beneath each figure; check Doodling canvas positioning and detailed-vector readability.
5. Verify Five-Minute Delay hides everything during the wait, Wall Stare stays rest-first, and 2x Video has only its approved video/guidance/notes/comprehension controls.

## Files involved

- Reading presentation: `learningPassages.ts`, new `passageStructure.ts`, new `EconomicsReadingPassage.tsx`, `EconomicsStudyLayout.tsx`, `EconomicsPassageImages.tsx`, new `passageVisuals.ts` under `src/quiz/economics9708`.
- Styles: `src/quiz/TrainingMobile.scss`, `src/quiz/TrainingExperience.scss`; selector scrollbar and global brand tokens preserved.
- Assets: the 13 SVGs listed above in `src/image/economics9708`; original PNGs unchanged.
- Tests: new `economicsComplementaryVisuals.test.tsx`; updated `economicsLearningPassages.test.tsx`, `economicsLabMedia.test.tsx`, `hundredSecondDelay.test.tsx`, `trainingResponsiveLayout.test.tsx` for semantic HTML and new appropriate visuals. Existing source/evidence, score, timing and privacy assertions remain.

## References

Primary source content remains the existing `unit1.ts` / `unit2.ts` notes and exact objective registry. Classification checks: [OpenStax Public Goods](https://openstax.org/books/principles-economics-2e/pages/13-3-public-goods). Elasticity checks: [OpenStax Price Elasticity](https://openstax.org/books/principles-economics-3e/pages/5-1-price-elasticity-of-demand-and-price-elasticity-of-supply). These references and automated checks do not constitute independent academic approval.

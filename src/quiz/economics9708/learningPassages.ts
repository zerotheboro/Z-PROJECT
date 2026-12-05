import { economicsPacks } from "./packs";
import { mapTopicLearningContent } from "./objectives";
import { structureEconomicsPassage } from "./passageStructure";
import type { ReadingBlock } from "./passageStructure";

export type EconomicsLearningPassage = {
  readonly objectiveId: string; readonly title: string; readonly source: string;
  readonly text: string; readonly diagram?: string;
  readonly heading?: string; readonly blocks: readonly ReadingBlock[];
  readonly contextHeading: string; readonly contextStart: number;
};
// Reading-only refinements. The entire canonical source remains in each paragraph:
// source identities, stored drafts, assessments and accepted metadata are unchanged.
const refinements: readonly { objectiveId: string; continuation: string; diagram?: string }[] = [
  {
    "objectiveId": "ec9708-objective-1.3.1",
    "continuation": "The Land panel shows natural resources, the Labour panel a worker, and the Capital panel production equipment. The person and lightbulb in Enterprise represent organisation and ideas, rather than another physical input. A business needs these resources to work together.",
    "diagram": "1-3-factors-of-production.png"
  },
  {
    "objectiveId": "ec9708-objective-1.3.2",
    "continuation": "Compare the worker in the Labour panel with the machinery in Capital: training develops the worker's abilities, whereas purchasing equipment adds a produced resource. A firm can invest in both, but they are not interchangeable definitions.",
    "diagram": "1-3-factors-of-production.png"
  },
  {
    "objectiveId": "ec9708-objective-1.3.3",
    "continuation": "In the resource-flow diagram, navy arrows carry inputs into the firm and turquoise arrows carry conventional rewards back to their owners. Profit is the uncertain residual, unlike a guaranteed payment; this is why its direction does not promise a positive amount.",
    "diagram": "factor-flows.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.3.4",
    "continuation": "The Mix -> Bake -> Pack chain illustrates the bakery example. The lower broken chain shows that when baking is interrupted, packing must wait. The productivity advantage therefore depends on coordination as well as individual skill.",
    "diagram": "specialisation-chain.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.3.5",
    "continuation": "The illustrative revenue bars are 120 with stronger sales or 70 with weaker sales, against costs of 100. Their gaps show a profit of 20 or a loss of 30; no probability is attached to either outcome. A useful innovation can still face unexpected costs or weak demand.",
    "diagram": "enterprise-outcomes.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.4.1",
    "continuation": "In the illustration, the shop and exchange arrows in Market contrast with the central decision-maker's branching arrows in Planned. Mixed links business and government: buying bread privately while publicly funding street lighting combines these mechanisms.",
    "diagram": "1-4-economic-systems.png"
  },
  {
    "objectiveId": "ec9708-objective-1.4.2",
    "continuation": "The price tag in Market represents information conveyed by purchases and prices; the branching arrows in Planned represent administrative instructions. A public authority may fund a collective service that individual market purchases would not provide adequately, while still relying on limited information about local needs.",
    "diagram": "1-4-economic-systems.png"
  },
  {
    "objectiveId": "ec9708-objective-1.5.1",
    "continuation": "On the Wine/Apples diagram, A, B and C are examples on the red frontier. The red outer point is labelled Unattainable, while the turquoise inner point is labelled Inefficient. Read each combination using Wine vertically and Apples horizontally.",
    "diagram": "1-5-ppc.png"
  },
  {
    "objectiveId": "ec9708-objective-1.5.2",
    "continuation": "Follow A toward B and C on the bowed red frontier: moving right increases Apples and moves down toward less Wine. The dashed guides help compare these combinations, but there are no numerical axis values from which to calculate an exact cost.",
    "diagram": "1-5-ppc.png"
  },
  {
    "objectiveId": "ec9708-objective-1.5.3",
    "continuation": "The outward arrow from the red PPC0 to the turquoise PPC1 represents expanded capacity, not a measured increase in actual output. Both intercepts expand in this illustration; a sector-specific improvement need not do that. The economy could still produce below its new frontier.",
    "diagram": "ppc-capacity.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.5.4",
    "continuation": "The turquoise point labelled Inefficient is below the existing red frontier. Moving from it toward A, B or C illustrates fuller use of the same productive possibilities; the diagram does not show a second, shifted PPC.",
    "diagram": "1-5-ppc.png"
  },
  {
    "objectiveId": "ec9708-objective-1.6.1",
    "continuation": "The bread example sits in the rival, excludable cell of the classification diagram. Eating the bread prevents someone else eating the same bread, while a seller can exclude non-payers. A zero price alone does not make a good free: a publicly funded service can still use scarce resources.",
    "diagram": "goods-matrix.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.6.2",
    "continuation": "National defence appears in the non-rival, non-excludable cell: protecting an additional resident need not reduce others' protection, and excluding individual non-payers is difficult. Compare open-sea fish, which are rival despite difficult exclusion. Pay TV illustrates a club good before congestion or capacity constraints; ownership alone is not the test.",
    "diagram": "goods-matrix.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.6.3",
    "continuation": "In the diagram, perceived demand Dp lies left of informed demand Di. At the same price P, Qp is below Qi, illustrating under-consumption when benefits are underestimated. A student undervaluing education's future benefits is one example. Better information does not establish that every extra unit is worthwhile regardless of cost.",
    "diagram": "merit-information.svg"
  },
  {
    "objectiveId": "ec9708-objective-1.6.4",
    "continuation": "Here perceived demand Dp lies right of informed demand Di, so Qp exceeds Qi at the same price P. The left-pointing arrow shows how informed consumption could be lower. Tobacco is an example when health costs are underestimated; it can still be rival and excludable.",
    "diagram": "demerit-information.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.1.1",
    "continuation": "The turquoise D curve represents these purchasable quantities at different prices, not wishes alone. Price is on the vertical axis and Quantity on the horizontal axis; the dashed Pe and Qe guides identify the intersection E with supply.",
    "diagram": "2-1-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.1.2",
    "continuation": "At the common price 4 marked by the horizontal guide, buyer A wants 2 units and buyer B wants 3, so the A+B curve shows 5. Repeating horizontal addition at other prices constructs the whole market curve; adding the prices would not measure units demanded.",
    "diagram": "market-demand-sum.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.1.3",
    "continuation": "For example, higher income can shift demand for a normal good right, as in the top-left D-up panel, while reducing demand for an inferior alternative, as in D-down. Compare purchases at an unchanged own price; these income effects are not movements along the original curve.",
    "diagram": "2-4-interaction-of-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.1.4",
    "continuation": "A more efficient bakery oven can shift supply right, as in the bottom-left S-up panel, because more bread can be offered at each price. Higher energy costs can shift it left, as in S-down, even if customers' preferences have not changed.",
    "diagram": "2-4-interaction-of-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.1.5",
    "continuation": "In the top-left D-up panel, D moves right to D\u2032 while S stays fixed. The top-right D-down panel moves demand left instead. These are whole-curve changes; neither is caused merely by moving to a new price on the old D curve.",
    "diagram": "2-4-interaction-of-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.1.6",
    "continuation": "The bottom-left S-up panel moves S right to S\u2032, illustrating increased supply; the bottom-right S-down panel moves it left. Demand stays fixed in both panels, so the changed production conditions are not being mistaken for a change in buyers' preferences.",
    "diagram": "2-4-interaction-of-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.1.7",
    "continuation": "On the intersecting D/S diagram, choosing another point on the same turquoise D would describe a change in quantity demanded. A change in demand would require a different D curve, which this particular picture does not draw.",
    "diagram": "2-1-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.2.1",
    "continuation": "The YED panel pairs changes in income with normal and inferior goods. The XED panel instead links two products: tea and coffee, or a car and fuel. For PED, the relevant price belongs to the same good whose quantity demanded is measured.",
    "diagram": "2-2-yed-xed.png"
  },
  {
    "objectiveId": "ec9708-objective-2.2.2",
    "continuation": "The diagram marks A at price 10 and quantity 100 and B at price 11 and quantity 80. Using initial values, the changes are +10% and -20%, giving PED = -20/10 = -2. Retain the sign before interpreting the magnitude, and do not mix initial and midpoint bases.",
    "diagram": "ped-expenditure.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.2.3",
    "continuation": "The plus and minus signs in the YED panel distinguish normal from inferior responses to income. Tea and coffee illustrate the positive cross-price relationship of substitutes; the car and fuel illustrate complements' negative relationship. These are contextual examples, not permanent classifications of every purchase.",
    "diagram": "2-2-yed-xed.png"
  },
  {
    "objectiveId": "ec9708-objective-2.2.4",
    "continuation": "On the illustrated straight demand line, point A has |PED| = 4, B has 1 and C has 0.25. These are point coefficients at different starting price-quantity ratios, not classifications based only on how steep the line looks. The perfectly elastic and perfectly inelastic limits are not drawn here.",
    "diagram": "ped-along-demand.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.2.5",
    "continuation": "For the illustrative line Q = 100 - P, A is P = 80, Q = 20 and C is P = 20, Q = 80. Their point |PED| values are 4 and 0.25, with B at the midpoint equal to 1. The line's slope has not changed; the price-to-quantity ratio has.",
    "diagram": "ped-along-demand.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.2.6",
    "continuation": "The tea-and-coffee pairing illustrates why a close substitute can make switching easier after a price rise. The car-and-fuel pairing represents a different relationship, complementarity. Whether consumers can adjust quickly also matters: a short-run estimate need not describe their longer-run options.",
    "diagram": "2-2-yed-xed.png"
  },
  {
    "objectiveId": "ec9708-objective-2.2.7",
    "continuation": "The outlined rectangles represent expenditure: A covers 10 x 100 = 1,000, whereas B covers 11 x 80 = 880. The smaller quantity outweighs the higher unit price in this finite-change example. A locally unit-elastic point does not guarantee identical expenditure over a large change.",
    "diagram": "ped-expenditure.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.2.8",
    "continuation": "A firm considering a price increase needs an own-price estimate rather than substituting a YED figure. It should also check which market, period and other conditions produced the estimate: competitors' actions or changing incomes may make a forecast unreliable."
  },
  {
    "objectiveId": "ec9708-objective-2.3.1",
    "continuation": "The three illustrative supply curves pass through A at quantity 100 and price 10. Comparing their quantity responses to a price incentive illustrates supply responsiveness, with other production conditions held fixed; these are not demand curves.",
    "diagram": "pes-responses.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.3.2",
    "continuation": "On the turquoise curve, A is quantity 100 at price 10 and B is quantity 120 at price 11. Using initial values gives +20% quantity and +10% price, so PES = 20/10 = 2. Compare proportions, rather than dividing an extra 20 units directly by an extra 1 in price.",
    "diagram": "pes-responses.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.3.3",
    "continuation": "The labels 2, 1 and 0.5 are PES coefficients at the common point A, not constants for every point on each curve. Only the navy line runs through the origin and has unit elasticity throughout. The other intercepts matter; steepness alone is not a general test.",
    "diagram": "pes-responses.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.3.4",
    "continuation": "Around A, the turquoise curve illustrates a larger quantity response to the same price incentive than the red curve. Spare ovens or stocks can allow a quicker response; a new harvest or specialised plant takes time. The curves are hypothetical cases, not measured short-run or long-run estimates.",
    "diagram": "pes-responses.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.3.5",
    "continuation": "Moving from A to B on the turquoise curve illustrates expansion after a price incentive when output can respond. A constrained supplier may respond less, as the red curve illustrates around A. Investment can relax constraints later, but profit still depends on additional revenue and costs, not PES alone.",
    "diagram": "pes-responses.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.4.1",
    "continuation": "E in the D/S diagram is the meeting point, with Pe and Qe shown by dashed guides. To reason about disequilibrium, compare the quantities on D and S at the same price above or below Pe; the picture itself marks only the equilibrium guides.",
    "diagram": "2-1-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.4.2",
    "continuation": "Read the four panels with the other curve held fixed: D-up raises both P and Q, D-down lowers both, S-up lowers P while raising Q, and S-down raises P while lowering Q. The panels show separate shifts, not a prediction of both outcomes when two curves move together.",
    "diagram": "2-4-interaction-of-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.4.3",
    "continuation": "The car-fuel connection represents joint demand, while tea or coffee illustrates alternative demand. The Bread -> Bakers arrow shows derived input demand. The branch from cattle to beef and hides shows joint supply. These links require different explanations rather than the same demand story for every pair.",
    "diagram": "linked-markets.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.4.4",
    "continuation": "At Pe in the diagram, buyers and sellers agree on quantity Qe. Reasoning about a higher price on the same D and S curves shows how fewer purchases and more offered output can be encouraged. Purchasing power still affects access, so price rationing is not equal allocation.",
    "diagram": "2-1-demand-and-supply.png"
  },
  {
    "objectiveId": "ec9708-objective-2.5.1",
    "continuation": "In the diagram, CS is the turquoise region between D and the dashed transaction-price line, ending at the quantity traded at E. It excludes the amount buyers actually pay, which lies below that price line rather than inside the shaded CS region.",
    "diagram": "2-5-consumer-producer-surplus.png"
  },
  {
    "objectiveId": "ec9708-objective-2.5.2",
    "continuation": "PS is the yellow region between S and the dashed price line up to E's traded quantity. The lower boundary matters: the whole sales-revenue rectangle is not producer surplus, because supplying the units has minimum acceptable costs represented by the supply curve.",
    "diagram": "2-5-consumer-producer-surplus.png"
  },
  {
    "objectiveId": "ec9708-objective-2.5.3",
    "continuation": "The straight-line diagram has quantity 20, demand intercept 10, price 6 and supply intercept 2. Each shaded triangle therefore has base 20 and height 4, giving 1/2 x 20 x 4 = 40. This calculation depends on straight boundaries; it cannot automatically be applied to a curved source image.",
    "diagram": "surplus-calculation.svg"
  },
  {
    "objectiveId": "ec9708-objective-2.5.4",
    "continuation": "Compare shocks only after specifying the starting market and which curve changes. Two markets can have different intercepts and traded quantities as well as different responsiveness, so saying one curve is more elastic is not enough to rank their total gains from trade."
  }
];

export function economicsLearningPassages(topicId: string, objectiveIds: readonly string[]): EconomicsLearningPassage[] {
  const scope = new Set(objectiveIds);
  const pack = economicsPacks.find(pack => pack.topicId === topicId);
  if (!pack || !scope.size) return [];
  const topic = mapTopicLearningContent(pack);
  return topic.objectives.filter(o => scope.has(o.id)).map(o => {
    const refinement = refinements.find(r => r.objectiveId === o.id);
    if (!refinement) throw new Error("Missing Economics passage refinement.");
    return { objectiveId: o.id, title: o.label, source: o.material,
      ...structureEconomicsPassage(o.id, o.material, refinement.continuation),
      text: `${o.material} ${refinement.continuation}`, diagram: refinement.diagram };
  });
}

import { economicsImageRequests } from "./topicImages";

/** Instructional assets only; never assessment figures or observed evidence. */
export const economicsPassageVisuals = [
  ...economicsImageRequests.map(image => ({ filename: image.filename, alt: image.alt,
    caption: image.filename === "1-5-ppc.png" ? "Production possibilities: Wine and Apples" : image.alt })),
  { filename: "factor-flows.svg", alt: "Navy arrows carry land, labour, capital and enterprise into a firm; turquoise arrows return rent, wages, interest and profit.", caption: "Resources and conventional factor rewards" },
  { filename: "specialisation-chain.svg", alt: "Mixing leads to baking and packing. An interrupted baking stage leaves packing waiting.", caption: "A specialised production chain" },
  { filename: "enterprise-outcomes.svg", alt: "Illustrative revenues of 120 or 70 compared with costs of 100 give profit 20 or loss 30.", caption: "Illustrative sales outcomes, not probabilities" },
  { filename: "ppc-capacity.svg", alt: "On Wine and Apples axes, turquoise PPC1 lies outside red PPC0. An arrow points outward.", caption: "An increase in productive capacity" },
  { filename: "goods-matrix.svg", alt: "A rivalry/excludability matrix places bread as private, pay TV as club, open-sea fish as common resource and national defence as public.", caption: "Classify goods by rivalry and exclusion" },
  { filename: "merit-information.svg", alt: "Perceived demand Dp is left of informed demand Di. At price P, Qp is below Qi.", caption: "Underestimated benefits and consumption" },
  { filename: "demerit-information.svg", alt: "Perceived demand Dp is right of informed demand Di. At price P, Qp exceeds Qi.", caption: "Underestimated costs and consumption" },
  { filename: "market-demand-sum.svg", alt: "At the same price 4, demand curves A and B show quantities 2 and 3, and A+B shows 5.", caption: "Add quantities at a common price" },
  { filename: "ped-along-demand.svg", alt: "On Q equals 100 minus P, points A, B and C have absolute point PED 4, 1 and 0.25.", caption: "Different elasticities on one straight line" },
  { filename: "ped-expenditure.svg", alt: "A is quantity 100 at price 10 and B is quantity 80 at price 11. Their expenditure rectangles have areas 1000 and 880.", caption: "Expenditure is the rectangle P × Q" },
  { filename: "pes-responses.svg", alt: "Three supply curves meet at A, quantity 100 and price 10, with PES 2, 1 and 0.5 at A. B on the elastic curve is quantity 120 at price 11.", caption: "Supply responses compared at the same point" },
  { filename: "linked-markets.svg", alt: "Car and fuel are used together, tea or coffee are alternatives, bread points to bakers, and cattle branches to beef and hides.", caption: "Four different market relationships" },
  { filename: "surplus-calculation.svg", alt: "Straight demand and supply meet at price 6 and quantity 20, with intercepts 10 and 2. Consumer and producer surplus are shaded triangles.", caption: "Surplus with straight boundaries" }
] as const;

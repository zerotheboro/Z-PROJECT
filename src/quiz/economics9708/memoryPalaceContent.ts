import { economicsPacks } from "./packs";
import { mapTopicLearningContent } from "./objectives";
import { mnemonicCues } from "./mnemonicCues";
import type { MappedRuntime } from "./runtime";

type Concept = readonly [key: string, target: string, scene: string, connection: string];
// Retrieval aids for the existing notes, not alternative lessons or questions.
// Each sequence was checked against its objective's complete source. These
// imagined events are symbols; they make no literal claims about the economy.
const concepts: Readonly<Record<string, readonly Concept[]>> = {
  "1.3.1": [
    ["land", "Land", "A tiny forest bursts out of a giant watering can and pours a river across the doormat.", "Land means natural resources used in production."],
    ["labour", "Labour", "An enormous pair of hands kneads a mountain of dough on the next step.", "Labour is human work."],
    ["capital", "Physical capital", "A miniature oven grows wheels and bakes a hundred toy loaves.", "Produced equipment helps make other goods and services."],
    ["enterprise", "Enterprise", "A juggler catches the forest, hands and oven while balancing on a wobbling sales chart.", "Enterprise combines resources and bears business uncertainty."],
    ["money", "Finance is not a capital good", "A pile of banknotes tries to bake bread, fails, and buys the little oven instead.", "Money finances physical capital; it is not itself a productive machine."]
  ],
  "1.3.2": [
    ["human", "Human capital", "A worker wears a glowing knowledge crown, a skill-filled backpack and giant healthy running shoes.", "Human capital is workers' skills, knowledge and health."],
    ["physical", "Physical capital", "The crown jumps onto an oven, which refuses it and stamps itself EQUIPMENT.", "Equipment and buildings are physical capital, distinct from workers' capabilities."]
  ],
  "1.3.3": [
    ["rent", "Land and rent", "A walking field drops a giant RENT envelope through a letterbox.", "Rent is the conventional reward for land."],
    ["wages", "Labour and wages", "A baker's enormous floury hands catch a payday envelope marked WAGES.", "Wages reward labour."],
    ["interest", "Capital and interest", "A tiny factory machine rings an oversized bell shaped like the word INTEREST.", "Interest is the conventional factor reward associated with capital."],
    ["profit", "Enterprise and uncertain profit", "A business juggler opens a surprise box: a golden plus springs out, then a red minus.", "Profit rewards enterprise but is uncertain and can become a loss."]
  ],
  "1.3.4": [
    ["tasks", "Division of labour", "One giant loaf rides past three tiny workers: one mixes, one bakes, one packs.", "Production is divided into specialised tasks."],
    ["productivity", "Practice and fewer switches", "The mixing worker spins a whisk faster while a huge switching-cost hurdle shrinks.", "Practice and reduced task switching can raise productivity."],
    ["limits", "Repetition and dependence", "The bored baker falls asleep and a mountain of empty packing boxes queues behind the oven.", "Repetition and dependence on other workers can create problems."]
  ],
  "1.3.5": [
    ["organise", "Organising resources", "An entrepreneur conducts a forest, workers and machines like an absurd orchestra.", "Enterprise organises land, labour and capital."],
    ["uncertainty", "Uncertain costs and sales", "Two enormous mystery balloons marked COSTS and SALES tug the conductor in opposite directions.", "Costs and sales can turn out differently from expectations."],
    ["innovation", "Innovation without guaranteed profit", "A brilliant new bread robot launches, but its money jar spills into a red loss bucket.", "Innovation and risk-taking do not guarantee profit."]
  ],
  "1.4.1": [
    ["market", "Market economy", "Hundreds of miniature shoppers steer private shop-carts using bouncing price tags as road signs.", "Households and firms make decentralised choices through prices and private ownership."],
    ["planned", "Planned economy", "A giant conductor in a control tower sends production arrows to every factory below.", "A central authority directs major production and allocation choices."],
    ["mixed", "Mixed economy", "The shoppers' carts and the control tower share a huge two-handled steering wheel.", "A mixed economy combines market decisions with government decisions."]
  ],
  "1.4.2": [
    ["signals", "Prices as signals", "A price tag becomes a lighthouse, flashing buyers' preferences and scarce resources across a room.", "Prices convey information about preferences and relative scarcity."],
    ["purchasing", "Purchasing power", "Two shoppers reach a giant bread shelf, but only the one with enough coins can lower it.", "Purchasing power influences who receives market output."],
    ["planning", "Collective priorities", "An enormous planning pencil draws a public lamp that lights the whole street.", "Planning can direct resources toward collective priorities."],
    ["limits", "Information, incentives and trade-offs", "The pencil loses its map, while a price lighthouse misses people behind a wall of unequal coin piles.", "Planning needs information and incentives; no system guarantees perfect efficiency or equality."]
  ],
  "1.5.1": [
    ["boundary", "Maximum feasible combinations", "A glowing fence joins two giant output baskets and refuses to stretch while the resource toolbox stays locked.", "The PPC bounds two-output combinations with given resources and technology."],
    ["efficient", "Productively efficient boundary", "A tightrope walker balances on the glowing fence with every tool in use.", "Points on the boundary use productive resources efficiently."],
    ["outside", "Currently unattainable", "A floating output basket beyond the fence is pulled away by an invisible barrier.", "Beyond the PPC is unattainable with current resources and technology."]
  ],
  "1.5.2": [
    ["constant", "Constant opportunity cost", "A ruler-shaped frontier trades one identical apple cart for one identical wine crate at every stop.", "A straight PPC represents constant opportunity cost."],
    ["increasing", "Increasing opportunity cost", "A bowed fence demands successively taller wine stacks for each extra apple cart.", "A bowed PPC represents rising sacrifices for successive extra units."],
    ["resources", "Less suitable resources", "An apple-picking robot tries to squeeze grapes and drops more and more of them.", "Transferred resources become less suitable for the expanding activity."]
  ],
  "1.5.3": [
    ["outward", "Expanded capacity", "A toolbox sprouts extra workers and clever gears, pushing a red fence outward into a turquoise fence.", "More resources, skills or technology can expand the PPC."],
    ["inward", "Lost capacity", "A giant eraser removes tools and pulls the fence inward.", "Resource destruction can contract productive capacity."],
    ["rotation", "Sector-specific improvement", "One end of the fence wears rocket boots while the other end stays nailed down.", "A sector-specific improvement can expand one intercept rather than both equally."],
    ["actual", "Capacity is not actual output", "A bigger fence surrounds an output basket that stubbornly stays in its old place.", "A shifted PPC changes capacity, not necessarily actual production."]
  ],
  "1.5.4": [
    ["idle", "Unused or inefficient resources", "Tools sleep in hammocks inside a glowing frontier.", "An interior point indicates unemployment or inefficient resource use."],
    ["utilisation", "Better use of existing capacity", "An alarm clock wakes the tools and rolls the output basket toward the same fence.", "Moving toward the boundary improves utilisation."],
    ["not-growth", "No capacity shift implied", "The tools push the basket, but the glowing fence's feet remain glued to the floor.", "Better utilisation alone does not increase productive capacity."]
  ],
  "1.6.1": [
    ["economic", "Economic good", "A scarce bread roll demands a token showing the next-best use of its ingredients.", "Economic goods are scarce relative to demand and have opportunity cost."],
    ["free", "Free good", "An enormous open-air fan supplies breezes with no queue or shortage at this point of use.", "A free good is not scarce at the point of use; zero price alone is not the test."],
    ["private", "Private-good tests", "A bread roll locks out non-payers, then vanishes in one giant bite.", "Private goods are excludable and rival."]
  ],
  "1.6.2": [
    ["exclusion", "Non-excludable", "A national-defence shield refuses to punch individual non-payers out of its coverage.", "Non-payers cannot readily be excluded from a pure public good."],
    ["rivalry", "Non-rival", "A new resident steps under the shield without shrinking anyone else's protection.", "An extra user's consumption does not reduce others' consumption."],
    ["funding", "Funding is not the classification", "A public-money stamp lands on a rival loaf, which still disappears when eaten.", "Public funding does not automatically make a good non-rival and non-excludable."]
  ],
  "1.6.3": [
    ["benefits", "Underestimated private benefits", "A student wears tiny-value glasses that make a huge education benefit look like a pea.", "Imperfect information can make people underestimate private benefits."],
    ["consumption", "Under-consumption", "The glasses hide useful books, leaving a reading basket smaller than an informed basket.", "Underestimated benefits can cause merit-good under-consumption."],
    ["context", "Context matters", "A doctor swaps the student's glasses for an information lens, rather than stamping every service MERIT.", "The classification depends on the stated information and consumption problem."]
  ],
  "1.6.4": [
    ["costs", "Underestimated private costs", "Tiny-risk glasses hide a huge harm-shaped shadow behind a tobacco packet.", "Imperfect information can cause private costs to be underestimated."],
    ["consumption", "Over-consumption", "The hidden shadow lets packets pile above a smaller informed-consumption basket.", "Underestimated harms can cause demerit-good over-consumption."],
    ["dimensions", "Two different classifications", "Two enormous stamps refuse to share a handle: one tests information, the other rivalry and exclusion.", "Merit/demerit and public/private describe different dimensions."]
  ],
  "2.1.1": [
    ["willing", "Willingness to buy", "A shopper's enormous wish bubble reaches toward a loaf.", "Effective demand requires willingness to buy."],
    ["able", "Ability to buy", "The bubble cannot open the bread gate until the shopper adds enough coins.", "A wish without purchasing power is not effective demand."],
    ["terms", "Stated price and period", "The gate wears a giant price tag and calendar that must both be set before it opens.", "Demand refers to a stated price over a period."]
  ],
  "2.1.2": [
    ["individual", "Individual quantities", "Two miniature buyers carry separate baskets, one with two apples and one with three.", "An individual curve describes one participant."],
    ["price", "Common price", "A single giant price umbrella marked 4 covers both buyers without adding its price tags.", "Compare quantities at the same price."],
    ["sum", "Horizontal addition", "The baskets slide sideways into a five-apple market cart.", "Add quantities horizontally; do not add the prices."]
  ],
  "2.1.3": [
    ["income", "Income", "A giant pay packet lifts a normal-goods basket but lowers an inferior-goods basket.", "Higher income can raise normal-good demand and reduce inferior-good demand."],
    ["tastes", "Tastes", "A fashion-hat tornado pulls buyers toward one shop.", "Changed tastes can shift demand."],
    ["population", "Population", "Tiny new households pour from an expanding toy town into a market.", "Population changes affect market demand."],
    ["expectations", "Expectations", "A crystal ball showing tomorrow's prices pushes today's shopping carts.", "Expectations can affect current demand."],
    ["related", "Related prices", "A coffee price balloon tugs a tea cart while a fuel-price balloon tugs a car cart differently.", "Prices of substitutes and complements are demand determinants."]
  ],
  "2.1.4": [
    ["costs", "Input costs", "A giant energy bill pins a bread conveyor down.", "Higher input costs can reduce supply; lower unit costs can increase it."],
    ["technology", "Technology and productivity", "A tiny clever oven stretches the conveyor to carry extra loaves at each price.", "Better technology or productivity can raise supply."],
    ["policy", "Taxes and subsidies", "A tax boot presses the conveyor while a subsidy balloon lifts it.", "Taxes and subsidies alter production incentives and costs."],
    ["conditions", "Firms and production conditions", "New miniature bakeries arrive, while a weather cloud changes their flour supply.", "Firm numbers and production conditions also change supply."]
  ],
  "2.1.5": [
    ["shift", "Non-price demand change", "A taste magnet slides an entire demand ribbon sideways while its own-price tag stays fixed.", "A non-price determinant shifts demand."],
    ["substitute", "Substitute price rise", "An expensive coffee cup launches shoppers onto a tea-shaped demand ribbon, pushing it right.", "A substitute's price rise may increase demand, other things equal."],
    ["complement", "Complement price rise", "A fuel-price rocket scares shoppers off a car-shaped demand ribbon, sliding it left.", "A complement's price rise may reduce demand, other things equal."]
  ],
  "2.1.6": [
    ["shift", "Non-price supply change", "A production lever slides the whole supply ladder sideways, not a climber along it.", "A non-price supply determinant shifts the curve."],
    ["cost", "Higher costs", "An enormous fuel bill pushes the ladder left.", "A cost increase normally reduces supply, other things equal."],
    ["technology", "Improved technology", "A clever robot pulls the ladder right with extra output at each price.", "Improved productive technology normally increases supply."]
  ],
  "2.1.7": [
    ["own-price", "Own-price movement", "A price-tag climber crawls along one demand ribbon without moving the ribbon itself.", "A good's own-price change causes movement along its existing curve."],
    ["shift", "Same-price quantity change", "A taste magnet drags the entire ribbon past a motionless price marker.", "A shift changes the quantity wanted or offered at the same price."]
  ],
  "2.2.1": [
    ["ped", "PED", "A good's own price tag pulls a percentage-quantity spring attached to the same good.", "PED relates quantity demanded to that good's own price."],
    ["yed", "YED", "An income envelope pulls the percentage-quantity spring instead of the price tag.", "YED relates quantity demanded to income."],
    ["xed", "XED", "A coffee price tag reaches across a wall and tugs a tea-quantity spring.", "XED relates quantity demanded to another good's price."]
  ],
  "2.2.2": [
    ["response", "Percentage response", "An enormous percentage-quantity banner jumps onto the upper bunk of a fraction bed.", "The numerator is percentage change in quantity demanded."],
    ["cause", "Relevant percentage cause", "A price or income percentage banner chooses the lower bunk according to the elasticity being calculated.", "Divide by the relevant price or income percentage change."],
    ["base", "Consistent percentage bases", "Two measuring tapes refuse to work until both start from the same stated base rule.", "Use stated changes or the specified initial-value base; do not mix bases."]
  ],
  "2.2.3": [
    ["ped", "PED sign and magnitude", "A minus-shaped price tag wears a giant absolute-value coat that measures its stretch.", "PED is normally negative; its absolute size measures responsiveness."],
    ["yed", "Normal and inferior", "An income elevator lifts a normal basket and lowers an inferior basket.", "Positive YED indicates normal; negative YED indicates inferior."],
    ["xed", "Substitutes and complements", "A plus sign separates tea and coffee choices; a minus-shaped belt joins a car to fuel.", "Positive XED indicates substitutes; negative XED indicates complements."]
  ],
  "2.2.4": [
    ["elastic", "Elastic", "A spring stretches past a giant gate labelled 1.", "An absolute elasticity above one is elastic."],
    ["inelastic", "Inelastic", "A stiff spring cannot reach the gate labelled 1.", "An absolute elasticity below one is inelastic."],
    ["unit", "Unit elastic", "A balancing spring lands exactly on the 1 gate.", "An absolute elasticity of one is unit elastic."],
    ["limits", "Perfect limits", "A quantity guard stands rigidly vertical while a perfectly flat price tightrope runs across the ceiling.", "Zero is perfectly inelastic; perfectly elastic demand is horizontal at a price."]
  ],
  "2.2.5": [
    ["slope", "Constant slope", "A rigid straight demand slide refuses to bend as people move along it.", "The straight line's slope is constant."],
    ["upper", "Elastic upper section", "A high-price tiny-quantity rider stretches a spring beyond 1 at the top.", "The upper part of a straight downward demand line is elastic."],
    ["midpoint", "Unit-elastic midpoint", "The rider balances a 1 badge exactly halfway down the slide.", "The midpoint is unit elastic."],
    ["lower", "Inelastic lower section", "A low-price large-quantity rider compresses the spring below 1 at the bottom.", "The lower section is inelastic: slope and elasticity are different measurements."]
  ],
  "2.2.6": [
    ["ped", "PED determinants", "Substitute-shop doors, a necessity lock, a budget pie and a clock tug a price-response spring.", "Substitutes, necessity, budget share and adjustment time affect PED."],
    ["yed", "YED determinants", "An income lift stops at floors called Necessity, Luxury and Inferior Alternative.", "YED depends on the product's relationship to income."],
    ["xed", "XED determinants", "Tea and coffee magnets move closer while a car-fuel belt tightens.", "XED depends on substitute closeness or complementarity strength."]
  ],
  "2.2.7": [
    ["rectangle", "Price times quantity", "A giant price ruler and quantity ruler inflate an expenditure rectangle.", "Total expenditure equals price multiplied by quantity."],
    ["elastic", "Price rise with elastic demand", "A price ruler grows but the elastic quantity rug shrinks so much that the rectangle becomes smaller.", "With elastic demand, a price rise reduces expenditure."],
    ["inelastic", "Price rise with inelastic demand", "A stiff quantity rug barely shrinks while the taller price ruler makes the rectangle larger.", "With inelastic demand, a price rise increases expenditure."],
    ["unit-finite", "Local rule and finite changes", "A 1 badge balances two tiny nudges, but a giant leap demands new price and quantity rulers.", "Unit elasticity is a local result; calculate actual expenditure for finite changes."]
  ],
  "2.2.8": [
    ["pricing", "PED for pricing", "A shopkeeper fits an OWN PRICE key into a pricing machine.", "PED informs own-price decisions."],
    ["income", "YED for sales forecasts", "An income envelope opens a forecast drawer while the price key refuses to fit.", "YED informs income-related sales forecasts."],
    ["related", "XED for related markets", "A tea-shop periscope watches a coffee price tag across the street.", "XED helps assess related markets."],
    ["limits", "Context and time", "A crystal-ball forecast cracks when its market map and calendar change.", "Estimates depend on context and time and do not guarantee future demand."]
  ],
  "2.3.1": [
    ["response", "Quantity supplied response", "A supplier stretches an output spring when its own product's price tag rises.", "PES measures quantity supplied responsiveness to own price."],
    ["conditions", "Other conditions fixed", "Technology, costs and weather sit frozen in giant ice cubes beside the spring.", "The own-price response holds other production conditions equal."]
  ],
  "2.3.2": [
    ["quantity", "Percentage quantity supplied", "A supplied-output percentage crate jumps onto the top shelf of a fraction.", "Percentage change in quantity supplied is the numerator."],
    ["price", "Percentage price", "An own-price percentage tag takes the lower shelf and becomes a divider.", "Divide by percentage change in price."],
    ["base", "Specified base", "Two starting-point rulers lock together before measuring either change.", "Use initial values here unless another percentage base is explicitly stated."]
  ],
  "2.3.3": [
    ["positive", "Ordinary positive PES", "An upward supply escalator carries a giant plus sign.", "PES is positive for an ordinary upward supply curve."],
    ["coefficients", "Above, below or equal to one", "Three output springs leap over, stop short of, and balance on a 1 barrier.", "Above one is elastic, below one inelastic, and one unit elastic."],
    ["limits", "Perfect limits", "A vertical output pole refuses to move sideways while a flat price shelf stretches without rising.", "Perfectly inelastic supply is vertical; perfectly elastic supply is horizontal."]
  ],
  "2.3.4": [
    ["capacity", "Spare capacity and stocks", "Idle ovens and a towering stock cupboard wake instantly at a price alarm.", "Spare capacity and stocks can make supply more responsive."],
    ["mobility", "Mobile factors", "Workers and machines roll between production lines on enormous skates.", "Mobile factors can help output adjust."],
    ["time", "Production and adjustment time", "A crop refuses a fast-forward button while a new factory slowly grows brick by brick.", "Crops and specialised capacity take time; time to adjust matters."],
    ["slope", "Not slope alone", "A steepness ruler tries to award an elasticity badge and is stopped by percentage signs.", "Slope alone does not give the elasticity coefficient."]
  ],
  "2.3.5": [
    ["elastic", "Readier quantity expansion", "A flexible supplier unfolds extra conveyor belts when its own price bell rings.", "An elastic supplier can expand quantity more readily after a price incentive."],
    ["inelastic", "Short-run constraints", "A rigid factory hits a capacity ceiling while its price tag rises above the roof.", "An inelastic supplier faces constraints and a smaller quantity response."],
    ["profit", "No profit guarantee", "A large output spring opens a till, but a giant cost bill can empty it again.", "Quantity responsiveness does not guarantee higher profit."]
  ],
  "2.4.1": [
    ["balance", "Market equilibrium", "Demand and supply creatures place identical quantities on a giant balanced scale.", "Equilibrium is quantity demanded equal to quantity supplied at a price."],
    ["shortage", "Below equilibrium", "At a low price shelf, hungry shopping carts queue and push the shelf upward.", "Excess demand puts upward pressure on price."],
    ["surplus", "Above equilibrium", "At a high price shelf, unsold boxes pile up and drag the shelf downward.", "Excess supply puts downward pressure on price, if prices can adjust."]
  ],
  "2.4.2": [
    ["demand", "Demand increases", "A demand magnet pulls the market's price and quantity balloons upward together.", "Higher demand raises equilibrium price and quantity, other things equal."],
    ["supply", "Supply increases", "An output fountain raises a quantity balloon while washing the price balloon downward.", "Higher supply lowers price and raises quantity with ordinary slopes."],
    ["simultaneous", "Two shifts", "Two enormous magnets pull at once, hiding one balloon until their strengths are measured.", "Simultaneous shifts can leave an outcome ambiguous without relative sizes."]
  ],
  "2.4.3": [
    ["joint-demand", "Joint demand", "A car and a fuel can arrive strapped together in an oversized double seat.", "Complements used together have joint demand."],
    ["alternative", "Alternative demand", "Tea and coffee leap onto opposite ends of a giant choice seesaw.", "Substitutes represent alternative demand."],
    ["derived", "Derived demand", "A mountain of bread orders pulls a tiny baker into the kitchen on a rope.", "Demand for an input derives from the product it helps produce."],
    ["joint-supply", "Joint supply", "A toy cow opens two doors at once, one releasing beef and the other hides.", "Producing one product can jointly yield another."]
  ],
  "2.4.4": [
    ["ration", "Rationing", "A price-tag gate sorts a queue for scarce output by ability and willingness to pay.", "Prices ration scarce output."],
    ["signal", "Signalling", "A flashing price lighthouse broadcasts scarcity and preferences.", "Prices signal relative scarcity and preferences."],
    ["incentive", "Incentives", "The flashing tag grows arms that pull producers toward output and buyers toward alternatives.", "Prices create production and consumption incentives."],
    ["delay", "Adjustment constraints", "The tag pulls hard, but a factory in slow-drying cement cannot move immediately.", "Capacity and adjustment time can delay responses."]
  ],
  "2.5.1": [
    ["difference", "Willingness to pay minus payment", "A giant valuation hat loses a price-tag slice, leaving a glowing consumer bonus.", "Consumer surplus is willingness to pay less actual payment."],
    ["area", "Area on traded units", "A turquoise carpet rolls below demand and above price, stopping at the last purchased unit.", "Market consumer surplus covers that area only for units bought."]
  ],
  "2.5.2": [
    ["difference", "Price minus minimum acceptable price", "A seller's price balloon rises above a minimum-acceptance floor, leaving a yellow gap.", "Producer surplus is receipts above minimum acceptable prices on supplied units."],
    ["area", "Above supply, below price", "A yellow carpet floats above supply and under price, ending at the traded quantity.", "That area represents market producer surplus."],
    ["profit", "Not necessarily profit", "A fixed-cost monster waits outside the yellow carpet with an unpaid bill.", "Producer surplus need not deduct fixed costs and is not generally profit."]
  ],
  "2.5.3": [
    ["existing", "Existing and extra units", "A price roller repaints old traded boxes while a new row of boxes rolls into the market.", "Price changes affect surplus on existing units and can alter quantity traded."],
    ["shifts", "Curve shifts", "A valuation roof and a minimum-supply floor slide, changing the gap even at the same price sign.", "Shifts change willingness to pay or minimum supply prices; price alone is insufficient."],
    ["triangle", "Straight-line triangle", "A triangular carpet folds exactly in half beside huge BASE and HEIGHT rulers.", "For straight boundaries, triangle area is one half times base times height."]
  ],
  "2.5.4": [
    ["response", "Responsiveness and quantity", "An elasticity spring changes how far a quantity cart moves after a shock hammer falls.", "Responsiveness influences quantity changes and surplus changes."],
    ["conditions", "Starting curves and shock", "Two different market carpets refuse a size contest until their starting frames and shock weights are measured.", "Initial curves, intercepts and shock size matter; elasticity alone cannot rank surplus totals."]
  ]
};

export type PalaceConcept = { id: string; target: string; scene: string; connection: string; location: string };
export type PalaceObjective = { objectiveId: string; title: string; source: string; cue: string; concepts: readonly PalaceConcept[] };
const route = ["Front Gate", "Front Step", "Porch", "Front Door", "Doormat", "Coat Hook", "Shoe Rack", "Hall Mirror", "Umbrella Stand", "Kitchen Door", "Fridge", "Sink", "Cooker", "Kitchen Counter", "Dining Table", "Dining Chair", "Living Room Door", "Sofa", "Coffee Table", "TV Stand", "Bookshelf", "Window", "Curtain Rail", "Floor Lamp", "Stair Foot", "Stair Rail", "Landing", "Bedroom Door", "Bed", "Bedside Table", "Alarm Clock", "Study Desk", "Desk Chair", "Noticeboard", "Wardrobe", "Bathroom Door", "Washbasin", "Towel Rail", "Back Door", "Garden Path", "Flower Bed", "Garden Bench", "Shed", "Back Gate"];

export function economicsPalaceObjectives(topicId: string, objectiveIds: readonly string[]): PalaceObjective[] {
  const pack = economicsPacks.find(p => p.topicId === topicId);
  if (!pack) return [];
  const selected = new Set(objectiveIds);
  let stop = 0;
  return mapTopicLearningContent(pack).objectives.filter(o => selected.has(o.id)).map(o => {
    const sequence = concepts[o.syllabusPointId];
    if (!sequence?.length) throw new Error("Missing objective-specific Memory Palace.");
    return { objectiveId: o.id, title: o.label, source: o.material, cue: mnemonicCues[pack.topicId]![o.noteIndex],
      concepts: sequence.map(([key, target, scene, connection]) => {
        const location = route[stop++];
        if (!location) throw new Error("Memory Palace route exceeds its reviewed locations.");
        return { id: `${o.id}:${key}`, target, scene, connection, location };
      }) };
  });
}

export function palaceForRuntime(runtime?: MappedRuntime): PalaceObjective[] {
  if (!runtime || runtime.methodId !== "memory-palace") return [];
  const match = /^ec9708-(\d+)_(\d+)-/.exec(runtime.contentSetId);
  if (!match) return [];
  return economicsPalaceObjectives(`${match[1]}.${match[2]}`, runtime.materials.filter(m => m.id.endsWith(":note")).flatMap(m => m.objectiveIds));
}

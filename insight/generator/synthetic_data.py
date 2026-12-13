"""Generate labeled synthetic local-service jobs with template IDs for offline evaluation."""

from __future__ import annotations

import argparse
import random
from dataclasses import dataclass
from pathlib import Path

from app.schemas import TrainingJob

# Labels match db/seed/001_categories_areas.sql exactly. Twelve templates per trade
# let evaluation test both stratified splits and template-grouped splits.
SERVICE_EXAMPLES: dict[str, tuple[tuple[str, str], ...]] = {
    "Plumbing": (
        ("Leaking kitchen tap", "The faucet drips continuously and the sink drain is blocked."),
        ("Water tank leakage", "Repair a leaking overhead water pipe and replace the shutoff valve."),
        ("Toilet flush repair", "The bathroom toilet cistern overflows and needs a plumber."),
        ("Low water pressure", "Inspect plumbing pipes, shower fittings, and main water supply."),
        ("Geyser pipe replacement", "Hot water outlet pipe is corroded and dripping onto the wall."),
        ("Blocked washroom drain", "Floor drain backs up during showers and needs clearing."),
        ("Kitchen sink trap leak", "Water collects under the basin cabinet whenever the tap runs."),
        ("Submersible motor valve", "Check valve fails to hold water pressure in the tank line."),
        ("New bathroom mixer install", "Fit a wall-mounted shower mixer and test pipe joints."),
        ("Main line seepage", "Damp patch near the ground pipe suggests a pinhole water leak."),
        ("Outdoor garden bibcock", "Replace a broken brass tap and reseal threaded plumbing."),
        ("Washbasin drain replacement", "Install a new PVC waste trap and seal the sink outlet."),
    ),
    "Electrical": (
        ("Breaker keeps tripping", "An electrician must trace faulty wiring and a short circuit."),
        ("Install ceiling fan", "Connect electrical switches, dimmer, and ceiling fan wiring."),
        ("UPS inverter fault", "The UPS trips the main breaker whenever backup power engages."),
        ("Sparking wall socket", "Replace a burnt power outlet and inspect internal wiring."),
        ("Distribution board check", "Main DB box hums under load and two breakers feel warm."),
        ("Install LED tube lights", "Mount six LED battens and wire a new two-gang switch."),
        ("Generator changeover switch", "Automatic transfer switch fails to flip back to grid power."),
        ("Earthing wire inspection", "Mild tingling from metal appliances indicates weak grounding."),
        ("AC power point upgrade", "Run heavy-gauge cable and install a 20-amp dedicated socket."),
        ("Bedroom dimmer replacement", "Flickering lights suggest a loose neutral or worn switch."),
        ("Outdoor security floodlight", "Install weatherproof LED light and connect timer switch."),
        ("Doorbell transformer dead", "Chime stopped working; check low-voltage wiring and bell push."),
    ),
    "Painting": (
        ("Repaint bedroom walls", "Need a painter for interior primer, putty, and two emulsion coats."),
        ("Exterior house painting", "Scrape peeling paint and apply weatherproof exterior coats."),
        ("Refresh ceiling paint", "Prepare damp spots and paint the drawing room ceiling white."),
        ("Paint living room", "Apply wall primer and two coats of matte paint with a roller."),
        ("Wooden door enamel", "Sand old gloss paint and apply two fresh enamel coats."),
        ("Staircase wall touchup", "Patch scuff marks, sand putty smooth, and match wall color."),
        ("Boundary gate repaint", "Wire-brush light rust and coat iron gate with black enamel."),
        ("Kids room two-tone", "Mask trims cleanly and paint an accent wall with low-odor paint."),
        ("Damp wall treatment", "Scrape flaking plaster, seal moisture barrier, and repaint."),
        ("Balcony railing polish", "Prime exterior metal railings and spray protective finish."),
        ("Office cabin repaint", "Repaint partition walls over the weekend with satin emulsion."),
        ("Kitchen ceiling freshening", "Clean grease film, prime stains, and coat with washable paint."),
    ),
    "Carpentry": (
        ("Broken wardrobe hinges", "A carpenter should repair the wooden cabinet and door hinges."),
        ("Custom wooden shelves", "Build timber wall shelving and fit a matching wooden cupboard."),
        ("Repair dining table", "Tighten loose furniture joints and polish the wooden tabletop."),
        ("Stuck wooden door", "Plane door edge, align frame, and refit brass hinges."),
        ("Kitchen drawer runners", "Replace bent metal drawer slides and align wooden fronts."),
        ("Bed frame creaking", "Reinforce timber slats and tighten corner brackets on double bed."),
        ("Install smart door lock", "Chisel wooden door mortise cleanly to fit new handle lock."),
        ("Study desk assembly", "Cut cable grommet hole and reinforce wobbly plywood legs."),
        ("Pantry cabinet door", "Re-hang sagging laminated shutter and adjust concealed hinges."),
        ("Wooden partition repair", "Replace cracked MDF panel and trim molding strips."),
        ("Shoe rack custom build", "Measure entryway alcove and build compact ventilated cabinet."),
        ("Window latch woodwork", "Repair swollen timber sash and fit new tower bolts."),
    ),
    "AC repair and installation": (
        ("AC not cooling", "Split air conditioner needs refrigerant gas check and coil service."),
        ("Install split air conditioner", "Mount indoor and outdoor AC units with insulated copper piping."),
        ("Air conditioner water leak", "Clean indoor AC drain pipe, blower wheel, and cooling filters."),
        ("Inverter AC compressor fault", "HVAC technician needed for outdoor unit PCB and compressor test."),
        ("AC master service", "Wash indoor evaporator fins and pressure-wash outdoor condenser."),
        ("Relocate split AC", "Pump down refrigerant gas, unmount unit, and reinstall upstairs."),
        ("Noisy outdoor AC fan", "Condenser fan blade rattles loudly during peak afternoon heat."),
        ("Thermostat sensor error", "Inverter split AC shows error code and shuts down after five minutes."),
        ("Copper pipe insulation", "Replace torn foam lagging on outdoor suction line."),
        ("AC breaker trips on start", "Check compressor capacitor and starting current draw."),
        ("Low airflow from indoor unit", "Clean clogged blower drum and verify fan motor speed."),
        ("Annual HVAC tune-up", "Inspect two split units before summer and test cooling delta."),
    ),
    "Masonry": (
        ("Repair brick boundary wall", "A mason must rebuild damaged brickwork using cement mortar."),
        ("Replace cracked floor tiles", "Lay ceramic floor tiles, apply grout, and level concrete base."),
        ("Plaster damaged wall", "Repair masonry cracks with sand and cement plaster finish."),
        ("Build concrete steps", "Need a mason for brick construction and outdoor stair repairs."),
        ("Bathroom tile regrouting", "Rake out crumbling grout lines and seal wet-area tile joints."),
        ("Roof screed patching", "Fix hairline cracks in terrace concrete to stop rainwater seepage."),
        ("Marble threshold fitting", "Cut and level marble sill at bathroom doorway with white cement."),
        ("Driveway paver leveling", "Lift sunken interlocking pavers, compact sand bed, and relay."),
        ("Kitchen backsplash tiles", "Install subway ceramic tiles behind stove and trim edges."),
        ("Pillar plaster corner", "Rebuild chipped concrete column edge and smooth cement coat."),
        ("Courtyard drain slope", "Re-screed cement floor toward gully trap so water drains."),
        ("Patch brick planter", "Repoint loose bricks and waterproof interior mortar face."),
    ),
    "Home cleaning": (
        ("Deep clean apartment", "Clean tiled floors, kitchen grease, dust, and bathroom surfaces."),
        ("Sofa steam cleaning", "Remove upholstery stains and shampoo fabric carpets with steam."),
        ("Move out house cleaning", "Need cleaners to scrub, mop, vacuum, and sanitize four rooms."),
        ("Kitchen deep cleaning", "Degrease stove hood, wipe cabinets, and scrub tile backsplash."),
        ("Post-renovation cleanup", "Clear fine paint dust, scrape mortar spots, and polish glass."),
        ("Mattress sanitization", "Vacuum dust mites, treat spots, and steam-clean two mattresses."),
        ("Bathroom descaling service", "Remove hard-water stains from glass shower, tiles, and taps."),
        ("Carpet shampoo service", "Deep wash two living room rugs and extract excess moisture."),
        ("Window glass & tracks", "Clean sliding window channels, screens, and exterior panes."),
        ("Spring cleaning bedrooms", "Dust ceiling fans, wipe wardrobes, and mop marble floors."),
        ("Dining chairs upholstery", "Spot-clean six fabric dining chairs and deodorize cushions."),
        ("Balcony & patio wash", "Scrub outdoor floor tiles, wash railings, and clear dust."),
    ),
    "Appliance repair": (
        ("Washing machine not spinning", "Repair washing machine motor, belt, and drum control board."),
        ("Refrigerator not cooling", "Fridge thermostat and compressor relay need diagnostic repair."),
        ("Microwave oven fault", "An appliance technician must test the microwave heating element."),
        ("Dishwasher stops mid cycle", "Inspect dishwasher drain pump, heater, and control module."),
        ("Front-load washer leak", "Water drips from door gasket during rinse cycle."),
        ("Deep freezer frost buildup", "Check defrost timer, heater coil, and door seal gasket."),
        ("Clothes dryer no heat", "Tumble dryer spins normally but thermal fuse or heater failed."),
        ("Gas oven igniter issue", "Built-in baking oven clicks continuously and fails to light."),
        ("Water dispenser warm", "Cooler compressor runs intermittently and cold tank stays lukewarm."),
        ("Inverter fridge noise", "Loud hum from rear evaporator fan when freezer door closes."),
        ("Semi-auto spinner jammed", "Spin tub motor stalls under load; inspect brake and capacitor."),
        ("Kitchen hood suction weak", "Repair exhaust fan motor and replace faulty speed switches."),
    ),
}

LAHORE_AREAS = (
    "DHA Phase 5",
    "Gulberg III",
    "Model Town",
    "Johar Town",
    "Bahria Town",
    "Wapda Town",
    "Cavalry Ground",
    "Cantt",
)

TIMING_PHRASES = (
    "this week",
    "tomorrow morning",
    "over the weekend",
    "today if available",
    "by Friday evening",
)

CONTEXT_PHRASES = (
    "Access available via main gate.",
    "Please bring standard tools and spare parts.",
    "Ground floor apartment with parking.",
    "Inspection preferred before final quote.",
    "Materials can be arranged locally.",
)


@dataclass(frozen=True)
class SyntheticJobRecord:
    """Labeled synthetic job record with explicit template provenance."""

    title: str
    description: str
    category: str
    template_id: str

    def to_training_job(self) -> TrainingJob:
        return TrainingJob(
            title=self.title,
            description=self.description,
            category=self.category,
        )

    def to_dict(self) -> dict[str, str]:
        return {
            "title": self.title,
            "description": self.description,
            "category": self.category,
            "template_id": self.template_id,
        }


def generate_synthetic_dataset(
    samples_per_category: int = 100,
    seed: int = 42,
) -> list[SyntheticJobRecord]:
    """Return balanced, deterministic synthetic jobs carrying template_id provenance."""
    if samples_per_category < 1:
        raise ValueError("samples_per_category must be positive")

    rng = random.Random(seed)
    records: list[SyntheticJobRecord] = []
    for category, examples in SERVICE_EXAMPLES.items():
        slug = category.lower().replace(" ", "_")
        for index in range(samples_per_category):
            template_idx = index % len(examples)
            title, description = examples[template_idx]
            area = rng.choice(LAHORE_AREAS)
            timing = rng.choice(TIMING_PHRASES)
            context = rng.choice(CONTEXT_PHRASES)
            records.append(
                SyntheticJobRecord(
                    title=title,
                    description=f"{description} Location: {area}, needed {timing}. {context}",
                    category=category,
                    template_id=f"{slug}_t{template_idx:02d}",
                )
            )
    rng.shuffle(records)
    return records


def generate_synthetic_jobs(samples_per_category: int = 80, seed: int = 42) -> list[TrainingJob]:
    """Return TrainingJob records for callers that do not require template_id."""
    return [record.to_training_job() for record in generate_synthetic_dataset(samples_per_category, seed)]


def main() -> None:
    """Export synthetic training records (including template_id) as CSV."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples-per-category", type=int, default=100)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data/synthetic/jobs.csv",
    )
    args = parser.parse_args()
    records = generate_synthetic_dataset(args.samples_per_category, args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    import pandas as pd

    pd.DataFrame([record.to_dict() for record in records]).to_csv(args.output, index=False)
    print(f"Wrote {len(records)} synthetic jobs to {args.output}")


if __name__ == "__main__":
    main()

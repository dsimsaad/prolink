"""Generate labeled synthetic local-service jobs with template IDs for offline evaluation."""

from __future__ import annotations

import argparse
import random
from dataclasses import dataclass
from pathlib import Path

from app.schemas import TrainingJob

# Labels match db/seed/001_categories_areas.sql exactly. Twenty templates per trade
# (including short descriptions, Roman Urdu phrasings, and realistic cross-category
# boundary cases) let template-grouped evaluation measure real generalization.
SERVICE_EXAMPLES: dict[str, tuple[tuple[str, str], ...]] = {
    "Plumbing": (
        ("Leaking kitchen tap", "The kitchen faucet drips continuously and the sink drain pipe is blocked."),
        ("Water tank leakage", "Repair a leaking overhead water tank pipe and replace the main shutoff valve."),
        ("Toilet flush repair", "The bathroom toilet cistern overflows continuously and needs a plumber."),
        ("Low water pressure", "Inspect plumbing pipes, shower fittings, and main water supply line."),
        ("Geyser pipe replacement", "Hot water geyser outlet pipe is corroded and dripping onto the wall."),
        ("Blocked washroom drain", "Bathroom floor drain backs up during showers and needs clearing."),
        ("Kitchen sink trap leak", "Water collects under the kitchen basin cabinet whenever the tap runs."),
        ("Submersible motor valve", "Water pump check valve fails to hold pressure in the overhead tank pipe."),
        ("New bathroom mixer install", "Fit a wall-mounted shower mixer, bibcock, and test plumbing joints."),
        ("Main line seepage", "Damp patch near the ground water line suggests a pinhole pipe leak."),
        ("Outdoor garden bibcock", "Replace a broken brass tap and reseal threaded water pipe fittings."),
        ("Washbasin drain replacement", "Install a new PVC waste trap and seal the washroom sink outlet."),
        ("Tap leak urgent", "Kitchen sink tap dripping fast since morning, need quick plumber visit."),
        ("Nal leak ho raha hai", "Kitchen ka nal aur neechay ka pipe leak hai, pani zaya ho raha hai."),
        ("Bathroom pani band", "Washroom ka drain block ho gaya hai, plumber chahiye safai ke liye."),
        ("Commode flush kharab", "Toilet tank ka valve toot gaya hai aur pani continuously beh raha hai."),
        ("Geyser pani leak", "Gas geyser ke garam pani walay pipe se leakage ho rahi hai."),
        ("Shower head replacement", "Old bathroom shower head is choked with rust; replace tap and pipe nipple."),
        ("Bathroom tile seepage", "Water leaking from concealed pipe behind bathroom ceramic tiles; wall plaster looks damp."),
        ("Washbasin wall dampness", "Water seepage around basin pipe joint is loosening cement grout on wall."),
    ),
    "Electrical": (
        ("Breaker keeps tripping", "An electrician must trace faulty wiring and a short circuit in the panel."),
        ("Install ceiling fan", "Connect electrical switches, fan dimmer regulator, and ceiling fan wiring."),
        ("UPS inverter fault", "The UPS inverter trips the main breaker whenever backup power engages."),
        ("Sparking wall socket", "Replace a burnt power outlet socket and inspect internal wall wiring."),
        ("Distribution board check", "Main DB distribution box hums under load and two breakers feel warm."),
        ("Install LED tube lights", "Mount six LED batten lights and wire a new two-gang wall switch."),
        ("Generator changeover switch", "Automatic transfer changeover switch fails to flip back to grid power."),
        ("Earthing wire inspection", "Mild electric shock from metal body indicates weak earthing ground wire."),
        ("AC power point upgrade", "Run heavy-gauge copper cable and install a 20-amp dedicated power socket."),
        ("Bedroom dimmer replacement", "Flickering bedroom lights suggest a loose neutral wire or worn switch."),
        ("Outdoor security floodlight", "Install weatherproof LED floodlight and connect dusk timer switch."),
        ("Doorbell transformer dead", "Electric doorbell chime stopped working; check low-voltage wiring."),
        ("Breaker trips often", "Main circuit breaker trips every evening when lights and fans run."),
        ("Bijli wiring short", "Kamray ki bijli short circuit ho rahi hai, electrician chahiye."),
        ("UPS trip ho raha", "Light janay par UPS inverter breaker trip kar deta hai, wiring check karwani hai."),
        ("Switch board jala hua", "Wall power socket jal gaya hai, naya switch board aur wire lagwana hai."),
        ("Fan regulator change", "Ceiling fan speed dimmer kharab hai aur spark karta hai."),
        ("Voltage fluctuation check", "House lights dim randomly; need electrician to inspect main phase wire."),
        ("Washing machine socket fault", "Power socket behind washing machine sparks and trips breaker when turned on."),
        ("Kitchen hood switch wiring", "Exhaust fan wall switch burnt out; need wiring check and regulator replacement."),
    ),
    "Painting": (
        ("Repaint bedroom walls", "Need a painter for interior wall primer, putty, and two emulsion coats."),
        ("Exterior house painting", "Scrape peeling exterior paint and apply weatherproof weathercoat paint."),
        ("Refresh ceiling paint", "Prepare damp ceiling spots and paint the drawing room ceiling white."),
        ("Paint living room", "Apply wall primer and two coats of matte emulsion paint with a roller."),
        ("Wooden door enamel", "Sand old gloss paint on door and apply two fresh enamel paint coats."),
        ("Staircase wall touchup", "Patch wall scuff marks, sand putty smooth, and match emulsion color."),
        ("Boundary gate repaint", "Wire-brush light rust and coat iron gate with black enamel paint."),
        ("Kids room two-tone", "Mask trims cleanly and paint an accent wall with low-odor matte paint."),
        ("Balcony railing polish", "Prime exterior metal railings and spray protective enamel finish."),
        ("Office cabin repaint", "Repaint office partition walls over the weekend with satin emulsion."),
        ("Kitchen ceiling freshening", "Clean grease film, prime stains, and coat ceiling with washable paint."),
        ("TV lounge feature wall", "Apply textured wall paint and two primer coats on drawing room wall."),
        ("Wall paint peeling", "Bedroom wall paint is flaking; need quick putty and fresh coat."),
        ("Kamray ka rang", "Do kamron ki deewaron par naya rang aur putty karwana hai, painter chahiye."),
        ("Chhat ka whitewash", "Drawing room ki ceiling par safed distemper ya emulsion paint karna hai."),
        ("Gate ka paint", "Main iron gate par zang saaf kar ke black enamel rang karwana hai."),
        ("Exterior weathercoat", "Ghar ke bahar wali deewar ka rang utar gaya hai, weathercoat lagwana hai."),
        ("Touchup before shifting", "Full flat repainting with matte emulsion before new tenants move in."),
        ("Damp wall putty & paint", "Scrape flaking damp plaster on wall, seal moisture barrier, apply putty and repaint."),
        ("Boundary wall paint & crack", "Fill hairline plaster cracks on exterior wall and apply two coats of weathercoat."),
    ),
    "Carpentry": (
        ("Broken wardrobe hinges", "A carpenter should repair the wooden wardrobe cabinet and door hinges."),
        ("Custom wooden shelves", "Build solid timber wall shelving and fit a matching wooden cupboard."),
        ("Repair dining table", "Tighten loose wooden furniture joints and polish the dining tabletop."),
        ("Stuck wooden door", "Plane swollen wooden door edge, align frame, and refit brass hinges."),
        ("Kitchen drawer runners", "Replace bent metal drawer slides and align wooden cabinet fronts."),
        ("Bed frame creaking", "Reinforce timber bed slats and tighten corner brackets on double bed."),
        ("Install smart door lock", "Chisel wooden door mortise cleanly to fit a new handle lock."),
        ("Study desk assembly", "Cut cable grommet hole and reinforce wobbly plywood desk legs."),
        ("Pantry cabinet door", "Re-hang sagging laminated cupboard shutter and adjust concealed hinges."),
        ("Wooden partition repair", "Replace cracked MDF wood panel and trim wooden molding strips."),
        ("Shoe rack custom build", "Measure entryway alcove and build compact wooden shoe cabinet."),
        ("Window latch woodwork", "Repair swollen timber window sash and fit new brass tower bolts."),
        ("Door hinge loose", "Bedroom wooden door hinge came off frame, need carpenter urgently."),
        ("Almari ka darwaza", "Wooden almari ke hinges toot gaye hain, carpenter chahiye theek karne ke liye."),
        ("Darwaza jam ho gaya", "Lakri ka main door phool gaya hai aur lock band nahi hota."),
        ("Kitchen cabinet repair", "Kitchen ke wooden drawers aur cupboard ka handle theek karwana hai."),
        ("Bed ki lakri tooti", "Double bed ka wooden side frame crack ho gaya hai, mazboot karwana hai."),
        ("Curtain rod & wood pelmet", "Mount wooden curtain pelmet box and align timber brackets."),
        ("Wooden door polish & varnish", "Sand old enamel off timber main door, apply wood varnish polish, and refit hinges."),
        ("Cabinet stain & hinge fix", "Clean grease off kitchen wooden cabinet shutter, tighten hinges, and realign latch."),
    ),
    "AC repair and installation": (
        ("AC not cooling", "Split air conditioner needs refrigerant gas refill check and cooling coil service."),
        ("Install split air conditioner", "Mount indoor and outdoor split AC units with insulated copper piping."),
        ("Air conditioner water leak", "Clean indoor AC drain pipe, blower wheel, and clogged cooling filters."),
        ("Inverter AC compressor fault", "HVAC technician needed for outdoor AC unit PCB and compressor test."),
        ("AC master service", "Wash indoor AC evaporator fins and pressure-wash outdoor condenser coil."),
        ("Relocate split AC", "Pump down AC refrigerant gas, unmount split unit, and reinstall upstairs."),
        ("Noisy outdoor AC fan", "Split AC outdoor condenser fan blade rattles loudly during afternoon heat."),
        ("Thermostat sensor error", "Inverter split AC displays error code and shuts cooling down after five minutes."),
        ("Copper pipe insulation", "Replace torn foam lagging on outdoor AC copper suction pipe."),
        ("Low airflow from indoor unit", "Clean clogged split AC blower drum and verify indoor fan motor speed."),
        ("Annual HVAC tune-up", "Inspect two split air conditioners before summer and test cooling delta."),
        ("Window AC gas charging", "Older window air conditioner blows warm air; check compressor gas pressure."),
        ("AC gas refill", "1.5 ton split AC not cooling properly, needs gas top-up and service."),
        ("AC thanda nahi kar raha", "Split AC hawa garam de raha hai, gas check aur cooling service chahiye."),
        ("AC pani tapak raha", "Indoor AC unit se pani leak ho raha hai, drain pipe saaf karwana hai."),
        ("Naya AC lagwana hai", "Bedroom mein naya 1.5 ton inverter split AC install karwana hai."),
        ("AC outdoor awaz", "AC ke bahar walay condenser unit se bohat shor aa raha hai."),
        ("AC coil pressure wash", "General AC master service for two inverter split units before summer."),
        ("AC breaker trips on start", "Split AC trips power breaker on startup; check compressor capacitor and starting draw."),
        ("AC PCB & thermostat fault", "Inverter AC control board PCB flashes error and outdoor compressor will not start."),
    ),
    "Masonry": (
        ("Repair brick boundary wall", "A mason must rebuild damaged brickwork using sand and cement mortar."),
        ("Replace cracked floor tiles", "Lay ceramic floor tiles, apply cement grout, and level concrete base."),
        ("Plaster damaged wall", "Repair masonry wall cracks with sand and cement plaster finish."),
        ("Build concrete steps", "Need a mason for brick construction and outdoor concrete stair repairs."),
        ("Roof screed patching", "Fix hairline cracks in terrace concrete screed to stop rainwater seepage."),
        ("Marble threshold fitting", "Cut and level marble sill at bathroom doorway with white cement."),
        ("Driveway paver leveling", "Lift sunken interlocking pavers, compact sand bed, and relay bricks."),
        ("Kitchen backsplash tiles", "Install subway ceramic tiles behind stove and trim mortar edges."),
        ("Pillar plaster corner", "Rebuild chipped concrete column edge and smooth cement plaster coat."),
        ("Patch brick planter", "Repoint loose garden bricks and waterproof interior cement mortar face."),
        ("Granite countertop cutout", "Cut marble slab edge cleanly and set with epoxy and white cement."),
        ("Wall block partition", "Build a small concrete block partition wall with smooth plaster."),
        ("Floor tile cracked", "Three drawing room ceramic floor tiles are loose and need regrouting."),
        ("Deewar ka plaster", "Kamray ki deewar ka cement plaster gir raha hai, mistri chahiye."),
        ("Farsh ki tiles lagwani", "Washroom aur kitchen ki tooti hui ceramic tiles badalwani hain."),
        ("Eent ki deewar repair", "Boundary wall ki kuch bricks hil gayi hain, cement mortar se theek karni hain."),
        ("Chhat ki waterproofing", "Terrace concrete mein cracks hain, cement screed se band karwani hain."),
        ("Marble floor joint fill", "Fill chipped marble floor joints with matching white cement grout."),
        ("Bathroom tile regrouting", "Rake out crumbling grout around shower drain and reseal wet tiles to stop water seepage."),
        ("Courtyard drain cement slope", "Re-screed concrete courtyard floor toward water drain gully so water flows out."),
    ),
    "Home cleaning": (
        ("Deep clean apartment", "Deep clean tiled floors, kitchen grease, dust, and bathroom surfaces."),
        ("Sofa steam cleaning", "Remove upholstery stains and steam shampoo fabric sofas and carpets."),
        ("Move out house cleaning", "Need cleaners to scrub, mop, vacuum, and sanitize four bedrooms."),
        ("Kitchen deep cleaning", "Degrease stove hood, wipe cabinets, and scrub kitchen tile backsplash."),
        ("Mattress sanitization", "Vacuum dust mites, treat spots, and steam-clean two mattresses."),
        ("Carpet shampoo service", "Deep wash two living room carpets and extract excess moisture."),
        ("Window glass & tracks", "Clean sliding window glass channels, mesh screens, and exterior panes."),
        ("Spring cleaning bedrooms", "Dust ceiling fans, wipe wardrobes, vacuum rugs, and mop marble floors."),
        ("Dining chairs upholstery", "Spot-clean six fabric dining chairs and deodorize upholstery cushions."),
        ("Balcony & patio wash", "Scrub outdoor floor tiles, wash balcony railings, and clear dust."),
        ("Water tank cleaning", "Scrub and sanitize overhead plastic water tank and flush sediment."),
        ("Office carpet vacuum", "Deep vacuum and sanitize reception carpet and glass partitions."),
        ("Sofa deep clean", "Five-seater fabric sofa has tea stains, need steam cleaning visit."),
        ("Ghar ki safai", "Pure ghar ki deep cleaning, farsh mop aur kitchen safai karwani hai."),
        ("Sofa aur carpet wash", "Drawing room ke sofa aur qaleen ki steam shampoo cleaning chahiye."),
        ("Kitchen chiknahat safai", "Kitchen cabinets aur stove hood se grease aur oil saaf karwana hai."),
        ("Washroom deep scrub", "Do bathrooms ki complete scrubbing, sanitization aur glass safai chahiye."),
        ("Curtain & blind dusting", "Vacuum heavy curtains, dust window blinds, and wipe glass panes."),
        ("Post-renovation paint dust", "Clear fine paint dust, scrape dried cement mortar spots off tiles, and polish glass."),
        ("Bathroom hard-water descaling", "Remove hard-water stains from shower glass, bathroom floor tiles, sink, and taps."),
    ),
    "Appliance repair": (
        ("Washing machine not spinning", "Repair washing machine motor, belt, and drum control board."),
        ("Refrigerator not cooling", "Fridge thermostat and compressor relay need diagnostic appliance repair."),
        ("Microwave oven fault", "An appliance technician must test the microwave heating element magnetron."),
        ("Dishwasher stops mid cycle", "Inspect dishwasher drain pump, heater, and electronic control module."),
        ("Front-load washer leak", "Water drips from washing machine door gasket during rinse cycle."),
        ("Deep freezer frost buildup", "Check freezer defrost timer, heater coil, and rubber door seal gasket."),
        ("Clothes dryer no heat", "Tumble dryer drum spins normally but thermal fuse or heater failed."),
        ("Gas oven igniter issue", "Built-in baking oven igniter clicks continuously and fails to light."),
        ("Inverter fridge noise", "Loud hum from rear refrigerator evaporator fan when freezer door closes."),
        ("Semi-auto spinner jammed", "Spin dryer tub motor stalls under load; inspect brake and capacitor."),
        ("Automatic washer error", "Top-load automatic washing machine shows drain error and stops mid-wash."),
        ("Electric kettle & toaster", "Small kitchen appliance repair for faulty thermostat switch and cord."),
        ("Fridge not cooling", "Double-door fridge lower compartment stays warm, need technician."),
        ("Washing machine kharab", "Automatic washing machine spin nahi kar rahi aur shor karti hai."),
        ("Fridge thanda nahi", "Refrigerator ka freezer theek hai par neechay thandak nahi aa rahi."),
        ("Microwave garam nahi karta", "Microwave oven chalta hai par khana garam nahi hota, repair karwana hai."),
        ("Dispenser thanda pani band", "Water dispenser ka cold tank thanda nahi kar raha, compressor check karein."),
        ("Deep freezer gas issue", "Chest freezer cooling kam ho gayi hai, thermostat aur relay check karwana hai."),
        ("Washing machine trips breaker", "Washing machine motor trips wall power breaker during spin cycle; check capacitor."),
        ("Kitchen hood motor repair", "Exhaust hood appliance fan motor hums weakly and speed switch is jammed."),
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
    "Garden Town",
    "Faisal Town",
)

TIMING_PHRASES = (
    "this week",
    "tomorrow morning",
    "over the weekend",
    "today if available",
    "by Friday evening",
    "aaj shaam tak",
    "kal subah",
)

CONTEXT_PHRASES = (
    "Access available via main gate.",
    "Please bring standard tools and spare parts.",
    "Ground floor apartment with parking.",
    "Inspection preferred before final quote.",
    "Materials can be arranged locally.",
    "Please call before arriving.",
    "Urgent kaam hai, please visit soon.",
)

CASUAL_PREFIXES = (
    "",
    "",
    "",
    "Urgent: ",
    "Need help: ",
    "Salam, ",
    "Looking for a pro - ",
)

NOISE_SUFFIXES = (
    "",
    "",
    "",
    " Pls confirm rate.",
    " Visit ASAP.",
    " Rate munasib hona chahiye.",
    " Need experienced technician.",
)

# Shared cross-category context phrases that naturally occur across related trades
# (using the exact same pool for both sides prevents the model from memorizing a note -> single class).
SHARED_PAIR_NOTES: dict[str, tuple[str, ...]] = {
    "Plumbing": (
        "Damp wall plaster and loose ceramic tiles around the bathroom floor drain.",
        "Water seepage near the washbasin pipe and shower tile grout.",
        "Water leaks onto the washroom floor near the washing machine outlet.",
    ),
    "Masonry": (
        "Damp wall plaster and loose ceramic tiles around the bathroom floor drain.",
        "Water seepage near the washbasin pipe and shower tile grout.",
        "Flaking damp wall plaster cracks need fixing before fresh paint coats.",
    ),
    "Electrical": (
        "Trips the main breaker and wall power socket heats up during operation.",
        "Switch and motor capacitor fault whenever the unit starts under load.",
        "Power line trips when the inverter compressor or stabilizer kicks in.",
    ),
    "Appliance repair": (
        "Trips the main breaker and wall power socket heats up during operation.",
        "Switch and motor capacitor fault whenever the unit starts under load.",
        "Water leaks onto the washroom floor near the washing machine outlet.",
    ),
    "AC repair and installation": (
        "Power line trips when the inverter compressor or stabilizer kicks in.",
        "Cooling coil, thermostat sensor, and compressor need diagnostic check.",
        "Water dripping down the painted wall from indoor drain pipe.",
    ),
    "Painting": (
        "Flaking damp wall plaster cracks need fixing before fresh paint coats.",
        "Wooden door frame needs sanding, fresh enamel polish, and touchup.",
        "Fine paint dust and dried mortar marks left on floor tiles after work.",
    ),
    "Carpentry": (
        "Wooden door frame needs sanding, fresh enamel polish, and touchup.",
        "Kitchen wooden cabinets and shelves have heavy grease and loose fittings.",
        "Door frame near damp bathroom wall plaster is swollen.",
    ),
    "Home cleaning": (
        "Fine paint dust and dried mortar marks left on floor tiles after work.",
        "Kitchen wooden cabinets and shelves have heavy grease and loose fittings.",
        "Hard-water stains on bathroom tiles, shower glass, sink, and taps.",
    ),
}

GENERIC_SHORT_TITLES = (
    "Urgent repair needed",
    "Need technician today",
    "Home maintenance issue",
    "Kaam karwana hai",
    "Quick fix required",
    "Please inspect and fix",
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


def _apply_realistic_noise(
    title: str,
    description: str,
    category: str,
    rng: random.Random,
) -> tuple[str, str]:
    """Apply varied customer phrasing styles (formal, concise, casual/Roman Urdu, cross-trade notes)."""
    area = rng.choice(LAHORE_AREAS)
    timing = rng.choice(TIMING_PHRASES)
    context = rng.choice(CONTEXT_PHRASES)
    prefix = rng.choice(CASUAL_PREFIXES)
    suffix = rng.choice(NOISE_SUFFIXES)

    # ~11% of postings are terse/ambiguous real-world customer messages that overlap a related trade.
    if rng.random() < 0.11 and category in SHARED_PAIR_NOTES:
        out_title = rng.choice(GENERIC_SHORT_TITLES)
        if rng.random() < 0.35:
            out_title = out_title.lower()
        symptom = rng.choice(SHARED_PAIR_NOTES[category])
        out_desc = f"{prefix}{symptom} Area: {area}, {timing}.{suffix}"
        return out_title.strip(), out_desc.strip()

    # ~22% of remaining postings include a secondary detail referencing a neighboring trade.
    overlap_note = ""
    if rng.random() < 0.22 and category in SHARED_PAIR_NOTES:
        overlap_note = f" {rng.choice(SHARED_PAIR_NOTES[category])}"

    # ~16% of customers write a vague/generic title instead of naming the exact trade.
    out_title = rng.choice(GENERIC_SHORT_TITLES) if rng.random() < 0.16 else title

    style = rng.random()
    if style < 0.38:
        # Standard full posting
        out_desc = f"{prefix}{description}{overlap_note} Location: {area}, needed {timing}. {context}{suffix}"
    elif style < 0.64:
        # Concise posting without boilerplate context
        out_desc = f"{prefix}{description}{overlap_note} Area: {area} ({timing}).{suffix}"
    elif style < 0.85:
        # Short direct customer message
        out_desc = f"{description}{overlap_note} {area}, {timing}.{suffix}"
    else:
        # Casual lowercase / minimal punctuation phrasing
        clean_desc = description.rstrip(".")
        out_desc = f"{prefix.lower()}{clean_desc.lower()}{overlap_note.lower()} in {area.lower()} {timing}{suffix.lower()}"

    if rng.random() < 0.15:
        out_title = out_title.lower()
    return out_title.strip(), out_desc.strip()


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
            raw_title, raw_description = examples[template_idx]
            title, description = _apply_realistic_noise(raw_title, raw_description, category, rng)
            records.append(
                SyntheticJobRecord(
                    title=title,
                    description=description,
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

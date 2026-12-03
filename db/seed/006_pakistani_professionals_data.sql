-- ==============================================================================
-- Seed: 006_pakistani_professionals_data.sql
-- Purpose: Populate 36 approved Pakistani professionals across all 8 standard
--          trade categories plus 8 custom professions (saved under 'Others'),
--          with realistic Pakistani names, 11-digit mobile numbers, CNICs,
--          Lahore residential addresses, skill tags, service areas, starting
--          prices (PKR), and Bayesian ratings.
-- Prerequisites:
--   1. Migrations 001 through 016 applied (includes 'Others' category,
--      starting_price, father_name, cnic, residential_address, and 0XXXXXXXXXX phone format).
--   2. db/seed/001_categories_areas.sql applied.
-- Removal: Run db/seed/995_remove_pakistani_professionals_data.sql to remove
--          only the records created by this script.
-- ==============================================================================

BEGIN;

-- Ensure the catch-all 'Others' category exists and is active for custom jobs
INSERT INTO public.categories (name, is_active)
VALUES ('Others', true)
ON CONFLICT (name) DO UPDATE SET is_active = true;

DO $$
DECLARE
    v_area_ids bigint[];
    v_num_areas int;
    v_admin_actor uuid;

    v_pro RECORD;
    v_user_id uuid;
    v_cat_id bigint;
    v_sec_cat_id bigint;
    v_area1 bigint;
    v_area2 bigint;
    v_area3 bigint;
    v_avg_bayes numeric(4,3);
BEGIN
    SELECT array_agg(id ORDER BY id) INTO v_area_ids FROM public.areas;
    v_num_areas := COALESCE(cardinality(v_area_ids), 0);

    IF v_num_areas = 0 THEN
        RAISE EXCEPTION 'Seed prerequisite missing: Run db/seed/001_categories_areas.sql before running 006_pakistani_professionals_data.sql.';
    END IF;

    -- Optional admin actor for reviewed_by attribution
    SELECT id INTO v_admin_actor
    FROM public.profiles
    WHERE role = 'admin'
    ORDER BY created_at ASC
    LIMIT 1;

    FOR v_pro IN
        SELECT *
        FROM (
            VALUES
                -- ============================================================
                -- 1. PLUMBING (4 professionals)
                -- ============================================================
                (
                    1,
                    'Muhammad Tariq Mehmood',
                    'Mehmood Ahmad',
                    '35202-4182910-1',
                    '03004182910',
                    'House 14, Street 6, Cavalry Ground, Lahore',
                    'Plumbing',
                    NULL::text,
                    ARRAY['PPRC Piping', 'Geyser Installation', 'Water Motor Repair', 'Leak Detection'],
                    11,
                    1200::numeric,
                    'available',
                    97.5::numeric,
                    28,
                    136,
                    'Master plumber with 11 years of experience in PPRC/uPVC piping, underground tank valves, bathroom concealed fittings, and instant/gas geyser servicing across Lahore.'
                ),
                (
                    2,
                    'Bilal Ahmed Qureshi',
                    'Shakeel Ahmed Qureshi',
                    '35202-5291034-3',
                    '03215291034',
                    'Flat 4B, Block H, Gulberg II, Lahore',
                    'Plumbing',
                    'Appliance repair',
                    ARRAY['Kitchen Sink Mixer', 'Drain Unblocking', 'Flush Tank Repair', 'Pressure Pump'],
                    7,
                    1000::numeric,
                    'available',
                    94.0::numeric,
                    19,
                    89,
                    'Reliable residential plumber specializing in concealed cistern repairs, kitchen drain traps, pressure booster pumps, and emergency pipe leak fixes.'
                ),
                (
                    3,
                    'Sajid Hussain Bhatti',
                    'Muhammad Hussain Bhatti',
                    '35201-6381920-5',
                    '03336381920',
                    'House 88, Block D, Johar Town, Lahore',
                    'Plumbing',
                    NULL::text,
                    ARRAY['Borewell Pump', 'Overhead Tank', 'Sanitary Fitting', 'Sewerage Line'],
                    14,
                    1500::numeric,
                    'available',
                    95.5::numeric,
                    34,
                    162,
                    'Senior sanitary and plumbing contractor handling full house bathroom renovations, automatic tank level controllers, and main water line replacements.'
                ),
                (
                    4,
                    'Imran Raza Gillani',
                    'Syed Raza Shah',
                    '35202-7410293-7',
                    '03457410293',
                    'Street 12, Walton Road, Lahore Cantt',
                    'Plumbing',
                    NULL::text,
                    ARRAY['Gas Geyser', 'Thermostat Valve', 'Tap Replacement', 'Pipe Welding'],
                    5,
                    900::numeric,
                    'busy',
                    91.0::numeric,
                    11,
                    50,
                    'Quick-response plumber for geyser servicing, washroom mixer installations, and kitchen sink blockages with clean, mess-free workmanship.'
                ),

                -- ============================================================
                -- 2. ELECTRICAL (4 professionals)
                -- ============================================================
                (
                    5,
                    'Usman Ghani Butt',
                    'Abdul Ghani Butt',
                    '35202-8192031-1',
                    '03018192031',
                    'House 23, Block C, Model Town, Lahore',
                    'Electrical',
                    NULL::text,
                    ARRAY['DB Board Wiring', 'UPS Changeover', 'Earthing', 'Breaker Panel'],
                    12,
                    1200::numeric,
                    'available',
                    98.0::numeric,
                    31,
                    151,
                    'Licensed electrician experienced in three-phase distribution boards, UPS/generator automatic changeover switches, surge protection, and fault tracing.'
                ),
                (
                    6,
                    'Kamran Akmal Sheikh',
                    'Akmal Hussain Sheikh',
                    '35202-9201928-3',
                    '03229201928',
                    'Plot 19, Sector Y, DHA Phase 3, Lahore',
                    'Electrical',
                    'Appliance repair',
                    ARRAY['Short Circuit Fix', 'Ceiling Fan', 'Chandelier Fitting', 'LED Lighting'],
                    8,
                    1000::numeric,
                    'available',
                    95.0::numeric,
                    22,
                    103,
                    'DHA and Cantt electrical specialist for short-circuit diagnostics, concealed house wiring, smart dimmer switches, and outdoor security floodlights.'
                ),
                (
                    7,
                    'Hamza Bin Khalid',
                    'Khalid Mehmood',
                    '35201-3349182-5',
                    '03123349182',
                    'House 45, Block K, Wapda Town, Lahore',
                    'Electrical',
                    NULL::text,
                    ARRAY['Inverter Wiring', 'Single Phase', 'Socket Installation', 'Voltage Check'],
                    6,
                    800::numeric,
                    'available',
                    93.5::numeric,
                    15,
                    69,
                    'Dependable electrician for home wiring upgrades, dedicated AC and microwave power lines, ceiling fan capacitor replacements, and meter board repairs.'
                ),
                (
                    8,
                    'Nadeem Ashraf Dar',
                    'Muhammad Ashraf Dar',
                    '35202-4491029-9',
                    '03344491029',
                    'House 9, Shadman II, Lahore',
                    'Electrical',
                    'AC repair and installation',
                    ARRAY['Three Phase', 'Sub-Meter', 'Earthing Rod', 'Industrial Panel'],
                    15,
                    1500::numeric,
                    'available',
                    96.5::numeric,
                    26,
                    124,
                    '15 years of commercial and residential electrical experience including sub-meter installation, earthing pit testing, and heavy load balancing.'
                ),

                -- ============================================================
                -- 3. PAINTING (3 professionals)
                -- ============================================================
                (
                    9,
                    'Asif Ali Warraich',
                    'Riasat Ali Warraich',
                    '35202-5581920-1',
                    '03025581920',
                    'House 102, Sector C, Bahria Town, Lahore',
                    'Painting',
                    NULL::text,
                    ARRAY['Weather Shield', 'Interior Emulsion', 'Wood Polish', 'Wall Putty'],
                    10,
                    1500::numeric,
                    'available',
                    94.5::numeric,
                    21,
                    99,
                    'Interior and exterior house painter specializing in Nippon/Dulux emulsions, exterior weather shield, damp-wall primer treatment, and door deco polish.'
                ),
                (
                    10,
                    'Shoaib Akhtar Mughal',
                    'Akhtar Ali Mughal',
                    '35201-6672819-3',
                    '03236672819',
                    'Street 4, Allama Iqbal Town, Lahore',
                    'Painting',
                    'Masonry',
                    ARRAY['Texture Paint', 'Accent Wall', 'Enamel Paint', 'Crack Filling'],
                    8,
                    1200::numeric,
                    'available',
                    92.0::numeric,
                    14,
                    64,
                    'Detail-oriented painter offering accent texture walls, metal gate enamel painting, ceiling distemper, and smooth wall putty finishing.'
                ),
                (
                    11,
                    'Faisal Nawaz Gondal',
                    'Nawazish Ali Gondal',
                    '35202-7781923-5',
                    '03417781923',
                    'House 31, Garden Town, Lahore',
                    'Painting',
                    NULL::text,
                    ARRAY['Deco Finish', 'Lacquer Polish', 'Apartment Repaint', 'Waterproofing Primer'],
                    13,
                    1800::numeric,
                    'busy',
                    96.0::numeric,
                    24,
                    114,
                    'Full-apartment and villa repainting team lead with expertise in furniture lacquer polish, stair railing enamel, and fast move-in turnarounds.'
                ),

                -- ============================================================
                -- 4. CARPENTRY (3 professionals)
                -- ============================================================
                (
                    12,
                    'Rizwan Haider Chughtai',
                    'Ghulam Haider Chughtai',
                    '35202-8891023-7',
                    '03058891023',
                    'House 56, Block G, Gulberg III, Lahore',
                    'Carpentry',
                    NULL::text,
                    ARRAY['Kitchen Cabinets', 'Wardrobe Hinges', 'Door Lock Fitting', 'Wood Polish'],
                    14,
                    1500::numeric,
                    'available',
                    97.0::numeric,
                    29,
                    141,
                    'Skilled carpenter crafting and repairing modular kitchen cabinets, sliding wardrobe tracks, solid wood main doors, and hydraulic soft-close hinges.'
                ),
                (
                    13,
                    'Waqas Ahmad Dogar',
                    'Ahmad Yar Dogar',
                    '35201-9910283-1',
                    '03249910283',
                    'Street 8, Samanabad, Lahore',
                    'Carpentry',
                    NULL::text,
                    ARRAY['Furniture Repair', 'Custom Shelving', 'Curtain Rods', 'Bed Frame Fix'],
                    9,
                    1000::numeric,
                    'available',
                    93.0::numeric,
                    17,
                    78,
                    'Experienced woodworker for custom study desks, wall bookshelves, wooden bed frame reinforcement, and antique dining table restoration.'
                ),
                (
                    14,
                    'Zeeshan Raza Ansari',
                    'Raza Muhammad Ansari',
                    '35202-1029384-5',
                    '03311029384',
                    'House 72, Block M, DHA Phase 5, Lahore',
                    'Carpentry',
                    'Painting',
                    ARRAY['Smart Lock Mortise', 'Wooden Flooring', 'TV Console', 'Drawer Channels'],
                    7,
                    1200::numeric,
                    'available',
                    95.0::numeric,
                    16,
                    76,
                    'Precision carpenter specializing in smart door lock mortise cutting, laminate wooden flooring, media walls, and telescopic drawer channel replacements.'
                ),

                -- ============================================================
                -- 5. AC REPAIR AND INSTALLATION (4 professionals)
                -- ============================================================
                (
                    15,
                    'Salman Akram Bajwa',
                    'Muhammad Akram Bajwa',
                    '35202-2139485-3',
                    '03062139485',
                    'House 18, Block B, Faisal Town, Lahore',
                    'AC repair and installation',
                    'Electrical',
                    ARRAY['Inverter AC', 'Gas Refill R32/R410A', 'Master Service', 'PCB Repair'],
                    10,
                    1500::numeric,
                    'available',
                    98.5::numeric,
                    37,
                    180,
                    'HVAC technician specializing in DC inverter split ACs (Gree, Haier, Orient, Dawlance), nitrogen leak testing, R32/R410A gas charging, and PCB diagnostics.'
                ),
                (
                    16,
                    'Farhan Mahmood Virk',
                    'Mahmood Ahmad Virk',
                    '35201-3249586-7',
                    '03203249586',
                    'Flat 2, Valencia Town, Lahore',
                    'AC repair and installation',
                    NULL::text,
                    ARRAY['Split AC Installation', 'Copper Piping', 'Water Leakage Fix', 'Jet Wash'],
                    8,
                    1500::numeric,
                    'available',
                    95.5::numeric,
                    25,
                    118,
                    'Complete split and floor-standing AC installation, concealed copper piping, drain line unclogging, and high-pressure coil jet washing.'
                ),
                (
                    17,
                    'Daniyal Baig Mirza',
                    'Aslam Baig Mirza',
                    '35202-4359687-1',
                    '03324359687',
                    'House 64, Askari X, Lahore Cantt',
                    'AC repair and installation',
                    'Appliance repair',
                    ARRAY['Cassette AC', 'Compressor Change', 'Capacitor Fix', 'Seasonal Tuning'],
                    12,
                    2000::numeric,
                    'available',
                    96.0::numeric,
                    23,
                    110,
                    'Commercial and residential HVAC specialist handling cassette ACs, chiller maintenance, compressor replacements, and multi-unit seasonal servicing.'
                ),
                (
                    18,
                    'Saadullah Jan Afridi',
                    'Haji Jan Muhammad',
                    '35202-5469788-9',
                    '03465469788',
                    'Street 3, Township Sector B-1, Lahore',
                    'AC repair and installation',
                    NULL::text,
                    ARRAY['AC Uninstallation', 'Gas Top-up', 'Outdoor Bracket', 'Fan Motor'],
                    6,
                    1200::numeric,
                    'busy',
                    92.5::numeric,
                    13,
                    60,
                    'Fast AC uninstallation/relocation service, outdoor unit bracket mounting, flare nut sealing, and cooling efficiency tune-ups.'
                ),

                -- ============================================================
                -- 6. MASONRY (3 professionals)
                -- ============================================================
                (
                    19,
                    'Ghulam Mustafa Kharal',
                    'Allah Ditta Kharal',
                    '35201-6579889-3',
                    '03076579889',
                    'House 11, Green Town, Lahore',
                    'Masonry',
                    NULL::text,
                    ARRAY['Tile Fixing', 'Marble Polishing', 'Plaster Repair', 'Brickwork'],
                    16,
                    1800::numeric,
                    'available',
                    94.0::numeric,
                    20,
                    94,
                    'Veteran mason with 16 years of experience in porcelain/ceramic tile laying, bathroom floor leveling, boundary wall brickwork, and cement plastering.'
                ),
                (
                    20,
                    'Noman Tariq Randhawa',
                    'Tariq Mahmood Randhawa',
                    '35202-7689990-5',
                    '03157689990',
                    'Plot 41, Lake City, Lahore',
                    'Masonry',
                    'Painting',
                    ARRAY['Tile Grouting', 'Driveway Concrete', 'Parapet Repair', 'Marble Countertop'],
                    9,
                    1500::numeric,
                    'available',
                    93.0::numeric,
                    14,
                    65,
                    'Precision tile and marble installer handling kitchen granite countertops, epoxy tile grouting, patio paving, and balcony parapet repairs.'
                ),
                (
                    21,
                    'Arslan Javed Cheema',
                    'Javed Iqbal Cheema',
                    '35202-8790091-7',
                    '03358790091',
                    'House 29, Johar Town Phase 2, Lahore',
                    'Masonry',
                    NULL::text,
                    ARRAY['Bathroom Remodel', 'Seepage Plaster', 'Ramp Construction', 'Tuff Tiles'],
                    11,
                    1600::numeric,
                    'available',
                    95.0::numeric,
                    18,
                    86,
                    'Residential civil & masonry specialist for washroom remodeling, car porch tuff-tile laying, and damp-wall saltpeter (kallar) plaster treatment.'
                ),

                -- ============================================================
                -- 7. HOME CLEANING (3 professionals)
                -- ============================================================
                (
                    22,
                    'Ayesha Siddiqui',
                    'Khalid Siddiqui',
                    '35202-1122334-2',
                    '03081122334',
                    'Flat 7, Block E, Gulberg III, Lahore',
                    'Home cleaning',
                    NULL::text,
                    ARRAY['Deep Cleaning', 'Kitchen Degreasing', 'Move-In Sanitization', 'Bathroom Scrub'],
                    6,
                    2500::numeric,
                    'available',
                    98.0::numeric,
                    27,
                    132,
                    'Supervisor of a vetted female & mixed home-cleaning crew offering post-renovation deep cleaning, kitchen hood degreasing, and full apartment sanitization.'
                ),
                (
                    23,
                    'Sana Malik',
                    'Malik Pervaiz Akhtar',
                    '35201-2233445-4',
                    '03252233445',
                    'House 15, Block A, DHA Phase 4, Lahore',
                    'Home cleaning',
                    NULL::text,
                    ARRAY['Sofa Steam Clean', 'Carpet Washing', 'Mattress Sanitize', 'Window Glass'],
                    5,
                    2000::numeric,
                    'available',
                    96.5::numeric,
                    22,
                    106,
                    'Specializes in mechanized sofa shampooing, Persian carpet deep extraction, mattress dust-mite sanitization, and high-glass window cleaning.'
                ),
                (
                    24,
                    'Hina Bukhari',
                    'Syed Tahir Bukhari',
                    '35202-3344556-6',
                    '03363344556',
                    'House 48, Wapda Town Phase 1, Lahore',
                    'Home cleaning',
                    NULL::text,
                    ARRAY['Water Tank Cleaning', 'Villa Cleaning', 'Floor Buffing', 'Cabinet Wipe'],
                    7,
                    2200::numeric,
                    'available',
                    94.5::numeric,
                    15,
                    71,
                    'Thorough residential cleaning and underground/overhead water tank chlorination & pressure scrubbing service with eco-safe disinfectants.'
                ),

                -- ============================================================
                -- 8. APPLIANCE REPAIR (4 professionals)
                -- ============================================================
                (
                    25,
                    'Kashif Iqbal Lodhi',
                    'Iqbal Ahmed Lodhi',
                    '35202-4455667-1',
                    '03094455667',
                    'House 33, Ichhra, Lahore',
                    'Appliance repair',
                    'Electrical',
                    ARRAY['Washing Machine', 'Automatic Washer', 'Dryer Belt', 'Drain Pump'],
                    11,
                    1000::numeric,
                    'available',
                    96.0::numeric,
                    24,
                    115,
                    'Doorstep repair technician for front-load and top-load automatic washing machines (Haier, LG, Samsung, Dawlance), drum bearings, and drain pumps.'
                ),
                (
                    26,
                    'Omar Farooq Khokhar',
                    'Farooq Ahmad Khokhar',
                    '35201-5566778-3',
                    '03265566778',
                    'Street 10, Mughalpura, Lahore',
                    'Appliance repair',
                    'AC repair and installation',
                    ARRAY['Refrigerator', 'Deep Freezer', 'Thermostat', 'Compressor Relay'],
                    13,
                    1200::numeric,
                    'available',
                    95.5::numeric,
                    29,
                    139,
                    'Inverter refrigerator and deep freezer specialist handling cooling coil leaks, R600a gas charging, digital thermostats, and defrost timers.'
                ),
                (
                    27,
                    'Hassan Javed Rathore',
                    'Javed Akhtar Rathore',
                    '35202-6677889-5',
                    '03376677889',
                    'House 8, Muslim Town, Lahore',
                    'Appliance repair',
                    NULL::text,
                    ARRAY['Microwave Oven', 'Water Dispenser', 'Dishwasher', 'Cooking Range'],
                    8,
                    900::numeric,
                    'available',
                    93.5::numeric,
                    18,
                    84,
                    'Kitchen appliance specialist repairing microwave magnetrons, water dispenser cooling compressors, built-in hobs, and dishwasher circulation pumps.'
                ),
                (
                    28,
                    'Adnan Samiullah Qazi',
                    'Samiullah Qazi',
                    '35202-7788990-7',
                    '03477788990',
                    'Flat 11, Askari XI, Lahore',
                    'Appliance repair',
                    NULL::text,
                    ARRAY['LED TV Repair', 'UPS Inverter', 'RO Water Filter', 'Kitchen Hood'],
                    9,
                    1000::numeric,
                    'busy',
                    92.0::numeric,
                    12,
                    55,
                    'Electronics and home appliance technician covering RO water purifier filter changes, kitchen chimney motor repair, and home UPS troubleshooting.'
                ),

                -- ============================================================
                -- 9. CUSTOM JOBS / PROFESSIONS ('Others' category, 8 pros)
                -- ============================================================
                (
                    29,
                    'Zainab Bibi Rajput',
                    'Muhammad Boota Rajput',
                    '35202-8899001-2',
                    '03008899001',
                    'House 21, Block J, DHA Phase 6, Lahore',
                    'Others',
                    'Electrical',
                    ARRAY['Solar Panel Installation', 'Hybrid Inverter Setup', 'Net Metering', 'Lithium Battery'],
                    7,
                    3500::numeric,
                    'available',
                    99.0::numeric,
                    26,
                    127,
                    'Custom Profession: Solar Panel & Hybrid Inverter Technician. Designs and installs 5kW–15kW rooftop solar systems, DC earthing, and LESCO net-metering setups.'
                ),
                (
                    30,
                    'Taimoor Hassan Kayani',
                    'Hassan Raza Kayani',
                    '35201-9900112-3',
                    '03219900112',
                    'House 6, Cavalry Ground Extension, Lahore',
                    'Others',
                    'Electrical',
                    ARRAY['CCTV Camera Installation', 'Smart Door Locks', 'Intercom Systems', 'WiFi Mesh'],
                    8,
                    2000::numeric,
                    'available',
                    97.0::numeric,
                    21,
                    102,
                    'Custom Profession: CCTV & Smart Home Security Installer. Installs Hikvision/Dahua IP cameras, NVR mobile viewing, biometric locks, and video doorbells.'
                ),
                (
                    31,
                    'Waseem Akram Sandhu',
                    'Akram Ali Sandhu',
                    '35202-1011223-5',
                    '03331011223',
                    'Street 7, Wahdat Colony, Lahore',
                    'Others',
                    'Home cleaning',
                    ARRAY['Termite Treatment', 'Pest Control', 'Fumigation', 'Rodent Control'],
                    10,
                    2500::numeric,
                    'available',
                    96.0::numeric,
                    23,
                    110,
                    'Custom Profession: Pest Control & Termite Proofing Specialist. Odorless pre/post-construction anti-termite drilling, cockroach gel treatment, and dengue spray.'
                ),
                (
                    32,
                    'Iftikhar Ahmad Tarrar',
                    'Ahmad Bakhsh Tarrar',
                    '35202-2122334-7',
                    '03452122334',
                    'Plot 12, Kot Lakhpat Industrial Area, Lahore',
                    'Others',
                    'Carpentry',
                    ARRAY['Arc Welding', 'Custom Iron Gates', 'Window Grills', 'Staircase Railings'],
                    15,
                    1800::numeric,
                    'available',
                    94.5::numeric,
                    19,
                    90,
                    'Custom Profession: Welding, Iron Gate & Grill Fabricator. Custom CNC/wrought-iron main gates, security window grills, car porch shades, and hinge welding.'
                ),
                (
                    33,
                    'Mahnoor Fatima Gillani',
                    'Syed Sajjad Gillani',
                    '35202-3233445-8',
                    '03013233445',
                    'House 39, Block C, Bahria Town, Lahore',
                    'Others',
                    'Painting',
                    ARRAY['POP False Ceiling', 'Gypsum Partition', 'Cove Lighting', 'Media Wall'],
                    6,
                    3000::numeric,
                    'available',
                    97.5::numeric,
                    16,
                    78,
                    'Custom Profession: False Ceiling & Gypsum Interior Specialist. Designs modern gypsum board false ceilings, LED cove profiles, and custom TV media walls.'
                ),
                (
                    34,
                    'Shahzad Anwar Kamboh',
                    'Anwar Ali Kamboh',
                    '35201-4344556-9',
                    '03124344556',
                    'House 52, Sabzazar, Lahore',
                    'Others',
                    'Masonry',
                    ARRAY['Roof Waterproofing', 'Heat Proofing', 'Bitumen Coating', 'Seepage Chemical'],
                    12,
                    2500::numeric,
                    'available',
                    95.0::numeric,
                    20,
                    95,
                    'Custom Profession: Waterproofing & Roof Heat Proofing Expert. Elastomeric roof cool coatings, washroom chemical grouting, and underground tank waterproofing.'
                ),
                (
                    35,
                    'Fahad Mustafa Awan',
                    'Mustafa Kamal Awan',
                    '35202-5455667-1',
                    '03345455667',
                    'House 17, Block F, Johar Town, Lahore',
                    'Others',
                    NULL::text,
                    ARRAY['UPVC Windows', 'Aluminium Sliding Doors', 'Tempered Glass', 'Mosquito Mesh'],
                    9,
                    2200::numeric,
                    'available',
                    94.0::numeric,
                    14,
                    66,
                    'Custom Profession: Aluminium & UPVC Window Fabricator. Double-glazed soundproof UPVC windows, tempered glass shower enclosures, and pleated mosquito mesh.'
                ),
                (
                    36,
                    'Junaid Jamshed Tiwana',
                    'Jamshed Ali Tiwana',
                    '35202-6566778-3',
                    '03426566778',
                    'House 81, Block D, Punjab Cooperative Housing, Lahore',
                    'Others',
                    'Electrical',
                    ARRAY['Generator Repair', 'ATS Panel', 'Stabilizer Service', 'Diesel Tuning'],
                    14,
                    2000::numeric,
                    'available',
                    96.5::numeric,
                    25,
                    121,
                    'Custom Profession: Home Generator & Heavy Stabilizer Mechanic. Servicing 5kVA–25kVA petrol/gas/diesel generators, ATS panels, and servo voltage stabilizers.'
                )
        ) AS t(
            idx,
            full_name,
            father_name,
            cnic,
            phone,
            residential_address,
            primary_category,
            secondary_category,
            skill_tags,
            years_experience,
            starting_price,
            availability,
            response_rate,
            rating_count,
            rating_sum,
            bio
        )
    LOOP
        v_user_id := ('e0000000-0000-4000-8000-' || lpad(v_pro.idx::text, 12, '0'))::uuid;
        v_area1 := v_area_ids[((v_pro.idx - 1) % v_num_areas) + 1];
        v_area2 := v_area_ids[(v_pro.idx % v_num_areas) + 1];
        v_area3 := v_area_ids[((v_pro.idx + 2) % v_num_areas) + 1];

        -- Bayesian average clamped cleanly to [1.0, 5.0]
        v_avg_bayes := ROUND(
            LEAST(
                5.0,
                GREATEST(
                    1.0,
                    (v_pro.rating_sum::numeric + 5.0 * 4.2) / (v_pro.rating_count + 5.0)
                )
            ),
            3
        );

        -- 1. auth.users (placeholder non-login seed account)
        INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at)
        VALUES (
            v_user_id,
            'pk.pro' || lpad(v_pro.idx::text, 2, '0') || '@prolink.pk.invalid',
            jsonb_build_object('full_name', v_pro.full_name),
            now() - ((40 - v_pro.idx) || ' days')::interval,
            now() - ((40 - v_pro.idx) || ' days')::interval
        )
        ON CONFLICT (id) DO NOTHING;

        -- 2. public.profiles
        INSERT INTO public.profiles (id, role, full_name, area_id, created_at, updated_at)
        VALUES (
            v_user_id,
            'user',
            v_pro.full_name,
            v_area1,
            now() - ((40 - v_pro.idx) || ' days')::interval,
            now() - ((40 - v_pro.idx) || ' days')::interval
        )
        ON CONFLICT (id) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            area_id = EXCLUDED.area_id,
            updated_at = now();

        -- 3. public.contact_details (11-digit Pakistani format: 0XXXXXXXXXX)
        INSERT INTO public.contact_details (profile_id, phone)
        VALUES (v_user_id, v_pro.phone)
        ON CONFLICT (profile_id) DO UPDATE SET phone = EXCLUDED.phone;

        -- 4. public.professional_profiles (approved & verified)
        INSERT INTO public.professional_profiles (
            profile_id,
            bio,
            years_experience,
            availability,
            verified,
            status,
            applied_at,
            reviewed_at,
            reviewed_by,
            review_note,
            father_name,
            cnic,
            residential_address,
            notification_preference,
            starting_price,
            response_rate,
            rating_count,
            rating_sum,
            avg_rating_bayes,
            updated_at
        )
        VALUES (
            v_user_id,
            v_pro.bio,
            v_pro.years_experience,
            v_pro.availability,
            true,
            'approved',
            now() - ((38 - v_pro.idx) || ' days')::interval,
            now() - ((36 - v_pro.idx) || ' days')::interval,
            v_admin_actor,
            'Verified CNIC and trade experience.',
            v_pro.father_name,
            v_pro.cnic,
            v_pro.residential_address,
            'matching_only',
            v_pro.starting_price,
            v_pro.response_rate,
            v_pro.rating_count,
            v_pro.rating_sum,
            v_avg_bayes,
            now() - ((v_pro.idx % 7) || ' days')::interval
        )
        ON CONFLICT (profile_id) DO UPDATE
        SET bio = EXCLUDED.bio,
            years_experience = EXCLUDED.years_experience,
            availability = EXCLUDED.availability,
            verified = EXCLUDED.verified,
            status = EXCLUDED.status,
            father_name = EXCLUDED.father_name,
            cnic = EXCLUDED.cnic,
            residential_address = EXCLUDED.residential_address,
            starting_price = EXCLUDED.starting_price,
            response_rate = EXCLUDED.response_rate,
            rating_count = EXCLUDED.rating_count,
            rating_sum = EXCLUDED.rating_sum,
            avg_rating_bayes = EXCLUDED.avg_rating_bayes,
            updated_at = now();

        -- 5. public.professional_skills
        SELECT id INTO v_cat_id
        FROM public.categories
        WHERE name = v_pro.primary_category
        LIMIT 1;

        IF v_cat_id IS NULL THEN
            RAISE EXCEPTION 'Category "%" not found in public.categories.', v_pro.primary_category;
        END IF;

        DELETE FROM public.professional_skills WHERE professional_id = v_user_id;

        INSERT INTO public.professional_skills (professional_id, category_id, skill_tags)
        VALUES (v_user_id, v_cat_id, v_pro.skill_tags);

        IF v_pro.secondary_category IS NOT NULL THEN
            SELECT id INTO v_sec_cat_id
            FROM public.categories
            WHERE name = v_pro.secondary_category
            LIMIT 1;

            IF v_sec_cat_id IS NOT NULL AND v_sec_cat_id <> v_cat_id THEN
                INSERT INTO public.professional_skills (professional_id, category_id, skill_tags)
                VALUES (v_user_id, v_sec_cat_id, ARRAY['Inspection', 'Maintenance'])
                ON CONFLICT (professional_id, category_id) DO NOTHING;
            END IF;
        END IF;

        -- 6. public.professional_areas (2 to 3 service areas each)
        DELETE FROM public.professional_areas WHERE professional_id = v_user_id;

        INSERT INTO public.professional_areas (professional_id, area_id)
        VALUES
            (v_user_id, v_area1),
            (v_user_id, v_area2),
            (v_user_id, v_area3)
        ON CONFLICT (professional_id, area_id) DO NOTHING;
    END LOOP;
END $$;

COMMIT;

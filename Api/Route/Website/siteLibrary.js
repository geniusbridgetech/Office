/**
 * Website builder: the library of ready-made templates.
 *
 * A template is a business type (restaurant, clinic, salon …) in a colour style. Every business type has its own
 * wording: a headline, a line of text, its services, the steps a customer goes through, questions and the subjects of
 * the contact form. Every colour style has its own colours, fonts, button and card shapes and page layout.
 * 69 business types × 12 colour styles = 828 templates, made when asked for (nothing is stored).
 *
 * The wording is a starting point the Admin edits. It makes no claims about the business: no numbers, prices,
 * reviews or awards.
 *
 * A template's id is  l-<business type>-<colour style>  (at most 30 characters, see siteSchema.cleanSite).
 */
const { build, forWorkspace } = require("./siteTemplates");
const { cleanSite } = require("./siteSchema");

const to = (kind, value = "") => ({ kind, value, newTab: false });
const btn = (label, link, style = "primary", arrow = false) => ({ label, link, style, arrow });

/* ───────────────────────── colour styles ───────────────────────── */

const LIGHT_HEADER = { style: "solid", progress: false };
const STYLES = [
    {
        id: "corporate", name: "Clean Corporate", about: "White and navy with blue buttons.", hero: { layout: "split", height: "auto", art: "none", grid: false, glow: false },
        look: {
            colors: { bg: "#FFFFFF", bgAlt: "#EEF3FA", panel: "#FFFFFF", head: "#0B1F3A", text: "#1F2A3D", soft: "#334155", muted: "#52607A", faint: "#7A879B", line: "#0B1F3A", primary: "#1D4ED8", accent: "#0EA5E9", glow: "#1D4ED8", dark: "#BFD4FF", onBrand: "#FFFFFF", gradient: false },
            fonts: { heading: "Plus Jakarta Sans", body: "Inter", headWeight: "700" }, buttons: { shape: "soft", style: "gradient", shadow: false }, cards: { style: "shadow", radius: 12 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "midnight", name: "Midnight", about: "Dark purple and pink with a soft glow.", hero: { layout: "center", height: "tall", art: "orbs", grid: true, glow: true },
        look: {
            colors: { bg: "#0C0716", bgAlt: "#07040D", panel: "#140C24", head: "#FFFFFF", text: "#E2E8F0", soft: "#CBD5E1", muted: "#94A3B8", faint: "#64748B", line: "#FFFFFF", primary: "#9C27B0", accent: "#E91E63", glow: "#C77DFF", dark: "#4A148C", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Space Grotesk", body: "Inter", headWeight: "700" }, buttons: { shape: "round", style: "gradient", shadow: true }, cards: { style: "glass", radius: 16 }, header: { style: "glass", progress: true },
        },
    },
    {
        id: "boldblue", name: "Bold Blue", about: "Deep blue with bright cyan and pill buttons.", hero: { layout: "center", height: "tall", art: "orbs", grid: true, glow: true },
        look: {
            colors: { bg: "#06143A", bgAlt: "#040E2B", panel: "#0C2157", head: "#FFFFFF", text: "#DCE6FF", soft: "#C3D2F7", muted: "#9DB0E0", faint: "#6F84BA", line: "#FFFFFF", primary: "#2563EB", accent: "#22D3EE", glow: "#67E8F9", dark: "#1E3A8A", onBrand: "#FFFFFF", gradient: true, angle: 120 },
            fonts: { heading: "Sora", body: "Inter", headWeight: "700" }, buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "glass", radius: 24 }, header: { style: "glass", progress: true },
        },
    },
    {
        id: "festive", name: "Warm Festive", about: "Cream, maroon and saffron with elegant headings.", hero: { layout: "center", height: "tall", art: "orbs", grid: false, glow: true },
        look: {
            colors: { bg: "#FFF8EC", bgAlt: "#FBE9CC", panel: "#FFFFFF", head: "#5A1A12", text: "#4A2A20", soft: "#5C3A2E", muted: "#7A5A4C", faint: "#A08878", line: "#7A2E12", primary: "#B91C1C", accent: "#F59E0B", glow: "#C2410C", dark: "#FCD9A0", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Playfair Display", body: "Poppins", headWeight: "700" }, buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "solid", radius: 20 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "minimal", name: "Minimal", about: "Black on white with square corners.", hero: { layout: "left", height: "auto", art: "none", grid: false, glow: false },
        look: {
            colors: { bg: "#FFFFFF", bgAlt: "#F5F5F5", panel: "#FFFFFF", head: "#0A0A0A", text: "#262626", soft: "#404040", muted: "#666666", faint: "#8C8C8C", line: "#0A0A0A", primary: "#0A0A0A", accent: "#0A0A0A", glow: "#0A0A0A", dark: "#E5E5E5", onBrand: "#FFFFFF", gradient: false },
            fonts: { heading: "DM Sans", body: "DM Sans", headWeight: "600" }, buttons: { shape: "square", style: "gradient", shadow: false, caps: true }, cards: { style: "outline", radius: 0 }, effects: { reveal: false, spotlight: false }, header: LIGHT_HEADER,
        },
    },
    {
        id: "green", name: "Fresh Green", about: "Soft mint with green buttons and rounded cards.", hero: { layout: "split", height: "auto", art: "none", grid: false, glow: true },
        look: {
            colors: { bg: "#F3FBF6", bgAlt: "#DFF3E7", panel: "#FFFFFF", head: "#063B2A", text: "#1E3A30", soft: "#2F4F43", muted: "#4F6B60", faint: "#7C948A", line: "#064E3B", primary: "#059669", accent: "#65A30D", glow: "#047857", dark: "#A7F3D0", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Outfit", body: "Nunito", headWeight: "700" }, buttons: { shape: "round", style: "gradient", shadow: false }, cards: { style: "shadow", radius: 20 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "gold", name: "Charcoal and Gold", about: "Near-black with gold lines and serif headings.", hero: { layout: "center", height: "tall", art: "none", grid: false, glow: true },
        look: {
            colors: { bg: "#101113", bgAlt: "#0A0B0C", panel: "#191B1E", head: "#F7F2E8", text: "#D9D4C8", soft: "#C4BEB0", muted: "#9A9588", faint: "#6E6A60", line: "#F7F2E8", primary: "#C9A24B", accent: "#E8CF8A", glow: "#D9B865", dark: "#5C4A1F", onBrand: "#14110A", gradient: true, angle: 100 },
            fonts: { heading: "Fraunces", body: "Manrope", headWeight: "600" }, buttons: { shape: "soft", style: "outline", shadow: false }, cards: { style: "outline", radius: 6 }, header: { style: "glass", progress: true },
        },
    },
    {
        id: "coral", name: "Sunset Coral", about: "Warm white with coral and orange.", hero: { layout: "split", height: "auto", art: "none", grid: false, glow: true },
        look: {
            colors: { bg: "#FFFAF7", bgAlt: "#FFEDE4", panel: "#FFFFFF", head: "#3B1410", text: "#44261F", soft: "#5A382F", muted: "#7B5A50", faint: "#A58B82", line: "#5A1E12", primary: "#E11D48", accent: "#F97316", glow: "#BE123C", dark: "#FFD2C2", onBrand: "#FFFFFF", gradient: true, angle: 110 },
            fonts: { heading: "Poppins", body: "Nunito", headWeight: "700" }, buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "shadow", radius: 22 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "teal", name: "Ocean Teal", about: "Clean white with teal and sea blue.", hero: { layout: "center", height: "tall", art: "orbs", grid: false, glow: true },
        look: {
            colors: { bg: "#F5FBFC", bgAlt: "#E0F2F5", panel: "#FFFFFF", head: "#07303A", text: "#16404A", soft: "#2A525C", muted: "#4C7079", faint: "#7E9BA2", line: "#07303A", primary: "#0E7490", accent: "#14B8A6", glow: "#0F766E", dark: "#A5E4EC", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Montserrat", body: "Open Sans", headWeight: "700" }, buttons: { shape: "round", style: "gradient", shadow: false }, cards: { style: "solid", radius: 14 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "rose", name: "Soft Rose", about: "Blush pink with plum and graceful serif headings.", hero: { layout: "center", height: "tall", art: "orbs", grid: false, glow: true },
        look: {
            colors: { bg: "#FFF7FA", bgAlt: "#FCE7EF", panel: "#FFFFFF", head: "#4A1030", text: "#4B2238", soft: "#613349", muted: "#84566B", faint: "#AE8A9B", line: "#4A1030", primary: "#BE185D", accent: "#DB2777", glow: "#9D174D", dark: "#FBCFE0", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "DM Serif Display", body: "Poppins", headWeight: "400" }, buttons: { shape: "pill", style: "gradient", shadow: false }, cards: { style: "shadow", radius: 24 }, header: LIGHT_HEADER,
        },
    },
    {
        id: "slate", name: "Slate and Lime", about: "Dark slate grey with a bright lime highlight.", hero: { layout: "left", height: "tall", art: "none", grid: true, glow: true },
        look: {
            colors: { bg: "#0F172A", bgAlt: "#0B1120", panel: "#1A2540", head: "#F8FAFC", text: "#DCE3EE", soft: "#C3CCDB", muted: "#98A4B8", faint: "#6B7890", line: "#F8FAFC", primary: "#84CC16", accent: "#22C55E", glow: "#A3E635", dark: "#365314", onBrand: "#0B1120", gradient: true, angle: 100 },
            fonts: { heading: "Manrope", body: "Inter", headWeight: "700" }, buttons: { shape: "soft", style: "gradient", shadow: false }, cards: { style: "outline", radius: 10 }, header: { style: "glass", progress: true },
        },
    },
    {
        id: "sky", name: "Sky Pastel", about: "Pale blue with violet and friendly rounded shapes.", hero: { layout: "split", height: "auto", art: "none", grid: false, glow: true },
        look: {
            colors: { bg: "#F6F9FF", bgAlt: "#E6EEFF", panel: "#FFFFFF", head: "#1B1F4B", text: "#2A2F5C", soft: "#3D4370", muted: "#5F6590", faint: "#8D92B5", line: "#1B1F4B", primary: "#4F46E5", accent: "#8B5CF6", glow: "#4338CA", dark: "#C7D2FE", onBrand: "#FFFFFF", gradient: true, angle: 110 },
            fonts: { heading: "Outfit", body: "Work Sans", headWeight: "700" }, buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "shadow", radius: 26 }, header: LIGHT_HEADER,
        },
    },
];

// Three page layouts, shared out over the colour styles so the same business type looks different in each
const LAYOUTS = [
    ["hero", "services", "process", "about", "reviews", "faq", "cta", "contact"],
    ["hero", "services", "about", "process", "faq", "reviews", "contact"],
    ["hero", "about", "services", "process", "reviews", "faq", "cta", "contact"],
];

/* ───────────────────────── steps (shared by the business types of a group) ───────────────────────── */

const STEPS = {
    visit: [["Book or walk in", "Call, send a message or simply come by during opening hours."], ["We look after you", "Tell us what you need and we take care of it."], ["Come back soon", "Tell us how it went. We are always glad to see you again."]],
    order: [["Choose", "Look through what we offer, here or in person."], ["Order", "Order by phone, by message or in person."], ["Collect or get it delivered", "Pick it up, or ask us about delivery to your address."]],
    care: [["Book an appointment", "Call or send the form with a time that suits you."], ["Meet us", "We listen, examine and explain what we find in plain words."], ["Follow-up", "We tell you what to do next and stay available for questions."]],
    job: [["Tell us the job", "Describe what you need by phone or with the form below."], ["Get a clear quote", "We visit or ask a few questions, then tell you the cost and the time."], ["We do the work", "We arrive when agreed, do the job properly and leave the place tidy."]],
    advice: [["First conversation", "Tell us about your situation. The first talk is to understand what you need."], ["A clear plan", "We explain your options, the cost and the time in plain words."], ["We get it done", "We do the work and keep you informed at every step."]],
    learn: [["Enquire", "Call or send the form to ask about courses, timings and fees."], ["Visit or try a class", "Meet the teachers and see how we work."], ["Enrol", "Choose your batch and start learning."]],
    plan: [["Tell us your plan", "Share the date, the place and what you have in mind."], ["We prepare everything", "We suggest options within your budget and arrange the details."], ["Enjoy the day", "We look after the arrangements so you can enjoy it."]],
    project: [["Tell us what you need", "A short call or message about your goals."], ["Proposal", "We send a clear plan with scope, cost and dates."], ["Delivery and support", "We build, show you progress, and support you after launch."]],
    give: [["Learn about our work", "Read what we do and who we do it for."], ["Get involved", "Volunteer your time, donate, or spread the word."], ["See the difference", "We share what your support made possible."]],
};

/* ───────────────────────── business types ───────────────────────── */

// [id, name, group, steps, headline, text, button, [[icon, service, description] × 4], [[question, answer] × 2]]
const RAW = [
    // Food
    ["restaurant", "Restaurant", "Food and drink", "visit", "Good food, *freshly made*", "A welcoming place to eat with family and friends. See what we serve and book your table.", "Book a table",
        [["Utensils", "Dine in", "Sit down and enjoy freshly cooked dishes in a comfortable setting."], ["ShoppingBag", "Takeaway", "Order ahead and collect your food hot and ready."], ["Users", "Group bookings", "Tables for birthdays, family gatherings and office lunches."], ["Truck", "Home delivery", "Ask us about delivery to your area."]],
        [["Do I need to book a table?", "Walk-ins are welcome. For weekends and larger groups, booking ahead is the safest way to get a table."], ["Do you have vegetarian dishes?", "Yes. Tell us about any food preference or allergy when you order."]]],
    ["cafe", "Cafe", "Food and drink", "visit", "Coffee, snacks and *good company*", "A relaxed spot for your morning coffee, a quick bite or a long catch-up.", "Find us",
        [["Heart", "Coffee and tea", "Freshly brewed hot and cold drinks, made the way you like them."], ["Utensils", "Snacks and light meals", "Sandwiches, bakes and small plates through the day."], ["Users", "Meet and work", "A comfortable place to meet friends or work for a while."], ["Calendar", "Small events", "Ask us about hosting a small get-together."]],
        [["What are your opening hours?", "Our hours are listed at the bottom of this page. Call us on public holidays to check."], ["Can I book the cafe for an event?", "Yes, for small groups. Send us the date and the number of people."]]],
    ["bakery", "Bakery", "Food and drink", "order", "Baked fresh, *every day*", "Breads, cakes and treats made in our own kitchen. Order for today or for your celebration.", "Order a cake",
        [["Star", "Celebration cakes", "Cakes for birthdays, weddings and anniversaries, made to order."], ["Utensils", "Fresh bread", "Loaves, buns and rolls baked daily."], ["Heart", "Pastries and cookies", "Sweet and savoury bakes for any time of day."], ["ShoppingBag", "Bulk orders", "Orders for offices, parties and functions."]],
        [["How early should I order a cake?", "Two to three days ahead is best for custom cakes. Ask us if you need one sooner."], ["Do you make eggless cakes?", "Tell us what you need when you order and we will let you know what we can make."]]],
    ["catering", "Catering Service", "Food and drink", "plan", "Food your guests will *remember*", "Catering for weddings, parties and office events, cooked fresh and served with care.", "Ask for a menu",
        [["Heart", "Wedding catering", "Menus and service for weddings and receptions."], ["Building2", "Corporate events", "Lunches, meetings and office celebrations."], ["Users", "Private parties", "Birthdays, anniversaries and family functions."], ["Utensils", "Custom menus", "A menu planned around your taste and budget."]],
        [["How many guests can you cater for?", "Tell us your guest count and the date, and we will confirm what we can do."], ["Can we taste the food first?", "Ask us about a tasting when you enquire."]]],
    ["sweets", "Sweet Shop", "Food and drink", "order", "Sweets made with *care*", "Traditional sweets and savouries for every festival and every happy occasion.", "Place an order",
        [["Star", "Traditional sweets", "Classic sweets made fresh in our kitchen."], ["ShoppingBag", "Gift boxes", "Boxes for festivals, weddings and corporate gifting."], ["Utensils", "Savouries and snacks", "Crisp snacks to go with your tea."], ["Truck", "Bulk and festival orders", "Large orders prepared for your function."]],
        [["Do you take bulk orders?", "Yes. Order a few days ahead, especially during festival season."], ["Can you pack gift boxes?", "Yes. Tell us how many boxes and your budget per box."]]],
    ["tiffin", "Tiffin Service", "Food and drink", "order", "Home-style meals, *delivered daily*", "Simple, fresh meals for students, working people and families, brought to your door.", "Start a tiffin",
        [["Utensils", "Daily meals", "Lunch and dinner cooked fresh every day."], ["Calendar", "Monthly plans", "Weekly and monthly plans to suit your routine."], ["Truck", "Doorstep delivery", "Delivered to your home or office on time."], ["Leaf", "Simple, balanced food", "Home-style cooking with regular menu changes."]],
        [["Which areas do you deliver to?", "Send us your address and we will confirm whether we deliver there."], ["Can I pause my tiffin for a few days?", "Yes. Let us know a day ahead."]]],
    // Health
    ["clinic", "Medical Clinic", "Health", "care", "Care you can *trust*", "A neighbourhood clinic for you and your family. Book an appointment at a time that suits you.", "Book an appointment",
        [["Stethoscope", "General consultation", "Check-ups, common illnesses and medical advice."], ["Heart", "Health check-ups", "Routine checks to keep track of your health."], ["Users", "Family care", "Care for children, adults and older people."], ["Calendar", "Follow-up visits", "Regular reviews for long-term conditions."]],
        [["Do I need an appointment?", "Appointments keep your waiting time short. Walk-ins are seen when a slot is free."], ["What should I bring?", "Bring earlier reports and a list of the medicines you take."]]],
    ["dentist", "Dental Clinic", "Health", "care", "A healthy smile, *gently looked after*", "Dental care for the whole family in a calm and clean clinic.", "Book an appointment",
        [["Sparkles", "Check-up and cleaning", "Regular examination and cleaning to keep teeth healthy."], ["Shield", "Fillings and repairs", "Treatment for cavities and damaged teeth."], ["Star", "Smile care", "Ask us about whitening and alignment options."], ["Users", "Children's dentistry", "Patient, friendly care for young patients."]],
        [["How often should I visit?", "A check-up every six months suits most people. We will advise what is right for you."], ["I am nervous about treatment. Can you help?", "Yes. Tell us, and we will explain each step and go at your pace."]]],
    ["physio", "Physiotherapy Clinic", "Health", "care", "Move better, *feel better*", "Physiotherapy for pain, injury and recovery, with a plan made for you.", "Book a session",
        [["Heart", "Pain relief", "Treatment for back, neck and joint pain."], ["Zap", "Sports injuries", "Recovery and strengthening after injury."], ["Target", "Post-surgery rehab", "Guided recovery after an operation."], ["Home", "Home visits", "Ask us about sessions at your home."]],
        [["How many sessions will I need?", "It depends on your condition. After the first assessment we tell you what to expect."], ["Do I need a doctor's referral?", "Not always. Bring any reports you have."]]],
    ["pharmacy", "Pharmacy", "Health", "order", "Your medicines, *without the wait*", "A trusted local pharmacy for prescriptions, daily health needs and friendly advice.", "Contact the pharmacy",
        [["ShieldCheck", "Prescription medicines", "Your prescriptions filled with care."], ["Heart", "Health and wellness", "Vitamins, first aid and daily health products."], ["Truck", "Home delivery", "Ask us about delivery in your area."], ["MessageCircle", "Advice", "Ask our pharmacist how to take your medicines."]],
        [["Can I send my prescription by message?", "Yes. Send a clear photo and we will prepare your order."], ["Do you deliver?", "Ask us about delivery to your address."]]],
    ["lab", "Diagnostic Lab", "Health", "care", "Tests you can *rely on*", "Blood tests and health check-ups with clear reports, at the lab or from your home.", "Book a test",
        [["Search", "Blood tests", "Routine and specialised tests."], ["Heart", "Health packages", "Check-up packages for different ages and needs."], ["Home", "Home sample collection", "A trained person collects the sample at your home."], ["FileText", "Clear reports", "Reports shared on time, on paper or by message."]],
        [["Do I need to fast before a test?", "Some tests need fasting. We tell you when you book."], ["When will I get my report?", "Most reports are ready within a day. We confirm the time when you book."]]],
    ["vet", "Veterinary Clinic", "Health", "care", "Caring for your *pets*", "Gentle, attentive care for dogs, cats and other companions.", "Book a visit",
        [["Heart", "Check-ups", "Regular health checks for your pet."], ["Shield", "Vaccinations", "Vaccines and reminders when the next one is due."], ["Stethoscope", "Treatment", "Care for illness and injury."], ["Sparkles", "Grooming advice", "Guidance on diet, coat and daily care."]],
        [["Which animals do you treat?", "Tell us about your pet when you call and we will confirm."], ["What if it is an emergency?", "Call us straight away on the number on this page."]]],
    ["yoga", "Yoga Studio", "Health", "learn", "Breathe, stretch, *feel calm*", "Yoga classes for beginners and regular practitioners, in small friendly groups.", "Join a class",
        [["Leaf", "Beginner classes", "Start gently and learn the basics properly."], ["Heart", "Regular batches", "Morning and evening classes through the week."], ["Users", "Private sessions", "One-to-one sessions around your needs."], ["Sparkles", "Meditation", "Breathing and relaxation practice."]],
        [["I have never done yoga. Can I join?", "Yes. Beginner classes start from the basics."], ["What should I bring?", "Comfortable clothes and a mat. Ask us if you need one."]]],
    ["gym", "Gym and Fitness", "Health", "learn", "Get stronger, *one day at a time*", "A clean, well-equipped gym with trainers who help you reach your own goals.", "Join now",
        [["Zap", "Gym floor", "Strength and cardio equipment for every level."], ["Users", "Personal training", "A trainer and a plan made for you."], ["Heart", "Group classes", "Classes that keep exercise enjoyable."], ["Target", "Diet guidance", "Simple advice on eating for your goal."]],
        [["Can I try before joining?", "Ask us about a trial visit."], ["Do you have trainers for beginners?", "Yes. We show you how to use the equipment safely."]]],
    // Beauty
    ["salon", "Hair Salon", "Beauty", "visit", "Look good, *feel good*", "Cuts, colour and styling by people who listen to what you want.", "Book an appointment",
        [["Sparkles", "Haircut and styling", "Cuts and styles for women, men and children."], ["Palette", "Hair colour", "Colour, highlights and touch-ups."], ["Heart", "Hair care", "Treatments for healthy, shiny hair."], ["Star", "Occasion styling", "Styling for weddings and parties."]],
        [["Do I need an appointment?", "Booking ahead avoids waiting. Walk-ins are welcome when a chair is free."], ["Can you suggest a style for me?", "Yes. Bring a photo if you have one and we will talk it through."]]],
    ["beauty", "Beauty Parlour", "Beauty", "visit", "A little time *for yourself*", "Skin, hair and beauty care in a clean and relaxing space.", "Book an appointment",
        [["Sparkles", "Facials and skin care", "Treatments chosen for your skin."], ["Heart", "Threading and waxing", "Quick, careful and hygienic."], ["Palette", "Manicure and pedicure", "Care for hands and feet."], ["Star", "Bridal packages", "Complete care before your big day."]],
        [["Which products do you use?", "Ask us when you book and we will tell you what suits your skin."], ["Do you offer bridal packages?", "Yes. Tell us your date and we will plan the sessions with you."]]],
    ["spa", "Spa and Wellness", "Beauty", "visit", "Slow down and *relax*", "Massage and wellness treatments in a quiet, calming space.", "Book a session",
        [["Heart", "Massage", "Relaxing and deep-tissue massage."], ["Leaf", "Body treatments", "Scrubs and wraps that refresh the skin."], ["Sparkles", "Facials", "Gentle care for your face."], ["Users", "Couple sessions", "Ask about sessions for two."]],
        [["How long is a session?", "Most sessions are between 45 and 90 minutes. We confirm when you book."], ["Can I gift a session?", "Yes. Ask us about gift vouchers."]]],
    ["barber", "Barber Shop", "Beauty", "visit", "A sharp cut, *every time*", "Haircuts, shaves and beard care from barbers who take their time.", "Find us",
        [["Sparkles", "Haircut", "Classic and modern cuts."], ["Star", "Beard trim and shave", "Clean lines and a comfortable shave."], ["Heart", "Hair and scalp care", "Wash, massage and treatment."], ["Users", "Kids' cuts", "Patient haircuts for children."]],
        [["Do you take appointments?", "Yes, and walk-ins are welcome when a chair is free."], ["How long does a haircut take?", "Usually about half an hour."]]],
    ["makeup", "Makeup Artist", "Beauty", "plan", "Makeup for your *special day*", "Bridal and occasion makeup that looks like you, at your best.", "Check my date",
        [["Heart", "Bridal makeup", "Makeup and hair for the bride."], ["Star", "Party makeup", "For engagements, receptions and celebrations."], ["Users", "Family and guests", "Makeup for family members and friends."], ["Camera", "Shoots", "Makeup for photo and video shoots."]],
        [["Do you travel to the venue?", "Yes. Tell us the place and the date."], ["Can I have a trial?", "Ask us about a trial session before the day."]]],
    // Home services
    ["plumber", "Plumbing Service", "Home services", "job", "Leaks fixed, *pipes sorted*", "Reliable plumbing for homes and shops. Tell us the problem and we will come and fix it.", "Call a plumber",
        [["Wrench", "Leak repair", "Taps, pipes and tanks repaired."], ["Home", "Bathroom fittings", "Installation of taps, showers and toilets."], ["Zap", "Blocked drains", "Drains and sinks cleared."], ["Settings", "New plumbing work", "Pipework for new homes and renovations."]],
        [["How soon can you come?", "Tell us how urgent it is and we will give you the earliest time."], ["Do you tell the cost first?", "Yes. We look at the job and tell you the cost before starting."]]],
    ["electrician", "Electrician", "Home services", "job", "Safe, tidy *electrical work*", "Repairs, wiring and fittings for homes, shops and offices.", "Call an electrician",
        [["Zap", "Repairs", "Faults, switches and sockets fixed."], ["Home", "Wiring", "New wiring and rewiring."], ["Lightbulb", "Lights and fans", "Fitting of lights, fans and appliances."], ["Shield", "Safety checks", "Checks of your wiring and earthing."]],
        [["Do you handle small jobs?", "Yes. No job is too small."], ["Is the work safe?", "We follow safe working practice and test the work before we leave."]]],
    ["cleaning", "Cleaning Service", "Home services", "job", "A cleaner place, *without the effort*", "Home and office cleaning by a careful, trained team.", "Get a quote",
        [["Sparkles", "Home cleaning", "Regular or one-time cleaning of your home."], ["Building2", "Office cleaning", "Cleaning before or after office hours."], ["Home", "Deep cleaning", "Kitchens, bathrooms and hard-to-reach places."], ["Truck", "Move-in and move-out", "Cleaning before you move in or hand over."]],
        [["Do you bring your own materials?", "Yes. Tell us if you prefer particular products."], ["How do you charge?", "By the size of the place and the type of cleaning. We quote before we start."]]],
    ["pest", "Pest Control", "Home services", "job", "A home *free of pests*", "Safe treatment for cockroaches, termites, mosquitoes and more.", "Book an inspection",
        [["Shield", "General pest control", "Treatment for common household pests."], ["Home", "Termite treatment", "Protection for wood and walls."], ["Leaf", "Mosquito control", "Treatment in and around your home."], ["Building2", "Offices and shops", "Regular service for workplaces."]],
        [["Is the treatment safe for children and pets?", "We explain the precautions before we start. Tell us who lives in the home."], ["How long does it last?", "It depends on the pest and the treatment. We tell you when to repeat it."]]],
    ["interior", "Interior Designer", "Home services", "project", "Spaces that feel *like you*", "Interior design for homes, offices and shops, from the first idea to the last detail.", "Book a consultation",
        [["Home", "Home interiors", "Living rooms, bedrooms and kitchens designed around your life."], ["Building2", "Office and shop interiors", "Spaces that work for your staff and customers."], ["Palette", "Design and 3D views", "See the design before any work starts."], ["Hammer", "Execution", "We manage the work until handover."]],
        [["How do you charge?", "After the first meeting we share a clear proposal with the cost."], ["How long does a project take?", "It depends on the size. We give you a timeline with the proposal."]]],
    ["painter", "Painting Service", "Home services", "job", "A fresh coat, *a fresh home*", "Interior and exterior painting done neatly and on time.", "Get a quote",
        [["Palette", "Interior painting", "Walls and ceilings painted cleanly."], ["Home", "Exterior painting", "Weather-resistant painting for outside walls."], ["Shield", "Waterproofing", "Treatment for damp walls and terraces."], ["Sparkles", "Texture and finishes", "Special finishes for feature walls."]],
        [["Do you cover the furniture?", "Yes. We cover and protect your things before we start."], ["Do you help choose colours?", "Yes. We bring shade cards and suggest what suits the room."]]],
    ["carpenter", "Carpentry and Furniture", "Home services", "job", "Woodwork made *to fit*", "Custom furniture and repairs by experienced carpenters.", "Get a quote",
        [["Hammer", "Custom furniture", "Wardrobes, beds and tables made to your size."], ["Home", "Modular kitchens", "Kitchens planned around your space."], ["Wrench", "Repairs", "Doors, hinges and furniture repaired."], ["Building2", "Office furniture", "Desks, storage and partitions."]],
        [["Do you work from my design?", "Yes. Share a picture or a sketch, or we suggest designs."], ["Which material do you use?", "We explain the options and the cost of each before starting."]]],
    ["ac", "AC Repair and Service", "Home services", "job", "Cool air, *all summer*", "Service, repair and installation for all types of air conditioners.", "Book a service",
        [["Settings", "AC service", "Cleaning and servicing for better cooling."], ["Wrench", "Repairs", "Faults found and fixed."], ["Home", "Installation", "New units installed neatly."], ["Calendar", "Yearly contracts", "Regular service through the year."]],
        [["How often should an AC be serviced?", "Once before summer and once during heavy use suits most homes."], ["Do you repair all brands?", "Tell us the brand and model when you call."]]],
    ["movers", "Packers and Movers", "Home services", "job", "Moving, *made easy*", "Careful packing and safe transport for homes and offices.", "Get a quote",
        [["Truck", "Home shifting", "Packing, loading and delivery of your household."], ["Building2", "Office shifting", "Moves planned around your working hours."], ["ShieldCheck", "Careful packing", "Proper packing for fragile and heavy things."], ["Home", "Storage", "Ask us about short-term storage."]],
        [["How do you calculate the cost?", "By the amount of goods and the distance. We quote after seeing the list."], ["Do you pack everything?", "Yes. You can also pack some things yourself if you prefer."]]],
    // Professional
    ["lawyer", "Law Firm", "Professional services", "advice", "Clear advice when it *matters*", "Legal help for individuals and businesses, explained in plain words.", "Book a consultation",
        [["Scale", "Legal advice", "Understand your position and your options."], ["FileText", "Documents and agreements", "Drafting and review of contracts and notices."], ["Building2", "Business matters", "Support for companies and partnerships."], ["Home", "Property matters", "Advice on buying, selling and disputes."]],
        [["How do I start?", "Send the form or call. In the first talk we understand your matter and explain the next step."], ["Is what I tell you confidential?", "Yes. What you share with us stays with us."]]],
    ["accountant", "Accounting and Tax", "Professional services", "advice", "Your accounts, *in order*", "Accounting, tax filing and compliance for individuals and businesses.", "Talk to us",
        [["FileText", "Tax filing", "Returns prepared and filed on time."], ["BarChart3", "Bookkeeping", "Your accounts kept up to date."], ["Building2", "Business registration", "Help with starting and registering a business."], ["ShieldCheck", "Compliance", "Regular filings handled for you."]],
        [["Which documents do you need?", "We send you a short list after the first conversation."], ["Do you work with small businesses?", "Yes, and with individuals and professionals too."]]],
    ["consultant", "Business Consultant", "Professional services", "advice", "Good decisions need *clear thinking*", "Practical advice that helps your business grow and run smoothly.", "Book a call",
        [["Target", "Strategy", "A clear plan for where you want to go."], ["TrendingUp", "Growth", "Ways to find and keep more customers."], ["Settings", "Operations", "Simpler processes that save time and cost."], ["Users", "Team and training", "Help with hiring, roles and skills."]],
        [["How do we begin?", "With a conversation about your business and your goals."], ["Do you work with small businesses?", "Yes. The advice is sized to your business."]]],
    ["insurance", "Insurance Advisor", "Professional services", "advice", "Protection for what *matters to you*", "Help choosing the right cover for your health, life, vehicle and business.", "Get advice",
        [["Heart", "Health insurance", "Cover for you and your family."], ["Shield", "Life insurance", "Plans that protect the people who depend on you."], ["Truck", "Vehicle insurance", "Cover for cars and two-wheelers."], ["Building2", "Business insurance", "Cover for shops, offices and stock."]],
        [["Which plan is right for me?", "It depends on your needs and budget. We compare options with you."], ["Do you help with claims?", "Yes. We guide you through the claim."]]],
    ["finance", "Financial Advisor", "Professional services", "advice", "A plan for your *money*", "Simple, honest guidance on saving, investing and planning ahead.", "Book a meeting",
        [["Target", "Goal planning", "A plan for education, a home or retirement."], ["TrendingUp", "Investments", "Options explained in plain words."], ["ShieldCheck", "Protection", "Making sure your family is covered."], ["FileText", "Tax planning", "Ways to plan your taxes sensibly."]],
        [["How much do I need to start?", "You can start small. We plan around what you can set aside."], ["How do you charge?", "We explain our fees in the first meeting."]]],
    ["recruiter", "Recruitment Agency", "Professional services", "advice", "The right people for the *right roles*", "Hiring support for employers and job search support for candidates.", "Get in touch",
        [["Users", "Hiring for employers", "Shortlisted candidates for your open roles."], ["Search", "Job search support", "Help for candidates looking for work."], ["Briefcase", "Temporary staffing", "People for short-term needs."], ["Handshake", "Screening", "Interviews and checks before you meet the candidate."]],
        [["Which roles do you hire for?", "Tell us the role and we will confirm whether we can help."], ["Do candidates pay a fee?", "Ask us and we will explain how it works."]]],
    ["architect", "Architect", "Professional services", "project", "Buildings designed around *people*", "Architecture for homes, offices and commercial spaces.", "Discuss your project",
        [["Home", "Residential design", "Homes planned for light, space and comfort."], ["Building2", "Commercial design", "Offices, shops and mixed-use buildings."], ["Compass", "Planning and approvals", "Drawings and help with permissions."], ["Layers", "Site supervision", "Visits to see that the building follows the design."]],
        [["When should I involve an architect?", "As early as possible, ideally before you fix the budget."], ["Do you handle approvals?", "We prepare the drawings and guide you through the process."]]],
    // Education
    ["coaching", "Coaching Classes", "Education", "learn", "Learn well, *score well*", "Small batches and caring teachers for school and competitive exams.", "Enquire now",
        [["BookOpen", "School subjects", "Regular classes for school students."], ["Target", "Exam preparation", "Focused preparation for board and entrance exams."], ["Users", "Small batches", "Attention for every student."], ["CheckCircle2", "Tests and feedback", "Regular tests and reports for parents."]],
        [["Which classes do you teach?", "Tell us the class and subject and we will share the batch timings."], ["Can my child attend a demo class?", "Yes. Ask us for a demo."]]],
    ["school", "School", "Education", "learn", "Where children *love to learn*", "A caring school that builds knowledge, confidence and good values.", "Admissions enquiry",
        [["BookOpen", "Academics", "A balanced curriculum taught by committed teachers."], ["Palette", "Arts and activities", "Music, art and clubs for every interest."], ["Zap", "Sports", "Games and physical education."], ["ShieldCheck", "Safe campus", "A safe and well-kept place to learn."]],
        [["How do I apply for admission?", "Send the enquiry form and we will tell you the steps and dates."], ["Can we visit the school?", "Yes. Ask us for a visiting time."]]],
    ["preschool", "Preschool and Daycare", "Education", "learn", "A happy *first step*", "A warm, safe place where little ones play, learn and grow.", "Book a visit",
        [["Heart", "Play group", "Learning through play for the youngest children."], ["BookOpen", "Nursery and kindergarten", "Early reading, numbers and curiosity."], ["Home", "Daycare", "Care through the working day."], ["ShieldCheck", "Safe and clean", "Caring staff and a child-safe space."]],
        [["From what age do you take children?", "Tell us your child's age and we will suggest the right group."], ["Can parents visit first?", "Yes. Please book a visit."]]],
    ["music", "Music Classes", "Education", "learn", "Find your *sound*", "Vocal and instrument classes for children and adults, at every level.", "Book a trial class",
        [["Star", "Vocal training", "Singing lessons from the basics upward."], ["Sparkles", "Instruments", "Lessons for keyboard, guitar and more."], ["Users", "Group and solo classes", "Learn in a group or one-to-one."], ["Award", "Exam preparation", "Preparation for music grade exams."]],
        [["Do I need my own instrument?", "It helps to have one for practice. Ask us what to buy."], ["Am I too old to start?", "No. We teach beginners of every age."]]],
    ["dance", "Dance Academy", "Education", "learn", "Move with *joy*", "Dance classes for children and adults in a friendly studio.", "Join a class",
        [["Star", "Classical and folk", "Traditional styles taught step by step."], ["Zap", "Modern styles", "Bollywood, hip hop and contemporary."], ["Users", "Kids' batches", "Fun classes for young dancers."], ["Heart", "Wedding choreography", "Dances prepared for your family function."]],
        [["I have never danced. Can I join?", "Yes. Beginners are welcome."], ["Do you prepare wedding dances?", "Yes. Tell us the date and the number of people."]]],
    ["language", "Language Institute", "Education", "learn", "Speak with *confidence*", "Spoken English and foreign language courses with plenty of practice.", "Enquire now",
        [["MessageCircle", "Spoken English", "Speak fluently in daily life and at work."], ["Globe", "Foreign languages", "Courses for study, work and travel."], ["Award", "Exam preparation", "Preparation for language tests."], ["Users", "Small groups", "Lots of speaking time for everyone."]],
        [["Which level should I join?", "A short talk with a teacher tells us the right level for you."], ["Are there weekend batches?", "Ask us about the timings that suit you."]]],
    ["driving", "Driving School", "Education", "learn", "Learn to drive *safely*", "Patient instructors and practical lessons for new drivers.", "Book a lesson",
        [["Truck", "Car driving lessons", "Step-by-step lessons on real roads."], ["ShieldCheck", "Road safety", "Rules and safe habits from day one."], ["FileText", "Licence help", "Guidance for the learner's and driving licence."], ["Users", "Refresher lessons", "For people who want their confidence back."]],
        [["How many lessons will I need?", "It differs from person to person. We tell you after the first few."], ["Do you help with the licence?", "Yes. We guide you through the process."]]],
    ["computer", "Computer Training", "Education", "learn", "Skills for *today's jobs*", "Practical computer courses for students, job seekers and working people.", "Enquire now",
        [["Cpu", "Basic computer course", "Typing, internet, documents and spreadsheets."], ["Code", "Programming", "Coding courses for beginners."], ["BarChart3", "Accounting software", "Hands-on training for office work."], ["Award", "Certificate courses", "Courses with a certificate on completion."]],
        [["Do I need to know computers already?", "No. Our basic course starts from the beginning."], ["Do you give a certificate?", "Ask us which courses include one."]]],
    // Shops
    ["boutique", "Clothing Boutique", "Shops", "order", "Clothes you will *love to wear*", "Carefully chosen clothing for daily wear, festivals and celebrations.", "Visit the store",
        [["ShoppingBag", "Latest collection", "New styles added regularly."], ["Star", "Occasion wear", "Outfits for weddings and festivals."], ["Palette", "Custom stitching", "Clothes made to your measurements."], ["Heart", "Accessories", "Pieces that complete the look."]],
        [["Do you take custom orders?", "Yes. Visit us or send a picture of what you have in mind."], ["Can I exchange an item?", "Ask us about our exchange terms when you buy."]]],
    ["jewellery", "Jewellery Shop", "Shops", "order", "Jewellery for every *special moment*", "Gold, silver and diamond jewellery, chosen with care and sold with trust.", "Visit the showroom",
        [["Star", "Gold jewellery", "Designs for daily wear and occasions."], ["Sparkles", "Diamond jewellery", "Rings, earrings and sets."], ["Heart", "Bridal collection", "Sets for the wedding day."], ["Wrench", "Custom and repair", "Made to order, resizing and repair."]],
        [["Can you make a custom design?", "Yes. Bring a picture or tell us your idea."], ["Do you buy back old jewellery?", "Ask us about exchange when you visit."]]],
    ["grocery", "Grocery Store", "Shops", "order", "Fresh groceries, *close to home*", "Daily needs, fresh produce and household items under one roof.", "Order now",
        [["ShoppingBag", "Daily essentials", "Grains, pulses, oil and household needs."], ["Leaf", "Fresh fruit and vegetables", "Fresh stock through the week."], ["Heart", "Dairy and bakery", "Milk, bread and more."], ["Truck", "Home delivery", "Order by phone or message for delivery."]],
        [["Do you deliver?", "Yes, in nearby areas. Send us your list and address."], ["How can I order?", "By phone, by message, or in the store."]]],
    ["electronics", "Electronics Store", "Shops", "order", "The right device, *the right advice*", "Phones, appliances and gadgets with honest guidance and after-sales help.", "Visit the store",
        [["Smartphone", "Mobile phones", "The latest phones and accessories."], ["Home", "Home appliances", "TVs, fridges, washing machines and more."], ["Cpu", "Laptops and computers", "For study, work and home."], ["Wrench", "Service support", "Help with installation and repairs."]],
        [["Do you offer instalment plans?", "Ask us in the store about payment options."], ["Do you install appliances?", "We arrange installation for the products that need it."]]],
    ["furniture", "Furniture Store", "Shops", "order", "Furniture that makes *a home*", "Sofas, beds, dining sets and storage in a range of styles.", "Visit the showroom",
        [["Home", "Living room", "Sofas, tables and TV units."], ["Heart", "Bedroom", "Beds, wardrobes and mattresses."], ["Utensils", "Dining", "Dining tables and chairs."], ["Building2", "Office furniture", "Desks, chairs and storage."]],
        [["Do you deliver and assemble?", "Yes. We confirm the delivery date when you order."], ["Can furniture be made to size?", "Ask us about custom sizes."]]],
    ["florist", "Florist", "Shops", "order", "Flowers that *say it for you*", "Fresh flowers and arrangements for gifts, weddings and every occasion.", "Order flowers",
        [["Leaf", "Bouquets", "Fresh bouquets for birthdays and thank-yous."], ["Heart", "Wedding flowers", "Flowers for the couple, the venue and the car."], ["Star", "Event decoration", "Arrangements for functions and stages."], ["Truck", "Delivery", "Ask us about same-day delivery."]],
        [["Can I order for the same day?", "Often yes. Order as early in the day as you can."], ["Can I add a message card?", "Yes. Tell us what to write."]]],
    ["optician", "Optical Store", "Shops", "care", "See clearly, *look great*", "Eye tests, spectacles, sunglasses and contact lenses.", "Book an eye test",
        [["Search", "Eye testing", "Your eyesight checked properly."], ["Star", "Frames", "Frames to suit your face and budget."], ["Sparkles", "Lenses", "Lenses for reading, screens and driving."], ["Heart", "Contact lenses", "Help choosing and using contact lenses."]],
        [["How long does an eye test take?", "About fifteen to twenty minutes."], ["When will my glasses be ready?", "We tell you the date when you order."]]],
    ["books", "Book and Stationery Shop", "Shops", "order", "Books and stationery for *every desk*", "School books, novels, office supplies and gifts in one friendly shop.", "Visit the shop",
        [["BookOpen", "Books", "School books, guides and general reading."], ["FileText", "Stationery", "Notebooks, pens and art supplies."], ["Briefcase", "Office supplies", "Files, paper and printing needs."], ["Star", "Gifts", "Small gifts and cards."]],
        [["Can you order a book that is not in stock?", "Yes. Give us the title and we will try to get it."], ["Do you supply schools and offices?", "Yes. Ask us about bulk orders."]]],
    // Travel and events
    ["travel", "Travel Agency", "Travel and events", "plan", "Your next trip, *well planned*", "Holidays, tickets and hotels arranged by people who know the places.", "Plan my trip",
        [["Plane", "Holiday packages", "Trips within the country and abroad."], ["Calendar", "Tickets", "Flight, train and bus bookings."], ["Home", "Hotels", "Stays chosen for comfort and budget."], ["FileText", "Visa help", "Guidance with documents and applications."]],
        [["Can you plan a trip within my budget?", "Yes. Tell us your budget, dates and the kind of trip you like."], ["Do you arrange group tours?", "Yes. Tell us the size of your group."]]],
    ["hotel", "Hotel and Guest House", "Travel and events", "visit", "A comfortable stay, *a warm welcome*", "Clean rooms, friendly service and a good night's sleep.", "Check availability",
        [["Home", "Rooms", "Clean, comfortable rooms for families and business travellers."], ["Utensils", "Food", "Meals prepared fresh for our guests."], ["Users", "Functions", "Space for small gatherings and meetings."], ["MapPin", "Local help", "Help with travel and places to see nearby."]],
        [["What are the check-in and check-out times?", "We confirm the times when you book."], ["Can I book for a group?", "Yes. Tell us the dates and the number of rooms."]]],
    ["wedding", "Wedding Planner", "Travel and events", "plan", "Your wedding, *beautifully arranged*", "Planning, decoration and coordination so that your family can enjoy every moment.", "Plan my wedding",
        [["Heart", "Full wedding planning", "From the first function to the farewell."], ["Sparkles", "Decoration", "Stage, entrance and venue decoration."], ["Utensils", "Catering and vendors", "Trusted people for food, music and more."], ["Calendar", "On-the-day coordination", "A team that runs the day for you."]],
        [["When should we start planning?", "As early as you can, especially for popular dates."], ["Can you work within our budget?", "Yes. Tell us the budget and what matters most to you."]]],
    ["photo", "Photographer", "Travel and events", "plan", "Moments you will *keep forever*", "Wedding, family and event photography with a natural, honest style.", "Check my date",
        [["Camera", "Wedding photography", "Photos and video of your celebration."], ["Heart", "Family and baby shoots", "Relaxed portraits at home or outdoors."], ["Star", "Events", "Birthdays, functions and corporate events."], ["ShoppingBag", "Product photography", "Clear photos for your shop or catalogue."]],
        [["When do we get the photos?", "We tell you the delivery date when you book."], ["Do you travel for shoots?", "Yes. Tell us the place and the date."]]],
    ["decor", "Event Decorator", "Travel and events", "plan", "Decoration that sets *the mood*", "Decoration for weddings, birthdays and functions of every size.", "Get a quote",
        [["Sparkles", "Wedding decoration", "Stage, mandap and venue."], ["Star", "Birthday decoration", "Themes and balloons for all ages."], ["Leaf", "Flower decoration", "Fresh flower arrangements."], ["Lightbulb", "Lighting", "Lighting that makes the venue glow."]],
        [["Can you decorate at home?", "Yes. Tell us the space and the occasion."], ["Do you have themes to choose from?", "Yes. We share pictures of earlier work."]]],
    ["taxi", "Taxi and Car Rental", "Travel and events", "job", "Comfortable rides, *on time*", "Cars with drivers for local trips, airport transfers and outstation travel.", "Book a car",
        [["Truck", "Local trips", "Cars for a few hours or the whole day."], ["Plane", "Airport transfers", "Pick-up and drop at the airport or station."], ["MapPin", "Outstation trips", "One-way and round trips to other cities."], ["Users", "Group travel", "Larger vehicles for families and groups."]],
        [["How do I book?", "Call or send the form with the date, time and places."], ["How is the fare calculated?", "We tell you the fare before you confirm."]]],
    // Technology and creative
    ["software", "Software Company", "Technology and creative", "project", "Software that *works for you*", "Websites, apps and business software built around how you work.", "Discuss your project",
        [["Code", "Web development", "Websites and web applications."], ["Smartphone", "Mobile apps", "Apps for Android and iPhone."], ["Settings", "Business software", "Tools that fit your process."], ["Headphones", "Support", "Maintenance and help after launch."]],
        [["How much does a project cost?", "It depends on what you need. We send a clear proposal after the first talk."], ["Do you support the software later?", "Yes. We offer maintenance and support."]]],
    ["marketing", "Digital Marketing Agency", "Technology and creative", "project", "Be found by the *right customers*", "Social media, search and advertising handled by a team that reports clearly.", "Get a free review",
        [["TrendingUp", "Social media", "Posts and campaigns that build your following."], ["Search", "Search visibility", "Help people find you on search engines."], ["Target", "Online advertising", "Ads planned around your budget."], ["Palette", "Design and content", "Graphics, videos and words for your brand."]],
        [["How soon will I see results?", "Advertising can show results quickly. Search visibility takes longer. We set honest expectations."], ["Do you report on the work?", "Yes. You get a regular, plain report."]]],
    ["webdesign", "Web Design Studio", "Technology and creative", "project", "Websites people *enjoy using*", "Clean, fast websites and online shops for small businesses.", "Start a website",
        [["Palette", "Website design", "A design that fits your brand."], ["ShoppingBag", "Online shops", "Sell your products online."], ["Smartphone", "Works on phones", "Every page works well on small screens."], ["Wrench", "Care and updates", "We keep your website up to date."]],
        [["How long does a website take?", "A small website usually takes a few weeks. We give you dates in the proposal."], ["Can I update the website myself?", "Yes. We show you how."]]],
    ["printing", "Printing Press", "Technology and creative", "order", "Printing done *right*", "Cards, banners, brochures and packaging printed with care and on time.", "Get a quote",
        [["FileText", "Business cards and stationery", "Cards, letterheads and envelopes."], ["Layers", "Brochures and flyers", "Printed material for your business."], ["Star", "Banners and signboards", "Large-format printing for shops and events."], ["Heart", "Wedding cards", "Invitation cards in many designs."]],
        [["Do you help with the design?", "Yes. We can design it or print from your file."], ["How fast can you print?", "Tell us your date and quantity and we will confirm."]]],
    ["mobilerepair", "Mobile Repair Shop", "Technology and creative", "job", "Your phone, *working again*", "Quick, honest repairs for phones and tablets.", "Get a repair quote",
        [["Smartphone", "Screen replacement", "Cracked or faulty screens replaced."], ["Zap", "Battery and charging", "Battery and charging faults fixed."], ["Wrench", "Other repairs", "Speakers, cameras, buttons and more."], ["ShoppingBag", "Accessories", "Covers, chargers and screen guards."]],
        [["How long does a repair take?", "Many repairs are done the same day. We tell you when you bring the phone."], ["Will my data be safe?", "We do not open your personal data. Back up your phone if you can."]]],
    // Automotive
    ["garage", "Car Service Garage", "Automotive", "job", "Your car, *well looked after*", "Servicing and repairs by experienced mechanics, with the cost explained first.", "Book a service",
        [["Settings", "Regular service", "Oil, filters and a full check."], ["Wrench", "Repairs", "Engine, brakes, clutch and suspension."], ["Zap", "Battery and electricals", "Battery, lights and wiring."], ["Sparkles", "Denting and painting", "Body repair and paint work."]],
        [["Do you tell the cost before the work?", "Yes. We inspect the car and share an estimate first."], ["Do you pick up and drop the car?", "Ask us about pick-up in your area."]]],
    ["carwash", "Car Wash and Detailing", "Automotive", "visit", "A car that *shines*", "Washing, interior cleaning and detailing that makes your car feel new.", "Book a wash",
        [["Sparkles", "Exterior wash", "A careful wash and dry."], ["Home", "Interior cleaning", "Seats, mats and dashboard cleaned."], ["Star", "Polish and detailing", "Shine restored and paint protected."], ["Shield", "Coating", "Ask about protective coatings."]],
        [["How long does a wash take?", "A regular wash takes about half an hour. Detailing takes longer."], ["Do I need to book?", "Booking ahead saves you waiting."]]],
    ["bikes", "Two-Wheeler Showroom", "Automotive", "order", "Find the *right ride*", "New two-wheelers, honest advice, easy finance and reliable service.", "Book a test ride",
        [["Zap", "New vehicles", "Scooters and motorcycles for every need."], ["DollarSign", "Finance", "Help with loans and instalments."], ["Settings", "Service centre", "Regular service and repairs."], ["ShoppingBag", "Spares and accessories", "Genuine parts and accessories."]],
        [["Can I take a test ride?", "Yes. Bring your driving licence."], ["Do you offer exchange?", "Ask us about exchanging your old vehicle."]]],
    // Property
    ["realestate", "Real Estate Agent", "Property", "advice", "Find a place to *call home*", "Buying, selling and renting made simpler by someone who knows the area.", "Talk to an agent",
        [["Home", "Buy a home", "Flats, houses and plots that fit your needs."], ["DollarSign", "Sell your property", "Help with price, buyers and paperwork."], ["Building2", "Rent", "Homes, shops and offices to rent."], ["FileText", "Paperwork", "Guidance with documents and registration."]],
        [["Which areas do you cover?", "Tell us where you are looking and we will share what is available."], ["How do you charge?", "We explain our fee before we start working for you."]]],
    ["builder", "Builder and Construction", "Property", "project", "Built *to last*", "Homes and commercial buildings constructed with care and clear communication.", "Discuss your project",
        [["Home", "Home construction", "Your house built from plan to handover."], ["Building2", "Commercial buildings", "Shops, offices and warehouses."], ["Hammer", "Renovation", "Extensions and remodelling."], ["Compass", "Planning", "Estimates, drawings and schedules."]],
        [["How long does a house take to build?", "It depends on the size and design. We share a schedule before starting."], ["Can I see the work as it goes?", "Yes. We keep you informed and welcome site visits."]]],
    // Community
    ["ngo", "Charity and NGO", "Community", "give", "Together we can *do more*", "We work with our community to make everyday life better. Here is how you can help.", "Get involved",
        [["Heart", "Our programmes", "The work we do and the people it reaches."], ["Users", "Volunteer", "Give your time and skills."], ["DollarSign", "Donate", "Support our work with a contribution."], ["Handshake", "Partner with us", "Work with us as a company or a group."]],
        [["How is my donation used?", "We share how contributions are used. Ask us for details."], ["How can I volunteer?", "Send the form and tell us what you would like to do."]]],
    ["temple", "Temple and Community Trust", "Community", "give", "A place of *peace and service*", "Timings, festivals and the service activities of our trust.", "Contact the office",
        [["Calendar", "Timings and festivals", "Daily timings and the festival calendar."], ["Heart", "Seva and donations", "Ways to take part and to give."], ["Users", "Community activities", "Service, education and health activities."], ["Home", "Hall booking", "Ask about booking the hall for functions."]],
        [["What are the daily timings?", "Timings are listed at the bottom of this page. They may change on festival days."], ["How can I book the hall?", "Contact the office with your date and the kind of function."]]],
];

const TYPES = RAW.map(([id, name, group, steps, headline, text, button, services, faq]) => ({ id, name, group, steps, headline, text, button, services, faq }));

/* ───────────────────────── making a template ───────────────────────── */

const idOf = (type, style) => `l-${type}-${style}`;
/** "l-restaurant-teal" → { type, style } or null. */
const parse = (id) => {
    const m = /^l-([a-z0-9]+)-([a-z0-9]+)$/.exec(String(id || ""));
    if (!m) return null;
    const type = TYPES.find((t) => t.id === m[1]), style = STYLES.find((s) => s.id === m[2]);
    return type && style ? { type, style } : null;
};
const isLibraryId = (id) => /^l-/.test(String(id || ""));

/**
 * The full site of a ready-made template, or null. who = { name, email } of the workspace.
 */
const template = (id, who) => {
    const got = parse(id);
    if (!got) return null;
    const { type, style } = got;
    const name = String(who?.name || "").replace(/[*\u0000-\u001F]/g, " ").trim().slice(0, 80) || "Our business";
    const order = LAYOUTS[STYLES.indexOf(style) % LAYOUTS.length];
    const site = forWorkspace(build(id, order, style.look, ({ by }) => { Object.assign(by("hero").props, style.hero, { artFrom: "", artTo: "" }); }), { name, email: who?.email || "" });

    const page = site.pages[0];
    const by = (t) => page.sections.find((s) => s.type === t);
    const contact = to("section", "contact");
    Object.assign(by("hero").props, {
        badge: style.hero.layout === "left" ? "" : name, title: type.headline, text: type.text, showRating: false,
        buttons: [btn(type.button, contact, "primary", true), btn("See what we offer", to("section", "services"), "ghost")],
        points: type.services.slice(0, 4).map((s) => s[1]),
    });
    Object.assign(by("services").props, {
        eyebrow: "What we offer", cardLabel: "Ask about this", columns: type.services.length === 4 ? "2" : "3",
        groups: [{ label: "Services", title: `What ${name} *offers*`, sub: type.text, items: type.services.map(([icon, title, desc]) => ({ icon, title, desc, points: [] })) }],
    });
    Object.assign(by("process").props, {
        eyebrow: "How it works", title: "Simple *steps*", sub: "",
        steps: STEPS[type.steps].map(([title, desc], i) => ({ step: `0${i + 1}`, title, desc })),
    });
    Object.assign(by("about").props, { sub: type.text });
    Object.assign(by("faq").props, {
        items: [
            ...type.faq.map(([q, a]) => ({ q, a })),
            { q: "How can I reach you?", a: "Call us, or send the form at the bottom of this page. We reply on the next working day." },
        ],
    });
    Object.assign(by("contact").props, { subjects: [...type.services.slice(0, 3).map((s) => s[1]), "Something else"] });
    if (by("cta")) Object.assign(by("cta").props, { title: "Ready when you are", text: "Get in touch and we will take it from there.", buttons: [btn(type.button, contact, "primary", true)] });

    const st = site.settings;
    st.seo = { title: `${name} | ${type.name}`, description: `${name}: ${type.text}`.slice(0, 300) };
    st.header.cta = btn(type.button, contact);
    st.footer.text = type.text;
    st.footer.newsText = "News and offers from us. No spam.";
    return cleanSite(site);
};

/** What the template gallery needs: the business types and the colour styles (the gallery pairs them up itself). */
const catalog = () => ({
    count: TYPES.length * STYLES.length,
    types: TYPES.map((t) => ({ id: t.id, name: t.name, group: t.group, about: t.text, title: t.headline, button: t.button, services: t.services.map((s) => s[1]) })),
    styles: STYLES.map((s) => ({
        id: s.id, name: s.name, about: s.about, colors: s.look.colors, fonts: s.look.fonts, cards: s.look.cards,
        buttons: { caps: false, ...s.look.buttons }, hero: { layout: s.hero.layout, art: s.hero.art },
    })),
});

module.exports = { template, catalog, parse, isLibraryId, idOf, TYPES, STYLES };

export interface PlanActivity {
  id: string;
  name: string;
  description: string;
  location_name: string;
  start_time: string;
  end_time: string;
  category: "accommodation" | "food" | "attraction" | "transport" | "shopping" | "other";
  cost: number;
  estimated_steps: number;
  review_score: number;
  priority: number;
  notes: string;
  location_lat?: number;
  location_lng?: number;
}

export interface TravelerRegret {
  name: string;
  regret_score: number;
}

export interface CounterfactualPlan {
  variant: "budget" | "balanced" | "experience";
  label: string;
  tagline: string;
  total_cost: number;
  fatigue_level: number;
  budget_overrun_risk: number;
  experience_quality: number;
  regret_score: number;
  traveler_regrets: TravelerRegret[];
  dietary_inclusivity_note: string;
  activities: PlanActivity[];
  daily_summary: string[];
  pros: string[];
  cons: string[];
}

export interface RegretPlannerData {
  plans: CounterfactualPlan[];
  recommendation: "budget" | "balanced" | "experience";
  comparison_note: string;
}

export interface ActivityTemplate {
  name: string;
  description: string;
  location_name: string;
  category: "accommodation" | "food" | "attraction" | "transport" | "shopping" | "other";
  cost: number;
  estimated_steps: number;
  review_score: number;
  priority: number;
  notes: string;
  location_lat?: number;
  location_lng?: number;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
}

// ── 8-Day Balanced Plan Templates (15 Dec to 22 Dec) ────────────────────────
export const BALANCED_TEMPLATES_8_DAYS: ActivityTemplate[][] = [
  // Day 1 (15 Dec): Shillong Arrival & Hill Heritage
  [
    {
      name: "Premium Guesthouse Check‑in",
      description: "Comfortable rooms with veg breakfast buffet",
      location_name: "Hillview Guesthouse",
      category: "accommodation",
      cost: 3600,
      estimated_steps: 400,
      review_score: 4.6,
      priority: 1,
      notes: "Separate veg/Jain plates",
      location_lat: 25.5788,
      location_lng: 91.8933,
      startHour: 8,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Breakfast at Café Shillong",
      description: "Pure‑veg continental breakfast",
      location_name: "Café Shillong",
      category: "food",
      cost: 900,
      estimated_steps: 650,
      review_score: 4.4,
      priority: 2,
      notes: "Jain options available",
      location_lat: 25.5714,
      location_lng: 91.8848,
      startHour: 9,
      startMinute: 45,
      durationMinutes: 75,
    },
    {
      name: "Ward's Lake & Botanical Garden Stroll",
      description: "Horseshoe-shaped lake surrounded by gardens & wooden bridge",
      location_name: "Ward's Lake, Shillong",
      category: "attraction",
      cost: 200,
      estimated_steps: 3200,
      review_score: 4.6,
      priority: 3,
      notes: "Peaceful paved walking trail with paddle boating",
      location_lat: 25.5760,
      location_lng: 91.8880,
      startHour: 11,
      startMinute: 30,
      durationMinutes: 120,
    },
    {
      name: "Lunch at Green Leaf Restaurant",
      description: "North Indian veg thali with Jain customizations",
      location_name: "Green Leaf, Shillong",
      category: "food",
      cost: 1200,
      estimated_steps: 500,
      review_score: 4.5,
      priority: 4,
      notes: "No onion/garlic for Jain",
      location_lat: 25.5742,
      location_lng: 91.8812,
      startHour: 14,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Don Bosco Museum of Indigenous Cultures",
      description: "7-storey cultural gallery with North East tribal artifacts & skywalk",
      location_name: "Don Bosco Museum, Mawlai",
      category: "attraction",
      cost: 300,
      estimated_steps: 2200,
      review_score: 4.8,
      priority: 5,
      notes: "Elevator accessible, comprehensive tribal heritage exhibits",
      location_lat: 25.5940,
      location_lng: 91.9020,
      startHour: 16,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Evening Dinner at Veg Fusion Bistro",
      description: "Creative veg dishes, Jain‑friendly tasting menu",
      location_name: "Veg Fusion Bistro",
      category: "food",
      cost: 1500,
      estimated_steps: 600,
      review_score: 4.6,
      priority: 6,
      notes: "Fine‑dining ambience",
      location_lat: 25.5720,
      location_lng: 91.8860,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 120,
    },
  ],

  // Day 2 (16 Dec): Shillong Peak & Majestic Waterfalls
  [
    {
      name: "Breakfast at Dylan’s Café Shillong",
      description: "Artisan bakery with fresh veg sandwiches & coffee",
      location_name: "Dylan's Café, Risa Colony",
      category: "food",
      cost: 850,
      estimated_steps: 550,
      review_score: 4.5,
      priority: 1,
      notes: "Cozy musical atmosphere with vegetarian breakfast choices",
      location_lat: 25.5680,
      location_lng: 91.8890,
      startHour: 8,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Shillong Peak Trek",
      description: "Guided trek to viewpoint, moderate difficulty",
      location_name: "Shillong Peak",
      category: "attraction",
      cost: 300,
      estimated_steps: 3200,
      review_score: 4.7,
      priority: 2,
      notes: "Carry water, no entry fee",
      location_lat: 25.5342,
      location_lng: 91.8547,
      startHour: 10,
      startMinute: 30,
      durationMinutes: 120,
    },
    {
      name: "Lunch at City Hut Family Dhaba",
      description: "Traditional thali meal with dedicated vegetarian section",
      location_name: "City Hut Dhaba, Shillong",
      category: "food",
      cost: 1100,
      estimated_steps: 600,
      review_score: 4.6,
      priority: 3,
      notes: "Prompt service with Jain thali customizations",
      location_lat: 25.5732,
      location_lng: 91.8842,
      startHour: 13,
      startMinute: 0,
      durationMinutes: 75,
    },
    {
      name: "Elephant Falls Visit",
      description: "Scenic waterfall, small entry fee",
      location_name: "Elephant Falls",
      category: "attraction",
      cost: 250,
      estimated_steps: 1900,
      review_score: 4.4,
      priority: 4,
      notes: "Veg snack stall nearby",
      location_lat: 25.5360,
      location_lng: 91.8234,
      startHour: 15,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Laitkor Peak Sunset Watch",
      description: "Golden hour sunset over misty Khasi hills with warm tea",
      location_name: "Laitkor Viewpoint",
      category: "attraction",
      cost: 150,
      estimated_steps: 1200,
      review_score: 4.6,
      priority: 5,
      notes: "Stunning valley sunset photography spot",
      location_lat: 25.5410,
      location_lng: 91.8620,
      startHour: 17,
      startMinute: 0,
      durationMinutes: 75,
    },
    {
      name: "South Indian Dinner at Madras Café",
      description: "100% pure veg crisp dosas, idlis & filter coffee",
      location_name: "Madras Café, Police Bazar",
      category: "food",
      cost: 750,
      estimated_steps: 700,
      review_score: 4.4,
      priority: 6,
      notes: "Quick, pure vegetarian & Jain sambar available",
      location_lat: 25.5740,
      location_lng: 91.8820,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 90,
    },
  ],

  // Day 3 (17 Dec): Scenic Mountain Drive to Cherrapunji (Sohra)
  [
    {
      name: "Scenic Drive to Cherrapunji",
      description: "Misty mountain drive through Mawkdok Dympep valley",
      location_name: "Sohra Highway",
      category: "transport",
      cost: 1800,
      estimated_steps: 600,
      review_score: 4.8,
      priority: 1,
      notes: "Tea stall stop at Mawkdok bridge",
      location_lat: 25.3524,
      location_lng: 91.7533,
      startHour: 8,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Nohkalikai Falls Viewpoint",
      description: "Panoramic observation deck of India's tallest plunge waterfall",
      location_name: "Nohkalikai Falls, Sohra",
      category: "attraction",
      cost: 100,
      estimated_steps: 1400,
      review_score: 4.7,
      priority: 2,
      notes: "Binoculars available on rent",
      location_lat: 25.2758,
      location_lng: 91.6845,
      startHour: 9,
      startMinute: 45,
      durationMinutes: 90,
    },
    {
      name: "Mawsmai Cave Exploration",
      description: "Illuminated limestone cave with stalactites and natural fossils",
      location_name: "Mawsmai Cave, Cherrapunji",
      category: "attraction",
      cost: 150,
      estimated_steps: 2100,
      review_score: 4.5,
      priority: 3,
      notes: "Flat grip shoes recommended",
      location_lat: 25.2447,
      location_lng: 91.7225,
      startHour: 11,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Lunch at Orange Roots Cherrapunji",
      description: "100% pure vegetarian & Jain thali served hot",
      location_name: "Orange Roots, Cherrapunji",
      category: "food",
      cost: 950,
      estimated_steps: 400,
      review_score: 4.6,
      priority: 4,
      notes: "Strict Jain counter with separate utensils",
      location_lat: 25.2711,
      location_lng: 91.7314,
      startHour: 14,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Eco Park & Seven Sister Falls",
      description: "Plateau-top eco garden overlooking cascading waterfalls and plains",
      location_name: "Eco Park, Cherrapunji",
      category: "attraction",
      cost: 200,
      estimated_steps: 1700,
      review_score: 4.4,
      priority: 5,
      notes: "Great scenic photography spots",
      location_lat: 25.2633,
      location_lng: 91.7291,
      startHour: 16,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Cozy Dinner at Café Cherrapunjee",
      description: "Warm fireplace dining with local veg stew & pasta",
      location_name: "Café Cherrapunjee",
      category: "food",
      cost: 1300,
      estimated_steps: 600,
      review_score: 4.5,
      priority: 6,
      notes: "Jain-safe tomato basil pasta & herbal teas",
      location_lat: 25.2789,
      location_lng: 91.7345,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 120,
    },
  ],

  // Day 4 (18 Dec): Cherrapunji Waterfalls & Hidden Canyons
  [
    {
      name: "Breakfast at Polo Orchid Resort Sohra",
      description: "Valley-facing breakfast with fresh fruits & veg buffet",
      location_name: "Polo Orchid Resort",
      category: "food",
      cost: 1100,
      estimated_steps: 500,
      review_score: 4.7,
      priority: 1,
      notes: "Spectacular gorge views over morning coffee",
      location_lat: 25.2720,
      location_lng: 91.7310,
      startHour: 8,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Arwah Lumshynna Cave Exploration",
      description: "Prehistoric fish fossils & dramatic cliff pathways",
      location_name: "Arwah Cave, Sohra",
      category: "attraction",
      cost: 150,
      estimated_steps: 2300,
      review_score: 4.6,
      priority: 2,
      notes: "Spectacular stalactites and natural limestone formations",
      location_lat: 25.2810,
      location_lng: 91.7190,
      startHour: 10,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Dainthlen Falls & Ancient Serpent Rock",
      description: "Flat rock riverbed where ancient Khasi legend serpent was defeated",
      location_name: "Dainthlen Falls",
      category: "attraction",
      cost: 150,
      estimated_steps: 1600,
      review_score: 4.5,
      priority: 3,
      notes: "Natural rock carving and river viewpoints",
      location_lat: 25.3080,
      location_lng: 91.6840,
      startHour: 12,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Lunch at Avron Homestyle Restaurant",
      description: "Fresh organic farm vegetables with Jain thali options",
      location_name: "Avron Restaurant, Sohra",
      category: "food",
      cost: 850,
      estimated_steps: 450,
      review_score: 4.4,
      priority: 4,
      notes: "Warm homely hospitality and pure vegetarian meals",
      location_lat: 25.2760,
      location_lng: 91.7300,
      startHour: 14,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Garden of Caves (Ka Bri Ki Synrang)",
      description: "Hidden canyon with 14 natural waterfalls & lush forest trails",
      location_name: "Garden of Caves, Laitryngew",
      category: "attraction",
      cost: 250,
      estimated_steps: 2500,
      review_score: 4.7,
      priority: 5,
      notes: "Magical fairy-tale jungle setting with easy walkways",
      location_lat: 25.3210,
      location_lng: 91.7480,
      startHour: 16,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Bonfire Dinner at Sohra Eco Resort",
      description: "Fresh paneer tikkas, veg biryani & warm fireplace drinks",
      location_name: "Sohra Eco Resort",
      category: "food",
      cost: 1400,
      estimated_steps: 550,
      review_score: 4.5,
      priority: 6,
      notes: "Clear mountain stargazing atmosphere by the bonfire",
      location_lat: 25.2750,
      location_lng: 91.7360,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 90,
    },
  ],

  // Day 5 (19 Dec): Dawki Border & Umngot Crystal Waters
  [
    {
      name: "Early Drive to Dawki Border",
      description: "Picturesque morning journey towards the Indo-Bangladesh border",
      location_name: "Dawki Road",
      category: "transport",
      cost: 2000,
      estimated_steps: 500,
      review_score: 4.7,
      priority: 1,
      notes: "Scenic border valley viewpoints & betel nut hills",
      location_lat: 25.1895,
      location_lng: 92.0194,
      startHour: 8,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Crystal Boat Ride on Umngot River",
      description: "Famous boat ride on crystal clear waters looking like floating glass",
      location_name: "Umngot River, Dawki",
      category: "attraction",
      cost: 800,
      estimated_steps: 1200,
      review_score: 4.9,
      priority: 2,
      notes: "Life jackets provided, photo spots on floating glass river",
      location_lat: 25.1833,
      location_lng: 92.0167,
      startHour: 9,
      startMinute: 45,
      durationMinutes: 105,
    },
    {
      name: "Lunch at Dawki Riverside Dhaba",
      description: "Simple fresh vegetarian meals and lemon drinks",
      location_name: "Dawki Riverside",
      category: "food",
      cost: 700,
      estimated_steps: 600,
      review_score: 4.3,
      priority: 3,
      notes: "Fresh river breeze with hot dal and rice",
      location_lat: 25.1860,
      location_lng: 92.0180,
      startHour: 12,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Shnongpdeng Suspension Bridge & Pebble Beach",
      description: "Walk across swaying suspension bridge over crystal turquoise river",
      location_name: "Shnongpdeng, Dawki",
      category: "attraction",
      cost: 200,
      estimated_steps: 2100,
      review_score: 4.8,
      priority: 4,
      notes: "Calm pebble beach relaxation and clear river views",
      location_lat: 25.1980,
      location_lng: 92.0450,
      startHour: 14,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Burhill Waterfalls Halt",
      description: "Gushing roadside waterfall surrounded by palms",
      location_name: "Burhill Falls",
      category: "attraction",
      cost: 100,
      estimated_steps: 800,
      review_score: 4.5,
      priority: 5,
      notes: "Refreshing scenic halt on the Jowai road",
      location_lat: 25.1950,
      location_lng: 92.0310,
      startHour: 16,
      startMinute: 30,
      durationMinutes: 60,
    },
    {
      name: "Riverside Dinner at Dawki",
      description: "Cozy riverside dining with veg curries & acoustic sounds",
      location_name: "Dawki River Camp",
      category: "food",
      cost: 1200,
      estimated_steps: 500,
      review_score: 4.6,
      priority: 6,
      notes: "Peaceful starlit dinner atmosphere by the river",
      location_lat: 25.1880,
      location_lng: 92.0200,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 90,
    },
  ],

  // Day 6 (20 Dec): Mawlynnong (Cleanest Village) & Living Root Bridge
  [
    {
      name: "Organic Breakfast in Mawlynnong",
      description: "Asia's cleanest village farm breakfast with seasonal fruits",
      location_name: "Mawlynnong Village",
      category: "food",
      cost: 600,
      estimated_steps: 700,
      review_score: 4.6,
      priority: 1,
      notes: "Pure organic local ingredients and herbal infusion",
      location_lat: 25.2014,
      location_lng: 91.9160,
      startHour: 8,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Mawlynnong Village Flower Walk",
      description: "Stroll through impeccably clean cobblestone paths with flowering orchards",
      location_name: "Mawlynnong Eco Village",
      category: "attraction",
      cost: 150,
      estimated_steps: 2400,
      review_score: 4.8,
      priority: 2,
      notes: "Eco-friendly zero plastic village with handmade bamboo dustbins",
      location_lat: 25.2020,
      location_lng: 91.9170,
      startHour: 10,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Balancing Rock & Sky Walk Bamboo Treehouse",
      description: "Ancient balancing megalith & 85-ft bamboo tower overlooking Bangladesh",
      location_name: "Sky Walk Mawlynnong",
      category: "attraction",
      cost: 200,
      estimated_steps: 1800,
      review_score: 4.5,
      priority: 3,
      notes: "Spectacular birds-eye view across international border plains",
      location_lat: 25.2040,
      location_lng: 91.9190,
      startHour: 11,
      startMinute: 45,
      durationMinutes: 75,
    },
    {
      name: "Lunch at Mawlynnong Eco Kitchen",
      description: "Fresh farm-to-table Khasi vegetarian meal in Asia's cleanest village",
      location_name: "Mawlynnong Village",
      category: "food",
      cost: 750,
      estimated_steps: 900,
      review_score: 4.6,
      priority: 4,
      notes: "Organic bamboo shoot & veg curry with Jain options",
      location_lat: 25.2014,
      location_lng: 91.9160,
      startHour: 13,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Riwai Living Root Bridge & Sky Walk",
      description: "Walk across ancient natural living root bridge built from rubber tree roots",
      location_name: "Riwai Village, Mawlynnong",
      category: "attraction",
      cost: 150,
      estimated_steps: 2200,
      review_score: 4.8,
      priority: 5,
      notes: "Easy 10-min paved walk suitable for all ages",
      location_lat: 25.1970,
      location_lng: 91.9288,
      startHour: 15,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Village Homestay Cultural Dinner",
      description: "Warm local hospitality with steamed rice, seasonal squash & dal",
      location_name: "Mawlynnong Homestay",
      category: "food",
      cost: 950,
      estimated_steps: 600,
      review_score: 4.7,
      priority: 6,
      notes: "Authentic cultural exchange with local Khasi hosts",
      location_lat: 25.2010,
      location_lng: 91.9150,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 90,
    },
  ],

  // Day 7 (21 Dec): Laitlum Grand Canyon & Krang Suri Turquoise Falls
  [
    {
      name: "Morning Drive to Jaintia Highlands",
      description: "Spectacular scenic route through rolling East Khasi highlands",
      location_name: "Jaintia Hills Road",
      category: "transport",
      cost: 1800,
      estimated_steps: 600,
      review_score: 4.7,
      priority: 1,
      notes: "Lush green undulating hills and misty morning roads",
      location_lat: 25.4520,
      location_lng: 91.9320,
      startHour: 8,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Laitlum Grand Canyon Trek",
      description: "The 'End of the World' rim with 3,000-ft vertical drop into gorge",
      location_name: "Laitlum Canyons",
      category: "attraction",
      cost: 200,
      estimated_steps: 3500,
      review_score: 4.9,
      priority: 2,
      notes: "Cloud sea & dramatic cliffside panoramic vistas",
      location_lat: 25.4580,
      location_lng: 91.9380,
      startHour: 9,
      startMinute: 45,
      durationMinutes: 105,
    },
    {
      name: "Packed Picnic Lunch with Canyon Views",
      description: "Fresh rotis, paneer bhurji & fresh fruit box overlooking gorge",
      location_name: "Laitlum Viewpoint",
      category: "food",
      cost: 700,
      estimated_steps: 700,
      review_score: 4.6,
      priority: 3,
      notes: "Breathtaking picnic overlook in cool highland air",
      location_lat: 25.4600,
      location_lng: 91.9400,
      startHour: 12,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Krang Suri Turquoise Waterfall Visit",
      description: "Enchanting fairy-tale turquoise blue pool & waterfall",
      location_name: "Krang Suri, Amlarem",
      category: "attraction",
      cost: 350,
      estimated_steps: 2600,
      review_score: 4.9,
      priority: 4,
      notes: "Life jackets available for rent, pristine natural swimming spot",
      location_lat: 25.3560,
      location_lng: 92.1740,
      startHour: 14,
      startMinute: 30,
      durationMinutes: 90,
    },
    {
      name: "Smit Traditional Khasi Royal Seat Halt",
      description: "Heritage palace grounds and thatch roof architecture",
      location_name: "Smit Village",
      category: "attraction",
      cost: 150,
      estimated_steps: 1400,
      review_score: 4.4,
      priority: 5,
      notes: "Traditional cultural capital of the Khyrim Syiemship",
      location_lat: 25.5050,
      location_lng: 91.9210,
      startHour: 17,
      startMinute: 30,
      durationMinutes: 60,
    },
    {
      name: "Heritage Club Shillong Traditional Dinner",
      description: "Colonial dining room serving vegetarian royal thali",
      location_name: "Heritage Club, Shillong",
      category: "food",
      cost: 1350,
      estimated_steps: 600,
      review_score: 4.6,
      priority: 6,
      notes: "Warm heritage setting with live acoustic piano",
      location_lat: 25.5680,
      location_lng: 91.8850,
      startHour: 20,
      startMinute: 0,
      durationMinutes: 90,
    },
  ],

  // Day 8 (22 Dec): Umiam Lake Watersports & Police Bazar Farewell
  [
    {
      name: "Barapani Lakeview Breakfast",
      description: "Fresh dosas, croissants & coffee facing the blue lake",
      location_name: "Umiam Lake Resort",
      category: "food",
      cost: 850,
      estimated_steps: 600,
      review_score: 4.6,
      priority: 1,
      notes: "Panoramic morning view across misty Barapani reservoir",
      location_lat: 25.6620,
      location_lng: 91.8920,
      startHour: 8,
      startMinute: 30,
      durationMinutes: 75,
    },
    {
      name: "Umiam Watersports Complex Boating",
      description: "Speedboat cruise & peaceful pedal boating on Barapani Lake",
      location_name: "Umiam Watersports, Barapani",
      category: "attraction",
      cost: 700,
      estimated_steps: 1800,
      review_score: 4.7,
      priority: 2,
      notes: "Water scooters, pedal boats and life jackets provided",
      location_lat: 25.6650,
      location_lng: 91.8950,
      startHour: 10,
      startMinute: 15,
      durationMinutes: 105,
    },
    {
      name: "Lunch at Pine Cone Barapani",
      description: "Multi-cuisine vegetarian menu on shaded lakeside terrace",
      location_name: "Pine Cone, Barapani",
      category: "food",
      cost: 1000,
      estimated_steps: 550,
      review_score: 4.5,
      priority: 3,
      notes: "Relaxed dining before driving back to central Shillong",
      location_lat: 25.6630,
      location_lng: 91.8930,
      startHour: 12,
      startMinute: 45,
      durationMinutes: 75,
    },
    {
      name: "Police Bazar Souvenir & Tea Shopping",
      description: "Evening shopping at Shillong's central bazaar for wild honey & handlooms",
      location_name: "Police Bazar, Shillong",
      category: "shopping",
      cost: 800,
      estimated_steps: 2400,
      review_score: 4.4,
      priority: 4,
      notes: "Organic Meghalaya orange honey & orthodox tea",
      location_lat: 25.5788,
      location_lng: 91.8833,
      startHour: 15,
      startMinute: 0,
      durationMinutes: 90,
    },
    {
      name: "Sunset Tea at Cathedral Viewpoint",
      description: "High-altitude local tea with iconic high arches view",
      location_name: "Cathedral of Mary Help of Christians",
      category: "attraction",
      cost: 350,
      estimated_steps: 1300,
      review_score: 4.5,
      priority: 5,
      notes: "Iconic blue-roof Gothic cathedral backdrop",
      location_lat: 25.5650,
      location_lng: 91.8890,
      startHour: 17,
      startMinute: 0,
      durationMinutes: 60,
    },
    {
      name: "Farewell Group Dinner at City Hut Dhaba",
      description: "Celebratory group dinner with live music and extensive vegetarian menu",
      location_name: "City Hut Family Dhaba, Shillong",
      category: "food",
      cost: 1600,
      estimated_steps: 800,
      review_score: 4.6,
      priority: 6,
      notes: "Dedicated veg & Jain preparation counters",
      location_lat: 25.5732,
      location_lng: 91.8842,
      startHour: 19,
      startMinute: 30,
      durationMinutes: 120,
    },
  ],
];

// ── Budget Templates ────────────────────────────────────────────────────────
export const BUDGET_TEMPLATES_8_DAYS: ActivityTemplate[][] = BALANCED_TEMPLATES_8_DAYS.map((dayActs) =>
  dayActs.map((act) => ({
    ...act,
    cost: Math.round(act.cost * 0.4),
    name: act.name.replace("Premium ", "Budget ").replace("Resort", "Hostel").replace("Fine", "Local"),
    notes: act.notes + " (Budget shared options)",
  }))
);

// ── Experience Templates ────────────────────────────────────────────────────
export const EXPERIENCE_TEMPLATES_8_DAYS: ActivityTemplate[][] = BALANCED_TEMPLATES_8_DAYS.map((dayActs) =>
  dayActs.map((act) => ({
    ...act,
    cost: Math.round(act.cost * 2.5),
    name: act.name.replace("Guesthouse", "Luxury Pine Chalet").replace("Dhaba", "Heritage Chef Dining"),
    notes: act.notes + " (Private chauffeur & reserved priority seating)",
  }))
);

// ── Date parsing helper ─────────────────────────────────────────────────────
export function parseDateParts(startDateStr?: string): { year: number; month: number; day: number } {
  if (!startDateStr) {
    return { year: 2026, month: 11, day: 15 }; // Default to 15 Dec 2026
  }
  const match = startDateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    return {
      year: parseInt(match[1], 10),
      month: parseInt(match[2], 10) - 1, // 0-indexed month
      day: parseInt(match[3], 10),
    };
  }
  const parsed = new Date(startDateStr);
  if (!isNaN(parsed.getTime())) {
    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth(),
      day: parsed.getDate(),
    };
  }
  return { year: 2026, month: 11, day: 15 };
}

// ── Build Activities from Templates ─────────────────────────────────────────
export function buildActivitiesFromTemplates(
  dayTemplates: ActivityTemplate[][],
  startDateStr: string = "2026-12-15",
  daysCount: number = 8,
  variant: "budget" | "balanced" | "experience" = "balanced"
): PlanActivity[] {
  const { year, month, day } = parseDateParts(startDateStr);
  const totalDays = Math.max(1, Math.min(daysCount, dayTemplates.length));
  const result: PlanActivity[] = [];

  for (let d = 0; d < totalDays; d++) {
    const curDate = new Date(year, month, day + d);
    const yStr = curDate.getFullYear();
    const mStr = String(curDate.getMonth() + 1).padStart(2, "0");
    const dStr = String(curDate.getDate()).padStart(2, "0");
    const datePrefix = `${yStr}-${mStr}-${dStr}`;

    const templates = dayTemplates[d] || dayTemplates[d % dayTemplates.length];
    templates.forEach((tmpl, idx) => {
      const sH = String(tmpl.startHour).padStart(2, "0");
      const sM = String(tmpl.startMinute).padStart(2, "0");
      const endTotalMinutes = tmpl.startHour * 60 + tmpl.startMinute + tmpl.durationMinutes;
      const eH = String(Math.floor(endTotalMinutes / 60) % 24).padStart(2, "0");
      const eM = String(endTotalMinutes % 60).padStart(2, "0");

      result.push({
        id: `act-${variant}-d${d + 1}-${idx + 1}-${datePrefix}`,
        name: tmpl.name,
        description: tmpl.description,
        location_name: tmpl.location_name,
        start_time: `${datePrefix}T${sH}:${sM}:00+05:30`,
        end_time: `${datePrefix}T${eH}:${eM}:00+05:30`,
        category: tmpl.category,
        cost: tmpl.cost,
        estimated_steps: tmpl.estimated_steps,
        review_score: tmpl.review_score,
        priority: tmpl.priority,
        notes: tmpl.notes,
        location_lat: tmpl.location_lat,
        location_lng: tmpl.location_lng,
      });
    });
  }

  return result;
}

// ── Daily Summary Builder ───────────────────────────────────────────────────
export function buildDailySummaries(
  dayTemplates: ActivityTemplate[][],
  startDateStr: string = "2026-12-15",
  daysCount: number = 8
): string[] {
  const { year, month, day } = parseDateParts(startDateStr);
  const totalDays = Math.max(1, Math.min(daysCount, dayTemplates.length));
  const summaries: string[] = [];

  for (let d = 0; d < totalDays; d++) {
    const curDate = new Date(year, month, day + d);
    const dateLabel = curDate.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    const templates = dayTemplates[d] || dayTemplates[d % dayTemplates.length];
    const keyHighlights = templates.slice(0, 4).map((t) => t.name).join(", ");
    summaries.push(`Day ${d + 1} (${dateLabel}): ${keyHighlights}`);
  }

  return summaries;
}

// ── Exported Default Constant Activities (15 Dec to 22 Dec) ─────────────────
export const MEGHALAYA_BALANCED_ACTIVITIES: PlanActivity[] = buildActivitiesFromTemplates(
  BALANCED_TEMPLATES_8_DAYS,
  "2026-12-15",
  8,
  "balanced"
);

export const MEGHALAYA_BUDGET_ACTIVITIES: PlanActivity[] = buildActivitiesFromTemplates(
  BUDGET_TEMPLATES_8_DAYS,
  "2026-12-15",
  8,
  "budget"
);

export const MEGHALAYA_EXPERIENCE_ACTIVITIES: PlanActivity[] = buildActivitiesFromTemplates(
  EXPERIENCE_TEMPLATES_8_DAYS,
  "2026-12-15",
  8,
  "experience"
);

// ── Master Plan Data Generator with Dynamic Dates ───────────────────────────
export function getMeghalayaPlanData(
  startDate: string = "2026-12-15",
  days: number = 8
): RegretPlannerData {
  const actualDays = Math.max(1, Math.min(days || 8, 8));
  const balancedActivities = buildActivitiesFromTemplates(
    BALANCED_TEMPLATES_8_DAYS,
    startDate,
    actualDays,
    "balanced"
  );
  const budgetActivities = buildActivitiesFromTemplates(
    BUDGET_TEMPLATES_8_DAYS,
    startDate,
    actualDays,
    "budget"
  );
  const experienceActivities = buildActivitiesFromTemplates(
    EXPERIENCE_TEMPLATES_8_DAYS,
    startDate,
    actualDays,
    "experience"
  );

  const balancedCost = balancedActivities.reduce((s, a) => s + (a.cost || 0), 0);
  const budgetCost = budgetActivities.reduce((s, a) => s + (a.cost || 0), 0);
  const experienceCost = experienceActivities.reduce((s, a) => s + (a.cost || 0), 0);

  return {
    recommendation: "balanced",
    comparison_note:
      "The balanced plan offers iconic sights and comfortable veg/Jain dining at a moderate cost, delivering high experience quality while keeping regret low, making it the optimal choice for the group.",
    plans: [
      {
        variant: "budget",
        label: "Meghalaya Backpackers – Maximum Savings",
        tagline: "Lowest cost, shared transit, homestays, and self-guided exploration",
        total_cost: budgetCost,
        fatigue_level: 68,
        budget_overrun_risk: 15,
        experience_quality: 65,
        regret_score: 0.35,
        traveler_regrets: [
          { name: "Harsh", regret_score: 0.38 },
          { name: "kalpesh", regret_score: 0.32 },
          { name: "abc", regret_score: 0.35 },
        ],
        dietary_inclusivity_note:
          "Relies on basic roadside veg stalls and casual eateries.",
        daily_summary: buildDailySummaries(BUDGET_TEMPLATES_8_DAYS, startDate, actualDays),
        pros: [
          "Lowest total cost",
          "Authentic village homestays",
          "Free hiking trails",
        ],
        cons: [
          "Shared transit delays",
          "Basic dining options",
          "Higher physical fatigue",
        ],
        activities: budgetActivities,
      },
      {
        variant: "balanced",
        label: "Meghalaya Highlights – Balanced Value",
        tagline: "Best of hills, culture, and cuisine within budget",
        total_cost: balancedCost,
        fatigue_level: 42,
        budget_overrun_risk: 25,
        experience_quality: 88,
        regret_score: 0.20,
        traveler_regrets: [
          { name: "Harsh", regret_score: 0.22 },
          { name: "kalpesh", regret_score: 0.18 },
          { name: "abc", regret_score: 0.20 },
        ],
        dietary_inclusivity_note:
          "Comfortable veg and Jain dining throughout with verified clean kitchens.",
        daily_summary: buildDailySummaries(BALANCED_TEMPLATES_8_DAYS, startDate, actualDays),
        pros: [
          "Mid‑range comfort",
          "All major sights covered",
          "Jain‑safe fine‑dining options",
        ],
        cons: [
          "Higher cost than budget plan",
          "Moderate travel fatigue",
          "Limited luxury spa",
        ],
        activities: balancedActivities,
      },
      {
        variant: "experience",
        label: "Meghalaya Luxury Pine Retreat",
        tagline: "Private chauffeur, boutique heritage resorts & fine dining",
        total_cost: experienceCost,
        fatigue_level: 25,
        budget_overrun_risk: 65,
        experience_quality: 96,
        regret_score: 0.12,
        traveler_regrets: [
          { name: "Harsh", regret_score: 0.10 },
          { name: "kalpesh", regret_score: 0.14 },
          { name: "abc", regret_score: 0.12 },
        ],
        dietary_inclusivity_note:
          "Private chef and bespoke fine dining with dedicated sattvic & Jain preparations.",
        daily_summary: buildDailySummaries(EXPERIENCE_TEMPLATES_8_DAYS, startDate, actualDays),
        pros: [
          "Luxury boutique stay & spa",
          "Private dedicated vehicle",
          "Curated gourmet dining",
        ],
        cons: [
          "Higher budget overrun",
          "Less spontaneous flexibility",
          "Requires advance booking",
        ],
        activities: experienceActivities,
      },
    ],
  };
}

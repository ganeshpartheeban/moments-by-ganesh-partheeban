/**
 * Editorial features · publications that have used Ganesh Partheeban's photographs.
 *
 * Order is curated for visual prominence: highest-recognition outlets first
 * so they land in the most-visible grid cells.
 */

export type PressCategory =
  | "Editorial"
  | "Travel & Lifestyle"
  | "Global & Academic"
  | "Culture"
  | "Specialist";

export type PressFeature = {
  name: string;
  url: string;
  topic: string;
  category: PressCategory;
  /**
   * The outlet's own brand icon, self-hosted under /press-logos (no third-party requests).
   * Only icons the site serves to a normal request; without one, a plain name tile is shown.
   */
  logo?: string;
};

export const PRESS: PressFeature[] = [
  // National & high-authority editorial
  {
    name: "The Hindu",
    url: "https://www.thehindu.com/sci-tech/science/is-bursting-firecrackers-in-rainy-weather-worse/article70186177.ece",
    topic: "Are wet firecrackers worse for the air?",
    category: "Editorial",
    logo: "/press-logos/thehindu-com.png",
  },
  {
    name: "Aaj Tak",
    url: "https://www.aajtak.in/visualstories/news/green-patakhe-diwali-2025-firecracker-guidelines-supreme-court-amlbs-264270-20-10-2025",
    topic: "Diwali 2025 green-firecracker guidelines",
    category: "Editorial",
    logo: "/press-logos/aajtak-in.png",
  },
  {
    name: "NDTV Profit",
    url: "https://www.ndtvprofit.com/nation/cyclone-biparjoy-less-than-200-kilometres-from-gujarat-coast-74000-evacuated",
    topic: "Cyclone Biparjoy coverage",
    category: "Editorial",
    logo: "/press-logos/ndtvprofit-com.png",
  },
  {
    name: "LiveMint",
    url: "https://www.livemint.com/web-stories/5-festivals-celebrated-in-winter-in-india-11701342759879.html",
    topic: "Five festivals celebrated in Indian winters",
    category: "Editorial",
    logo: "/press-logos/livemint-com.png",
  },
  // Travel & lifestyle
  {
    name: "Condé Nast Traveller India",
    url: "https://www.cntraveller.in/web-stories/new-airports-coming-india/",
    topic: "New airports coming to India",
    category: "Travel & Lifestyle",
    logo: "/press-logos/cntraveller-in.png",
  },
  {
    name: "Travel + Leisure Asia",
    url: "https://www.travelandleisureasia.com/in/web-stories/destinations/places-to-visit-in-kerala-in-rainy-season/",
    topic: "Kerala in the rainy season",
    category: "Travel & Lifestyle",
    logo: "/press-logos/travelandleisureasia-com.png",
  },
  // Global & academic
  {
    name: "UN ESCAP",
    url: "https://www.unescap.org/sites/default/d8files/knowledge-products/Asia-Pacific%20Disaster%20Report%202022%20for%20ESCAP%20Subregions%20-%20Pathways%20to%20Adaptation%20and%20Resilience%20in%20South%20and%20South%E2%80%91West%20Asia_1.pdf",
    topic: "Asia-Pacific Disaster Report 2022",
    category: "Global & Academic",
    logo: "/press-logos/unescap-org.png",
  },
  {
    name: "Cornell University",
    url: "https://as.cornell.edu/news/effective-government-saves-lives-cyclones-other-disasters",
    topic: "Government response to cyclone disasters",
    category: "Global & Academic",
    logo: "/press-logos/as-cornell-edu.png",
  },
  {
    name: "Earth.Org",
    url: "https://earth.org/data_visualization/how-hurricanes-activity-links-to-climate-change/",
    topic: "How hurricane activity links to climate change",
    category: "Global & Academic",
    logo: "/press-logos/earth-org.png",
  },
  {
    name: "Intergenerational Foundation",
    url: "https://if.org.uk/2021/11/03/cop26-my-generation-is-growing-up-to-witness-climate-crisis-and-inaction/",
    topic: "COP26 and a generation facing the climate crisis",
    category: "Global & Academic",
    logo: "/press-logos/if-org-uk.png",
  },
  {
    name: "Climate Fact Checks",
    url: "https://climatefactchecks.org/indian-monsoon-2024-breaks-5-year-record-for-very-heavy-and-extremely-heavy-rainfall-events/",
    topic: "Monsoon 2024 breaks a five-year rainfall record",
    category: "Global & Academic",
    logo: "/press-logos/climatefactchecks-org.png",
  },
  {
    name: "Inter Press Service",
    url: "https://www.ipsnews.net/2024/04/indias-farmers-use-better-monsoon-forecasts/",
    topic: "Indian farmers and monsoon forecasts",
    category: "Editorial",
    logo: "/press-logos/ipsnews-net.png",
  },
  // Indian travel & culture
  {
    name: "The South First",
    url: "https://thesouthfirst.com/karnataka/5-best-places-in-karnataka-to-enjoy-monsoons/",
    topic: "Best monsoon escapes in Karnataka",
    category: "Editorial",
    logo: "/press-logos/thesouthfirst-com.png",
  },
  {
    name: "TripXL",
    url: "https://tripxl.com/blog/places-to-visit-near-belur/",
    topic: "Places to visit near Belur",
    category: "Travel & Lifestyle",
    logo: "/press-logos/tripxl-com.svg",
  },
  {
    name: "TripXL",
    url: "https://tripxl.com/blog/offbeat-places-in-karnataka/",
    topic: "Offbeat places in Karnataka · Agumbe",
    category: "Travel & Lifestyle",
    logo: "/press-logos/tripxl-com.svg",
  },
  {
    name: "TripXL",
    url: "https://tripxl.com/blog/hill-stations-in-karnataka/",
    topic: "Hill stations in Karnataka · Agumbe",
    category: "Travel & Lifestyle",
    logo: "/press-logos/tripxl-com.svg",
  },
  {
    name: "TripXL",
    url: "https://tripxl.com/blog/places-to-visit-near-shimoga/",
    topic: "Places to visit near Shimoga · Agumbe",
    category: "Travel & Lifestyle",
    logo: "/press-logos/tripxl-com.svg",
  },
  {
    name: "TripXL",
    url: "https://tripxl.com/blog/places-to-visit-in-may-in-karnataka/",
    topic: "Karnataka in May · Agumbe",
    category: "Travel & Lifestyle",
    logo: "/press-logos/tripxl-com.svg",
  },
  {
    name: "Travel Escape",
    url: "https://www.travelescape.in/rameshwaram-travel-guide/",
    topic: "Rameshwaram travel guide",
    category: "Travel & Lifestyle",
    logo: "/press-logos/travelescape-in.png",
  },
  {
    name: "Indulge Express",
    url: "https://www.indulgexpress.com/food/trends/2025/Jan/13/pongal-the-dish-of-gratitude-prepared-during-sankranti",
    topic: "Pongal · the dish of gratitude",
    category: "Culture",
    logo: "/press-logos/indulgexpress-com.png",
  },
  // Specialist
  {
    name: "Pool Table Portfolio",
    url: "https://pooltableportfolio.com/blogs/magazine/baroque-and-rococo-design-in-england-stuart-to-georgian-eras",
    topic: "Baroque & Rococo design history",
    category: "Specialist",
  },
  {
    name: "Tahiri Herrera",
    url: "https://www.tahirihherrera.com/brainspotting",
    topic: "Brainspotting therapy",
    category: "Specialist",
    logo: "/press-logos/tahirihherrera-com.png",
  },
  {
    name: "Big Blog of Gardening",
    url: "https://www.bigblogofgardening.com/18-ways-to-sabotage-your-own-garden/",
    topic: "Gardening missteps to avoid",
    category: "Specialist",
    logo: "/press-logos/bigblogofgardening-com.png",
  },
  {
    name: "The Parent Within",
    url: "https://www.theparentwithin.com/uncertainty-no-more/",
    topic: "Unsure: no more · on uncertainty",
    category: "Specialist",
    logo: "/press-logos/theparentwithin-com.png",
  },
  {
    name: "Tahmid Chowdhury",
    url: "https://tahmidchowdhury.co.uk/surrendering-to-the-winds-of-the-world/",
    topic: "Surrendering to the winds of the world",
    category: "Specialist",
    logo: "/press-logos/tahmidchowdhury-co-uk.png",
  },
  {
    name: "Eva Georgieva",
    url: "https://eva-georgieva.medium.com/i-built-an-agentic-ai-setup-for-bug-hunting-heres-the-architecture-b651edfad4f3",
    topic: "An agentic AI setup for bug hunting",
    category: "Specialist",
  },
  {
    name: "World Anvil",
    url: "https://www.worldanvil.com/w/creation/a/lion-guard-formation",
    topic: "Lion Guard formation · world-building",
    category: "Specialist",
  },
  // Culture & festival
  {
    name: "Hoovu Fresh",
    url: "https://hoovufresh.com/blogs/blog/4-days-of-pongal",
    topic: "Four days of Pongal",
    category: "Culture",
  },
  {
    name: "PartyVillas",
    url: "https://www.partyvillas.in/blog/web-stories/top-5-farmhouse-activities-for-a-fun-filled-diwali-getaway/",
    topic: "Diwali farmhouse getaways",
    category: "Culture",
    logo: "/press-logos/partyvillas-in.png",
  },
  {
    name: "Julahaa",
    url: "https://www.julahaa.com/blog/index.php/2024/10/24/pongal-2025-history-importance-significance/",
    topic: "Pongal 2025 · history & significance",
    category: "Culture",
    logo: "/press-logos/julahaa-com.png",
  },
  {
    name: "HerStories",
    url: "https://herstories.xyz/cinema-tamil-7/",
    topic: "Tamil cinema",
    category: "Culture",
    logo: "/press-logos/herstories-xyz.png",
  },
  {
    name: "EatMy News",
    url: "https://www.eatmy.news/2023/08/10-unmissable-cultural-festivals-and-events-from-around-world.html",
    topic: "Cultural festivals around the world",
    category: "Culture",
    logo: "/press-logos/eatmy-news.png",
  },
  {
    name: "Sim Carter",
    url: "https://simstack.substack.com/p/and-the-sparklers-glare",
    topic: "And the sparklers' glare · an essay",
    category: "Culture",
    logo: "/press-logos/simstack-substack-com.png",
  },
  {
    name: "Barsana Diaries",
    url: "https://medium.com/@barsanadiaries/understanding-makara-sankranti-6aad7223adb7",
    topic: "Makara Sankranti · one festival, many names",
    category: "Culture",
    logo: "/press-logos/medium-barsanadiaries.png",
  },
  {
    name: "Travel Links",
    url: "https://travellinkslive.com/makar-sankranti/",
    topic: "Makar Sankranti across India",
    category: "Culture",
    logo: "/press-logos/travellinkslive-com.png",
  },
  {
    name: "WhatShelikes",
    url: "https://whatshelikes.in/festivals-in-january-2022-makar-sankranti-pongal-lohri-and-magh-bihu-the-cultural-festivals-of-india/46255/",
    topic: "January festivals · Sankranti, Pongal, Lohri, Bihu",
    category: "Culture",
    logo: "/press-logos/whatshelikes-in.png",
  },
  {
    name: "Irena Smith",
    url: "https://irenasmith.substack.com/p/the-book-that-made-me-an-english",
    topic: "The book that made me an English major",
    category: "Culture",
    logo: "/press-logos/irenasmith-substack-com.png",
  },
  {
    name: "IcyTales",
    url: "https://icytales.com/a-guide-through-7-amazing-traditional-pongal-kolam/",
    topic: "Seven traditional Pongal kolams",
    category: "Culture",
    logo: "/press-logos/icytales-com.png",
  },
  {
    name: "Pranavi Sundar",
    url: "https://medium.com/@pranavisundar/pongal-what-is-it-and-why-is-it-celebrated-7792b0b798f6",
    topic: "Pongal · what it is and why it's celebrated",
    category: "Culture",
  },
];

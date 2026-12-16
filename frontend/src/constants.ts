export const INDIAN_STATES_AND_UTS = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

export const STATE_CITIES: Record<string, string[]> = {
  "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati", "Kurnool", "Nellore"],
  "Arunachal Pradesh": ["Itanagar", "Naharlagun", "Pasighat", "Tawang"],
  Assam: ["Guwahati", "Silchar", "Dibrugarh", "Jorhat", "Tezpur"],
  Bihar: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur", "Darbhanga", "Purnia"],
  Chhattisgarh: ["Raipur", "Bilaspur", "Bhilai", "Durg", "Korba"],
  Goa: ["Panaji", "Margao", "Vasco da Gama", "Mapusa"],
  Gujarat: ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Gandhinagar"],
  Haryana: ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal", "Rohtak"],
  "Himachal Pradesh": ["Shimla", "Dharamshala", "Solan", "Mandi", "Kullu"],
  Jharkhand: ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Hazaribagh"],
  Karnataka: ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Belagavi"],
  Kerala: ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur", "Kollam"],
  "Madhya Pradesh": ["Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain"],
  Maharashtra: ["Mumbai", "Pune", "Nagpur", "Thane", "Nashik", "Aurangabad"],
  Manipur: ["Imphal", "Thoubal", "Bishnupur", "Churachandpur"],
  Meghalaya: ["Shillong", "Tura", "Jowai", "Nongpoh"],
  Mizoram: ["Aizawl", "Lunglei", "Champhai", "Serchhip"],
  Nagaland: ["Kohima", "Dimapur", "Mokokchung", "Tuensang"],
  Odisha: ["Bhubaneswar", "Cuttack", "Rourkela", "Puri", "Sambalpur"],
  Punjab: ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Bathinda"],
  Rajasthan: ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer", "Bikaner"],
  Sikkim: ["Gangtok", "Namchi", "Gyalshing", "Mangan"],
  "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem"],
  Telangana: ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam"],
  Tripura: ["Agartala", "Udaipur", "Dharmanagar", "Kailashahar"],
  "Uttar Pradesh": ["Lucknow", "Kanpur", "Varanasi", "Agra", "Prayagraj", "Noida", "Meerut"],
  Uttarakhand: ["Dehradun", "Haridwar", "Haldwani", "Roorkee", "Nainital"],
  "West Bengal": ["Kolkata", "Howrah", "Siliguri", "Durgapur", "Asansol", "Kharagpur"],
  "Andaman and Nicobar Islands": ["Port Blair", "Diglipur", "Car Nicobar"],
  Chandigarh: ["Chandigarh", "Manimajra", "Sector 17"],
  "Dadra and Nagar Haveli and Daman and Diu": ["Daman", "Diu", "Silvassa"],
  Delhi: ["New Delhi", "Delhi", "Dwarka", "Rohini", "Saket"],
  "Jammu and Kashmir": ["Srinagar", "Jammu", "Anantnag", "Baramulla"],
  Ladakh: ["Leh", "Kargil"],
  Lakshadweep: ["Kavaratti", "Agatti", "Minicoy"],
  Puducherry: ["Puducherry", "Karaikal", "Mahe", "Yanam"],
};

export const STATE_PIN_PREFIXES: Record<string, string[]> = {
  "Andhra Pradesh": ["51", "52", "53"],
  "Arunachal Pradesh": ["79"],
  Assam: ["78"],
  Bihar: ["80", "81", "82", "84", "85"],
  Chhattisgarh: ["49"],
  Goa: ["40"],
  Gujarat: ["36", "37", "38", "39"],
  Haryana: ["12", "13"],
  "Himachal Pradesh": ["17"],
  Jharkhand: ["81", "82", "83"],
  Karnataka: ["56", "57", "58", "59"],
  Kerala: ["67", "68", "69"],
  "Madhya Pradesh": ["45", "46", "47", "48"],
  Maharashtra: ["40", "41", "42", "43", "44"],
  Manipur: ["79"],
  Meghalaya: ["79"],
  Mizoram: ["79"],
  Nagaland: ["79"],
  Odisha: ["75", "76", "77"],
  Punjab: ["14", "15", "16"],
  Rajasthan: ["30", "31", "32", "33", "34"],
  Sikkim: ["73"],
  "Tamil Nadu": ["60", "61", "62", "63", "64"],
  Telangana: ["50"],
  Tripura: ["79"],
  "Uttar Pradesh": ["20", "21", "22", "23", "24", "25", "26", "27", "28"],
  Uttarakhand: ["24", "26"],
  "West Bengal": ["70", "71", "72", "73", "74"],
  "Andaman and Nicobar Islands": ["74"],
  Chandigarh: ["13", "16"],
  "Dadra and Nagar Haveli and Daman and Diu": ["39"],
  Delhi: ["11"],
  "Jammu and Kashmir": ["18", "19"],
  Ladakh: ["19"],
  Lakshadweep: ["68"],
  Puducherry: ["60", "53", "67"],
};

const CITY_ALIASES: Record<string, string> = {
  bangalore: "Karnataka",
  bengaluru: "Karnataka",
  bombay: "Maharashtra",
  calcutta: "West Bengal",
  madras: "Tamil Nadu",
  trivandrum: "Kerala",
  cochin: "Kerala",
  gurgaon: "Haryana",
  allahabad: "Uttar Pradesh",
  benaras: "Uttar Pradesh",
};

export interface LocationMismatchResult {
  mismatch: boolean;
  detectedState: string | null;
  matchedLabel: string | null;
}

export function detectLocationMismatch(
  selectedState: string,
  cityOrPin: string
): LocationMismatchResult {
  const state = selectedState.trim();
  const raw = cityOrPin.trim();
  if (!state || !raw) {
    return { mismatch: false, detectedState: null, matchedLabel: null };
  }

  // 1. Check 6-digit Indian PIN code prefix
  const pinMatch = raw.match(/\b([1-8]\d{5})\b/);
  if (pinMatch) {
    const pin = pinMatch[1];
    const prefix = pin.slice(0, 2);
    const allowedPrefixes = STATE_PIN_PREFIXES[state] ?? [];
    if (!allowedPrefixes.includes(prefix)) {
      const ownerEntry = Object.entries(STATE_PIN_PREFIXES).find(([, prefs]) =>
        prefs.includes(prefix)
      );
      if (ownerEntry) {
        return {
          mismatch: true,
          detectedState: ownerEntry[0],
          matchedLabel: `PIN ${pin}`,
        };
      }
    }
  }

  // 2. Check known cities across states (excluding selected state's own cities)
  const lower = raw.toLowerCase();
  const selectedCities = new Set(
    (STATE_CITIES[state] ?? []).map((c) => c.toLowerCase())
  );

  for (const [alias, aliasState] of Object.entries(CITY_ALIASES)) {
    const re = new RegExp(`\\b${alias}\\b`, "i");
    if (re.test(lower) && aliasState !== state) {
      return {
        mismatch: true,
        detectedState: aliasState,
        matchedLabel: alias.charAt(0).toUpperCase() + alias.slice(1),
      };
    }
  }

  for (const [otherState, cities] of Object.entries(STATE_CITIES)) {
    if (otherState === state) continue;
    for (const city of cities) {
      const cityLower = city.toLowerCase();
      if (selectedCities.has(cityLower)) continue;
      const escaped = cityLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(lower)) {
        return {
          mismatch: true,
          detectedState: otherState,
          matchedLabel: city,
        };
      }
    }
  }

  return { mismatch: false, detectedState: null, matchedLabel: null };
}

export const LANGUAGE_META: Record<
  string,
  { name: string; color: string }
> = {
  hi: { name: "Hindi", color: "#F97316" },
  hi_mixed: { name: "Hindi (Code-Mixed)", color: "#FB923C" },
  en_hinglish: { name: "English / Hinglish", color: "#163C7A" },
  hinglish: { name: "Hinglish", color: "#2563EB" },
  bn: { name: "Bengali", color: "#059669" },
  banglish: { name: "Banglish", color: "#10B981" },
  ta: { name: "Tamil", color: "#DC2626" },
  te: { name: "Telugu", color: "#D97706" },
  mr: { name: "Marathi", color: "#7C3AED" },
  gu: { name: "Gujarati", color: "#0891B2" },
  kn: { name: "Kannada", color: "#DB2777" },
  ml: { name: "Malayalam", color: "#65A30D" },
  pa: { name: "Punjabi", color: "#EA580C" },
  or: { name: "Odia", color: "#0284C7" },
  as: { name: "Assamese", color: "#14B8A6" },
  ur: { name: "Urdu", color: "#4F46E5" },
  mai: { name: "Maithili", color: "#B45309" },
  doi: { name: "Dogri", color: "#BE185D" },
  kok: { name: "Konkani", color: "#0D9488" },
  ne: { name: "Nepali", color: "#4338CA" },
  sa: { name: "Sanskrit", color: "#9333EA" },
  brx: { name: "Bodo", color: "#0369A1" },
  sat: { name: "Santali", color: "#15803D" },
  ks: { name: "Kashmiri", color: "#7E22CE" },
  sd: { name: "Sindhi", color: "#C2410C" },
  mni: { name: "Manipuri", color: "#0F766E" },
  en: { name: "English", color: "#1E40AF" },
};

export const DEPARTMENT_COLORS: Record<string, string> = {
  "Roads & Infrastructure": "#163C7A",
  "Water Supply": "#0284C7",
  Electricity: "#F97316",
  "Sanitation & Garbage": "#059669",
  "Healthcare & Hospitals": "#DC2626",
  "Police & Law and Order": "#1E293B",
  "Municipal Certificates": "#7C3AED",
  "Land Records & Revenue": "#B45309",
  "Ration & Public Distribution System": "#D97706",
  "Pension & Provident Fund": "#0891B2",
  "Banking & Financial Services": "#4F46E5",
  "Education & Schools": "#2563EB",
  "Employment & Labour": "#0D9488",
  "Corruption & Bribery": "#BE123C",
};

export function getLanguageLabel(code: string): string {
  return LANGUAGE_META[code]?.name ?? code.toUpperCase();
}

export function getLanguageColor(code: string): string {
  return LANGUAGE_META[code]?.color ?? "#64748B";
}

export function getDepartmentColor(dept: string): string {
  return DEPARTMENT_COLORS[dept] ?? "#163C7A";
}

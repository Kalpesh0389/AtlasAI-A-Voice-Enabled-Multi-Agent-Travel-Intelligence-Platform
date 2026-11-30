import { useState, useRef, useEffect, useCallback } from "react";
import {
  Loader2,
  Send,
  Mic,
  MicOff,
  Plane,
  Train,
  Bus,
  Ship,
  MapPin,
  Calendar,
  Wallet,
  Users,
  CheckCircle2,
  Utensils,
  Heart,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { nominatimSearch } from "@/services/nominatim";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { getCurrencySymbol } from "@/lib/currency";
import ReactMarkdown from "react-markdown";
import {
  startGroqRecording,
  transcribeWithGroq,
  type RecordingHandle,
} from "@/services/groqVoice";
import { getSavedLanguage } from "@/services/translate";

type Step =
  | "destination"
  | "dates"
  | "budget"
  | "travelers"
  | "food"
  | "transport"
  | "accommodation"
  | "pace"
  | "interests"
  | "confirm";
type Msg = { role: "bot" | "user"; content: string; options?: Option[] };
type Option = { label: string; value: string; icon?: any };

const FOOD_OPTIONS: Option[] = [
  { label: "🥬 Vegetarian", value: "vegetarian" },
  { label: "🌱 Vegan", value: "vegan" },
  { label: "🍖 Non-Veg", value: "non-vegetarian" },
  { label: "🐟 Pescatarian", value: "pescatarian" },
  { label: "🍽️ No Preference", value: "any" },
];

const TRANSPORT_OPTIONS: Option[] = [
  { label: "Flight ✈️", value: "flight", icon: Plane },
  { label: "Train 🚆", value: "train", icon: Train },
  { label: "Bus 🚌", value: "bus", icon: Bus },
  { label: "Ship 🚢", value: "ship", icon: Ship },
];

const TRIP_TYPE_OPTIONS: Option[] = [
  { label: "Solo (1)", value: "1" },
  { label: "Couple (2)", value: "2" },
  { label: "Small Group (3-5)", value: "4" },
  { label: "Family (4)", value: "4" },
];

const ACCOMMODATION_OPTIONS: Option[] = [
  { label: "🏨 Hotel", value: "hotel" },
  { label: "🏠 Hostel", value: "hostel" },
  { label: "🏡 Airbnb", value: "airbnb" },
  { label: "⛺ Camping", value: "camping" },
  { label: "🏰 Resort", value: "resort" },
];

const PACE_OPTIONS: Option[] = [
  { label: "🐢 Relaxed", value: "relaxed" },
  { label: "⚖️ Balanced", value: "balanced" },
  { label: "⚡ Packed", value: "packed" },
];

const INTEREST_OPTIONS: Option[] = [
  { label: "🏛️ Culture", value: "culture" },
  { label: "🍜 Food", value: "food" },
  { label: "🏖️ Beaches", value: "beaches" },
  { label: "🥾 Adventure", value: "adventure" },
  { label: "🛍️ Shopping", value: "shopping" },
  { label: "🌿 Nature", value: "nature" },
  { label: "🎭 Nightlife", value: "nightlife" },
  { label: "📸 Photography", value: "photography" },
];

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysBetween(start: string, end: string): number {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  return Math.round((e.getTime() - s.getTime()) / 86400000);
}

const MONTHS_MAP: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
];

const STOPWORDS_NOT_DESTINATIONS = new Set([
  "the", "a", "an", "i", "we", "my", "our", "me", "to", "for", "with", "and", "in", "on", "at",
  "date", "the date", "dates", "travel", "trip", "day", "days", "budget", "august", "january",
  "february", "march", "april", "may", "june", "july", "september", "october", "november", "december",
  "tomorrow", "yesterday", "today", "persons", "people", "friends", "couple", "solo", "family",
  "two persons", "three persons", "four persons", "five persons",
]);

const WORD_NUMBERS_MAP: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50,
};

/** Cleans raw conversational speech/text to extract ONLY the clean city/destination name (e.g. "Goa", "Kashmir") */
export function cleanDestinationName(raw: string): string {
  if (!raw) return "";
  let clean = raw.trim();

  // Strip leading conversational phrases
  clean = clean.replace(
    /^(?:hey|hi|hello|please|kindly|okay|ok|can\s+you\s+plan|i\s*(?:want|wanna|would\s*like|d\s*like|wish|am\s*planning|plan)\s*to\s*(?:go\s*(?:for|to|on)?|visit|travel\s*(?:to|for|in)?|explore|take\s*a\s*trip\s*(?:to|for)?|plan\s*(?:a\s*trip\s*(?:to|for)?)?)|plan\s*(?:a\s*trip\s*(?:to|for)|my\s*trip\s*(?:to|for))?|trip\s*(?:to|for)|travel\s*(?:to|for|in)?|visit(?:ing)?|vacation\s*(?:in|to|for)|holiday\s*(?:in|to|for)|going\s*(?:to|for|on)|fly\s*(?:to|for)|take\s*me\s*to|let'?s\s*go\s*(?:to|for)?)\s+/i,
    ""
  ).trim();

  // Strip leading filler phrases like "for trip", "a trip", "to", "for", "trip land for", "trip plan for"
  clean = clean.replace(/^(?:for\s+trip\s+|trip\s+to\s+|trip\s*(?:land|plan)\s*(?:for|to)\s+|to\s+|for\s+|in\s+)/i, "").trim();

  // Strip trailing metadata clauses:
  clean = clean
    .replace(/(?:\s+(?:trip|tour|holiday|vacation|getaway)\b.*$)/i, "")
    .replace(/(?:\s+(?:and\s+)?(?:with|for)\s+(?:my\s+)?(?:family|friends|group|party)\s+(?:of\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty)?\s*(?:friends?|people|persons?|travelers?|travellers?|members?|pax)?.*$)/i, "")
    .replace(/(?:\s+(?:and\s+)?(?:with|for)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty)\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|pax|members?|guys|of\s*us)?.*$)/i, "")
    .replace(/(?:\s+(?:with|for)\s+(?:my\s+)?(?:couple|solo|family|friends|colleagues|partner|wife|husband|two\s+persons|three\s+persons|four\s+persons|five\s+persons).*$)/i, "")
    .replace(/(?:\s+(?:and\s+)?(?:my\s+)?(?:with\s+)?budget\s*(?:is|of|=|:)?\s*.*$)/i, "")
    .replace(/(?:\s+(?:and\s+)?(?:for|under)\s+(?:₹|rs\.?|inr|\$)?\s*[\d,k]+\s*(?:rupees?|rs|inr|budget)?.*$)/i, "")
    .replace(/(?:\s+(?:from|on|starting|in|dates?|date)\s+.*$)/i, "")
    .replace(/(?:\s+by\s+(?:flight|train|bus|ship|car|road).*$)/i, "")
    .replace(/[.,!?;:]+$/, "")
    .trim();

  // Remove country suffix or comma if present
  const firstPart = clean.split(",")[0].trim();
  clean = firstPart || clean;

  // Capitalize nicely if clean
  if (clean.length > 0 && !STOPWORDS_NOT_DESTINATIONS.has(clean.toLowerCase())) {
    return clean
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }

  return clean;
}

interface ExtractedTripFields {
  destination?: string;
  country?: string;
  startDate?: string;
  endDate?: string;
  budget?: string;
  travelers?: string;
  transport?: string;
  foodPreference?: string;
  accommodation?: string;
  pace?: string;
  interests?: string[];
}

/** Robust multi-field extractor from natural speech or text input */
function extractAllTripDetails(text: string, existingDestination?: string): ExtractedTripFields {
  const result: ExtractedTripFields = {};
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const today = new Date();
  const curYear = today.getFullYear();

  // ── 1. Travelers / Number of persons ──────────────────────────────────────
  // Pattern digits: "5 friends", "3 persons", "20 persons", "family of 20 persons"
  const paxDigitsMatch =
    lower.match(/\b(?:family|group|party)\s*(?:of\s*)?(\d+)\s*(?:persons?|people|members?|pax)?\b/i) ||
    lower.match(/\b(\d+)\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|passengers?|pax|members?|guys|of\s*us)\b/i) ||
    lower.match(/(?:for|with)\s+(\d+)\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|pax|members?)?\b/i);

  // Pattern words: "two persons", "twenty persons", "family of twenty"
  const wordNums = Object.keys(WORD_NUMBERS_MAP).join("|");
  const paxWordsMatch =
    lower.match(new RegExp(`\\b(?:family|group|party)\\s*(?:of\\s*)?(${wordNums})\\s*(?:persons?|people|members?|pax)?\\b`, "i")) ||
    lower.match(new RegExp(`\\b(${wordNums})\\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|passengers?|pax|members?|guys|of\\s*us)\\b`, "i")) ||
    lower.match(new RegExp(`(?:for|with)\\s+(${wordNums})\\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|pax|members?)?\\b`, "i"));

  if (paxDigitsMatch && paxDigitsMatch[1]) {
    const count = parseInt(paxDigitsMatch[1], 10);
    if (count > 0 && count <= 100) {
      result.travelers = String(count);
    }
  } else if (paxWordsMatch && paxWordsMatch[1]) {
    const wordKey = paxWordsMatch[1].toLowerCase();
    const count = WORD_NUMBERS_MAP[wordKey];
    if (count) {
      result.travelers = String(count);
    }
  } else if (/\bcouple\b|\btwo\s+of\s+us\b|\b2\s+of\s+us\b|\bme\s+and\s+(?:my\s+)?(?:wife|husband|partner|friend|brother|sister)\b/i.test(lower)) {
    result.travelers = "2";
  } else if (/\bsolo\b|\balone\b|\bjust\s+me\b|\bmyself\b|\b1\s*person\b/i.test(lower)) {
    result.travelers = "1";
  } else if (/\bfamily\b/i.test(lower)) {
    result.travelers = "4";
  } else if (/\b(?:friends|group)\b/i.test(lower)) {
    result.travelers = "4";
  }

  // ── 2. Budget extraction ──────────────────────────────────────────────────
  // Matches: 30,000, 30000, 30k, 1.5 lakh, 2 lakhs, ₹30,000, rs 30000, 30,000 rs, budget is 30,000 rs
  const lakhMatch = lower.match(/(?:budget\s*(?:is|of|:|=|around|approx)?\s*)?(?:₹|rs\.?|inr)?\s*([\d.]+)\s*(?:lakhs?|lac|l)\b/i);
  if (lakhMatch) {
    const num = parseFloat(lakhMatch[1]);
    if (!isNaN(num)) result.budget = String(Math.round(num * 100000));
  }

  if (!result.budget) {
    const kMatch = lower.match(/(?:budget\s*(?:is|of|:|=|around|approx)?\s*)?(?:₹|rs\.?|inr|\$)?\s*([\d.]+)\s*k\b/i);
    if (kMatch) {
      const num = parseFloat(kMatch[1]);
      if (!isNaN(num)) result.budget = String(Math.round(num * 1000));
    }
  }

  if (!result.budget) {
    const explicitBudget =
      lower.match(/(?:budget\s*(?:is|of|:|=|around|approx)?\s*)(?:₹|rs\.?|inr|\$|usd|eur|€)?\s*([\d,]+)/i) ||
      lower.match(/(?:₹|rs\.?|inr)\s*([\d,]+)/i) ||
      lower.match(/(?:\$|€)\s*([\d,]+)/i) ||
      lower.match(/([\d,]+)\s*(?:rupees?|inr|rs\.?|dollars?|usd|eur|euros)/i) ||
      lower.match(/(?:under|max|spending|spend)\s*(?:₹|rs\.?|inr|\$)?\s*([\d,]+)/i);

    if (explicitBudget) {
      const cleaned = explicitBudget[1].replace(/,/g, "");
      const num = parseInt(cleaned, 10);
      if (num >= 500) {
        result.budget = String(num);
      }
    }
  }

  // ── 3. Date extraction ───────────────────────────────────────────────────
  const mNames = MONTH_NAMES.join("|");

  // A. ISO Date range: "2026-08-10 to 2026-08-15" or "2026-08-10 - 2026-08-15"
  const isoRange = raw.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|[-–]|until|till)\s*(\d{4}-\d{2}-\d{2})/i);
  if (isoRange) {
    result.startDate = isoRange[1];
    result.endDate = isoRange[2];
  }

  // B. Day-Month to Day-Month range: e.g. "10th to 15th August 2026" or "10-15 August 2026"
  if (!result.startDate) {
    const dayToDaySameMonth = lower.match(
      new RegExp(`(?:(?:from|on)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|[-–]|until|till|and)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mNames})(?:\\s+(\\d{4}))?`, "i")
    );
    if (dayToDaySameMonth) {
      const d1 = parseInt(dayToDaySameMonth[1], 10);
      const d2 = parseInt(dayToDaySameMonth[2], 10);
      const mStr = dayToDaySameMonth[3].toLowerCase();
      const yr = dayToDaySameMonth[4] ? parseInt(dayToDaySameMonth[4], 10) : curYear;
      const mIdx = MONTHS_MAP[mStr];
      if (mIdx !== undefined && d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 31) {
        let sDate = new Date(yr, mIdx, d1);
        if (!dayToDaySameMonth[4] && sDate < today) sDate = new Date(yr + 1, mIdx, d1);
        const eDate = new Date(sDate.getFullYear(), mIdx, d2);
        result.startDate = formatLocalDate(sDate);
        result.endDate = formatLocalDate(eDate);
      }
    }
  }

  // C. Full range: e.g. "10th August 2026 to 15th August 2026" or "10 August to 15 August 2026"
  if (!result.startDate) {
    const fullMonthDayRange = lower.match(
      new RegExp(`(?:from\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mNames})(?:\\s+(\\d{4}))?\\s*(?:to|[-–]|until|till)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mNames})(?:\\s+(\\d{4}))?`, "i")
    );
    if (fullMonthDayRange) {
      const d1 = parseInt(fullMonthDayRange[1], 10);
      const m1Str = fullMonthDayRange[2].toLowerCase();
      const yr1 = fullMonthDayRange[3] ? parseInt(fullMonthDayRange[3], 10) : (fullMonthDayRange[6] ? parseInt(fullMonthDayRange[6], 10) : curYear);
      const d2 = parseInt(fullMonthDayRange[4], 10);
      const m2Str = fullMonthDayRange[5].toLowerCase();
      const yr2 = fullMonthDayRange[6] ? parseInt(fullMonthDayRange[6], 10) : yr1;
      const m1Idx = MONTHS_MAP[m1Str];
      const m2Idx = MONTHS_MAP[m2Str];
      if (m1Idx !== undefined && m2Idx !== undefined) {
        let sDate = new Date(yr1, m1Idx, d1);
        if (!fullMonthDayRange[3] && !fullMonthDayRange[6] && sDate < today) sDate = new Date(yr1 + 1, m1Idx, d1);
        const eDate = new Date(yr2, m2Idx, d2);
        result.startDate = formatLocalDate(sDate);
        result.endDate = formatLocalDate(eDate);
      }
    }
  }

  // D. Month first range: "August 10 to August 15 2026" or "August 10 to 15"
  if (!result.startDate) {
    const monthFirstRange = lower.match(
      new RegExp(`(?:from\\s+)?(${mNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|[-–]|until|till)\\s*(?:(${mNames})\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?`, "i")
    );
    if (monthFirstRange) {
      const m1Str = monthFirstRange[1].toLowerCase();
      const d1 = parseInt(monthFirstRange[2], 10);
      const m2Str = (monthFirstRange[3] || monthFirstRange[1]).toLowerCase();
      const d2 = parseInt(monthFirstRange[4], 10);
      const yr = monthFirstRange[5] ? parseInt(monthFirstRange[5], 10) : curYear;
      const m1Idx = MONTHS_MAP[m1Str];
      const m2Idx = MONTHS_MAP[m2Str];
      if (m1Idx !== undefined && m2Idx !== undefined) {
        let sDate = new Date(yr, m1Idx, d1);
        if (!monthFirstRange[5] && sDate < today) sDate = new Date(yr + 1, m1Idx, d1);
        const eDate = new Date(sDate.getFullYear(), m2Idx, d2);
        result.startDate = formatLocalDate(sDate);
        result.endDate = formatLocalDate(eDate);
      }
    }
  }

  // E. Duration with start: "5 days from 10th August 2026" or "5 days from tomorrow"
  if (!result.startDate) {
    const durationFromMatch = lower.match(/(\d+)\s*days?\s*(?:from|starting|after)\s*(.+)/i);
    if (durationFromMatch) {
      const numDays = parseInt(durationFromMatch[1], 10);
      const rest = durationFromMatch[2].trim();
      let sDate = new Date(today);

      if (/tomorrow/i.test(rest)) {
        sDate.setDate(sDate.getDate() + 1);
      } else {
        const singleM = rest.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mNames})(?:\\s+(\\d{4}))?`, "i"));
        if (singleM) {
          const d = parseInt(singleM[1], 10);
          const m = MONTHS_MAP[singleM[2].toLowerCase()];
          const yr = singleM[3] ? parseInt(singleM[3], 10) : curYear;
          if (m !== undefined) {
            sDate = new Date(yr, m, d);
            if (!singleM[3] && sDate < today) sDate = new Date(yr + 1, m, d);
          }
        }
      }
      const eDate = new Date(sDate);
      eDate.setDate(eDate.getDate() + numDays);
      result.startDate = formatLocalDate(sDate);
      result.endDate = formatLocalDate(eDate);
    }
  }

  // F. Single Date with phrase: "The date to travel is 10th August 2026", "10th August 2026", "August 10 2026", "10 Aug 2026"
  if (!result.startDate) {
    // 10th August 2026
    const singleDMY = lower.match(
      new RegExp(`(?:date\\s*(?:to\\s*travel\\s*)?(?:is)?\\s*)?(?:from\\s+|on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mNames})(?:\\s+(\\d{4}))?`, "i")
    );
    if (singleDMY) {
      const d = parseInt(singleDMY[1], 10);
      const mStr = singleDMY[2].toLowerCase();
      const mIdx = MONTHS_MAP[mStr];
      const yr = singleDMY[3] ? parseInt(singleDMY[3], 10) : curYear;
      if (mIdx !== undefined && d >= 1 && d <= 31) {
        let sDate = new Date(yr, mIdx, d);
        if (!singleDMY[3] && sDate < today) sDate = new Date(yr + 1, mIdx, d);
        const eDate = new Date(sDate);
        eDate.setDate(eDate.getDate() + 5);
        result.startDate = formatLocalDate(sDate);
        result.endDate = formatLocalDate(eDate);
      }
    }
  }

  if (!result.startDate) {
    // August 10, 2026
    const singleMDY = lower.match(
      new RegExp(`(?:date\\s*(?:to\\s*travel\\s*)?(?:is)?\\s*)?(?:from\\s+|on\\s+)?(${mNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,]+(\\d{4}))?`, "i")
    );
    if (singleMDY) {
      const mStr = singleMDY[1].toLowerCase();
      const d = parseInt(singleMDY[2], 10);
      const mIdx = MONTHS_MAP[mStr];
      const yr = singleMDY[3] ? parseInt(singleMDY[3], 10) : curYear;
      if (mIdx !== undefined && d >= 1 && d <= 31) {
        let sDate = new Date(yr, mIdx, d);
        if (!singleMDY[3] && sDate < today) sDate = new Date(yr + 1, mIdx, d);
        const eDate = new Date(sDate);
        eDate.setDate(eDate.getDate() + 5);
        result.startDate = formatLocalDate(sDate);
        result.endDate = formatLocalDate(eDate);
      }
    }
  }

  // G. Single ISO Date
  if (!result.startDate) {
    const singleIso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (singleIso) {
      result.startDate = singleIso[1];
      const e = parseLocalDate(singleIso[1]);
      e.setDate(e.getDate() + 5);
      result.endDate = formatLocalDate(e);
    }
  }

  // ── 4. Transport preference ───────────────────────────────────────────────
  if (/\b(?:flight|plane|flying|fly|air\s*travel|airline)\b/i.test(lower)) {
    result.transport = "flight";
  } else if (/\b(?:train|rail|railway|irctc)\b/i.test(lower)) {
    result.transport = "train";
  } else if (/\b(?:bus|volvo|coach)\b/i.test(lower)) {
    result.transport = "bus";
  } else if (/\b(?:ship|cruise|boat|ferry)\b/i.test(lower)) {
    result.transport = "ship";
  }

  // ── 5. Food preference ────────────────────────────────────────────────────
  if (/(?:both|mixed|all\s*veg\s*non[-\s]?veg|veg\s*(?:and|&|\/|\+)\s*non[-\s]?veg|veg.*non[-\s]?veg|non[-\s]?veg.*veg)/i.test(lower)) {
    result.foodPreference = "both";
  } else if (/\b(?:pure\s*veg|vegetarian|pure-veg|veg)\b/i.test(lower) && !/non[-\s]?veg/i.test(lower)) {
    result.foodPreference = "vegetarian";
  } else if (/\bvegan\b/i.test(lower)) {
    result.foodPreference = "vegan";
  } else if (/\b(?:non[-\s]?veg|non-vegetarian|nonvegetarian|meat|chicken)\b/i.test(lower)) {
    result.foodPreference = "non-vegetarian";
  } else if (/\b(?:pescatarian|seafood|fish)\b/i.test(lower)) {
    result.foodPreference = "pescatarian";
  } else if (/\b(?:no\s*preference|any\s*food|anything)\b/i.test(lower)) {
    result.foodPreference = "both";
  }

  // ── 6. Accommodation preference ───────────────────────────────────────────
  if (/\b(?:resort|resorts)\b/i.test(lower)) {
    result.accommodation = "resort";
  } else if (/\b(?:hostel|hostels|dorm)\b/i.test(lower)) {
    result.accommodation = "hostel";
  } else if (/\b(?:airbnb|homestay|villa|apartment)\b/i.test(lower)) {
    result.accommodation = "airbnb";
  } else if (/\b(?:camping|camp|tent)\b/i.test(lower)) {
    result.accommodation = "camping";
  } else if (/\b(?:hotel|hotels)\b/i.test(lower)) {
    result.accommodation = "hotel";
  }

  // ── 7. Pace preference ────────────────────────────────────────────────────
  if (/\b(?:relaxed|chill|slow|leisure|easy)\b/i.test(lower)) {
    result.pace = "relaxed";
  } else if (/\b(?:packed|fast|action\s*packed|intense|busy)\b/i.test(lower)) {
    result.pace = "packed";
  } else if (/\b(?:balanced|moderate|medium|normal)\b/i.test(lower)) {
    result.pace = "balanced";
  }

  // ── 8. Interests ──────────────────────────────────────────────────────────
  const detectedInterests: string[] = [];
  if (/\b(?:culture|cultural|heritage|history|historic|temple|monument|museum)\b/i.test(lower)) detectedInterests.push("culture");
  if (/\b(?:food|foodie|cuisine|street\s*food|dining|restaurants)\b/i.test(lower)) detectedInterests.push("food");
  if (/\b(?:beach|beaches|coastal|sea|ocean)\b/i.test(lower)) detectedInterests.push("beaches");
  if (/\b(?:adventure|hiking|trekking|sports|scuba|rafting)\b/i.test(lower)) detectedInterests.push("adventure");
  if (/\b(?:shopping|markets|bazaars?|souvenirs?)\b/i.test(lower)) detectedInterests.push("shopping");
  if (/\b(?:nature|wildlife|mountains?|hills?|parks?|waterfalls?|forests?)\b/i.test(lower)) detectedInterests.push("nature");
  if (/\b(?:nightlife|clubs?|clubbing|parties|partying|pubs?|bars?)\b/i.test(lower)) detectedInterests.push("nightlife");
  if (/\b(?:photography|photos?|scenic|views?)\b/i.test(lower)) detectedInterests.push("photography");
  if (detectedInterests.length > 0) result.interests = detectedInterests;

  // ── 9. Destination extraction ─────────────────────────────────────────────
  // If destination is ALREADY known and not explicitly changed, preserve it!
  if (existingDestination && !/^(?:change\s*destination\s*to|actually\s*(?:go\s*to|visit))\s+/i.test(raw)) {
    result.destination = existingDestination;
    return result;
  }

  // If this message is predominantly a date message, budget message, or traveler count message, DO NOT extract destination!
  const isDateOnlyMessage = /^(?:the\s*)?date\s*(?:is|to\s*travel\s*is)?\s*/i.test(lower) || /^\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(lower) || /^\d{4}-\d{2}-\d{2}/.test(lower);
  const isBudgetOnlyMessage = /^(?:my\s*)?budget\s*(?:is|=|:)?\s*[\d,k]+/i.test(lower) || /^[\d,]+(?:\s*k|\s*inr|\s*rs|\s*usd)?$/i.test(lower);
  const isPaxOnlyMessage = /^\d+\s*(?:friends?|people|persons?|travelers?|pax|members?)$/i.test(lower) || /^(?:solo|couple|family)$/i.test(lower);

  if (isDateOnlyMessage || isBudgetOnlyMessage || isPaxOnlyMessage) {
    return result;
  }

  // Clean speech lead-ins:
  // "I want to go for Kashmir trip with 5 friends and my budget is 50,000"
  // "Plan a trip to Kashmir"
  // "Going to Kashmir"
  let destCandidate = raw
    .replace(/^(?:i\s*(?:want|would\s*like|wanna|d\s*like)\s*to\s*(?:go\s*(?:for|to|on)|visit|travel\s*(?:to|for)|explore|trip\s*(?:land|plan)\s*(?:for|to)|plan\s*(?:a\s*trip\s*(?:to|for))?)|plan\s*(?:a\s*trip\s*(?:to|for)|my\s*trip\s*(?:to|for))?|trip\s*(?:to|for)|travel\s*(?:to|for)|visit(?:ing)?|vacation\s*(?:in|to|for)|holiday\s*(?:in|to|for)|going\s*(?:to|for|on)|fly\s*(?:to|for)|take\s*me\s*to|let'?s\s*go\s*(?:to|for))\s+/i, "")
    .trim();

  // Strip trailing metadata clauses:
  destCandidate = destCandidate
    .replace(/(?:\s+(?:trip|tour|holiday|vacation|getaway)\b.*$)/i, "")
    .replace(/(?:\s+(?:with|for)\s+\d+\s*(?:friends?|people|persons?|travelers?|travellers?|adults?|pax|members?|guys|of\s*us).*$)/i, "")
    .replace(/(?:\s+(?:with|for)\s+(?:couple|solo|family|friends).*$)/i, "")
    .replace(/(?:\s+(?:and\s+)?(?:my\s+)?(?:with\s+)?budget\s*(?:is|of|=|:)?\s*.*$)/i, "")
    .replace(/(?:\s+(?:from|on|starting|in|dates?|date)\s+.*$)/i, "")
    .replace(/(?:\s+by\s+(?:flight|train|bus|ship|car).*$)/i, "")
    .replace(/[.!?]+$/, "")
    .trim();

  const destLower = destCandidate.toLowerCase().trim();
  if (destCandidate.length > 1 && destCandidate.length < 60 && !STOPWORDS_NOT_DESTINATIONS.has(destLower)) {
    const parts = destCandidate.split(",").map((s) => s.trim());
    result.destination = parts[0] || destCandidate;
    if (parts[1]) result.country = parts[1];
  }

  return result;
}

interface Props {
  onClose: () => void;
  tripType: string;
}

export default function TripCreationChat({ onClose, tripType }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>("destination");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const recordingRef = useRef<RecordingHandle | null>(null);
  const isListeningRef = useRef(false);
  const handleInputRef = useRef<(text: string) => void>(() => {});
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  const [tripData, setTripData] = useState({
    destination: "",
    country: "",
    start_date: "",
    end_date: "",
    budget: "",
    travelers: "1",
    transport: "",
    name: "",
    food_preference: "",
    accommodation: "",
    pace: "",
    interests: [] as string[],
  });

  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  // ── Cleanup recording on unmount ──────────────────────────────────────
  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      recordingRef.current?.abort();
      recordingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const typeLabel =
      tripType === "solo"
        ? "Solo"
        : tripType === "group"
          ? "Group"
          : "Meet Travelers";
    const exampleText =
      tripType === "group"
        ? `"Goa trip with 5 friends, budget 50,000 from 10th to 15th August"`
        : tripType === "random"
          ? `"Manali trip matching travelers, budget 30,000 next week"`
          : `"Kashmir solo trip, budget 30,000 from 10th to 15th August"`;

    setMessages([
      {
        role: "bot",
        content: `Hey! Let's plan your **${typeLabel} trip**! 🗺️🎙️\n\n**Speak or type your trip details.** You can enter everything in one sentence (e.g. *${exampleText}*) or step by step!\n\n**Where would you like to go?**`,
        options: [],
      },
    ]);
    setStep("destination");
    setTripData({
      destination: "",
      country: "",
      start_date: "",
      end_date: "",
      budget: "",
      travelers: tripType === "group" ? "4" : "1",
      transport: "",
      name: "",
      food_preference: "",
      accommodation: "",
      pace: "",
      interests: [],
    });
  }, [tripType]);

  const addBotMessage = (content: string, options?: Option[]) => {
    setMessages((prev) => [...prev, { role: "bot", content, options }]);
  };

  const addUserMessage = (content: string) => {
    setMessages((prev) => [...prev, { role: "user", content }]);
  };

  const handleInput = (text: string) => {
    if (!text.trim()) return;
    addUserMessage(text);
    setInput("");
    processStep(text.trim());
  };

  useEffect(() => {
    handleInputRef.current = handleInput;
  });

  const handleOptionClick = (option: Option) => {
    if (step === "interests") {
      setSelectedInterests((prev) => {
        const updated = prev.includes(option.value)
          ? prev.filter((v) => v !== option.value)
          : [...prev, option.value];
        return updated;
      });
      return;
    }
    addUserMessage(option.label);
    processStep(option.value);
  };

  const showTripSummary = (data: typeof tripData) => {
    const days = daysBetween(data.start_date, data.end_date);
    const symbol = getCurrencySymbol(data.country);
    const startF = parseLocalDate(data.start_date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    const endF = parseLocalDate(data.end_date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const transportLabel =
      TRANSPORT_OPTIONS.find((t) => t.value === data.transport)?.label ||
      data.transport || "Flight ✈️";
    const foodLabel =
      FOOD_OPTIONS.find((f) => f.value === data.food_preference)?.label ||
      data.food_preference || "Vegetarian 🥬";
    const accomLabel =
      ACCOMMODATION_OPTIONS.find((a) => a.value === data.accommodation)?.label ||
      data.accommodation || "Hotel 🏨";
    const paceLabel =
      PACE_OPTIONS.find((p) => p.value === data.pace)?.label ||
      data.pace || "Balanced ⚖️";
    const interestLabels =
      data.interests.length > 0
        ? data.interests
            .map((v) => INTEREST_OPTIONS.find((o) => o.value === v)?.label || v)
            .join(", ")
        : "Sightseeing, Food, Culture";

    addBotMessage(
      `Here's your complete trip summary:\n\n` +
        `📍 **${data.destination}${data.country ? `, ${data.country}` : ""}**\n` +
        `📅 **${startF} → ${endF}** (${days} day${days !== 1 ? "s" : ""})\n` +
        `💰 **${symbol}${Number(data.budget).toLocaleString()}** budget\n` +
        `👥 **${data.travelers} traveler${Number(data.travelers) > 1 ? "s" : ""}**\n` +
        `🍽️ **${foodLabel}**\n` +
        `🚀 **${transportLabel}**\n` +
        `🏨 **${accomLabel}**\n` +
        `⚡ **${paceLabel}** pace\n` +
        `🎯 **${interestLabels}**\n\n` +
        `Ready to create this trip?`,
      [
        { label: "✅ Create Trip", value: "confirm" },
        { label: "❌ Cancel", value: "cancel" },
      ],
    );
    setStep("confirm");
  };

  const confirmInterests = () => {
    if (selectedInterests.length === 0) {
      addBotMessage("Please select at least one interest!");
      return;
    }
    const labels = selectedInterests
      .map((v) => INTEREST_OPTIONS.find((o) => o.value === v)?.label || v)
      .join(", ");
    addUserMessage(labels);
    const updated = { ...tripData, interests: selectedInterests };
    setTripData(updated);
    showTripSummary(updated);
  };

  const processStep = async (value: string) => {
    // Run comprehensive extractor on the speech/text input
    const extracted = extractAllTripDetails(value, tripData.destination);

    // Merge whatever was extracted into current data
    let dest = extracted.destination || cleanDestinationName(tripData.destination || (step === "destination" && !extracted.startDate && !extracted.budget && !extracted.travelers ? value : ""));
    let country = extracted.country || tripData.country;
    let startDate = extracted.startDate || tripData.start_date;
    let endDate = extracted.endDate || tripData.end_date;
    let budget = extracted.budget || tripData.budget || (step === "budget" && !extracted.travelers ? value.replace(/[^\d]/g, "") : "");
    let travelers = extracted.travelers || tripData.travelers || (step === "travelers" ? (value === "solo" ? "1" : value === "couple" ? "2" : (value.match(/\d+/) ? value.match(/\d+/)![0] : "1")) : "1");
    let foodPref = extracted.foodPreference || (step === "food" ? value : tripData.food_preference);
    let transport = extracted.transport || (step === "transport" ? value : tripData.transport);
    let accom = extracted.accommodation || (step === "accommodation" ? value : tripData.accommodation);
    let pace = extracted.pace || (step === "pace" ? value : tripData.pace);
    let interests = extracted.interests && extracted.interests.length > 0 ? extracted.interests : tripData.interests;

    // Direct confirm / cancel commands
    if (step === "confirm" || value === "confirm" || value === "cancel") {
      if (value === "cancel" || value.toLowerCase().includes("cancel") || value.toLowerCase().includes("no")) {
        onClose();
        return;
      }
      if (value === "confirm" || value.toLowerCase().includes("create") || value.toLowerCase().includes("yes")) {
        setCreating(true);
        try {
          const finalDest = cleanDestinationName(tripData.destination || dest) || "Trip";
          const numTravelers = parseInt(tripData.travelers || travelers || "1", 10) || 1;
          const isGroup = numTravelers > 1 || tripType === "group";
          const name = `${finalDest} Trip`;
          
          const newStart = tripData.start_date || startDate;
          const newEnd = tripData.end_date || endDate;
          
          if (newStart && newEnd && user) {
            const { data: existingTrips } = await supabase
              .from("trips")
              .select("start_date, end_date")
              .eq("organizer_id", user.id);
            
            const ns = new Date(newStart).getTime();
            const ne = new Date(newEnd).getTime();
            
            const hasOverlap = existingTrips?.some((t: any) => {
              if (!t.start_date || !t.end_date) return false;
              const es = new Date(t.start_date).getTime();
              const ee = new Date(t.end_date).getTime();
              return ns <= ee && es <= ne;
            });
            
            if (hasOverlap) {
              setCreating(false);
              addBotMessage(`⚠️ You have already created a trip for these dates! Please enter another date.`);
              setStep("dates");
              return;
            }
          }
          
          const { error } = await supabase.from("trips").insert({
            name,
            destination: finalDest,
            country: (tripData.country || country) || null,
            start_date: tripData.start_date || startDate,
            end_date: tripData.end_date || endDate,
            budget_total: Number(tripData.budget || budget) || 0,
            organizer_id: user!.id,
          });
          if (error) throw error;

          const effectiveFood = tripData.food_preference || foodPref || "both";
          const foodPriority = effectiveFood === "vegetarian" ? "pure_veg" : effectiveFood === "non-vegetarian" ? "non_veg_seafood" : "balanced_dining";

          const { data: existingProfile } = await supabase
            .from("profiles")
            .select("preferences")
            .eq("id", user!.id)
            .single();
          const existingPrefs = (existingProfile?.preferences as Record<string, any>) || {};

          await supabase
            .from("profiles")
            .update({
              preferences: {
                ...existingPrefs,
                dietary_preference: effectiveFood,
                food_preference: effectiveFood,
                accommodation: tripData.accommodation || accom,
                pace: tripData.pace || pace,
                interests: tripData.interests.length > 0 ? tripData.interests : interests,
              },
            })
            .eq("id", user!.id);

          const { data: newTrips } = await supabase
            .from("trips")
            .select("id")
            .eq("organizer_id", user!.id)
            .order("created_at", { ascending: false })
            .limit(1);

          if (newTrips?.[0]?.id) {
            await supabase.from("itineraries").insert({
              trip_id: newTrips[0].id,
              created_by: user!.id,
              version: 1,
              cost_breakdown: {
                travelers: numTravelers,
                member_count: numTravelers,
                priorities: {
                  foodPriority,
                  travelStyle: "private_cab",
                  tripPace: "balanced_pace",
                },
                member_diets: {
                  [user!.id]: effectiveFood,
                },
              },
            });
            try {
              localStorage.setItem(`atlas_trip_priorities_${newTrips[0].id}`, JSON.stringify({
                foodPriority,
                travelStyle: "private_cab",
                tripPace: "balanced_pace",
              }));
              localStorage.setItem(`atlas_trip_members_count_${newTrips[0].id}`, String(numTravelers));
              localStorage.setItem(`atlas_trip_travelers_${newTrips[0].id}`, String(numTravelers));
            } catch {
              /* ignore */
            }
          }

          addBotMessage("🎉 **Trip created successfully!** Redirecting to your itinerary...");
          queryClient.invalidateQueries({ queryKey: ["trips"] });
          toast({
            title: "Trip created! 🎉",
            description: `${finalDest} trip is ready with ${effectiveFood === "both" ? "Mixed Veg & Non-Veg" : effectiveFood} dining.`,
          });

          setTimeout(() => {
            if (newTrips?.[0]) navigate(`/itinerary/${newTrips[0].id}`);
            onClose();
          }, 1500);
        } catch (error: any) {
          addBotMessage(`❌ Error: ${error.message}. Please try again.`);
          toast({
            title: "Error",
            description: error.message,
            variant: "destructive",
          });
        } finally {
          setCreating(false);
        }
        return;
      }
    }

    // Auto-detect country via Nominatim geocoding if destination is new
    if (dest && (!country || dest !== tripData.destination)) {
      setAiLoading(true);
      try {
        const geoResults = await nominatimSearch(dest, 1);
        if (geoResults && geoResults.length > 0) {
          const geo = geoResults[0] as any;
          country =
            geo.address?.country ||
            geo.display_name?.split(",").pop()?.trim() ||
            country;
        }
      } catch {
        /* geocoding optional */
      } finally {
        setAiLoading(false);
      }
    }

    // Update the state
    const nextData = {
      ...tripData,
      destination: dest,
      country,
      start_date: startDate,
      end_date: endDate,
      budget,
      travelers,
      transport,
      food_preference: foodPref,
      accommodation: accom,
      pace,
      interests,
    };
    setTripData(nextData);

    // ── Check which step we need next ───────────────────────────────────────
    const symbol = getCurrencySymbol(country);

    if (!nextData.destination) {
      addBotMessage("🗺️ **Where do you want to go?** Please specify your destination city and country.");
      setStep("destination");
      return;
    }

    if (!nextData.start_date || !nextData.end_date) {
      let ackMsg = `Great choice! **${nextData.destination}${nextData.country ? `, ${nextData.country}` : ""}** 🎉\n\n`;
      if (nextData.budget && nextData.budget !== "0") {
        ackMsg += `💰 Budget noted: **${symbol}${Number(nextData.budget).toLocaleString()}** · `;
      }
      if (nextData.travelers && nextData.travelers !== "1") {
        ackMsg += `👥 Travelers: **${nextData.travelers} persons**\n\n`;
      } else if (nextData.budget && nextData.budget !== "0") {
        ackMsg += "\n\n";
      }
      ackMsg += `📅 **When do you want to travel?** Enter dates (e.g., *"10th August 2026"* or *"10 Aug to 15 Aug 2026"* or *"5 days from tomorrow"*).`;
      addBotMessage(ackMsg);
      setStep("dates");
      return;
    }

    if (!nextData.budget || nextData.budget === "0") {
      const days = daysBetween(nextData.start_date, nextData.end_date);
      const startF = parseLocalDate(nextData.start_date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const endF = parseLocalDate(nextData.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

      let ackMsg = `📅 Dates set: **${startF} → ${endF}** (${days} day${days > 1 ? "s" : ""}) for **${nextData.destination}**! ✨\n\n`;
      if (nextData.travelers && nextData.travelers !== "1") {
        ackMsg += `👥 Travelers: **${nextData.travelers} persons**\n\n`;
      }
      ackMsg += `💰 **What's your total budget?** Enter an amount (e.g., *"50000"*, *"50k"*, or *"2000 USD"*).`;
      addBotMessage(ackMsg);
      setStep("budget");
      return;
    }

    if (!nextData.travelers || (nextData.travelers === "1" && step === "travelers" && !extracted.travelers)) {
      const days = daysBetween(nextData.start_date, nextData.end_date);
      const perDay = Math.round(Number(nextData.budget) / (days > 0 ? days : 1));
      addBotMessage(
        `💰 Budget: **${symbol}${Number(nextData.budget).toLocaleString()}** (~${symbol}${perDay.toLocaleString()}/day)\n\n👥 **How many persons / travelers are there?** (e.g. *"5 persons"*, *"solo"*, *"couple"*, *"family of 4"*):`,
        TRIP_TYPE_OPTIONS,
      );
      setStep("travelers");
      return;
    }

    // ── WHEN BUDGET AND TOTAL PERSONS ARE ENTERED: SHOW FOOD TYPE! ───────────
    if (!nextData.food_preference) {
      const days = daysBetween(nextData.start_date, nextData.end_date);
      const startF = parseLocalDate(nextData.start_date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const endF = parseLocalDate(nextData.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      const perDay = Math.round(Number(nextData.budget) / (days > 0 ? days : 1));

      addBotMessage(
        `🌟 **Trip Details Captured!**\n\n` +
          `📍 **${nextData.destination}${nextData.country ? `, ${nextData.country}` : ""}**\n` +
          `📅 **${startF} → ${endF}** (${days} day${days > 1 ? "s" : ""})\n` +
          `💰 **${symbol}${Number(nextData.budget).toLocaleString()}** budget (~${symbol}${perDay.toLocaleString()}/day)\n` +
          `👥 **${nextData.travelers} traveler${Number(nextData.travelers) > 1 ? "s" : ""}**\n\n` +
          `🍽️ **What are your food preferences for your group?** Select an option below or type/speak your choice:`,
        FOOD_OPTIONS,
      );
      setStep("food");
      return;
    }

    if (!nextData.transport) {
      const foodLabel = FOOD_OPTIONS.find((f) => f.value === nextData.food_preference)?.label || nextData.food_preference;
      addBotMessage(
        `🍽️ **${foodLabel}** food preference noted!\n\n` +
          `🚀 **How do you want to get to ${nextData.destination}?**`,
        TRANSPORT_OPTIONS,
      );
      setStep("transport");
      return;
    }

    if (!nextData.accommodation) {
      const transLabel = TRANSPORT_OPTIONS.find((t) => t.value === nextData.transport)?.label || nextData.transport;
      addBotMessage(
        `🚀 **${transLabel}** selected.\n\n` +
          `🏨 **What type of accommodation do you prefer?**`,
        ACCOMMODATION_OPTIONS,
      );
      setStep("accommodation");
      return;
    }

    if (!nextData.pace) {
      const accomLabel = ACCOMMODATION_OPTIONS.find((a) => a.value === nextData.accommodation)?.label || nextData.accommodation;
      addBotMessage(
        `🏨 **${accomLabel}** noted.\n\n` +
          `⚡ **What's your preferred travel pace?**`,
        PACE_OPTIONS,
      );
      setStep("pace");
      return;
    }

    if (!nextData.interests || nextData.interests.length === 0) {
      const paceLabel = PACE_OPTIONS.find((p) => p.value === nextData.pace)?.label || nextData.pace;
      addBotMessage(
        `⚡ **${paceLabel}** pace.\n\n` +
          `🎯 **What interests you most?** Select all that apply, then press **Done** (or speak them):`,
        INTEREST_OPTIONS,
      );
      setStep("interests");
      return;
    }

    // All fields filled! Show summary
    showTripSummary(nextData);
  };

  // ── Voice input ──────────────────────────────────────────────────────────
  const stopVoice = useCallback(async () => {
    if (!isListeningRef.current) return;
    isListeningRef.current = false;
    setIsListening(false);

    const handle = recordingRef.current;
    recordingRef.current = null;

    if (!handle) {
      setInput("");
      return;
    }

    setIsTranscribing(true);
    setInput("🎙️ Transcribing…");

    try {
      const audioBlob = await handle.stop();
      const userLang = getSavedLanguage();
      const transcript = await transcribeWithGroq(audioBlob, userLang);
      if (transcript) {
        setInput(transcript);
        handleInputRef.current(transcript);
      } else {
        setInput("");
        toast({
          title: "No speech detected",
          description: "Please try again.",
        });
      }
    } catch (err: any) {
      setInput("");
      const msg = err?.message ?? "";
      if (msg === "EMPTY_AUDIO") {
        toast({
          title: "No speech detected",
          description: "Please try again.",
        });
      } else if (msg === "RATE_LIMIT") {
        toast({
          title: "Rate limited",
          description: "Please wait a moment.",
          variant: "destructive",
        });
      } else if (msg === "INVALID_API_KEY") {
        toast({
          title: "API key error",
          description: "Groq API key is invalid.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Transcription failed",
          description: "Could not understand audio. Please type instead.",
          variant: "destructive",
        });
      }
    } finally {
      setIsTranscribing(false);
    }
  }, [toast]);

  const startVoice = useCallback(async () => {
    if (!navigator.mediaDevices) {
      toast({
        title: "Voice not supported",
        description: "Audio recording isn't available in this browser.",
        variant: "destructive",
      });
      return;
    }

    // Toggle off if already listening
    if (isListeningRef.current) {
      await stopVoice();
      return;
    }

    try {
      const handle = await startGroqRecording();
      recordingRef.current = handle;
      isListeningRef.current = true;
      setIsListening(true);
      setInput("🎙️ Listening…");
    } catch (err: any) {
      isListeningRef.current = false;
      setIsListening(false);
      recordingRef.current = null;
      const msg = (err?.message ?? "").toLowerCase();
      if (
        msg.includes("not-allowed") ||
        msg.includes("permission") ||
        msg.includes("denied")
      ) {
        toast({
          title: "Mic blocked",
          description:
            "Please allow microphone access in your browser settings.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Microphone error",
          description: "Could not start microphone. Please try again.",
          variant: "destructive",
        });
      }
    }
  }, [stopVoice, toast]);

  const stepIcons: Record<Step, any> = {
    destination: MapPin,
    dates: Calendar,
    budget: Wallet,
    travelers: Users,
    transport: Plane,
    food: Utensils,
    accommodation: Heart,
    pace: Zap,
    interests: CheckCircle2,
    confirm: CheckCircle2,
  };

  const steps: Step[] = [
    "destination",
    "dates",
    "budget",
    "travelers",
    "transport",
    "food",
    "accommodation",
    "pace",
    "interests",
    "confirm",
  ];
  const currentIdx = steps.indexOf(step);

  return (
    <div className="bg-card rounded-2xl shadow-card overflow-hidden animate-fade-in border border-border">
      {/* Progress bar */}
      <div className="px-5 pt-4 pb-2">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold text-card-foreground text-sm">
            Plan Your Trip
          </h3>
          <button
            onClick={onClose}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancel
          </button>
        </div>
        <div className="flex items-center gap-0.5">
          {steps.map((s, i) => {
            const Icon = stepIcons[s];
            // ── Determine mic button label / state ───────────────────────────────────
            const micBusy = isTranscribing;

            return (
              <div key={s} className="flex items-center gap-0.5 flex-1">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                    i <= currentIdx
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Icon className="w-2.5 h-2.5" />
                </div>
                {i < steps.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 rounded transition-colors ${i < currentIdx ? "bg-primary" : "bg-muted"}`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Chat messages */}
      <div
        ref={scrollRef}
        className="h-[320px] overflow-y-auto px-4 py-3 space-y-3"
      >
        {messages.map((m, i) => (
          <div key={i}>
            <div
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] px-3 py-2 rounded-xl text-sm ${
                  m.role === "user"
                    ? "bg-primary text-primary-foreground rounded-br-sm"
                    : "bg-secondary text-secondary-foreground rounded-bl-sm"
                }`}
              >
                {m.role === "bot" ? (
                  <div className="prose prose-sm max-w-none [&_p]:m-0 [&_ul]:my-1 [&_li]:my-0 text-secondary-foreground">
                    <ReactMarkdown>{m.content}</ReactMarkdown>
                  </div>
                ) : (
                  m.content
                )}
              </div>
            </div>
            {/* Options */}
            {m.role === "bot" &&
              m.options &&
              m.options.length > 0 &&
              i === messages.length - 1 && (
                <div className="flex flex-wrap gap-2 mt-2 ml-1">
                  {m.options.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => handleOptionClick(opt)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                        step === "interests" &&
                        selectedInterests.includes(opt.value)
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {step === "interests" && (
                    <button
                      onClick={confirmInterests}
                      className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold"
                    >
                      Done ✓
                    </button>
                  )}
                </div>
              )}
          </div>
        ))}
        {(aiLoading || creating) && (
          <div className="flex justify-start">
            <div className="bg-secondary px-3 py-2 rounded-xl rounded-bl-sm flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              <span className="text-[11px] text-muted-foreground">
                {creating ? "Creating trip..." : "Getting suggestions..."}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3 border-t border-border">
        <div className="flex items-center gap-2">
          <button
            onClick={isListening ? stopVoice : startVoice}
            disabled={isTranscribing}
            title={
              isTranscribing
                ? "Transcribing…"
                : isListening
                  ? "Stop recording & send"
                  : "Start voice input (Groq Whisper)"
            }
            className={`p-2 rounded-lg transition-colors ${
              isTranscribing
                ? "opacity-40 cursor-not-allowed text-muted-foreground"
                : isListening
                  ? "bg-destructive text-destructive-foreground animate-pulse"
                  : "hover:bg-secondary text-muted-foreground"
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isListening ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>
          {(isListening || isTranscribing) && (
            <div className="flex items-center gap-1 px-2">
              <span
                className={`w-2 h-2 rounded-full animate-pulse ${isTranscribing ? "bg-warning" : "bg-destructive"}`}
              />
              <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                {isTranscribing ? "Transcribing…" : "Recording…"}
              </span>
            </div>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => {
              if (!isListening && !isTranscribing) setInput(e.target.value);
            }}
            readOnly={isListening || isTranscribing}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isListening && !isTranscribing) {
                handleInput(input);
              }
            }}
            placeholder={
              isTranscribing
                ? "Transcribing with Groq Whisper…"
                : isListening
                  ? "Recording… tap mic to stop"
                  : step === "interests"
                    ? "Or type your interests..."
                    : "Type your answer..."
            }
            className="flex-1 px-3 py-2 rounded-xl bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <button
            onClick={() => {
              if (!isListening && !isTranscribing) handleInput(input);
            }}
            disabled={!input.trim() || isListening || isTranscribing}
            className="p-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

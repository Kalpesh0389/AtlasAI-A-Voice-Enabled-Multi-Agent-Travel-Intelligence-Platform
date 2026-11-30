export interface TimeGreetingInfo {
  greeting: string;
  emoji: string;
  subtitle: string;
  period: "morning" | "afternoon" | "evening" | "night";
}

/**
 * Returns dynamic greeting & subtitle based on time of day:
 * - Morning (5 AM – 12 PM): Good Morning 🌅 / "Ready to plan your next journey?"
 * - Afternoon (12 PM – 5 PM): Good Afternoon ☀️ / "Where will your next adventure take you?"
 * - Evening (5 PM – 9 PM): Good Evening 🌆 / "Discover top destinations for your next getaway."
 * - Night (9 PM – 5 AM): Good Night 🌙 / "Late-night wanderlust? Let’s draft an itinerary."
 */
export function getTimeGreeting(date: Date = new Date()): TimeGreetingInfo {
  const hour = date.getHours();

  if (hour >= 5 && hour < 12) {
    return {
      greeting: "Good Morning",
      emoji: "🌅",
      subtitle: "Ready to plan your next journey?",
      period: "morning",
    };
  }

  if (hour >= 12 && hour < 17) {
    return {
      greeting: "Good Afternoon",
      emoji: "☀️",
      subtitle: "Where will your next adventure take you?",
      period: "afternoon",
    };
  }

  if (hour >= 17 && hour < 21) {
    return {
      greeting: "Good Evening",
      emoji: "🌆",
      subtitle: "Discover top destinations for your next getaway.",
      period: "evening",
    };
  }

  return {
    greeting: "Good Night",
    emoji: "🌙",
    subtitle: "Late-night wanderlust? Let’s draft an itinerary.",
    period: "night",
  };
}

/**
 * Capitalizes names properly (e.g. "kalpesh" -> "Kalpesh", "kalpesh r" -> "Kalpesh R")
 */
export function formatUserName(rawName?: unknown): string {
  if (!rawName || typeof rawName !== "string" || !rawName.trim()) return "Traveler";
  return rawName
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (word === word.toUpperCase() || word === word.toLowerCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

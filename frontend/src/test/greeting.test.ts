import { describe, it, expect } from "vitest";
import { getTimeGreeting, formatUserName } from "@/lib/greeting";

describe("getTimeGreeting", () => {
  const createDateAtHour = (hour: number, minute: number = 0) => {
    const d = new Date(2026, 0, 1, hour, minute, 0);
    return d;
  };

  it("returns Morning greeting and subtitle between 5 AM and 12 PM", () => {
    const at5AM = getTimeGreeting(createDateAtHour(5, 0));
    expect(at5AM.greeting).toBe("Good Morning");
    expect(at5AM.emoji).toBe("🌅");
    expect(at5AM.subtitle).toBe("Ready to plan your next journey?");
    expect(at5AM.period).toBe("morning");

    const at1159AM = getTimeGreeting(createDateAtHour(11, 59));
    expect(at1159AM.greeting).toBe("Good Morning");
    expect(at1159AM.emoji).toBe("🌅");
    expect(at1159AM.subtitle).toBe("Ready to plan your next journey?");
    expect(at1159AM.period).toBe("morning");
  });

  it("returns Afternoon greeting and subtitle between 12 PM and 5 PM", () => {
    const at12PM = getTimeGreeting(createDateAtHour(12, 0));
    expect(at12PM.greeting).toBe("Good Afternoon");
    expect(at12PM.emoji).toBe("☀️");
    expect(at12PM.subtitle).toBe("Where will your next adventure take you?");
    expect(at12PM.period).toBe("afternoon");

    const at459PM = getTimeGreeting(createDateAtHour(16, 59));
    expect(at459PM.greeting).toBe("Good Afternoon");
    expect(at459PM.emoji).toBe("☀️");
    expect(at459PM.subtitle).toBe("Where will your next adventure take you?");
    expect(at459PM.period).toBe("afternoon");
  });

  it("returns Evening greeting and subtitle between 5 PM and 9 PM", () => {
    const at5PM = getTimeGreeting(createDateAtHour(17, 0));
    expect(at5PM.greeting).toBe("Good Evening");
    expect(at5PM.emoji).toBe("🌆");
    expect(at5PM.subtitle).toBe("Discover top destinations for your next getaway.");
    expect(at5PM.period).toBe("evening");

    const at859PM = getTimeGreeting(createDateAtHour(20, 59));
    expect(at859PM.greeting).toBe("Good Evening");
    expect(at859PM.emoji).toBe("🌆");
    expect(at859PM.subtitle).toBe("Discover top destinations for your next getaway.");
    expect(at859PM.period).toBe("evening");
  });

  it("returns Night greeting and subtitle between 9 PM and 5 AM", () => {
    const at9PM = getTimeGreeting(createDateAtHour(21, 0));
    expect(at9PM.greeting).toBe("Good Night");
    expect(at9PM.emoji).toBe("🌙");
    expect(at9PM.subtitle).toBe("Late-night wanderlust? Let’s draft an itinerary.");
    expect(at9PM.period).toBe("night");

    const at11PM = getTimeGreeting(createDateAtHour(23, 30));
    expect(at11PM.greeting).toBe("Good Night");
    expect(at11PM.emoji).toBe("🌙");
    expect(at11PM.subtitle).toBe("Late-night wanderlust? Let’s draft an itinerary.");
    expect(at11PM.period).toBe("night");

    const at2AM = getTimeGreeting(createDateAtHour(2, 0));
    expect(at2AM.greeting).toBe("Good Night");
    expect(at2AM.emoji).toBe("🌙");
    expect(at2AM.subtitle).toBe("Late-night wanderlust? Let’s draft an itinerary.");
    expect(at2AM.period).toBe("night");

    const at459AM = getTimeGreeting(createDateAtHour(4, 59));
    expect(at459AM.greeting).toBe("Good Night");
    expect(at459AM.emoji).toBe("🌙");
    expect(at459AM.subtitle).toBe("Late-night wanderlust? Let’s draft an itinerary.");
    expect(at459AM.period).toBe("night");
  });
});

describe("formatUserName", () => {
  it("formats and capitalizes names properly", () => {
    expect(formatUserName("kalpesh")).toBe("Kalpesh");
    expect(formatUserName("kalpesh r")).toBe("Kalpesh R");
    expect(formatUserName("john doe")).toBe("John Doe");
    expect(formatUserName("ALICE")).toBe("Alice");
    expect(formatUserName("")).toBe("Traveler");
    expect(formatUserName(null)).toBe("Traveler");
    expect(formatUserName(undefined)).toBe("Traveler");
  });
});

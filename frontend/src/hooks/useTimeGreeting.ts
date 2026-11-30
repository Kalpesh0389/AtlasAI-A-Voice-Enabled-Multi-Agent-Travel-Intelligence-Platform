import { useState, useEffect } from "react";
import { getTimeGreeting, TimeGreetingInfo } from "@/lib/greeting";

/**
 * Hook to provide real-time time-aware greeting and contextual subtitle.
 * Automatically updates on interval (default 60s) so changes across hour boundaries reflect live.
 */
export function useTimeGreeting(updateIntervalMs: number = 60000): TimeGreetingInfo {
  const [greetingInfo, setGreetingInfo] = useState<TimeGreetingInfo>(() => getTimeGreeting());

  useEffect(() => {
    setGreetingInfo(getTimeGreeting());

    const interval = setInterval(() => {
      setGreetingInfo(getTimeGreeting());
    }, updateIntervalMs);

    return () => clearInterval(interval);
  }, [updateIntervalMs]);

  return greetingInfo;
}

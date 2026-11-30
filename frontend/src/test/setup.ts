import "@testing-library/jest-dom";
import { vi } from "vitest";

if (!import.meta.env.VITE_SUPABASE_URL) {
  vi.stubEnv("VITE_SUPABASE_URL", "https://placeholder.supabase.co");
}
if (
  !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY &&
  !import.meta.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY
) {
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

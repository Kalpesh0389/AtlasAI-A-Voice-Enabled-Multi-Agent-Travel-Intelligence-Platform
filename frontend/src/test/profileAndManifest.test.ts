import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mockGetSession = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUpsertSelectMaybeSingle = vi.fn();
const mockUpsert = vi.fn();
const mockSingle = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => mockMaybeSingle(),
          single: () => mockSingle(),
        }),
      }),
      upsert: (payload: unknown, options?: unknown) => {
        mockUpsert(payload, options);
        return {
          error: null,
          select: () => ({
            maybeSingle: () => mockUpsertSelectMaybeSingle(),
          }),
        };
      },
    }),
  },
}));

import { ensureOwnProfile } from "@/lib/profile";
import { getMemory, updateMemory, clearMemory } from "@/services/travelMemory";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("PWA PNG icon integrity", () => {
  const publicDir = path.resolve(__dirname, "../../public");
  const expectedSizes = [72, 96, 128, 144, 152, 192, 384, 512];

  it("ensures all manifest PNG icons are valid PNG binaries with exact dimensions", () => {
    for (const size of expectedSizes) {
      const iconPath = path.join(publicDir, "icons", `icon-${size}x${size}.png`);
      const buf = fs.readFileSync(iconPath);
      expect(Array.from(buf.subarray(0, 8))).toEqual(PNG_MAGIC);
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect(width).toBe(size);
      expect(height).toBe(size);
    }
  });

  it("ensures favicon.png is a valid PNG binary", () => {
    const favPath = path.join(publicDir, "favicon.png");
    const buf = fs.readFileSync(favPath);
    expect(Array.from(buf.subarray(0, 8))).toEqual(PNG_MAGIC);
  });
});

describe("Profile auto-provisioning & TravelMemory 406 prevention", () => {
  const mockUser = {
    id: "user-missing-profile-1",
    email: "kalpesh@example.com",
    user_metadata: { name: "Kalpesh" },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { user: mockUser } },
    });
  });

  it("never calls .single() and provisions a missing profile row instead of throwing 406", async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockUpsertSelectMaybeSingle.mockResolvedValueOnce({
      data: {
        id: mockUser.id,
        name: "Kalpesh",
        phone_number: null,
        avatar_url: null,
        preferences: {},
        travel_personality: {},
        travel_history: [],
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      error: null,
    });

    const memory = await getMemory();

    expect(mockSingle).not.toHaveBeenCalled();
    expect(mockUpsert).toHaveBeenCalledWith(
      { id: mockUser.id, name: "Kalpesh" },
      { onConflict: "id", ignoreDuplicates: true },
    );
    expect(memory).toEqual({
      name: "Kalpesh",
      preferences: {},
      travel_personality: {},
      travel_history: [],
    });
  });

  it("returns existing profile memory without extra upserts", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: mockUser.id,
        name: "Kalpesh",
        preferences: { preferred_pace: "moderate" },
        travel_personality: { type: "Explorer" },
        travel_history: [{ destination: "Goa", country: "India", trips_count: 1, total_spent: 15000, favorite_activity: "Beach" }],
      },
      error: null,
    });

    const memory = await getMemory();

    expect(mockUpsert).not.toHaveBeenCalled();
    expect(memory.preferences).toEqual({ preferred_pace: "moderate" });
    expect(memory.travel_personality).toEqual({ type: "Explorer" });
    expect(memory.travel_history).toHaveLength(1);
  });

  it("deduplicates concurrent ensureOwnProfile calls for the same user", async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: mockUser.id, name: "Kalpesh", preferences: {}, travel_personality: {}, travel_history: [] },
      error: null,
    });

    const [a, b] = await Promise.all([
      ensureOwnProfile(mockUser),
      ensureOwnProfile(mockUser),
    ]);

    expect(a?.id).toBe(mockUser.id);
    expect(b?.id).toBe(mockUser.id);
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
  });

  it("updateMemory and clearMemory upsert safely even when profile was initially missing", async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsertSelectMaybeSingle.mockResolvedValue({
      data: {
        id: mockUser.id,
        name: "Kalpesh",
        preferences: {},
        travel_personality: {},
        travel_history: [],
      },
      error: null,
    });

    const res = await updateMemory({ preferences: { preferred_pace: "slow" } });
    expect(res).toEqual({ success: true, updated: ["preferences"] });

    const cleared = await clearMemory();
    expect(cleared).toEqual({ success: true, message: "Travel memory cleared." });
    expect(mockSingle).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTrips } from "@/hooks/useTrips";

const subscribedTopics = new Set<string>();
const channelMock = vi.fn((topic: string) => {
  const ch = {
    topic,
    on: vi.fn((type: string) => {
      if (type === "postgres_changes" && subscribedTopics.has(topic)) {
        throw new Error(
          `cannot add \`postgres_changes\` callbacks for realtime:${topic} after \`subscribe()\`.`
        );
      }
      return ch;
    }),
    subscribe: vi.fn(() => {
      subscribedTopics.add(topic);
      return ch;
    }),
  };
  return ch;
});

const removeChannelMock = vi.fn((ch: { topic: string }) => {
  subscribedTopics.delete(ch.topic);
  return Promise.resolve("ok");
});

vi.mock("@/integrations/supabase/client", () => {
  const emptyChain = {
    select: () => emptyChain,
    eq: () => emptyChain,
    order: () => emptyChain,
    then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
      Promise.resolve({ data: [], error: null }).then(resolve),
  };
  return {
    supabase: {
      channel: (topic: string) => channelMock(topic),
      removeChannel: (ch: { topic: string }) => removeChannelMock(ch),
      from: () => emptyChain,
    },
  };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "user-realtime-1" },
    session: null,
    loading: false,
  }),
}));

vi.mock("@/services/offlineTrip", () => ({
  getOfflineTripData: vi.fn().mockResolvedValue(null),
  getAllOfflineTrips: vi.fn().mockResolvedValue([]),
}));

function ConsumerA() {
  useTrips();
  return null;
}

function ConsumerB() {
  useTrips();
  return null;
}

describe("useTrips realtime channel reuse safety", () => {
  beforeEach(() => {
    subscribedTopics.clear();
    channelMock.mockClear();
    removeChannelMock.mockClear();
  });

  it("does not throw when multiple mounted components subscribe via useTrips() simultaneously", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ConsumerA />
        <ConsumerB />
      </QueryClientProvider>
    );

    expect(channelMock).toHaveBeenCalledTimes(1);
    unmount();
    expect(removeChannelMock).toHaveBeenCalledTimes(1);
  });

  it("uses a fresh channel topic on remount before previous removeChannel settles", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const first = render(
      <QueryClientProvider client={qc}>
        <ConsumerA />
      </QueryClientProvider>
    );
    first.unmount();

    const second = render(
      <QueryClientProvider client={qc}>
        <ConsumerB />
      </QueryClientProvider>
    );
    expect(channelMock).toHaveBeenCalledTimes(2);
    const firstTopic = channelMock.mock.calls[0][0];
    const secondTopic = channelMock.mock.calls[1][0];
    expect(firstTopic).not.toBe(secondTopic);
    second.unmount();
  });
});

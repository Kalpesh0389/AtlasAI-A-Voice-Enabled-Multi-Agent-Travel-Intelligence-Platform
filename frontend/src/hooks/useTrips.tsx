import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { getOfflineTripData, getAllOfflineTrips } from "@/services/offlineTrip";

// Shared query options for offline persistence
// staleTime: data stays "fresh" for 10 min → no re-fetch on tab focus
// gcTime:    cache is kept for 24 h → survives page refresh in memory
const OFFLINE_QUERY_OPTIONS = {
  staleTime: 1000 * 60 * 10, // 10 minutes
  gcTime: 1000 * 60 * 60 * 24, // 24 hours
  retry: (failureCount: number, error: unknown) => {
    // Don't retry when offline — just use stale cache
    if (!navigator.onLine) return false;
    return failureCount < 2;
  },
} as const;

let tripsSyncChannelSeq = 0;

interface ActiveTripsSubscription {
  channel: ReturnType<typeof supabase.channel>;
  refCount: number;
}

const activeTripsSubscriptions = new Map<string, ActiveTripsSubscription>();

export function useTrips() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Ref-counted realtime subscription per user so multiple mounted useTrips() consumers
  // never attach postgres_changes callbacks to an already-subscribed channel instance.
  useEffect(() => {
    if (!user) return;

    const userId = user.id;
    let entry = activeTripsSubscriptions.get(userId);
    if (!entry) {
      const topic = `trips-realtime-sync-${userId}-${++tripsSyncChannelSeq}`;
      const channel = supabase
        .channel(topic)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "trips" },
          () => {
            queryClient.invalidateQueries({ queryKey: ["trips"] });
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "trip_memberships" },
          () => {
            queryClient.invalidateQueries({ queryKey: ["trips"] });
          },
        )
        .subscribe();

      entry = { channel, refCount: 0 };
      activeTripsSubscriptions.set(userId, entry);
    }

    entry.refCount += 1;

    return () => {
      const current = activeTripsSubscriptions.get(userId);
      if (!current) return;
      current.refCount -= 1;
      if (current.refCount <= 0) {
        activeTripsSubscriptions.delete(userId);
        supabase.removeChannel(current.channel);
      }
    };
  }, [user, queryClient]);

  return useQuery({
    queryKey: ["trips", user?.id],
    queryFn: async () => {
      if (!user) return [];

      // 1. Fetch all currently existing/active trips in DB
      const { data: allActiveTrips } = await supabase
        .from("trips")
        .select("*");

      const activeTripsMap = new Map<string, any>(
        (allActiveTrips || []).map((t) => [t.id, t]),
      );

      // 2. Fetch trips created/organized by user
      const { data: organizedTrips } = await supabase
        .from("trips")
        .select("*")
        .eq("organizer_id", user.id);

      // 3. Fetch trips where user is a member
      const { data: memberRows } = await supabase
        .from("trip_memberships")
        .select("trip_id, trips(*)")
        .eq("user_id", user.id);

      // 4. Fetch trips where user has join requests
      const { data: requestRows } = await supabase
        .from("trip_join_requests")
        .select("trip_id, trips(*)")
        .eq("user_id", user.id);

      const allTripsMap = new Map<string, any>();

      // Only include trips that actually exist in activeTripsMap (guarantees deleted trips are removed)
      (organizedTrips || []).forEach((t) => {
        if (activeTripsMap.has(t.id)) allTripsMap.set(t.id, t);
      });

      (memberRows || []).forEach((m) => {
        const tripObj = (m.trips as any) || activeTripsMap.get(m.trip_id);
        if (tripObj && activeTripsMap.has(tripObj.id)) {
          allTripsMap.set(tripObj.id, tripObj);
        }
      });

      (requestRows || []).forEach((r) => {
        const tripObj = (r.trips as any) || activeTripsMap.get(r.trip_id);
        if (tripObj && activeTripsMap.has(tripObj.id)) {
          allTripsMap.set(tripObj.id, tripObj);
        }
      });

      // 5. Clean up & sync locally cached joined trips (purge deleted trips)
      try {
        const cacheKey = `atlas_joined_trips_${user.id}`;
        const localJoined = JSON.parse(localStorage.getItem(cacheKey) || "[]");
        const validLocalJoined = localJoined.filter((t: any) =>
          t && t.id && activeTripsMap.has(t.id),
        );
        localStorage.setItem(cacheKey, JSON.stringify(validLocalJoined));

        validLocalJoined.forEach((t: any) => {
          if (!allTripsMap.has(t.id)) {
            allTripsMap.set(t.id, t);
          }
        });
      } catch (e) {
        /* ignore */
      }

      const combined = Array.from(allTripsMap.values()).sort(
        (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime(),
      );
      return combined;
    },
    enabled: !!user,
    ...OFFLINE_QUERY_OPTIONS,
  });
}

export function useCreateTrip() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (trip: {
      name: string;
      destination: string;
      country?: string;
      start_date: string;
      end_date: string;
      budget_total?: number;
      image_url?: string;
    }) => {
      const { data, error } = await supabase
        .from("trips")
        .insert({ ...trip, organizer_id: user!.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    },
  });
}

export function useTrip(tripId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["trip", tripId],
    queryFn: async () => {
      if (!tripId) return null;

      // 1. Direct fetch from Supabase trips table
      try {
        const { data, error } = await supabase
          .from("trips")
          .select("*")
          .eq("id", tripId)
          .maybeSingle();

        if (data) return data;
      } catch (e) {
        console.warn("Direct trip fetch error:", e);
      }

      // 2. Fallback to membership if direct select is restricted
      if (user?.id) {
        try {
          const { data: memberRow } = await supabase
            .from("trip_memberships")
            .select("trips(*)")
            .eq("trip_id", tripId)
            .eq("user_id", user.id)
            .maybeSingle();

          if (memberRow?.trips) {
            return memberRow.trips as any;
          }
        } catch {
          /* ignore */
        }

        // 3. Fallback to locally cached joined trips
        try {
          const cacheKey = `atlas_joined_trips_${user.id}`;
          const localJoined = JSON.parse(localStorage.getItem(cacheKey) || "[]");
          const found = localJoined.find((t: any) => t && t.id === tripId);
          if (found) return found;
        } catch {
          /* ignore */
        }
      }

      // 4. Fallback to IndexedDB offline trip cache
      try {
        const offlineData = await getOfflineTripData(tripId);
        if (offlineData?.trip) return offlineData.trip as any;
      } catch {
        /* ignore */
      }

      return null;
    },
    enabled: !!tripId,
    ...OFFLINE_QUERY_OPTIONS,
  });
}

export function useItineraries(tripId: string | undefined) {
  return useQuery({
    queryKey: ["itineraries", tripId],
    queryFn: async () => {
      if (!tripId) return [];
      try {
        const { data, error } = await supabase
          .from("itineraries")
          .select("*")
          .eq("trip_id", tripId)
          .order("version", { ascending: false });
        if (data && data.length > 0) return data;
      } catch (e) {
        console.warn("Supabase itineraries fetch error:", e);
      }

      // Offline fallback from IndexedDB
      try {
        const offline = await getOfflineTripData(tripId);
        if (offline?.itineraries && offline.itineraries.length > 0) {
          return offline.itineraries as any[];
        }
      } catch {
        /* ignore */
      }

      return [];
    },
    enabled: !!tripId,
    ...OFFLINE_QUERY_OPTIONS,
  });
}

export function useActivities(itineraryId: string | undefined) {
  return useQuery({
    queryKey: ["activities", itineraryId],
    queryFn: async () => {
      if (!itineraryId) return [];
      try {
        const { data, error } = await supabase
          .from("activities")
          .select("*")
          .eq("itinerary_id", itineraryId)
          .order("start_time", { ascending: true });
        if (data && data.length > 0) return data;
      } catch (e) {
        console.warn("Supabase activities fetch error:", e);
      }

      // Offline fallback from IndexedDB
      try {
        const allOffline = await getAllOfflineTrips();
        for (const offlineTrip of allOffline) {
          const acts = (offlineTrip.activities || []).filter(
            (a: any) => a?.itinerary_id === itineraryId,
          );
          if (acts.length > 0) return acts as any[];
        }
      } catch {
        /* ignore */
      }

      return [];
    },
    enabled: !!itineraryId,
    ...OFFLINE_QUERY_OPTIONS,
  });
}

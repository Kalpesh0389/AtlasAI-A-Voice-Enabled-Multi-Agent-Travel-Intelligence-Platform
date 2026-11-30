import { useState, useEffect, useRef } from "react";
import {
  Users, ThumbsUp, ThumbsDown, Check, X, Edit2, Save, Send,
  MessageSquare, Loader2, CheckCircle2, XCircle, Clock, UserCircle,
  Utensils, Sparkles, Heart, ChevronDown, ChevronUp
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { getTripGroupPreferences, type GroupPreferenceSummary } from "@/services/aiPlanner";

interface Activity {
  id: string;
  name: string;
  description: string | null;
  location_name: string | null;
  start_time: string;
  end_time: string;
  category: string | null;
  cost: number | null;
  status: string;
  itinerary_id: string;
  notes: string | null;
}

interface Vote {
  id: string;
  activity_id: string;
  user_id: string;
  vote: string;
}

interface Message {
  id: string;
  content: string;
  sender_id: string;
  created_at: string;
  message_type: string | null;
}

interface Props {
  tripId: string;
  activities: Activity[];
  onActivityUpdated: () => void;
}

const QUICK_DIETS = [
  { id: "vegetarian", label: "🥦 Veg" },
  { id: "non-vegetarian", label: "🍗 Non-Veg" },
  { id: "both", label: "🍽️ Both/Flex" },
  { id: "vegan", label: "🥑 Vegan" },
  { id: "jain", label: "🥕 Jain" },
  { id: "eggetarian", label: "🍳 Eggetarian" },
];

export default function CollaborativePlanner({ tripId, activities, onActivityUpdated }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [votes, setVotes] = useState<Vote[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<Activity>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [groupSummary, setGroupSummary] = useState<GroupPreferenceSummary | null>(null);
  const [showDietPanel, setShowDietPanel] = useState(true);
  const [updatingDiet, setUpdatingDiet] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Load group preferences
  const fetchGroup = () => {
    if (!tripId) return;
    getTripGroupPreferences(tripId).then((res) => {
      if (res) setGroupSummary(res);
    });
  };

  useEffect(() => {
    fetchGroup();
  }, [tripId, members]);

  // Load votes
  useEffect(() => {
    if (activities.length === 0) return;
    const actIds = activities.map(a => a.id);
    supabase
      .from("activity_votes")
      .select("*")
      .in("activity_id", actIds)
      .then(({ data }) => { if (data) setVotes(data); });

    // Realtime votes
    const channel = supabase
      .channel(`collab-votes-${tripId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "activity_votes" },
        () => {
          supabase.from("activity_votes").select("*").in("activity_id", actIds)
            .then(({ data }) => { if (data) setVotes(data); });
        })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [activities, tripId]);

  // Load members
  useEffect(() => {
    supabase
      .from("trip_memberships")
      .select("user_id, role")
      .eq("trip_id", tripId)
      .then(({ data }) => { if (data) setMembers(data); });
  }, [tripId]);

  // Load chat
  useEffect(() => {
    if (!showChat) return;
    supabase
      .from("messages")
      .select("*")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: true })
      .then(({ data }) => { if (data) setMessages(data); });

    const channel = supabase
      .channel(`collab-chat-${tripId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `trip_id=eq.${tripId}` },
        (payload) => setMessages(prev => [...prev, payload.new as Message]))
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [tripId, showChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleUpdateMyDiet = async (dietId: string) => {
    if (!user) return;
    setUpdatingDiet(true);
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("preferences")
        .eq("id", user.id)
        .single();

      const existingPrefs = (profile?.preferences as Record<string, unknown>) ?? {};
      await supabase
        .from("profiles")
        .update({
          preferences: {
            ...existingPrefs,
            dietary_preference: dietId,
          } as any,
        })
        .eq("id", user.id);

      toast({
        title: "Dietary preference updated! 🍽️",
        description: `Your preference is now set to ${dietId}. AI Regret Planner will use this.`,
      });
      fetchGroup();
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    } finally {
      setUpdatingDiet(false);
    }
  };

  const getVoteCounts = (activityId: string) => {
    const actVotes = votes.filter(v => v.activity_id === activityId);
    return {
      up: actVotes.filter(v => v.vote === "up").length,
      down: actVotes.filter(v => v.vote === "down").length,
      myVote: actVotes.find(v => v.user_id === user?.id)?.vote || null,
    };
  };


  const handleVote = async (activityId: string, vote: "up" | "down") => {
    if (!user) return;
    const existing = votes.find(v => v.activity_id === activityId && v.user_id === user.id);
    try {
      if (existing) {
        if (existing.vote === vote) {
          await supabase.from("activity_votes").delete().eq("id", existing.id);
        } else {
          await supabase.from("activity_votes").update({ vote }).eq("id", existing.id);
        }
      } else {
        await supabase.from("activity_votes").insert({
          activity_id: activityId,
          user_id: user.id,
          vote,
        });
      }
    } catch (e: any) {
      toast({ title: "Vote error", description: e.message, variant: "destructive" });
    }
  };

  const handleMarkStatus = async (activityId: string, status: string) => {
    try {
      const { error } = await supabase.from("activities").update({ status }).eq("id", activityId);
      if (error) throw error;
      onActivityUpdated();
      toast({ title: status === "done" ? "Marked done ✅" : status === "skipped" ? "Skipped ⏭️" : "Reset to pending" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  const startEdit = (activity: Activity) => {
    setEditingId(activity.id);
    setEditForm({
      name: activity.name,
      description: activity.description,
      cost: activity.cost,
      notes: activity.notes,
      location_name: activity.location_name,
    });
  };

  const saveEdit = async () => {
    if (!editingId) return;
    try {
      const { error } = await supabase.from("activities").update({
        name: editForm.name,
        description: editForm.description,
        cost: editForm.cost,
        notes: editForm.notes,
        location_name: editForm.location_name,
      }).eq("id", editingId);
      if (error) throw error;
      setEditingId(null);
      onActivityUpdated();
      toast({ title: "Activity updated ✏️" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  const sendMessage = async () => {
    if (!chatInput.trim() || !user) return;
    setSendingMsg(true);
    try {
      const { error } = await supabase.from("messages").insert({
        trip_id: tripId,
        sender_id: user.id,
        content: chatInput,
        message_type: "text",
      });
      if (error) throw error;
      setChatInput("");
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSendingMsg(false);
    }
  };

  const statusIcon = (status: string) => {
    if (status === "done") return <CheckCircle2 className="w-4 h-4 text-success" />;
    if (status === "skipped") return <XCircle className="w-4 h-4 text-destructive" />;
    return <Clock className="w-4 h-4 text-muted-foreground" />;
  };

  if (activities.length === 0) return null;

  return (
    <div className="bg-card rounded-2xl shadow-card overflow-hidden mb-6 border border-border">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center">
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-card-foreground">Collaborative Space</h3>
            <p className="text-[10px] text-muted-foreground">
              {members.length} member{members.length !== 1 ? "s" : ""} · Vote, edit & align group preferences
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowDietPanel(!showDietPanel)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              showDietPanel ? "bg-secondary text-secondary-foreground" : "bg-secondary/60 text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Utensils className="w-3 h-3 text-primary" />
            Group Diets
            {showDietPanel ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
          </button>
          <button
            onClick={() => setShowChat(!showChat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              showChat ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
            }`}
          >
            <MessageSquare className="w-3 h-3" />
            Group Chat
          </button>
        </div>
      </div>

      {/* Group Dietary Breakdown & Quick Preference Changer */}
      {showDietPanel && (
        <div className="bg-secondary/30 p-3.5 border-b border-border space-y-3 animate-fade-in">
          {/* Member tags */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-card-foreground flex items-center gap-1">
                <Users className="w-3 h-3 text-primary" />
                Group Dietary Preferences ({groupSummary?.totalTravelers || members.length} members)
              </span>
              <span className="text-[10px] text-muted-foreground">
                Synced with Regret Minimizer
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {groupSummary?.members && groupSummary.members.length > 0 ? (
                groupSummary.members.map((m) => {
                  const isMe = m.id === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
                        isMe
                          ? "bg-primary/10 border-primary/40 text-primary font-medium shadow-sm"
                          : "bg-background/90 border-border text-card-foreground"
                      }`}
                    >
                      <UserCircle className="w-3.5 h-3.5 opacity-70" />
                      <span className="font-semibold">{m.name} {isMe ? "(You)" : ""}</span>
                      <span className="text-[10px] bg-secondary/80 px-1.5 py-0.5 rounded font-normal text-muted-foreground">
                        {m.dietLabel}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-muted-foreground">Loading group dietary preferences...</p>
              )}
            </div>
          </div>

          {/* Quick Diet Changer for Current User */}
          {user && (
            <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Utensils className="w-3 h-3 text-primary" />
                Change Your Diet Tag:
              </span>
              <div className="flex flex-wrap gap-1">
                {QUICK_DIETS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={updatingDiet}
                    onClick={() => handleUpdateMyDiet(d.id)}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-background hover:bg-primary/10 hover:text-primary border border-border transition-colors"
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex">
        {/* Activities List */}
        <div className={`flex-1 divide-y divide-border ${showChat ? "max-w-[60%]" : ""}`}>
          {activities.map(activity => {
            const { up, down, myVote } = getVoteCounts(activity.id);
            const isEditing = editingId === activity.id;
            const isFood = activity.category?.toLowerCase() === "food" || activity.name.toLowerCase().includes("dinner") || activity.name.toLowerCase().includes("lunch") || activity.name.toLowerCase().includes("breakfast");

            return (
              <div key={activity.id} className={`p-4 transition-colors ${
                activity.status === "done" ? "bg-success/5" : activity.status === "skipped" ? "bg-destructive/5" : ""
              }`}>
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      value={editForm.name || ""}
                      onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Activity name"
                    />
                    <input
                      value={editForm.description || ""}
                      onChange={e => setEditForm({ ...editForm, description: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="Description"
                    />
                    <div className="flex gap-2">
                      <input
                        value={editForm.location_name || ""}
                        onChange={e => setEditForm({ ...editForm, location_name: e.target.value })}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                        placeholder="Location"
                      />
                      <input
                        type="number"
                        value={editForm.cost ?? ""}
                        onChange={e => setEditForm({ ...editForm, cost: Number(e.target.value) })}
                        className="w-28 px-3 py-1.5 rounded-lg bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                        placeholder="Cost ₹"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={saveEdit} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium flex items-center gap-1">
                        <Save className="w-3 h-3" /> Save
                      </button>
                      <button onClick={() => setEditingId(null)} className="px-3 py-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-medium">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    {/* Status indicator */}
                    <div className="mt-1">{statusIcon(activity.status)}</div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className={`text-sm font-semibold ${activity.status === "done" ? "line-through text-muted-foreground" : "text-card-foreground"}`}>
                          {activity.name}
                        </h4>
                        {activity.category && (
                          <span className="px-2 py-0.5 rounded-full bg-secondary text-[10px] font-medium text-secondary-foreground capitalize">
                            {activity.category}
                          </span>
                        )}
                        {isFood && (
                          <span className="px-2 py-0.5 rounded-full bg-success/10 text-success text-[10px] font-semibold border border-success/20 flex items-center gap-0.5">
                            🌱 Veg & 🍗 Non-Veg
                          </span>
                        )}
                      </div>
                      {activity.description && (
                        <p className="text-xs text-muted-foreground mt-0.5">{activity.description}</p>
                      )}
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(activity.start_time).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        {activity.location_name && (
                          <span className="text-[11px] text-muted-foreground">{activity.location_name}</span>
                        )}
                        {activity.cost != null && activity.cost > 0 && (
                          <span className="text-[11px] font-medium text-card-foreground">₹{Number(activity.cost).toLocaleString("en-IN")}</span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      {/* Vote buttons */}
                      <button
                        onClick={() => handleVote(activity.id, "up")}
                        className={`p-1.5 rounded-lg transition-colors ${
                          myVote === "up" ? "bg-success/20 text-success" : "hover:bg-secondary text-muted-foreground"
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <span className={`text-xs font-semibold min-w-[20px] text-center ${
                        up - down > 0 ? "text-success" : up - down < 0 ? "text-destructive" : "text-muted-foreground"
                      }`}>
                        {up - down > 0 ? "+" : ""}{up - down}
                      </span>
                      <button
                        onClick={() => handleVote(activity.id, "down")}
                        className={`p-1.5 rounded-lg transition-colors ${
                          myVote === "down" ? "bg-destructive/20 text-destructive" : "hover:bg-secondary text-muted-foreground"
                        }`}
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>

                      <div className="w-px h-5 bg-border mx-1" />

                      {/* Mark buttons */}
                      <button
                        onClick={() => handleMarkStatus(activity.id, activity.status === "done" ? "pending" : "done")}
                        className={`p-1.5 rounded-lg transition-colors ${
                          activity.status === "done" ? "bg-success/20 text-success" : "hover:bg-secondary text-muted-foreground"
                        }`}
                        title="Mark done"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleMarkStatus(activity.id, activity.status === "skipped" ? "pending" : "skipped")}
                        className={`p-1.5 rounded-lg transition-colors ${
                          activity.status === "skipped" ? "bg-destructive/20 text-destructive" : "hover:bg-secondary text-muted-foreground"
                        }`}
                        title="Skip"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>

                      <div className="w-px h-5 bg-border mx-1" />

                      {/* Edit */}
                      <button
                        onClick={() => startEdit(activity)}
                        className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Group Chat Panel */}
        {showChat && (
          <div className="w-[40%] border-l border-border flex flex-col">
            <div className="p-3 border-b border-border bg-secondary/30">
              <p className="text-xs font-semibold text-card-foreground">Group Chat</p>
              <p className="text-[10px] text-muted-foreground">{members.length} member{members.length !== 1 ? "s" : ""}</p>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[400px]">
              {messages.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No messages yet. Start the conversation!</p>
              ) : (
                messages.map(msg => (
                  <div key={msg.id} className={`flex ${msg.sender_id === user?.id ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[85%] px-3 py-1.5 rounded-xl text-xs ${
                      msg.sender_id === user?.id
                        ? "bg-primary text-primary-foreground rounded-br-sm"
                        : "bg-secondary text-secondary-foreground rounded-bl-sm"
                    }`}>
                      {msg.sender_id !== user?.id && (
                        <div className="flex items-center gap-1 mb-0.5">
                          <UserCircle className="w-3 h-3" />
                          <span className="font-semibold text-[10px]">{msg.sender_id.slice(0, 8)}</span>
                        </div>
                      )}
                      {msg.content}
                    </div>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
            <div className="p-3 border-t border-border">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && sendMessage()}
                  placeholder="Type a message..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-background border border-border text-xs focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <button
                  onClick={sendMessage}
                  disabled={!chatInput.trim() || sendingMsg}
                  className="p-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-colors"
                >
                  {sendingMsg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

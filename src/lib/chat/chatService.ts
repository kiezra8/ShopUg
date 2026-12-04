// ShopUg — Chat with the admin, backed by Supabase. Customers and boda riders each have one
// conversation with the admin (the rider's side is stored with sender_role "customer").
// Table: public.messages · Storage bucket: chat-media (private voice notes)

import { createClient } from "@/lib/supabase/client";

export type ChatRole = "customer" | "admin";

export interface ChatMessage {
  id: string;
  conversation_user_id: string;
  sender_id: string;
  sender_role: ChatRole;
  body: string | null;
  audio_path: string | null;
  audio_duration: number | null;
  is_order: boolean;
  /** Sent automatically by ShopUg (payment instructions, confirmations, delivery updates) */
  is_auto?: boolean;
  order_id?: string | null;
  /** The message this one replies to (if any) */
  reply_to_id?: string | null;
  read_at: string | null;
  created_at: string;
}

export interface Conversation {
  userId: string;
  name: string;
  email: string;
  /** "rider" for boda riders, otherwise a customer */
  role: string;
  lastMessage: ChatMessage;
  unread: number;
}

// "*" so the app keeps working whether or not the reply_to_id column has been added yet
const COLUMNS = "*";

export async function fetchMessages(conversationUserId: string): Promise<ChatMessage[]> {
  const { data, error } = await createClient()
    .from("messages")
    .select(COLUMNS)
    .eq("conversation_user_id", conversationUserId)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data || []) as ChatMessage[];
}

export async function sendMessage(input: {
  conversationUserId: string;
  senderId: string;
  senderRole: ChatRole;
  body?: string;
  audioPath?: string;
  audioDuration?: number;
  isOrder?: boolean;
  replyToId?: string | null;
}): Promise<ChatMessage> {
  const row: Record<string, unknown> = {
    conversation_user_id: input.conversationUserId,
    sender_id: input.senderId,
    sender_role: input.senderRole,
    body: input.body ?? null,
    audio_path: input.audioPath ?? null,
    audio_duration: input.audioDuration ?? null,
    is_order: input.isOrder ?? false,
  };
  if (input.replyToId) row.reply_to_id = input.replyToId;

  const supabase = createClient();
  let { data, error } = await supabase.from("messages").insert(row).select(COLUMNS).single();
  // Database not yet updated with reply support → still send the message, just without the link
  if (error && row.reply_to_id && /reply_to_id/i.test(error.message)) {
    delete row.reply_to_id;
    ({ data, error } = await supabase.from("messages").insert(row).select(COLUMNS).single());
  }
  if (error) throw error;
  return data as ChatMessage;
}

/** Name + email (+ role) of the person the admin is chatting with */
export async function fetchCustomerProfile(userId: string): Promise<{ name: string; email: string; role?: string }> {
  const { data } = await createClient().from("profiles").select("full_name, email, role").eq("id", userId).maybeSingle();
  return { name: data?.full_name || data?.email || "Customer", email: data?.email || "", role: data?.role || "customer" };
}

/** Live inserts/updates. Pass a conversation id to listen to one thread, or null for all (admin). */
export function subscribeToMessages(
  conversationUserId: string | null,
  onChange: (msg: ChatMessage, event: "INSERT" | "UPDATE") => void
): () => void {
  const supabase = createClient();
  const channel = supabase
    .channel(`messages-${conversationUserId || "all"}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages",
        ...(conversationUserId ? { filter: `conversation_user_id=eq.${conversationUserId}` } : {}),
      },
      (payload) => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          onChange(payload.new as ChatMessage, payload.eventType);
        }
      }
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export async function markConversationRead(conversationUserId: string, fromRole: ChatRole): Promise<void> {
  await createClient()
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_user_id", conversationUserId)
    .eq("sender_role", fromRole)
    .is("read_at", null);
}

export async function uploadVoiceNote(conversationUserId: string, audio: Blob): Promise<string> {
  const ext = audio.type.includes("wav")
    ? "wav"
    : audio.type.includes("mp4")
    ? "m4a"
    : audio.type.includes("aac")
    ? "aac"
    : audio.type.includes("ogg")
    ? "ogg"
    : "webm";
  const path = `${conversationUserId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await createClient()
    .storage.from("chat-media")
    .upload(path, audio, { contentType: audio.type || "audio/webm", upsert: false });
  if (error) throw error;
  return path;
}

const signedUrlCache = new Map<string, { url: string; expires: number }>();

export async function getVoiceNoteUrl(path: string): Promise<string | null> {
  const hit = signedUrlCache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data } = await createClient().storage.from("chat-media").createSignedUrl(path, 3600);
  if (!data?.signedUrl) return null;
  signedUrlCache.set(path, { url: data.signedUrl, expires: Date.now() + 3500_000 });
  return data.signedUrl;
}

/** Admin inbox: one row per customer, newest first */
export async function fetchConversations(): Promise<Conversation[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("messages")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;

  const byUser = new Map<string, { last: ChatMessage; unread: number }>();
  for (const m of (data || []) as ChatMessage[]) {
    const entry = byUser.get(m.conversation_user_id);
    const unread = m.sender_role === "customer" && !m.read_at ? 1 : 0;
    if (!entry) byUser.set(m.conversation_user_id, { last: m, unread });
    else entry.unread += unread;
  }
  const ids = [...byUser.keys()];
  if (!ids.length) return [];

  const { data: profiles } = await supabase.from("profiles").select("id, full_name, email, role").in("id", ids);
  const pmap = new Map(
    (profiles || []).map((p: { id: string; full_name: string | null; email: string | null; role: string | null }) => [p.id, p])
  );

  return ids.map((id) => {
    const p = pmap.get(id);
    const entry = byUser.get(id)!;
    return {
      userId: id,
      name: p?.full_name || p?.email || "Customer",
      email: p?.email || "",
      role: p?.role || "customer",
      lastMessage: entry.last,
      unread: entry.unread,
    };
  });
}

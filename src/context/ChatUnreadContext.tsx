"use client";

// UG Made — Unread chat counter for the Chat tab.
// • Customer: number of unread messages from UG Made support.
// • Admin:    number of customers (people) who have unread messages waiting.
// Updates live: new messages raise it, opening a chat (marking messages read) lowers it.

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { createClient } from "@/lib/supabase/client";
import { subscribeToMessages } from "@/lib/chat/chatService";

interface ChatUnreadContextType {
  unread: number;
  refresh: () => void;
}

const ChatUnreadContext = createContext<ChatUnreadContextType>({ unread: 0, refresh: () => {} });

export function ChatUnreadProvider({ children }: { children: React.ReactNode }) {
  const { user, isAdmin } = useAuth();
  const [unread, setUnread] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setUnread(0);
      return;
    }
    const supabase = createClient();
    try {
      if (isAdmin) {
        const { data } = await supabase
          .from("messages")
          .select("conversation_user_id")
          .eq("sender_role", "customer")
          .is("read_at", null)
          .limit(2000);
        setUnread(new Set((data || []).map((r: { conversation_user_id: string }) => r.conversation_user_id)).size);
      } else {
        const { count } = await supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("conversation_user_id", user.id)
          .eq("sender_role", "admin")
          .is("read_at", null);
        setUnread(count || 0);
      }
    } catch {
      // keep the last known number
    }
  }, [user, isAdmin]);

  // Several events can arrive together (e.g. marking a chat read) — recount once
  const refresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 300);
  }, [load]);

  useEffect(() => {
    load();
    if (!user) return;
    const unsubscribe = subscribeToMessages(isAdmin ? null : user.id, () => refresh());
    // Recount when coming back to the app
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [user, isAdmin, load, refresh]);

  return <ChatUnreadContext.Provider value={{ unread, refresh }}>{children}</ChatUnreadContext.Provider>;
}

export function useChatUnread(): ChatUnreadContextType {
  return useContext(ChatUnreadContext);
}

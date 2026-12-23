import React, { useCallback, useEffect, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useDashboardSocket } from "../hooks/useDashboardSocket";
import { api } from "../services/api";
import { EmptyState, LoadingSkeleton, StatusBanner } from "./UIPrimitives";

export interface MessageContact {
  user_id: string;
  label: string;
  sublabel?: string;
}

interface MessageItem {
  id: string;
  sender_user_id: string;
  recipient_user_id: string;
  content: string;
  sent_at: string;
}

export const MessagesPanel: React.FC<{
  contacts: MessageContact[];
  title?: string;
  initialRecipientUserId?: string;
}> = ({ contacts, title = "Secure Messages", initialRecipientUserId }) => {
  const { session } = useAuth();
  const [selectedUserId, setSelectedUserId] = useState(initialRecipientUserId || contacts[0]?.user_id || "");
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRecipientUserId) {
      setSelectedUserId(initialRecipientUserId);
    } else if (!selectedUserId && contacts.length > 0) {
      setSelectedUserId(contacts[0].user_id);
    }
  }, [contacts, initialRecipientUserId, selectedUserId]);

  const loadMessages = useCallback(async () => {
    try {
      const list = await api.get<MessageItem[]>("/api/v1/messages");
      setMessages(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useDashboardSocket(
    useCallback(
      (evt: Record<string, unknown>) => {
        if (evt?.type === "message.received") {
          loadMessages();
        }
      },
      [loadMessages]
    )
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      await api.post("/api/v1/messages", {
        recipient_user_id: selectedUserId,
        content: draft.trim(),
      });
      setDraft("");
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const activeThread = messages.filter(
    (m) =>
      (m.sender_user_id === session?.user_id && m.recipient_user_id === selectedUserId) ||
      (m.sender_user_id === selectedUserId && m.recipient_user_id === session?.user_id)
  );

  return (
    <div className="rounded-2xl bg-surface p-6 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary-accent" />
          <h2 className="text-sm font-bold text-ink dark:text-white">{title}</h2>
        </div>
        {contacts.length > 0 && (
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            aria-label="Select conversation contact"
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            {contacts.map((c) => (
              <option key={c.user_id} value={c.user_id}>
                {c.label}
                {c.sublabel ? ` (${c.sublabel})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && <StatusBanner type="error" message={error} onRetry={loadMessages} />}

      {loading ? (
        <LoadingSkeleton rows={2} />
      ) : contacts.length === 0 ? (
        <EmptyState
          title="No contacts available"
          subtitle="Verified doctors or assigned care contacts will appear here."
        />
      ) : (
        <>
          <div className="max-h-64 overflow-y-auto space-y-2.5 rounded-xl bg-canvas p-4 dark:bg-[#0B1220]">
            {activeThread.length === 0 ? (
              <p className="text-center text-xs text-muted py-6">
                No messages in this conversation yet. Send a message below.
              </p>
            ) : (
              activeThread.map((m) => {
                const mine = m.sender_user_id === session?.user_id;
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs ${
                        mine
                          ? "bg-primary text-white"
                          : "bg-white text-ink border border-line dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700"
                      }`}
                    >
                      <p className="leading-relaxed whitespace-pre-wrap">{m.content}</p>
                      <p className={`mt-1 text-[10px] ${mine ? "text-blue-100" : "text-muted"}`}>
                        {new Date(m.sent_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message..."
              maxLength={2000}
              className="flex-1 rounded-xl border border-line px-3.5 py-2.5 text-xs focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50 transition"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
};

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { RequireAuth } from '@/components/require-auth';
import { Alert } from '@/components/ui';
import { formatDate, type ConversationListItem, type Message } from '@/lib/orders';

function MessagesContent() {
  const [conversations, setConversations] = useState<ConversationListItem[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const viewerId = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiFetch<{ user: { id: string } }>('/me')
      .then((me) => {
        viewerId.current = me.user.id;
      })
      .catch(() => undefined);
    apiFetch<{ items: ConversationListItem[] }>('/me/conversations')
      .then((data) => {
        setConversations(data.items);
        const first = data.items[0];
        if (first) {
          setActiveId((current) => current ?? first.id);
        }
      })
      .catch(() => setError('Your conversations could not be loaded. Please try again.'));
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    try {
      const data = await apiFetch<{ items: Message[] }>(
        `/conversations/${conversationId}/messages?page=1&page_size=48`
      );
      setMessages(data.items);
      setSendError(null);
    } catch {
      setSendError('The messages could not be loaded.');
    }
  }, []);

  useEffect(() => {
    if (activeId) {
      void loadMessages(activeId);
    } else {
      setMessages(null);
    }
  }, [activeId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  const send = async () => {
    if (!activeId || !draft.trim()) return;
    setBusy(true);
    setSendError(null);
    try {
      await apiFetch(`/conversations/${activeId}/messages`, {
        method: 'POST',
        body: { body: draft.trim() }
      });
      setDraft('');
      await loadMessages(activeId);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'The message could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const active = conversations?.find((conversation) => conversation.id === activeId) ?? null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Messages</h1>
        <p className="mt-1 text-sm text-slate-500">
          Talk directly with clients and freelancers about your work.
        </p>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="grid gap-6 md:grid-cols-[280px_1fr]">
        <aside className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <p className="border-b border-slate-100 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Conversations
          </p>
          {!conversations ? (
            <div className="m-4 h-32 animate-pulse rounded-xl bg-slate-100" />
          ) : conversations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">
              No conversations yet. Reach out from a gig or project page.
            </p>
          ) : (
            <ul>
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(conversation.id)}
                    className={`w-full px-4 py-3 text-left transition ${
                      activeId === conversation.id ? 'bg-brand-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {conversation.other_participant.full_name ?? 'User'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {conversation.last_message_at
                        ? `Last message ${formatDate(conversation.last_message_at)}`
                        : 'No messages yet'}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="flex min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-white shadow-card">
          {active ? (
            <>
              <div className="border-b border-slate-100 px-5 py-3">
                <p className="text-sm font-semibold text-slate-900">
                  {active.other_participant.full_name ?? 'User'}
                </p>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {!messages ? (
                  <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                ) : messages.length === 0 ? (
                  <p className="text-sm text-slate-500">Say hello to start the conversation.</p>
                ) : (
                  messages.map((message) => {
                    const mine = message.sender_id === viewerId.current;
                    return (
                      <div
                        key={message.id}
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                          mine
                            ? 'ml-auto bg-brand-600 text-white'
                            : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-line">{message.body}</p>
                        <p
                          className={`mt-1 text-[10px] ${mine ? 'text-brand-100' : 'text-slate-400'}`}
                        >
                          {formatDate(message.created_at)}
                        </p>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>
              {sendError ? (
                <div className="px-5 pb-2">
                  <Alert tone="error">{sendError}</Alert>
                </div>
              ) : null}
              <form
                className="flex gap-2 border-t border-slate-100 p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Write a message…"
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60"
                >
                  Send
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
              Select a conversation to view messages.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function MessagesPage() {
  return (
    <RequireAuth>
      <MessagesContent />
    </RequireAuth>
  );
}

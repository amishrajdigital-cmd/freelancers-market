import type { SupabaseClient } from '@supabase/supabase-js';

import { ApiError } from '../lib/errors';

export interface ConversationListItem {
  id: string;
  last_message_at: string | null;
  created_at: string;
  other_participant: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
  };
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface PaginatedMessages {
  items: MessageRecord[];
  total: number;
  page: number;
  page_size: number;
}

export function mapMessagingRpcError(error: { message?: string; code?: string }): ApiError {
  const message = error.message ?? '';
  if (message.includes('USER_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'User not found');
  }
  if (message.includes('CONVERSATION_NOT_FOUND')) {
    return new ApiError(404, 'NOT_FOUND', 'Conversation not found');
  }
  if (message.includes('FORBIDDEN')) {
    return new ApiError(403, 'FORBIDDEN', 'You do not have access to this resource');
  }
  if (message.includes('VALIDATION') || error.code === '23514') {
    return new ApiError(422, 'VALIDATION_ERROR', message.replace(/^VALIDATION:\s*/, ''));
  }
  return new ApiError(500, 'MESSAGING_RPC_ERROR', 'The operation could not be completed');
}

export interface MessagingStore {
  startConversation(userId: string, otherUserId: string): Promise<{ conversation_id: string; created: boolean }>;
  listConversations(userId: string, page: number, pageSize: number): Promise<{
    items: ConversationListItem[];
    total: number;
    page: number;
    page_size: number;
  }>;
  listMessages(
    userId: string,
    conversationId: string,
    page: number,
    pageSize: number
  ): Promise<PaginatedMessages | null>;
  sendMessage(userId: string, conversationId: string, body: string): Promise<MessageRecord>;
  listNotifications(userId: string, page: number, pageSize: number): Promise<{
    items: NotificationRecord[];
    total: number;
    page: number;
    page_size: number;
  }>;
  markNotificationsRead(userId: string, ids?: string[]): Promise<number>;
}

export class SupabaseMessagingStore implements MessagingStore {
  constructor(private readonly admin: SupabaseClient) {}

  async startConversation(
    userId: string,
    otherUserId: string
  ): Promise<{ conversation_id: string; created: boolean }> {
    const { data, error } = await this.admin.rpc('start_conversation', {
      p_user: userId,
      p_other: otherUserId
    });
    if (error) {
      throw mapMessagingRpcError(error);
    }
    return data as { conversation_id: string; created: boolean };
  }

  async listConversations(userId: string, page: number, pageSize: number): Promise<{
    items: ConversationListItem[];
    total: number;
    page: number;
    page_size: number;
  }> {
    const from = (page - 1) * pageSize;
    const mine = await this.admin
      .from('conversation_participants')
      .select(
        `conversation_id, conversations ( id, last_message_at, created_at )`,
        { count: 'exact' }
      )
      .eq('user_id', userId)
      .order('conversation_id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (mine.error) {
      throw mapMessagingRpcError(mine.error);
    }
    const rows = (mine.data ?? []) as unknown as {
      conversation_id: string;
      conversations: { id: string; last_message_at: string | null; created_at: string } | null;
    }[];
    const conversationIds = rows.map((row) => row.conversation_id);
    let others: { conversation_id: string; user_id: string; profiles: { id: string; full_name: string | null; avatar_url: string | null } | null }[] = [];
    if (conversationIds.length > 0) {
      const otherRows = await this.admin
        .from('conversation_participants')
        .select('conversation_id, user_id, profiles ( id, full_name, avatar_url )')
        .in('conversation_id', conversationIds)
        .neq('user_id', userId);
      if (otherRows.error) {
        throw mapMessagingRpcError(otherRows.error);
      }
      others = (otherRows.data ?? []) as unknown as typeof others;
    }
    const otherByConversation = new Map(others.map((row) => [row.conversation_id, row]));
    const items = rows
      .map((row) => {
        const other = otherByConversation.get(row.conversation_id);
        return {
          id: row.conversation_id,
          last_message_at: row.conversations?.last_message_at ?? null,
          created_at: row.conversations?.created_at ?? '',
          other_participant: {
            id: other?.user_id ?? '',
            full_name: other?.profiles?.full_name ?? null,
            avatar_url: other?.profiles?.avatar_url ?? null
          }
        };
      })
      .sort((a, b) =>
        (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at)
      );
    return { items, total: mine.count ?? items.length, page, page_size: pageSize };
  }

  async listMessages(
    userId: string,
    conversationId: string,
    page: number,
    pageSize: number
  ): Promise<PaginatedMessages | null> {
    const participant = await this.admin
      .from('conversation_participants')
      .select('user_id')
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .maybeSingle();
    if (participant.error) {
      throw mapMessagingRpcError(participant.error);
    }
    if (!participant.data) {
      return null;
    }
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('messages')
      .select('id, conversation_id, sender_id, body, created_at', { count: 'exact' })
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapMessagingRpcError(error);
    }
    const items = (data ?? []) as unknown as MessageRecord[];
    return { items: items.reverse(), total: count ?? items.length, page, page_size: pageSize };
  }

  async sendMessage(userId: string, conversationId: string, body: string): Promise<MessageRecord> {
    const { data, error } = await this.admin.rpc('send_message', {
      p_sender: userId,
      p_conversation_id: conversationId,
      p_body: body
    });
    if (error) {
      throw mapMessagingRpcError(error);
    }
    return data as MessageRecord;
  }

  async listNotifications(userId: string, page: number, pageSize: number): Promise<{
    items: NotificationRecord[];
    total: number;
    page: number;
    page_size: number;
  }> {
    const from = (page - 1) * pageSize;
    const { data, error, count } = await this.admin
      .from('notifications')
      .select('id, type, payload, read_at, created_at', { count: 'exact' })
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      throw mapMessagingRpcError(error);
    }
    const items = (data ?? []) as unknown as NotificationRecord[];
    return { items, total: count ?? items.length, page, page_size: pageSize };
  }

  async markNotificationsRead(userId: string, ids?: string[]): Promise<number> {
    let builder = this.admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
    if (ids && ids.length > 0) {
      builder = builder.in('id', ids);
    }
    const { data, error } = await builder.select('id');
    if (error) {
      throw mapMessagingRpcError(error);
    }
    return ((data ?? []) as unknown as { id: string }[]).length;
  }
}

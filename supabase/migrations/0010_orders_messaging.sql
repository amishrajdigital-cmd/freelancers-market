-- 0010 — Orders lifecycle & messaging: privileged RPCs
--
-- Phase 6. The orders, order_deliverables, conversations, conversation_participants,
-- messages and notifications tables and their RLS exist since 0001/0002; this
-- migration adds the API surface, mirroring the privileged-RPC pattern of
-- 0006/0007/0009 (SECURITY DEFINER only where justified, empty search_path with
-- fully qualified references, EXECUTE revoked from PUBLIC/anon/authenticated and
-- granted to service_role only, ownership and state validated inside each
-- function, row locks + optimistic concurrency on state transitions).
--
-- New objects:
--   create_order(p_client, p_gig_id, p_package_id)
--     — atomic order placement from an active gig package; amount is derived
--       server-side from the package price (never trusted from the client);
--       platform_fee_cents stays 0 until Phase 8 wiring.
--   transition_order(p_actor, p_order_id, p_action, p_expected_updated_at)
--     — the only writer of order status; row-locked with optimistic
--       concurrency; writes started_at/delivered_at/completed_at/cancelled_at;
--       notifies the counterparty.
--   add_deliverable(p_freelancer, p_order_id, p_file_path, p_note)
--   start_conversation(p_user, p_other)          — get-or-create, idempotent
--   send_message(p_sender, p_conversation_id, p_body)
--     — participant-checked; touches conversations.last_message_at; notifies
--       the other participant.
--
-- Notification types written here: order.placed, order.started, order.delivered,
-- order.completed, order.cancelled, order.disputed, deliverable.added,
-- message.received.
--
-- Error codes (contract for the API's mapOrderRpcError / mapMessagingRpcError):
-- ORDER_NOT_FOUND, GIG_NOT_FOUND, GIG_NOT_ACTIVE, PACKAGE_NOT_FOUND,
-- CONVERSATION_NOT_FOUND, USER_NOT_FOUND, FORBIDDEN, CONCURRENT_UPDATE,
-- INVALID_TRANSITION, VALIDATION.

-- ───────────────────────── create_order ─────────────────────────

create or replace function public.create_order(
  p_client uuid,
  p_gig_id uuid,
  p_package_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client public.profiles;
  v_gig public.gigs;
  v_package public.gig_packages;
  v_order public.orders;
begin
  select * into v_client from public.profiles where id = p_client;
  if v_client is null
    or v_client.role <> 'client'
    or v_client.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_gig from public.gigs
  where id = p_gig_id for update;
  if v_gig is null then
    raise exception 'GIG_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_gig.freelancer_id = p_client then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_gig.status <> 'active' then
    raise exception 'GIG_NOT_ACTIVE' using errcode = '22000';
  end if;

  select * into v_package from public.gig_packages
  where id = p_package_id and gig_id = v_gig.id;
  if v_package is null then
    raise exception 'PACKAGE_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.orders (
    gig_id, client_id, freelancer_id, amount_cents, platform_fee_cents, status
  ) values (
    v_gig.id, p_client, v_gig.freelancer_id, v_package.price_cents, 0, 'pending'
  ) returning * into v_order;

  insert into public.notifications (user_id, type, payload) values (
    v_gig.freelancer_id,
    'order.placed',
    jsonb_build_object(
      'order_id', v_order.id,
      'gig_id', v_gig.id,
      'gig_title', v_gig.title,
      'amount_cents', v_order.amount_cents,
      'actor_id', p_client
    )
  );

  return jsonb_build_object(
    'id', v_order.id,
    'gig_id', v_order.gig_id,
    'freelancer_id', v_order.freelancer_id,
    'amount_cents', v_order.amount_cents,
    'platform_fee_cents', v_order.platform_fee_cents,
    'status', v_order.status
  );
end;
$$;

-- ───────────────────────── transition_order ─────────────────────────

-- Allowed transitions (actor):
--   start    client      pending      -> in_progress
--   deliver  freelancer  in_progress  -> delivered
--   accept   client      delivered    -> completed
--   cancel   either      pending      -> cancelled
--                        in_progress  -> cancelled
--   dispute  either      in_progress  -> disputed
--                        delivered    -> disputed
create or replace function public.transition_order(
  p_actor uuid,
  p_order_id uuid,
  p_action text,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_status public.order_status;
  v_is_client boolean;
  v_is_freelancer boolean;
begin
  if p_action not in ('start', 'deliver', 'accept', 'cancel', 'dispute') then
    raise exception 'VALIDATION: unknown action %', p_action using errcode = '22000';
  end if;

  select * into v_order from public.orders
  where id = p_order_id for update;
  if v_order is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_is_client := v_order.client_id = p_actor;
  v_is_freelancer := v_order.freelancer_id = p_actor;
  if not (v_is_client or v_is_freelancer) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_expected_updated_at is not null
    and v_order.updated_at <> p_expected_updated_at then
    raise exception 'CONCURRENT_UPDATE' using errcode = '40001';
  end if;

  if (p_action = 'start' and not v_is_client)
    or (p_action in ('deliver') and not v_is_freelancer)
    or (p_action = 'accept' and not v_is_client) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_status := case p_action
    when 'start' then 'in_progress'::public.order_status
    when 'deliver' then 'delivered'::public.order_status
    when 'accept' then 'completed'::public.order_status
    when 'cancel' then 'cancelled'::public.order_status
    else 'disputed'::public.order_status
  end;

  if not (
    (p_action = 'start' and v_order.status = 'pending')
    or (p_action = 'deliver' and v_order.status = 'in_progress')
    or (p_action = 'accept' and v_order.status = 'delivered')
    or (p_action = 'cancel' and v_order.status in ('pending', 'in_progress'))
    or (p_action = 'dispute' and v_order.status in ('in_progress', 'delivered'))
  ) then
    raise exception 'INVALID_TRANSITION: cannot % an order in status %',
      p_action, v_order.status using errcode = '22000';
  end if;

  update public.orders set
    status = v_status,
    started_at = case when p_action = 'start' then now() else v_order.started_at end,
    delivered_at = case when p_action = 'deliver' then now() else v_order.delivered_at end,
    completed_at = case when p_action = 'accept' then now() else v_order.completed_at end,
    cancelled_at = case when p_action = 'cancel' then now() else v_order.cancelled_at end,
    updated_at = now()
  where id = v_order.id
  returning * into v_order;

  insert into public.notifications (user_id, type, payload) values (
    case when v_is_client then v_order.freelancer_id else v_order.client_id end,
    'order.' || p_action,
    jsonb_build_object(
      'order_id', v_order.id,
      'gig_id', v_order.gig_id,
      'status', v_order.status,
      'actor_id', p_actor
    )
  );

  return jsonb_build_object(
    'id', v_order.id,
    'gig_id', v_order.gig_id,
    'client_id', v_order.client_id,
    'freelancer_id', v_order.freelancer_id,
    'amount_cents', v_order.amount_cents,
    'platform_fee_cents', v_order.platform_fee_cents,
    'status', v_order.status,
    'started_at', v_order.started_at,
    'delivered_at', v_order.delivered_at,
    'completed_at', v_order.completed_at,
    'cancelled_at', v_order.cancelled_at,
    'updated_at', v_order.updated_at
  );
end;
$$;

-- ───────────────────────── add_deliverable ─────────────────────────

create or replace function public.add_deliverable(
  p_freelancer uuid,
  p_order_id uuid,
  p_file_path text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_deliverable public.order_deliverables;
begin
  select * into v_order from public.orders
  where id = p_order_id for update;
  if v_order is null or v_order.freelancer_id <> p_freelancer then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status not in ('in_progress', 'delivered') then
    raise exception 'INVALID_TRANSITION: deliverables require an in_progress or delivered order'
      using errcode = '22000';
  end if;

  insert into public.order_deliverables (order_id, file_path, note)
  values (v_order.id, p_file_path, nullif(trim(p_note), ''))
  returning * into v_deliverable;

  insert into public.notifications (user_id, type, payload) values (
    v_order.client_id,
    'deliverable.added',
    jsonb_build_object(
      'order_id', v_order.id,
      'deliverable_id', v_deliverable.id,
      'actor_id', p_freelancer
    )
  );

  return jsonb_build_object(
    'id', v_deliverable.id,
    'order_id', v_deliverable.order_id,
    'file_path', v_deliverable.file_path,
    'note', v_deliverable.note,
    'delivered_at', v_deliverable.delivered_at
  );
end;
$$;

-- ───────────────────────── start_conversation ─────────────────────────

create or replace function public.start_conversation(p_user uuid, p_other uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation_id uuid;
  v_created boolean := false;
begin
  if p_user = p_other then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles pr
    where pr.id = p_other and pr.status = 'active'
  ) then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  select cp1.conversation_id into v_conversation_id
  from public.conversation_participants cp1
  join public.conversation_participants cp2
    on cp2.conversation_id = cp1.conversation_id
  where cp1.user_id = p_user
    and cp2.user_id = p_other
  limit 1;

  if v_conversation_id is null then
    insert into public.conversations default values
    returning id into v_conversation_id;
    insert into public.conversation_participants (conversation_id, user_id)
    values (v_conversation_id, p_user), (v_conversation_id, p_other);
    v_created := true;
  end if;

  return jsonb_build_object(
    'conversation_id', v_conversation_id,
    'created', v_created
  );
end;
$$;

-- ───────────────────────── send_message ─────────────────────────

create or replace function public.send_message(
  p_sender uuid,
  p_conversation_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participant boolean;
  v_message public.messages;
  v_other uuid;
begin
  select cp.user_id = p_sender into v_participant
  from public.conversation_participants cp
  where cp.conversation_id = p_conversation_id and cp.user_id = p_sender;
  if not found or v_participant is not true then
    raise exception 'CONVERSATION_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, p_sender, p_body)
  returning * into v_message;

  update public.conversations
  set last_message_at = v_message.created_at
  where id = p_conversation_id;

  select cp.user_id into v_other
  from public.conversation_participants cp
  where cp.conversation_id = p_conversation_id and cp.user_id <> p_sender;

  insert into public.notifications (user_id, type, payload) values (
    v_other,
    'message.received',
    jsonb_build_object(
      'conversation_id', p_conversation_id,
      'message_id', v_message.id,
      'actor_id', p_sender
    )
  );

  return jsonb_build_object(
    'id', v_message.id,
    'conversation_id', v_message.conversation_id,
    'sender_id', v_message.sender_id,
    'body', v_message.body,
    'created_at', v_message.created_at
  );
end;
$$;

-- ───────────────────────── EXECUTE grants ─────────────────────────

revoke execute on function public.create_order(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.transition_order(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.add_deliverable(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke execute on function public.start_conversation(uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.send_message(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.create_order(uuid, uuid, uuid) to service_role;
grant execute on function public.transition_order(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.add_deliverable(uuid, uuid, text, text) to service_role;
grant execute on function public.start_conversation(uuid, uuid) to service_role;
grant execute on function public.send_message(uuid, uuid, text) to service_role;

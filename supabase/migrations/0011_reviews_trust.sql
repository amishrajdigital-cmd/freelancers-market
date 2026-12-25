alter table public.disputes
  add column if not exists order_status_before public.order_status,
  add column if not exists resolved_by uuid references public.profiles (id) on delete set null;

create or replace function public.create_review(
  p_author uuid,
  p_order_id uuid,
  p_rating integer,
  p_comment text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_review public.reviews;
begin
  select * into v_order from public.orders
  where id = p_order_id for update;
  if v_order is null or (v_order.client_id <> p_author and v_order.freelancer_id <> p_author) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status <> 'completed' then
    raise exception 'INVALID_TRANSITION: reviews require a completed order'
      using errcode = '22000';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'VALIDATION: rating must be between 1 and 5' using errcode = '22000';
  end if;
  if p_comment is not null and char_length(p_comment) > 2000 then
    raise exception 'VALIDATION: comment must be at most 2000 characters' using errcode = '22000';
  end if;

  begin
    insert into public.reviews (order_id, author_id, rating, comment)
    values (v_order.id, p_author, p_rating, nullif(trim(p_comment), ''))
    returning * into v_review;
  exception when unique_violation then
    raise exception 'REVIEW_EXISTS: this order was already reviewed by you'
      using errcode = '23505';
  end;

  insert into public.notifications (user_id, type, payload) values (
    case when v_order.client_id = p_author then v_order.freelancer_id else v_order.client_id end,
    'review.received',
    jsonb_build_object(
      'order_id', v_order.id,
      'review_id', v_review.id,
      'rating', v_review.rating,
      'actor_id', p_author
    )
  );

  return jsonb_build_object(
    'id', v_review.id,
    'order_id', v_review.order_id,
    'author_id', v_review.author_id,
    'rating', v_review.rating,
    'comment', v_review.comment,
    'created_at', v_review.created_at
  );
end;
$$;

create or replace function public.open_dispute(
  p_actor uuid,
  p_order_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_dispute public.disputes;
begin
  if p_reason is null or char_length(trim(p_reason)) < 10 or char_length(p_reason) > 5000 then
    raise exception 'VALIDATION: reason must be between 10 and 5000 characters'
      using errcode = '22000';
  end if;

  select * into v_order from public.orders
  where id = p_order_id for update;
  if v_order is null or (v_order.client_id <> p_actor and v_order.freelancer_id <> p_actor) then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status not in ('in_progress', 'delivered') then
    raise exception 'INVALID_TRANSITION: disputes require an in_progress or delivered order'
      using errcode = '22000';
  end if;
  if exists (
    select 1 from public.disputes d
    where d.order_id = v_order.id and d.status in ('open', 'under_review')
  ) then
    raise exception 'DISPUTE_EXISTS: an active dispute already exists for this order'
      using errcode = '23505';
  end if;

  insert into public.disputes (order_id, opened_by, reason, order_status_before)
  values (v_order.id, p_actor, trim(p_reason), v_order.status)
  returning * into v_dispute;

  update public.orders set status = 'disputed', updated_at = now()
  where id = v_order.id;

  insert into public.notifications (user_id, type, payload) values (
    case when v_order.client_id = p_actor then v_order.freelancer_id else v_order.client_id end,
    'dispute.opened',
    jsonb_build_object(
      'order_id', v_order.id,
      'dispute_id', v_dispute.id,
      'actor_id', p_actor
    )
  );

  return jsonb_build_object(
    'id', v_dispute.id,
    'order_id', v_dispute.order_id,
    'opened_by', v_dispute.opened_by,
    'reason', v_dispute.reason,
    'status', v_dispute.status,
    'order_status', 'disputed',
    'created_at', v_dispute.created_at
  );
end;
$$;

create or replace function public.add_dispute_evidence(
  p_user uuid,
  p_dispute_id uuid,
  p_file_path text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispute public.disputes;
  v_order public.orders;
  v_evidence public.dispute_evidence;
begin
  select * into v_dispute from public.disputes where id = p_dispute_id for update;
  if v_dispute is null then
    raise exception 'DISPUTE_NOT_FOUND' using errcode = 'P0002';
  end if;
  select * into v_order from public.orders where id = v_dispute.order_id;
  if v_order is null or (v_order.client_id <> p_user and v_order.freelancer_id <> p_user) then
    raise exception 'DISPUTE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_dispute.status not in ('open', 'under_review') then
    raise exception 'INVALID_TRANSITION: evidence can only be added to an active dispute'
      using errcode = '22000';
  end if;
  if p_file_path is null or char_length(trim(p_file_path)) = 0 then
    raise exception 'VALIDATION: file_path is required' using errcode = '22000';
  end if;

  insert into public.dispute_evidence (dispute_id, uploaded_by, file_path, note)
  values (v_dispute.id, p_user, trim(p_file_path), nullif(trim(p_note), ''))
  returning * into v_evidence;

  return jsonb_build_object(
    'id', v_evidence.id,
    'dispute_id', v_evidence.dispute_id,
    'uploaded_by', v_evidence.uploaded_by,
    'file_path', v_evidence.file_path,
    'note', v_evidence.note,
    'created_at', v_evidence.created_at
  );
end;
$$;

create or replace function public.resolve_dispute(
  p_admin uuid,
  p_dispute_id uuid,
  p_outcome text,
  p_resolution text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.profiles;
  v_dispute public.disputes;
  v_order public.orders;
  v_new_order_status public.order_status;
begin
  select * into v_admin from public.profiles where id = p_admin;
  if v_admin is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('resolved', 'rejected') then
    raise exception 'VALIDATION: outcome must be resolved or rejected' using errcode = '22000';
  end if;

  select * into v_dispute from public.disputes
  where id = p_dispute_id for update;
  if v_dispute is null then
    raise exception 'DISPUTE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_dispute.status not in ('open', 'under_review') then
    raise exception 'INVALID_TRANSITION: dispute is already %', v_dispute.status
      using errcode = '22000';
  end if;

  update public.disputes set
    status = p_outcome::public.dispute_status,
    resolution = nullif(trim(p_resolution), ''),
    resolved_at = now(),
    resolved_by = p_admin
  where id = v_dispute.id
  returning * into v_dispute;

  select * into v_order from public.orders where id = v_dispute.order_id for update;
  if p_outcome = 'resolved' then
    v_new_order_status := 'completed';
  else
    v_new_order_status := coalesce(v_dispute.order_status_before, 'delivered');
  end if;

  update public.orders set
    status = v_new_order_status,
    completed_at = case when v_new_order_status = 'completed' then now() else v_order.completed_at end,
    updated_at = now()
  where id = v_order.id;

  insert into public.notifications (user_id, type, payload) values (
    v_dispute.opened_by,
    'dispute.resolved',
    jsonb_build_object(
      'order_id', v_order.id,
      'dispute_id', v_dispute.id,
      'outcome', p_outcome,
      'actor_id', p_admin
    )
  );
  insert into public.notifications (user_id, type, payload) values (
    case when v_order.client_id = v_dispute.opened_by then v_order.freelancer_id else v_order.client_id end,
    'dispute.resolved',
    jsonb_build_object(
      'order_id', v_order.id,
      'dispute_id', v_dispute.id,
      'outcome', p_outcome,
      'actor_id', p_admin
    )
  );

  return jsonb_build_object(
    'id', v_dispute.id,
    'order_id', v_dispute.order_id,
    'status', v_dispute.status,
    'resolution', v_dispute.resolution,
    'resolved_at', v_dispute.resolved_at,
    'resolved_by', v_dispute.resolved_by,
    'order_status', v_new_order_status
  );
end;
$$;

create or replace function public.create_report(
  p_reporter uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_reason text,
  p_details text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reporter public.profiles;
  v_report public.reports;
  v_exists boolean;
begin
  select * into v_reporter from public.profiles where id = p_reporter;
  if v_reporter is null or v_reporter.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_entity_type is null or p_entity_type not in ('gig', 'project', 'review', 'user', 'message') then
    raise exception 'VALIDATION: unknown entity_type' using errcode = '22000';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 or char_length(p_reason) > 500 then
    raise exception 'VALIDATION: reason must be between 3 and 500 characters'
      using errcode = '22000';
  end if;
  if p_details is not null and char_length(p_details) > 2000 then
    raise exception 'VALIDATION: details must be at most 2000 characters' using errcode = '22000';
  end if;

  v_exists := case p_entity_type
    when 'gig' then exists (select 1 from public.gigs g where g.id = p_entity_id)
    when 'project' then exists (select 1 from public.projects p where p.id = p_entity_id)
    when 'review' then exists (select 1 from public.reviews r where r.id = p_entity_id)
    when 'user' then exists (select 1 from public.profiles p where p.id = p_entity_id)
    when 'message' then exists (select 1 from public.messages m where m.id = p_entity_id)
    else false
  end;
  if not v_exists then
    raise exception 'ENTITY_NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.reports (reporter_id, entity_type, entity_id, reason, details)
  values (p_reporter, p_entity_type, p_entity_id, trim(p_reason), nullif(trim(p_details), ''))
  returning * into v_report;

  return jsonb_build_object(
    'id', v_report.id,
    'reporter_id', v_report.reporter_id,
    'entity_type', v_report.entity_type,
    'entity_id', v_report.entity_id,
    'reason', v_report.reason,
    'details', v_report.details,
    'status', v_report.status,
    'created_at', v_report.created_at
  );
end;
$$;

create or replace function public.moderate_report(
  p_admin uuid,
  p_report_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.profiles;
  v_report public.reports;
begin
  select * into v_admin from public.profiles where id = p_admin;
  if v_admin is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('reviewing', 'actioned', 'dismissed') then
    raise exception 'VALIDATION: status must be reviewing, actioned or dismissed'
      using errcode = '22000';
  end if;

  select * into v_report from public.reports
  where id = p_report_id for update;
  if v_report is null then
    raise exception 'REPORT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_report.status not in ('open', 'reviewing') then
    raise exception 'INVALID_TRANSITION: report is already %', v_report.status
      using errcode = '22000';
  end if;

  update public.reports set
    status = p_status::public.report_status,
    resolved_by = case when p_status in ('actioned', 'dismissed') then p_admin else null end
  where id = v_report.id
  returning * into v_report;

  insert into public.notifications (user_id, type, payload) values (
    v_report.reporter_id,
    'report.updated',
    jsonb_build_object(
      'report_id', v_report.id,
      'status', v_report.status,
      'actor_id', p_admin
    )
  );

  return jsonb_build_object(
    'id', v_report.id,
    'reporter_id', v_report.reporter_id,
    'entity_type', v_report.entity_type,
    'entity_id', v_report.entity_id,
    'reason', v_report.reason,
    'details', v_report.details,
    'status', v_report.status,
    'resolved_by', v_report.resolved_by,
    'created_at', v_report.created_at
  );
end;
$$;

create or replace function public.remove_review(
  p_admin uuid,
  p_review_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.profiles;
  v_review public.reviews;
begin
  select * into v_admin from public.profiles where id = p_admin;
  if v_admin is null or v_admin.role <> 'admin' or v_admin.status <> 'active' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_reason is not null and char_length(p_reason) > 500 then
    raise exception 'VALIDATION: reason must be at most 500 characters' using errcode = '22000';
  end if;

  select * into v_review from public.reviews
  where id = p_review_id for update;
  if v_review is null then
    raise exception 'REVIEW_NOT_FOUND' using errcode = 'P0002';
  end if;

  delete from public.reviews where id = v_review.id;

  insert into public.notifications (user_id, type, payload) values (
    v_review.author_id,
    'review.removed',
    jsonb_build_object(
      'review_id', v_review.id,
      'order_id', v_review.order_id,
      'reason', nullif(trim(p_reason), ''),
      'actor_id', p_admin
    )
  );

  return jsonb_build_object(
    'id', v_review.id,
    'order_id', v_review.order_id,
    'author_id', v_review.author_id,
    'removed', true
  );
end;
$$;

revoke execute on function public.create_review(uuid, uuid, integer, text)
  from public, anon, authenticated;
revoke execute on function public.open_dispute(uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.add_dispute_evidence(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke execute on function public.resolve_dispute(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke execute on function public.create_report(uuid, text, uuid, text, text)
  from public, anon, authenticated;
revoke execute on function public.moderate_report(uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.remove_review(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.create_review(uuid, uuid, integer, text) to service_role;
grant execute on function public.open_dispute(uuid, uuid, text) to service_role;
grant execute on function public.add_dispute_evidence(uuid, uuid, text, text) to service_role;
grant execute on function public.resolve_dispute(uuid, uuid, text, text) to service_role;
grant execute on function public.create_report(uuid, text, uuid, text, text) to service_role;
grant execute on function public.moderate_report(uuid, uuid, text) to service_role;
grant execute on function public.remove_review(uuid, uuid, text) to service_role;

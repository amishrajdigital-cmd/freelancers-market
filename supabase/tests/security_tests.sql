-- freelancers-market — RLS / privilege security tests
-- Run with supabase/tests/run.sh (requires a local PostgreSQL; do NOT run on Supabase).
-- Impersonates anon/authenticated/service_role via `set role` and auth.uid() via
-- the request.jwt.claim.sub GUC (see setup.sql).

\set alice_id '11111111-1111-1111-1111-111111111111'
\set bob_id '22222222-2222-2222-2222-222222222222'
\set carol_id '33333333-3333-3333-3333-333333333333'
\set dave_id '44444444-4444-4444-4444-444444444444'

\set gig1_id 'aaaaaaaa-0000-0000-0000-000000000001'
\set gig2_id 'aaaaaaaa-0000-0000-0000-000000000002'
\set proj1_id 'bbbbbbbb-0000-0000-0000-000000000001'
\set prop1_id 'cccccccc-0000-0000-0000-000000000001'
\set order1_id 'dddddddd-0000-0000-0000-000000000001'
\set order2_id 'dddddddd-0000-0000-0000-000000000002'
\set conv1_id 'eeeeeeee-0000-0000-0000-000000000001'
\set notif1_id 'ffffffff-0000-0000-0000-000000000001'

-- ───────────────────────── fixtures (service-role path) ─────────────────────────

reset role;
delete from tests.results;

insert into auth.users (id, email, raw_user_meta_data) values
  (:'alice_id', 'alice@test.local', '{"full_name": "Alice Client"}'),
  (:'bob_id', 'bob@test.local', '{"full_name": "Bob Freelancer"}'),
  (:'carol_id', 'carol@test.local', '{"full_name": "Carol Freelancer"}'),
  (:'dave_id', 'dave@test.local', '{"full_name": "Dave Admin"}');

update public.profiles set role = 'admin' where id = :'dave_id';

insert into public.gigs (id, freelancer_id, title, slug, description, price_cents, delivery_days, status) values
  (:'gig1_id', :'bob_id', 'I will build your Next.js app', 'test-gig-active',
   'A complete description of the Next.js development service offered in this gig listing.', 50000, 7, 'active'),
  (:'gig2_id', :'bob_id', 'I will draft your gig listing', 'test-gig-draft',
   'A complete description of a gig that is still in draft and must not be public.', 30000, 5, 'draft');

insert into public.projects (id, client_id, title, slug, description, budget_min_cents, budget_max_cents, status) values
  (:'proj1_id', :'alice_id', 'Build a marketplace landing page', 'test-project-alpha',
   'Looking for an experienced developer to build a responsive landing page with contact form.', 100000, 200000, 'open');

insert into public.proposals (id, project_id, freelancer_id, cover_letter, bid_cents, delivery_days, status) values
  (:'prop1_id', :'proj1_id', :'bob_id',
   'Hello Alice, I have built several marketplace landing pages and can deliver within five days.', 150000, 5, 'pending');

insert into public.orders (id, gig_id, client_id, freelancer_id, amount_cents, status, completed_at) values
  (:'order1_id', :'gig1_id', :'alice_id', :'bob_id', 50000, 'completed', now()),
  (:'order2_id', :'gig1_id', :'alice_id', :'carol_id', 50000, 'in_progress', null);

insert into public.conversations (id) values (:'conv1_id');
insert into public.conversation_participants (conversation_id, user_id) values
  (:'conv1_id', :'alice_id'), (:'conv1_id', :'bob_id');
insert into public.messages (conversation_id, sender_id, body) values
  (:'conv1_id', :'bob_id', 'Hi Alice, thanks for the order — starting today.');

insert into public.notifications (id, user_id, type, payload) values
  (:'notif1_id', :'alice_id', 'order.update', '{"order_id": "order1"}');

-- ═════════════════════════ H5: role escalation ═════════════════════════

set request.jwt.claim.sub = :'alice_id';
set role authenticated;

select tests.assert_error(
  format('update public.profiles set role = %L where id = %L', 'freelancer', :'alice_id'),
  'H5: user cannot change own role (trigger blocks)');
select tests.assert_error(
  format('insert into public.profiles (id, role) values (%L, %L)', gen_random_uuid(), 'admin'),
  'H5: user cannot insert profiles (no insert policy)');
select tests.assert_rowcount(
  format('delete from public.profiles where id = %L', :'bob_id'),
  0, 'H5: user cannot delete other profiles (RLS default deny)');
select tests.assert_query_count(
  'select count(*) from public.audit_logs',
  0, 'H5: audit_logs not readable by ordinary users');
select tests.assert_error(
  format('insert into public.audit_logs (action, entity_type) values (%L, %L)', 'hack', 'profiles'),
  'H5: audit_logs not writable by ordinary users');

reset role;
-- service_role (bypassrls) is the only path for administrative changes
set role service_role;
select tests.assert_rowcount(
  format('update public.profiles set is_verified = true, role = role where id = %L', :'alice_id'),
  1, 'H5: service_role can perform administrative profile updates');
reset role;

-- ═════════════════════════ H1: is_verified protection ═════════════════════════

set request.jwt.claim.sub = :'alice_id';
set role authenticated;

select tests.assert_error(
  format('update public.profiles set is_verified = true where id = %L', :'alice_id'),
  'H1: user cannot set own is_verified');
select tests.assert_error(
  format('update public.profiles set role = %L, is_verified = true where id = %L', 'admin', :'alice_id'),
  'H1: combined role+verified escalation blocked');
select tests.assert_rowcount(
  format('update public.profiles set full_name = %L where id = %L', 'Alice Updated', :'alice_id'),
  1, 'H1: user can still edit granted profile columns');
select tests.assert_rowcount(
  format('update public.profiles set full_name = %L where id = %L', 'Hacked', :'bob_id'),
  0, 'H1: user cannot edit other profiles');

-- ═════════════════════════ H2: reviews ═════════════════════════

select tests.assert_error(
  format('insert into public.reviews (order_id, author_id, rating, comment) values (%L, %L, 5, %L)',
    :'order2_id', :'alice_id', 'Great work, delivered exactly as described and on time.'),
  'H2: review blocked on non-completed order');
select tests.assert_error(
  format('insert into public.reviews (order_id, author_id, rating, comment) values (%L, %L, 4, %L)',
    :'order1_id', :'carol_id', 'Trying to review an order I did not participate in.'),
  'H2: review blocked for non-participant');
select tests.assert_rowcount(
  format('insert into public.reviews (order_id, author_id, rating, comment) values (%L, %L, 5, %L)',
    :'order1_id', :'alice_id', 'Excellent work, delivered exactly as described and on time.'),
  1, 'H2: participant can review a completed order');
select tests.assert_error(
  format('insert into public.reviews (order_id, author_id, rating, comment) values (%L, %L, 1, %L)',
    :'order1_id', :'alice_id', 'Second review of the same order must be rejected.'),
  'H2: duplicate review rejected (one per order per author)');

-- ═════════════════════════ H4: gig aggregates ═════════════════════════

select tests.assert_query_count(
  format('select avg_rating from public.gigs where id = %L', :'gig1_id'),
  5, 'H4: rating trigger maintained gig aggregate after review');
select tests.assert_query_count(
  format('select review_count from public.gigs where id = %L', :'gig1_id'),
  1, 'H4: review_count maintained by trigger');

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;

select tests.assert_error(
  format('update public.gigs set avg_rating = 5 where id = %L', :'gig1_id'),
  'H4: owner cannot write avg_rating directly');
select tests.assert_error(
  format('update public.gigs set review_count = 99 where id = %L', :'gig1_id'),
  'H4: owner cannot write review_count directly');
select tests.assert_rowcount(
  format('update public.gigs set description = %L where id = %L',
    'An updated description of the Next.js development service, still long enough for the check.',
    :'gig1_id'),
  1, 'H4: owner can still edit granted gig columns');

-- ═════════════════════════ H3: proposals ═════════════════════════

select tests.assert_error(
  format('update public.proposals set status = %L where id = %L', 'accepted', :'prop1_id'),
  'H3: freelancer cannot accept own proposal');
select tests.assert_error(
  format('update public.proposals set bid_cents = 1 where id = %L', :'prop1_id'),
  'H3: freelancer cannot modify bid_cents (column not granted)');
select tests.assert_error(
  format('update public.proposals set cover_letter = %L where id = %L', 'x', :'prop1_id'),
  'H3: freelancer cannot modify cover_letter (column not granted)');

reset role;
set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_rowcount(
  format('update public.proposals set status = %L where id = %L', 'accepted', :'prop1_id'),
  1, 'H3: client can accept a proposal');
select tests.assert_query_count(
  'select count(*) from public.proposals',
  1, 'H3: client sees proposals on own project');

reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_query_count(
  'select count(*) from public.proposals',
  0, 'H3: unrelated freelancer sees no proposals');
select tests.assert_error(
  format('insert into public.proposals (project_id, freelancer_id, cover_letter, bid_cents, status) values (%L, %L, %L, 100, %L)',
    :'proj1_id', :'carol_id', 'A cover letter that is definitely long enough to satisfy the constraint.', 'accepted'),
  'H3: proposal insert with status accepted rejected');

-- ═════════════════════════ H7: visibility & least privilege ═════════════════════════

reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;

select tests.assert_query_count(
  'select count(*) from public.gigs',
  1, 'H7: outsider sees only active gigs');
select tests.assert_query_count(
  format('select count(*) from public.orders where id in (%L, %L)', :'order1_id', :'order2_id'),
  1, 'H7: orders visible only to their participants');
select tests.assert_query_count(
  'select count(*) from public.messages',
  0, 'H7: messages invisible to non-participants');
select tests.assert_error(
  format('insert into public.messages (conversation_id, sender_id, body) values (%L, %L, %L)',
    :'conv1_id', :'carol_id', 'Injecting myself into a private conversation.'),
  'H7: non-participant cannot write into a conversation');

-- ═════════════════════════ H7: notifications least privilege ═════════════════════════

reset role;
set request.jwt.claim.sub = :'alice_id';
set role authenticated;

select tests.assert_rowcount(
  format('update public.notifications set read_at = now() where id = %L', :'notif1_id'),
  1, 'H7: user can mark own notification read');
select tests.assert_error(
  format('update public.notifications set payload = %L where id = %L', '{}', :'notif1_id'),
  'H7: user cannot rewrite notification payload (column not granted)');

-- owner visibility checks
reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;
select tests.assert_query_count(
  format('select count(*) from public.gigs where id in (%L, %L)', :'gig1_id', :'gig2_id'),
  2, 'H7: owner sees own draft and active gigs');
select tests.assert_query_count(
  'select count(*) from public.messages',
  1, 'H7: conversation participant reads messages');

-- ═════════════════════════ H8: schema completion tables ═════════════════════════

reset role;
-- dispute fixture (service-role path)
insert into public.disputes (id, order_id, opened_by, reason) values
  ('dddddddd-0000-0000-0000-0000000000d1', :'order1_id', :'alice_id',
  'Deliverable does not match the agreed scope of the order.');

set request.jwt.claim.sub = :'alice_id';
set role authenticated;

select tests.assert_rowcount(
  format('insert into public.reports (reporter_id, entity_type, entity_id, reason) values (%L, %L, %L, %L)',
    :'alice_id', 'gig', :'gig1_id', 'Misleading service description in this listing.'),
  1, 'H8: user can file a report (status open only)');
select tests.assert_error(
  format('insert into public.reports (reporter_id, entity_type, entity_id, reason, status) values (%L, %L, %L, %L, %L)',
    :'alice_id', 'user', :'bob_id', 'Trying to pre-resolve my own report.', 'actioned'),
  'H8: user cannot file a pre-resolved report');
select tests.assert_query_count(
  'select count(*) from public.reports',
  1, 'H8: reporter sees own report');

reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_query_count(
  'select count(*) from public.reports',
  0, 'H8: reports invisible to unrelated users');
select tests.assert_error(
  format('insert into public.dispute_evidence (dispute_id, uploaded_by, file_path) values (%L, %L, %L)',
    'dddddddd-0000-0000-0000-0000000000d1', :'carol_id', 'evidence/secret.png'),
  'H8: non-participant cannot attach dispute evidence');

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;

select tests.assert_rowcount(
  format('insert into public.saved_gigs (user_id, gig_id) values (%L, %L)', :'bob_id', :'gig1_id'),
  1, 'H8: user can save a gig');
select tests.assert_query_count(
  'select count(*) from public.saved_gigs',
  1, 'H8: saved gigs visible only to owner');
select tests.assert_rowcount(
  format('insert into public.gig_packages (gig_id, tier, name, description, price_cents, delivery_days) values (%L, %L, %L, %L, 75000, 5)',
    :'gig1_id', 'standard', 'Standard build', 'Next.js app with three pages and API integration.', 75000),
  1, 'H8: gig owner can add packages');
select tests.assert_query_count(
  format('select count(*) from public.gig_packages where gig_id = %L', :'gig1_id'),
  1, 'H8: packages readable on active gig');

-- ═════════════════════════ H9: auth & profile fields ═════════════════════════

reset role;
-- signup role sanitization: metadata role='admin' must still yield 'client'
insert into auth.users (id, email, raw_user_meta_data) values
  ('55555555-5555-5555-5555-555555555555', 'eve@test.local',
   '{"full_name": "Eve Attacker", "role": "admin"}');

select tests.assert_query_count(
  'select count(*) from public.profiles where id = ''55555555-5555-5555-5555-555555555555'' and role = ''admin''',
  0, 'H9: signup metadata cannot assign admin role');
select tests.assert_query_count(
  'select count(*) from public.profiles where id = ''55555555-5555-5555-5555-555555555555'' and role = ''client''',
  1, 'H9: signup defaults to client role');

set request.jwt.claim.sub = :'alice_id';
set role authenticated;

select tests.assert_error(
  format('update public.profiles set status = %L where id = %L', 'active', :'alice_id'),
  'H9: suspended user cannot self-reactivate (column not granted)');
select tests.assert_error(
  format('update public.profiles set role = %L where id = %L', 'admin', :'alice_id'),
  'H9: role remains unwritable through authenticated role');

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;

select tests.assert_rowcount(
  format('insert into public.profile_education (freelancer_id, school, degree, start_year, end_year) values (%L, %L, %L, 2015, 2019)',
    :'bob_id', 'Indian Institute of Technology', 'B.Tech Computer Science', 2015, 2019),
  1, 'H9: freelancer can add education');
select tests.assert_error(
  format('insert into public.profile_education (freelancer_id, school, start_year, end_year) values (%L, %L, 2019, 2015)',
    :'bob_id', 'Invalid years'),
  'H9: education year range enforced');
select tests.assert_rowcount(
  format('update public.profile_education set degree = %L where freelancer_id = %L', 'B.Tech CS', :'bob_id'),
  1, 'H9: freelancer can edit own education');
select tests.assert_rowcount(
  format('delete from public.profile_education where freelancer_id = %L', :'bob_id'),
  1, 'H9: freelancer can delete own education');

-- ═════════════════════════ report ═════════════════════════

reset role;
select
  count(*) filter (where passed) as passed,
  count(*) filter (where not passed) as failed,
  count(*) as total
from tests.results;

select name, detail from tests.results where not passed order by name;

do $$
declare
  v_failed integer;
begin
  select count(*) into v_failed from tests.results where not passed;
  if v_failed > 0 then
    raise exception 'SECURITY TESTS FAILED: % failing test(s)', v_failed;
  end if;
  raise notice 'ALL SECURITY TESTS PASSED';
end;
$$;

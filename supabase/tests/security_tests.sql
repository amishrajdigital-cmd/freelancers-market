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
\set order3_id 'dddddddd-0000-0000-0000-000000000003'
\set erin_id '66666666-6666-6666-6666-666666666666'
\set skill1_id 'f0000000-0000-0000-0000-000000000001'
\set cat1_id 'f0000000-0000-0000-0000-000000000002'
\set gig3_id 'aaaaaaaa-0000-0000-0000-000000000003'
\set gig5_id 'aaaaaaaa-0000-0000-0000-000000000005'
\set gig7_id 'aaaaaaaa-0000-0000-0000-000000000007'
\set sort1_id 'aaaaaaaa-0000-0000-0000-a00000000001'
\set sort2_id 'aaaaaaaa-0000-0000-0000-a00000000002'
\set sort3_id 'aaaaaaaa-0000-0000-0000-a00000000003'

-- ───────────────────────── fixtures (service-role path) ─────────────────────────

reset role;
delete from tests.results;

insert into auth.users (id, email, raw_user_meta_data) values
  (:'alice_id', 'alice@test.local', '{"full_name": "Alice Client"}'),
  (:'bob_id', 'bob@test.local', '{"full_name": "Bob Freelancer"}'),
  (:'carol_id', 'carol@test.local', '{"full_name": "Carol Freelancer"}'),
  (:'dave_id', 'dave@test.local', '{"full_name": "Dave Admin"}');

update public.profiles set role = 'admin' where id = :'dave_id';
update public.profiles set role = 'freelancer', status = 'active'
  where id in (:'bob_id', :'carol_id');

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
  0, 'H3: client cannot accept via direct update (accept_proposal RPC only, 0009)');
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

-- ═════════════════════════ P4: schema privileges (0006) ═════════════════════════

reset role;

-- additional Phase 4 fixtures (direct service-role inserts); names/slugs are
-- distinct from the 0008 seed rows to keep both idempotent suites independent
insert into public.skills (id, name, slug) values
  (:'skill1_id', 'React QA', 'react-qa');
insert into public.categories (id, name, slug) values
  (:'cat1_id', 'Development & IT QA', 'development-it-qa');
insert into public.gigs (id, freelancer_id, title, slug, description, price_cents, delivery_days, status) values
  (:'gig3_id', :'carol_id', 'Carol designs brand logos', 'carol-designs-brand-logos',
   'A complete description of Carol''s brand logo design service offered in this listing.', 25000, 7, 'active');

select tests.assert_true(
  not has_schema_privilege('anon', 'public', 'CREATE'),
  'P4: anon has no CREATE on schema public (direct + PUBLIC-inherited)');
select tests.assert_true(
  not has_schema_privilege('authenticated', 'public', 'CREATE'),
  'P4: authenticated has no CREATE on schema public (direct + PUBLIC-inherited)');
select tests.assert_rowcount(
  'select id from public.gigs where status = ''active'' limit 1',
  1, 'P4: USAGE on schema public intact — authenticated still reads gigs');
select tests.assert_true(
  has_function_privilege('service_role', 'public.create_gig(uuid, jsonb)', 'EXECUTE'),
  'P4: service_role can execute create_gig');

-- ═════════════════════════ P4: RPC EXECUTE revoked from ordinary roles ═════════════════════════

set role authenticated;
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'bob_id', '{"title": "Hack attempt gig", "packages": []}'),
  'P4: authenticated cannot execute create_gig');
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L)', :'bob_id', :'gig1_id', 'paused'),
  'P4: authenticated cannot execute set_gig_status');
select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'bob_id', :'gig1_id', '{"title": "Hacked title"}'),
  'P4: authenticated cannot execute update_gig');
select tests.assert_error(
  format('select public.replace_gig_packages(%L, %L, %L)', :'bob_id', :'gig1_id', '[]'),
  'P4: authenticated cannot execute replace_gig_packages');
reset role;
set role anon;
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'bob_id', '{"title": "Anon attempt gig", "packages": []}'),
  'P4: anon cannot execute create_gig');
select tests.assert_true(
  not has_function_privilege('authenticated', 'public.update_gig(uuid, uuid, jsonb, uuid[], timestamptz)', 'EXECUTE'),
  'P4: authenticated lacks EXECUTE on update_gig');
reset role;

-- ═════════════════════════ P4: trigger survival after EXECUTE revokes (A4b) ═════════════════════════

-- refresh_gig_rating: an eligible authenticated review must still fire the trigger.
insert into public.orders (id, gig_id, client_id, freelancer_id, amount_cents, status, completed_at) values
  (:'order3_id', :'gig1_id', :'alice_id', :'bob_id', 50000, 'completed', now());
set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_rowcount(
  format('insert into public.reviews (order_id, author_id, rating, comment) values (%L, %L, 4, %L)',
    :'order3_id', :'alice_id', 'Second order completed; rating trigger must still fire after revokes.'),
  1, 'P4: authenticated review accepted on second completed order');
select tests.assert_query_count(
  format('select review_count from public.gigs where id = %L', :'gig1_id'),
  2, 'P4: rating trigger fired despite EXECUTE revoke (review_count = 2)');
reset role;

-- handle_new_user: signup must still create a profile.
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  (:'erin_id', 'erin@test.local', '{"full_name": "Erin New", "role": "freelancer"}');
select tests.assert_true(
  exists (select 1 from public.profiles where id = :'erin_id' and role = 'freelancer'),
  'P4: handle_new_user trigger fired despite EXECUTE revoke (signup sanitized role honoured)');
reset role;

-- ═════════════════════════ P4: RLS gig ownership & role rules ═════════════════════════

set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_rowcount(
  format('update public.gigs set description = %L where id = %L',
    'Carol attempting to overwrite Bob''s gig description with attacker content.', :'gig1_id'),
  0, 'P4: freelancer cannot update another freelancer''s gig');
select tests.assert_rowcount(
  format('delete from public.gigs where id = %L', :'gig1_id'),
  0, 'P4: freelancer cannot delete another freelancer''s gig (no delete grant/policy)');
select tests.assert_error(
  format('insert into public.gig_skills (gig_id, skill_id) values (%L, %L)',
    :'gig1_id', :'skill1_id'),
  'P4: freelancer cannot attach skills to another freelancer''s gig');
reset role;

-- client role cannot create gigs via direct SQL (policy strengthened in 0006)
set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_error(
  format('insert into public.gigs (freelancer_id, title, slug, description, price_cents) values (%L, %L, %L, %L, 100)',
    :'alice_id', 'Client self-published gig', 'client-self-published-gig',
    'A client attempting to publish a gig directly; RLS must reject this insert.'),
  'P4: client-role cannot create a gig via RLS');
reset role;

-- admin path preserved after with-check fix (SECURITY FIX regression)
set request.jwt.claim.sub = :'dave_id';
set role authenticated;
select tests.assert_rowcount(
  format('insert into public.gigs (freelancer_id, title, slug, description, price_cents) values (%L, %L, %L, %L, 100)',
    :'dave_id', 'Admin moderation fixture gig', 'admin-moderation-fixture-gig',
    'An admin-created gig fixture proving the corrected admin policy still functions.', 100),
  1, 'P4: admin can still insert gigs (admin policy with-check fix)');
delete from public.gigs where slug = 'admin-moderation-fixture-gig';
reset role;

-- owner with active freelancer profile can still manage own listing fields
set request.jwt.claim.sub = :'bob_id';
set role authenticated;
select tests.assert_rowcount(
  format('update public.gigs set description = %L where id = %L',
    'Updated by Bob: a complete description of the Next.js development service offered.', :'gig1_id'),
  1, 'P4: active freelancer owner can still edit own gig fields');
reset role;

-- ═════════════════════════ P4: gig_skills owner writes ═════════════════════════

set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_rowcount(
  format('insert into public.gig_skills (gig_id, skill_id) values (%L, %L)',
    :'gig3_id', :'skill1_id'),
  1, 'P4: freelancer can attach skills to own gig');
select tests.assert_rowcount(
  format('delete from public.gig_skills where gig_id = %L', :'gig3_id'),
  1, 'P4: freelancer can detach skills from own gig');
reset role;

-- ═════════════════════════ P4: saved gigs / freelancers ═════════════════════════

set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_rowcount(
  format('insert into public.saved_gigs (user_id, gig_id) values (%L, %L)', :'alice_id', :'gig1_id'),
  1, 'P4: authenticated user can save a gig');
select tests.assert_error(
  format('insert into public.saved_gigs (user_id, gig_id) values (%L, %L)', :'bob_id', :'gig1_id'),
  'P4: user cannot create saved_gigs rows for another user');
select tests.assert_error(
  format('insert into public.saved_freelancers (user_id, freelancer_id) values (%L, %L)',
    :'alice_id', :'alice_id'),
  'P4: self-save in saved_freelancers blocked (check constraint)');
reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_query_count(
  format('select count(*) from public.saved_gigs where user_id = %L', :'alice_id'),
  0, 'P4: other users cannot read someone''s saved gigs');
reset role;

-- ═════════════════════════ P4: create_gig RPC (service-role path) ═════════════════════════

set role service_role;
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'alice_id',
    '{"title": "Client attempt gig", "description": "Client trying to use the privileged creation RPC directly.", "packages": [{"tier":"basic","name":"B","description":"Basic package description","price_cents":100,"delivery_days":3}]}'),
  'P4: create_gig rejects client-role owner');
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'bob_id',
    '{"title": "No package gig here", "description": "A gig created without any package; the RPC must reject it.", "packages": []}'),
  'P4: create_gig requires 1-3 packages');
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'bob_id',
    '{"title": "Bad skill gig here", "description": "A gig referencing a nonexistent skill id; must roll back fully.", "skill_ids": ["e0000000-0000-0000-0000-000000000001"], "packages": [{"tier":"basic","name":"B","description":"Basic package description","price_cents":100,"delivery_days":3}]}'),
  'P4: create_gig rejects unknown skill');
select tests.assert_query_count(
  format('select count(*) from public.gigs where freelancer_id = %L and title = %L', :'bob_id', 'Bad skill gig here'),
  0, 'P4: failed create_gig rolled back — no orphan gig row');
select tests.assert_error(
  format('select public.create_gig(%L, %L)', :'bob_id',
    '{"title": "Zero price gig here", "description": "A gig whose basic package price is zero; must be rejected.", "packages": [{"tier":"basic","name":"B","description":"Basic package description","price_cents":0,"delivery_days":3}]}'),
  'P4: create_gig rejects zero basic price');

-- happy path: carol creates a real gig via the RPC
select public.create_gig(
  :'carol_id',
  jsonb_build_object(
    'title', 'Carol builds dashboards',
    'description', 'I will build an analytics dashboard with clean visual design.',
    'category_id', :'cat1_id'::uuid,
    'status', 'active',
    'skill_ids', jsonb_build_array(:'skill1_id'::uuid),
    'packages', jsonb_build_array(
      jsonb_build_object('tier', 'basic', 'name', 'Basic', 'description', 'Single dashboard build',
        'price_cents', 40000, 'delivery_days', 5, 'revisions', 1, 'features', jsonb_build_array('1 dashboard')),
      jsonb_build_object('tier', 'standard', 'name', 'Standard', 'description', 'Two dashboards with connectors',
        'price_cents', 80000, 'delivery_days', 8, 'revisions', 2, 'features', jsonb_build_array('2 dashboards'))
    )
  )
) ->> 'id' as gig4_out \gset
select tests.assert_query_count(
  format('select count(*) from public.gigs where id = %L', :'gig4_out'),
  1, 'P4: create_gig happy path created the gig');

-- ═════════════════════════ P4: replace_gig_packages atomicity & sync ═════════════════════════

select tests.assert_error(
  format('select public.replace_gig_packages(%L, %L, %L)', :'carol_id', :'gig4_out',
    '[{"tier":"basic","name":"B","description":"Basic package description","price_cents":0,"delivery_days":3}]'),
  'P4: replace_gig_packages rejects zero price package');
select tests.assert_query_count(
  format('select count(*) from public.gig_packages where gig_id = %L', :'gig4_out'),
  2, 'P4: failed package replacement rolled back — original packages intact');
select tests.assert_query_count(
  format('select price_cents from public.gigs where id = %L', :'gig4_out'),
  40000, 'P4: price_cents unchanged after failed replacement');
select public.replace_gig_packages(
  :'carol_id', :'gig4_out',
  '[{"tier":"basic","name":"Basic","description":"Renamed basic package","price_cents":60000,"delivery_days":4,"revisions":1,"features":[]}, {"tier":"premium","name":"Premium","description":"Full analytics suite","price_cents":150000,"delivery_days":10,"revisions":3,"features":["suite"]}]'
) as pkg \gset
select tests.assert_query_count(
  format('select price_cents from public.gigs where id = %L', :'gig4_out'),
  60000, 'P4: successful replacement syncs price_cents to basic tier');
select tests.assert_error(
  format('select public.replace_gig_packages(%L, %L, %L)', :'bob_id', :'gig4_out', '[]'),
  'P4: replace_gig_packages rejects foreign owner');

-- ═════════════════════════ P4: set_gig_status transitions ═════════════════════════

-- packageless paused gig fixture (direct insert, as the API would never create one)
insert into public.gigs (id, freelancer_id, title, slug, description, price_cents, status) values
  (:'gig5_id', :'carol_id', 'Packageless paused gig', 'packageless-paused-gig',
   'A fixture gig placed in paused state without packages to test the active invariant.', 10000, 'paused');
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L)', :'carol_id', :'gig5_id', 'active'),
  'P4: paused -> active without packages rejected (NO_PACKAGES)');
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L)', :'carol_id', :'gig5_id', 'bogus'),
  'P4: set_gig_status rejects invalid status value');
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L, %L)', :'carol_id', :'gig4_out', 'paused',
    (select updated_at - interval '1 hour' from public.gigs where id = :'gig4_out')),
  'P4: stale expected_updated_at rejected (CONCURRENT_UPDATE)');
select public.set_gig_status(:'carol_id', :'gig4_out', 'paused') as st1 \gset
select public.set_gig_status(:'carol_id', :'gig4_out', 'active') as st2 \gset
select tests.assert_query_count(
  format('select count(*) from public.gigs where id = %L and status = %L', :'gig4_out', 'active'),
  1, 'P4: paused -> active succeeds with valid packages');
insert into public.gigs (id, freelancer_id, title, slug, description, price_cents, status) values
  (:'gig7_id', :'carol_id', 'Carol draft fixture gig', 'carol-draft-fixture-gig',
   'A draft fixture gig used to prove that invalid transitions are rejected.', 10000, 'draft');
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L)', :'carol_id', :'gig7_id', 'paused'),
  'P4: draft -> paused rejected (INVALID_TRANSITION)');
select public.set_gig_status(:'carol_id', :'gig4_out', 'removed') as st3 \gset
select tests.assert_error(
  format('select public.set_gig_status(%L, %L, %L)', :'carol_id', :'gig4_out', 'active'),
  'P4: removed is terminal (no un-removing)');
select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'carol_id', :'gig4_out', '{"title": "Revived gig title"}'),
  'P4: update_gig refuses removed listings');

-- ═════════════════════════ P4: update_gig atomicity & whitelist ═════════════════════════

-- fresh active gig owned by carol for update tests
select public.create_gig(
  :'carol_id',
  '{"title": "Carol edits this gig", "description": "A gig created specifically to exercise the update path safely.", "packages": [{"tier":"basic","name":"Basic","description":"Basic package description","price_cents":20000,"delivery_days":3}]}'
  ) ->> 'id' as gig6_out \gset

select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'carol_id', :'gig6_out',
    '{"title": "Valid new title here", "skill_ids": ["e0000000-0000-0000-0000-000000000001"]}'),
  'P4: update_gig with unknown skill fails');
select tests.assert_query_count(
  format('select count(*) from public.gigs where id = %L and title = %L', :'gig6_out', 'Valid new title here'),
  0, 'P4: failed update_gig rolled back — fields and skills unchanged together');
select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'carol_id', :'gig6_out', '{"status": "active"}'),
  'P4: update_gig rejects status key (whitelist)');
select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'carol_id', :'gig6_out', '{"avg_rating": 5}'),
  'P4: update_gig rejects aggregate key (whitelist)');
select tests.assert_error(
  format('select public.update_gig(%L, %L, %L)', :'bob_id', :'gig6_out', '{"title": "Stolen gig title"}'),
  'P4: update_gig rejects foreign owner');
select public.update_gig(
  :'carol_id', :'gig6_out',
  '{"title": "Carol renamed this gig", "revisions": 3}',
  array[:'skill1_id']::uuid[]
) as upd \gset
select tests.assert_query_count(
  format('select count(*) from public.gigs g join public.gig_skills gs on gs.gig_id = g.id where g.id = %L', :'gig6_out'),
  1, 'P4: successful update_gig applied fields and skills atomically');
select tests.assert_query_count(
  format('select revisions from public.gigs where id = %L', :'gig6_out'),
  3, 'P4: update_gig applied whitelisted field values');
select tests.assert_true(
  not has_function_privilege('anon', 'public.update_gig(uuid, uuid, jsonb, uuid[], timestamptz)', 'EXECUTE'),
  'P4: anon lacks EXECUTE on update_gig');
reset role;

-- ═════════════════════════ P4: search plan shapes ═════════════════════════
-- Mirrors the queries search_gigs executes (same FROM/WHERE/ORDER BY) and
-- asserts index-backed plans under enable_seqscan = off: every public listing
-- read must hit the partial active-status indexes, never a sequential scan.

create or replace function pg_temp.explain_plan(p_sql text) returns text
language plpgsql
as $$
declare
  r record;
  s text := '';
begin
  for r in execute 'explain (costs off) ' || p_sql loop
    s := s || r."QUERY PLAN" || E'\n';
  end loop;
  return s;
end;
$$;

reset role;
set enable_seqscan = off;

select tests.assert_true(
  position('Seq Scan on gigs' in pg_temp.explain_plan(
    $q$select g.id from public.gigs g join public.profiles p on p.id = g.freelancer_id
     where g.status = 'active'
     order by g.avg_rating desc nulls last, g.review_count desc, g.created_at desc limit 24$q$
  )) = 0,
  'P4: rating sort avoids sequential scan on gigs');

select tests.assert_true(
  pg_temp.explain_plan(
    $q$select g.id from public.gigs g where g.status = 'active'
     order by g.avg_rating desc nulls last, g.review_count desc limit 1$q$
  ) like '%idx_gigs_active_rating%',
  'P4: rating sort uses idx_gigs_active_rating');

select tests.assert_true(
  position('Seq Scan on gigs' in pg_temp.explain_plan(
    $q$select g.id from public.gigs g join public.profiles p on p.id = g.freelancer_id
     where g.status = 'active'
     order by g.created_at desc limit 24$q$
  )) = 0,
  'P4: newest sort avoids sequential scan on gigs');

select tests.assert_true(
  pg_temp.explain_plan(
    $q$select g.id from public.gigs g where g.status = 'active'
     order by g.created_at desc limit 1$q$
  ) like '%idx_gigs_active_created%',
  'P4: newest sort uses idx_gigs_active_created');

select tests.assert_true(
  position('Seq Scan on gigs' in pg_temp.explain_plan(
    $q$select g.id from public.gigs g join public.profiles p on p.id = g.freelancer_id
     where g.status = 'active'
     order by g.price_cents asc, g.created_at desc limit 24$q$
  )) = 0
  and position('Seq Scan on gigs' in pg_temp.explain_plan(
    $q$select g.id from public.gigs g join public.profiles p on p.id = g.freelancer_id
     where g.status = 'active'
     order by g.price_cents desc, g.created_at desc limit 24$q$
  )) = 0,
  'P4: price sorts avoid sequential scan on gigs');

select tests.assert_true(
  pg_temp.explain_plan(
    $q$select g.id from public.gigs g where g.status = 'active' and g.price_cents <= 100
     order by g.price_cents asc limit 1$q$
  ) like '%idx_gigs_active_price%',
  'P4: price filter uses idx_gigs_active_price');

select tests.assert_true(
  position('Seq Scan on gigs' in pg_temp.explain_plan(
    $q$select g.id from public.gigs g join public.profiles p on p.id = g.freelancer_id
     where g.status = 'active'
       and to_tsvector('english', g.title || ' ' || g.description) @@ plainto_tsquery('english', 'next.js')
     limit 24$q$
  )) = 0,
  'P4: full-text search avoids sequential scan on gigs');

select tests.assert_true(
  pg_temp.explain_plan(
    $q$select g.id from public.gigs g
     where to_tsvector('english', g.title || ' ' || g.description) @@ plainto_tsquery('english', 'next.js')
     limit 1$q$
  ) like '%idx_gigs_search%',
  'P4: full-text search uses idx_gigs_search GIN index');

select tests.assert_true(
  (select count(*) from public.search_gigs(null, null, null, null, null, null, null, 'rating', 1, 24))
  = (select count(*) from public.gigs where status = 'active'),
  'P4: search_gigs rating shape returns every active gig');

reset enable_seqscan;
reset role;

-- ═════════════════════════ P4: search sort orders ═════════════════════════
-- Fixtures use extreme values (price 1 / 999999, rating 5.0, far-future
-- created_at) so they occupy the first three rows regardless of other data.

reset role;
insert into public.gigs (id, freelancer_id, title, slug, description, price_cents,
                         delivery_days, revisions, status, avg_rating, review_count, created_at)
values
  (:'sort1_id', :'bob_id', 'Sort fixture alpha', 'sort-fixture-alpha',
   'Sort fixture alpha description used for relevance ranking checks in the suite.',
   999999, 7, 1, 'active', 5.0, 999, '2030-01-03T00:00:00Z'),
  (:'sort2_id', :'bob_id', 'Sort fixture beta', 'sort-fixture-beta',
   'Sort fixture beta description used for relevance ranking checks in the suite.',
   999999, 7, 1, 'active', 5.0, 500, '2030-01-02T00:00:00Z'),
  (:'sort3_id', :'bob_id', 'Sort fixture gamma', 'sort-fixture-gamma',
   'Sort fixture gamma description used for relevance ranking checks in the suite.',
   1, 7, 1, 'active', null, 0, '2030-01-01T00:00:00Z');

reset role;

-- sort1: price 999999, rating 5.0, 999 reviews, created 2030-01-03
-- sort2: price 999999, rating 5.0, 500 reviews, created 2030-01-02
-- sort3: price 1,      rating null,    0 reviews, created 2030-01-01

select tests.assert_true(
  (
    with ranked as (
      select row_number() over () as ord, o_id::text as t
      from public.search_gigs(null, null, null, null, null, null, null, 'newest', 1, 48)
    )
    select (array_agg(t order by ord))[1:3] from ranked
  ) = array[:'sort1_id'::text, :'sort2_id'::text, :'sort3_id'::text]::text[],
  'P4: search_gigs newest sort orders by created_at desc');

select tests.assert_true(
  (
    with ranked as (
      select row_number() over () as ord, o_id::text as t
      from public.search_gigs(null, null, null, null, null, null, null, 'rating', 1, 48)
    ), ordered as (select array_agg(t order by ord) as ids from ranked)
    select (select ids[1:2] from ordered) = array[:'sort1_id'::text, :'sort2_id'::text]::text[]
       and array_position(
             (select ids from ordered), :'sort3_id'::text
           ) > array_position((select ids from ordered), :'gig1_id'::text)
    from ordered
  ),
  'P4: search_gigs rating sort: avg_rating desc nulls last, then review_count desc');

select tests.assert_true(
  (select array_agg(t) from (select o_id::text as t from public.search_gigs(null, null, null, null, null, null, null, 'price_asc', 1, 1) limit 1) s)
  = array[:'sort3_id'::text]::text[],
  'P4: search_gigs price_asc puts the cheapest gig first');

select tests.assert_true(
  (select array_agg(t) from (select o_id::text as t from public.search_gigs(null, null, null, null, null, null, null, 'price_desc', 1, 2) limit 2) s)
  = array[:'sort1_id'::text, :'sort2_id'::text]::text[],
  'P4: search_gigs price_desc puts the most expensive gigs first (created_at desc tie-break)');

select tests.assert_true(
  (select array_agg(t) from (select o_id::text as t from public.search_gigs('sort fixture', null, null, null, null, null, null, 'relevance', 1, 3) limit 3) s)
  = array[:'sort1_id'::text, :'sort2_id'::text, :'sort3_id'::text]::text[]
  or (select array_agg(t) from (select o_id::text as t from public.search_gigs('sort fixture', null, null, null, null, null, null, 'relevance', 1, 3) limit 3) s)
     = array[:'sort2_id'::text, :'sort1_id'::text, :'sort3_id'::text]::text[],
  'P4: search_gigs relevance sort ranks matches (tie-break deterministic)');

select tests.assert_true(
  (select o_total_count from public.search_gigs('sort fixture', null, null, null, null, null, null, 'relevance', 1, 1) limit 1) = 3,
  'P4: search_gigs exact total covers all matching rows, not just the page');

select tests.assert_true(
  (select count(*) from public.search_gigs(null, null, null, null, null, null, null, 'newest', 99, 24)) = 0,
  'P4: search_gigs page beyond the last result returns zero rows (API store recovers the total with a count-only call)');

select tests.assert_true(
  (select count(*) from public.search_gigs(null, null, null, null, null, null, null, 'newest', 2, 2))
  = least(
      (select count(*) from public.gigs where status = 'active') - 2,
      2
    ),
  'P4: search_gigs partial last page returns only the remaining rows');

-- ═════════════════════════ P7: atomic saved-gig RPC (save_gig) ═════════════════════════

select tests.assert_true(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'save_gig'),
  'P7: save_gig is SECURITY DEFINER');
select tests.assert_true(
  (select p.proconfig = array['search_path=""']::text[]
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'save_gig'),
  'P7: save_gig sets an empty search_path');
select tests.assert_true(
  has_function_privilege('service_role', 'public.save_gig(uuid, uuid)', 'EXECUTE'),
  'P7: service_role can execute save_gig');
select tests.assert_true(
  not has_function_privilege('authenticated', 'public.save_gig(uuid, uuid)', 'EXECUTE'),
  'P7: authenticated lacks EXECUTE on save_gig');
select tests.assert_true(
  not has_function_privilege('anon', 'public.save_gig(uuid, uuid)', 'EXECUTE'),
  'P7: anon lacks EXECUTE on save_gig');

set role authenticated;
select tests.assert_error(
  format('select public.save_gig(%L, %L)', :'alice_id', :'gig1_id'),
  'P7: authenticated cannot execute save_gig directly');
reset role;

delete from public.saved_gigs where user_id = :'alice_id';
select public.save_gig(:'alice_id', :'gig1_id');
select tests.assert_rowcount(
  format('select 1 from public.saved_gigs where user_id = %L and gig_id = %L',
    :'alice_id', :'gig1_id'),
  1, 'P7: save_gig inserts a row for an active gig');
select public.save_gig(:'alice_id', :'gig1_id');
select tests.assert_rowcount(
  format('select 1 from public.saved_gigs where user_id = %L and gig_id = %L',
    :'alice_id', :'gig1_id'),
  1, 'P7: save_gig is idempotent (no duplicate row)');
select tests.assert_error(
  format('select public.save_gig(%L, %L)', :'alice_id', :'gig2_id'),
  'P7: save_gig rejects a gig that is not active');
select tests.assert_rowcount(
  format('select 1 from public.saved_gigs where user_id = %L and gig_id = %L',
    :'alice_id', :'gig2_id'),
  0, 'P7: rejected save inserts nothing');

update public.gigs set status = 'paused' where id = :'gig1_id';
select public.save_gig(:'alice_id', :'gig1_id');
select tests.assert_rowcount(
  format('select 1 from public.saved_gigs where user_id = %L and gig_id = %L',
    :'alice_id', :'gig1_id'),
  1, 'P7: re-saving an already-saved paused gig stays idempotent');
update public.gigs set status = 'active' where id = :'gig1_id';

-- ═════════════════════════ P8: taxonomy seed (migration 0008) ═════════════════════════

select tests.assert_query_count(
  'select count(*) from public.categories where slug in (''design-creative'',''development-it'',''writing-translation'',''digital-marketing'',''video-animation'',''music-audio'',''business-consulting'',''data-analytics'')',
  8, 'P8: 8 categories seeded');
select tests.assert_query_count(
  'select count(*) from public.skills where slug in (''react'',''nextjs'',''nodejs'',''typescript'',''python'',''figma'',''ui-ux-design'',''copywriting'',''seo'',''video-editing'')',
  10, 'P8: 10 skills seeded');
select tests.assert_query_count(
  'select count(*) from public.skills where slug = ''react''', 1, 'P8: onboarding slug react exists');

-- ═════════════════════════ P9: project marketplace RPCs (0009) ═════════════════════════

select tests.assert_query_count(
  'select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = ''public''
       and p.proname in (''create_project'',''update_project'',''set_project_status'',
                         ''submit_proposal'',''withdraw_proposal'',''accept_proposal'',
                         ''reject_proposal'',''save_freelancer'')
       and p.prosecdef
       and p.proconfig = array[''search_path=""'']::text[]',
  8, 'P9: all 8 project RPCs are SECURITY DEFINER with empty search_path');
select tests.assert_query_count(
  'select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = ''public''
       and p.proname in (''create_project'',''update_project'',''set_project_status'',
                         ''submit_proposal'',''withdraw_proposal'',''accept_proposal'',
                         ''reject_proposal'',''save_freelancer'')
       and has_function_privilege(''service_role'', p.oid::regprocedure, ''EXECUTE'')',
  8, 'P9: service_role can execute all 8 project RPCs');
select tests.assert_query_count(
  'select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = ''public''
       and p.proname in (''create_project'',''update_project'',''set_project_status'',
                         ''submit_proposal'',''withdraw_proposal'',''accept_proposal'',
                         ''reject_proposal'',''save_freelancer'')
       and has_function_privilege(''authenticated'', p.oid::regprocedure, ''EXECUTE'')',
  0, 'P9: authenticated lacks EXECUTE on all 8 project RPCs');
select tests.assert_query_count(
  'select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = ''public''
       and p.proname in (''create_project'',''update_project'',''set_project_status'',
                         ''submit_proposal'',''withdraw_proposal'',''accept_proposal'',
                         ''reject_proposal'',''save_freelancer'')
       and has_function_privilege(''anon'', p.oid::regprocedure, ''EXECUTE'')',
  0, 'P9: anon lacks EXECUTE on all 8 project RPCs');

set role authenticated;
select tests.assert_error(
  format('select public.submit_proposal(%L, %L, %L, 100, 5)',
    :'bob_id', :'proj1_id', 'A cover letter that is long enough to pass the minimum length.', 100000),
  'P9: authenticated cannot execute submit_proposal directly');
select tests.assert_error(
  format('select public.accept_proposal(%L, %L)', :'alice_id', :'prop1_id'),
  'P9: authenticated cannot execute accept_proposal directly');
reset role;

-- service-role functional path (the API's route)
reset role;
select tests.assert_error(
  format('select public.create_project(%L, %L)', :'bob_id',
    '{"title": "Freelancer cannot post", "description": "A complete description of a project brief that is long enough for the check.", "budget_min_cents": 100000}'::jsonb),
  'P9: freelancers cannot create projects');

select public.create_project(:'alice_id',
  '{"title": "Build a React dashboard MVP", "description": "A complete React dashboard implementation with authentication, charts and billing pages included.", "budget_min_cents": 100000, "budget_max_cents": 200000}'::jsonb);
select tests.assert_rowcount(
  format('select 1 from public.projects where client_id = %L and slug = ''build-a-react-dashboard-mvp''', :'alice_id'),
  1, 'P9: create_project inserts with derived slug');

select tests.assert_error(
  format('select public.submit_proposal(%L, (select id from public.projects where slug = ''build-a-react-dashboard-mvp''), %L, 100000, 7)',
    :'alice_id', 'A cover letter that is long enough to pass the fifty character minimum.'),
  'P9: clients cannot propose on their own project');

select public.submit_proposal(:'bob_id',
  (select id from public.projects where slug = 'build-a-react-dashboard-mvp'),
  'I have built several React dashboards and can deliver this one within ten days.', 150000, 10);
select tests.assert_rowcount(
  format('select 1 from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L and status = ''pending''', :'bob_id'),
  1, 'P9: freelancer can submit a proposal on an open project');

select tests.assert_error(
  format('select public.submit_proposal(%L, (select id from public.projects where slug = ''build-a-react-dashboard-mvp''), %L, 120000, 7)',
    :'bob_id', 'A second cover letter that is still long enough to pass the fifty character minimum.'),
  'P9: duplicate proposals are rejected');

select public.withdraw_proposal(:'bob_id',
  (select id from public.proposals where project_id = (select id from public.projects where slug = 'build-a-react-dashboard-mvp') and freelancer_id = :'bob_id'));
select tests.assert_rowcount(
  format('select 1 from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L and status = ''withdrawn''', :'bob_id'),
  1, 'P9: freelancer can withdraw a pending proposal');
select public.submit_proposal(:'bob_id',
  (select id from public.projects where slug = 'build-a-react-dashboard-mvp'),
  'I have built several React dashboards and can deliver this one within ten days.', 150000, 10);
select tests.assert_rowcount(
  format('select 1 from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L and status = ''pending''', :'bob_id'),
  1, 'P9: withdrawn proposals can be resubmitted');

select tests.assert_error(
  format('select public.accept_proposal(%L, (select id from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L))',
    :'dave_id', :'bob_id'),
  'P9: only the project owner can accept a proposal');

select public.submit_proposal(:'carol_id',
  (select id from public.projects where slug = 'build-a-react-dashboard-mvp'),
  'Carol here: I design and build React dashboards and can start immediately.', 180000, 8);

select public.accept_proposal(:'alice_id',
  (select id from public.proposals where project_id = (select id from public.projects where slug = 'build-a-react-dashboard-mvp') and freelancer_id = :'bob_id'), null);
select tests.assert_true(
  exists (
    select 1 from public.projects p
    where p.slug = 'build-a-react-dashboard-mvp'
      and p.status = 'in_progress'
      and p.hired_freelancer_id = :'bob_id'
      and p.hired_at is not null
  ),
  'P9: accept_proposal moves the project to in_progress and records the hire');
select tests.assert_rowcount(
  format('select 1 from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L and status = ''accepted''', :'bob_id'),
  1, 'P9: accepted proposal is marked accepted');
select tests.assert_rowcount(
  format('select 1 from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L and status = ''rejected''', :'carol_id'),
  1, 'P9: sibling proposals are rejected atomically');

select tests.assert_error(
  format('select public.withdraw_proposal(%L, (select id from public.proposals where project_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'') and freelancer_id = %L))',
    :'bob_id', :'bob_id'),
  'P9: accepted proposals cannot be withdrawn');
select tests.assert_error(
  format('select public.set_project_status(%L, (select id from public.projects where slug = ''build-a-react-dashboard-mvp''), ''open'')',
    :'alice_id'),
  'P9: in_progress projects cannot reopen');

select public.create_project(:'alice_id',
  '{"title": "Design a brand identity kit", "description": "A complete brand identity package with logo, palette, typography and usage guidelines document.", "budget_max_cents": 50000}'::jsonb);
select tests.assert_query_count(
  'select count(*) from public.search_projects(null, null, null, null, null, ''newest'', 1, 24) s
     where s.o_id = (select id from public.projects where slug = ''design-a-brand-identity-kit'')',
  1, 'P9: search_projects lists open projects');
select tests.assert_query_count(
  'select count(*) from public.search_projects(null, null, null, null, null, ''newest'', 1, 24) s
     where s.o_id = (select id from public.projects where slug = ''build-a-react-dashboard-mvp'')',
  0, 'P9: hired (in_progress) projects are not listed');

select public.save_freelancer(:'alice_id', :'bob_id');
select tests.assert_rowcount(
  format('select 1 from public.saved_freelancers where user_id = %L and freelancer_id = %L', :'alice_id', :'bob_id'),
  1, 'P9: save_freelancer inserts a row for an active freelancer');
select public.save_freelancer(:'alice_id', :'bob_id');
select tests.assert_rowcount(
  format('select 1 from public.saved_freelancers where user_id = %L and freelancer_id = %L', :'alice_id', :'bob_id'),
  1, 'P9: save_freelancer is idempotent');
select tests.assert_error(
  format('select public.save_freelancer(%L, %L)', :'alice_id', :'alice_id'),
  'P9: users cannot save themselves');
select tests.assert_error(
  format('select public.save_freelancer(%L, %L)', :'alice_id', :'dave_id'),
  'P9: only active freelancers can be saved');

-- ═════════════════════════ P11: reviews, disputes, reports, moderation ═════════════════════════

reset role;
set role service_role;

select public.create_review(:'bob_id', :'order1_id', 5, 'Bob left a review for the completed order.');
select tests.assert_query_count(
  format('select count(*) from public.reviews where order_id = %L and author_id = %L', :'order1_id', :'bob_id'),
  1, 'P11: create_review inserts a review for a completed order participant');
select tests.assert_error(
  format('select public.create_review(%L, %L, 4, %L)', :'bob_id', :'order1_id', 'Duplicate review must fail.'),
  'P11: create_review rejects a duplicate review');
select tests.assert_error(
  format('select public.create_review(%L, %L, 5, %L)', :'carol_id', :'order1_id', 'Non-participant review must fail.'),
  'P11: create_review rejects non-participants');
select tests.assert_error(
  format('select public.create_review(%L, %L, 5, %L)', :'alice_id', :'order2_id', 'Review on an incomplete order must fail.'),
  'P11: create_review requires a completed order');

select public.open_dispute(:'alice_id', :'order2_id', 'The freelancer missed the agreed milestone.');
select tests.assert_query_count(
  format('select count(*) from public.orders where id = %L and status = %L', :'order2_id', 'disputed'),
  1, 'P11: open_dispute marks the order disputed');
select tests.assert_error(
  format('select public.open_dispute(%L, %L, %L)', :'carol_id', :'order2_id', 'A duplicate active dispute must fail.'),
  'P11: open_dispute rejects a second active dispute');
select public.add_dispute_evidence(
  :'alice_id',
  (select id from public.disputes where order_id = :'order2_id'),
  'evidence/notes.txt',
  'Screenshot of the missed milestone');
select tests.assert_query_count(
  format('select count(*) from public.dispute_evidence e join public.disputes d on d.id = e.dispute_id where d.order_id = %L', :'order2_id'),
  1, 'P11: add_dispute_evidence inserts evidence for a participant');
select tests.assert_error(
  format('select public.resolve_dispute(%L, (select id from public.disputes where order_id = %L), %L, %L)',
    :'alice_id', :'order2_id', 'resolved', 'Non-admin resolution must fail.'),
  'P11: resolve_dispute requires an admin');
select public.resolve_dispute(
  :'dave_id',
  (select id from public.disputes where order_id = :'order2_id'),
  'rejected',
  'Insufficient evidence to rule for either party');
select tests.assert_query_count(
  format('select count(*) from public.orders where id = %L and status = %L', :'order2_id', 'in_progress'),
  1, 'P11: rejecting a dispute restores the previous order status');

select public.create_report(:'alice_id', 'project', :'proj1_id', 'Spammy listing', 'Requesting moderation review.');
select tests.assert_query_count(
  format('select count(*) from public.reports where reporter_id = %L and entity_type = %L and entity_id = %L',
    :'alice_id', 'project', :'proj1_id'),
  1, 'P11: create_report inserts an open report');
select tests.assert_error(
  format('select public.create_report(%L, %L, %L, %L, %L)',
    :'alice_id', 'gig', '99999999-0000-0000-0000-000000000001', 'Missing entity', 'Must fail.'),
  'P11: create_report rejects unknown entities');
select tests.assert_error(
  format('select public.moderate_report(%L, (select id from public.reports where reporter_id = %L and entity_type = %L limit 1), %L)',
    :'alice_id', :'alice_id', 'project', 'actioned'),
  'P11: moderate_report requires an admin');
select public.moderate_report(
  :'dave_id',
  (select id from public.reports where reporter_id = :'alice_id' and entity_type = 'project' limit 1),
  'actioned');
select tests.assert_query_count(
  format('select count(*) from public.reports where status = %L and resolved_by = %L', 'actioned', :'dave_id'),
  1, 'P11: moderate_report records the admin resolution');

select tests.assert_error(
  format('select public.remove_review(%L, (select id from public.reviews where author_id = %L limit 1), %L)',
    :'alice_id', :'bob_id', 'Non-admin removal must fail.'),
  'P11: remove_review requires an admin');
select public.remove_review(
  :'dave_id',
  (select id from public.reviews where author_id = :'bob_id' limit 1),
  'Removed by moderation');
select tests.assert_query_count(
  format('select review_count from public.gigs where id = %L', :'gig1_id'),
  2, 'P11: remove_review refreshes the gig rating aggregate');

-- ═════════════════════════ P12: admin users, metrics & audit logs ═════════════════════════

select tests.assert_error(
  format('select public.admin_update_user(%L, %L, %L, %L, %L)',
    :'alice_id', :'bob_id', 'client', null, null),
  'P12: admin_update_user requires an active admin');
select tests.assert_error(
  format('select public.admin_update_user(%L, %L, %L, %L, %L)',
    :'dave_id', :'bob_id', null, null, null),
  'P12: admin_update_user requires at least one field');
select tests.assert_error(
  format('select public.admin_update_user(%L, %L, %L, %L, %L)',
    :'dave_id', '99999999-9999-9999-9999-999999999999', 'client', null, null),
  'P12: admin_update_user rejects unknown users');
select tests.assert_error(
  format('select public.admin_update_user(%L, %L, %L, %L, %L)',
    :'dave_id', :'dave_id', 'client', null, null),
  'P12: admins cannot demote themselves');

select public.admin_update_user(:'dave_id', :'bob_id', 'client', null, null);
select tests.assert_query_count(
  format('select count(*) from public.profiles where id = %L and role = %L', :'bob_id', 'client'),
  1, 'P12: admin can change a user role');
select public.admin_update_user(:'dave_id', :'carol_id', null, 'suspended', true);
select tests.assert_query_count(
  format('select count(*) from public.profiles where id = %L and status = %L and is_verified',
    :'carol_id', 'suspended'),
  1, 'P12: admin can suspend and verify a user');
select tests.assert_query_count(
  format('select count(*) from public.audit_logs where action = %L and actor_id = %L',
    'admin.user_updated', :'dave_id'),
  2, 'P12: admin user updates write audit logs');

select tests.assert_error(
  format('select public.admin_metrics(%L)', :'alice_id'),
  'P12: admin_metrics requires an admin');
select tests.assert_true(
  (public.admin_metrics(:'dave_id') -> 'users' ->> 'total')::int =
    (select count(*) from public.profiles),
  'P12: admin_metrics user total matches profiles');

-- ═════════════════════════ P13: direct-Supabase authorization hardening ═════════════════════════

select public.admin_update_user(:'dave_id', :'bob_id', 'freelancer', 'active', null);

set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_rowcount(
  'insert into public.projects (client_id, title, slug, description) values ' ||
  format('(%L, %L, %L, %L)',
    :'alice_id', 'Phase 13 client project', 'phase13-client-project',
    'A client-created project used to verify that safe direct content writes remain available.'),
  1, 'P13: active client can create an open project directly');
select tests.assert_rowcount(
  format('update public.projects set title = %L where slug = %L',
    'Phase 13 updated client project', 'phase13-client-project'),
  1, 'P13: client can update editable project content');
select tests.assert_rowcount(
  format('insert into public.project_skills (project_id, skill_id) values ' ||
    '((select id from public.projects where slug = %L), %L)',
    'phase13-client-project', :'skill1_id'),
  1, 'P13: active client can manage project skills');
select tests.assert_error(
  format('update public.projects set status = %L where slug = %L',
    'in_progress', 'phase13-client-project'),
  'P13: client cannot bypass the project status RPC');
select tests.assert_error(
  format('insert into public.projects (client_id, title, slug, description, status) values (%L, %L, %L, %L, %L)',
    :'alice_id', 'Phase 13 forced status', 'phase13-forced-status',
    'A project insert cannot bypass the guarded project state machine.', 'in_progress'),
  'P13: client cannot set an initial project status directly');
select tests.assert_error(
  format('update public.projects set hired_freelancer_id = %L where slug = %L',
    :'bob_id', 'phase13-client-project'),
  'P13: client cannot bypass the proposal hiring handoff');
select tests.assert_error(
  format('insert into public.proposals (project_id, freelancer_id, cover_letter, bid_cents) ' ||
    'values ((select id from public.projects where slug = %L), %L, %L, 10000)',
    'phase13-client-project', :'alice_id',
    'A client cannot insert a proposal because only an active freelancer may apply.'),
  'P13: client cannot create a proposal');

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;
select tests.assert_error(
  format('insert into public.projects (client_id, title, slug, description) values (%L, %L, %L, %L)',
    :'bob_id', 'Freelancer project attempt', 'phase13-freelancer-project',
    'A freelancer cannot create a client project even when ownership matches their account.'),
  'P13: freelancer cannot create a project');
select tests.assert_rowcount(
  format('insert into public.proposals (project_id, freelancer_id, cover_letter, bid_cents) ' ||
    'values ((select id from public.projects where slug = %L), %L, %L, 10000)',
    'phase13-client-project', :'bob_id',
    'An active freelancer can apply to an open client project through the safe RLS policy.'),
  1, 'P13: active freelancer can submit a pending proposal');

reset role;
set role service_role;
select public.create_project(:'alice_id',
  '{"title":"Phase 13 closed project","description":"A project closed through the privileged status transition used to validate RLS proposal eligibility."}'::jsonb);
select public.set_project_status(
  :'alice_id',
  (select id from public.projects where slug = 'phase-13-closed-project'),
  'closed',
  null
);

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;
select tests.assert_error(
  format('insert into public.proposals (project_id, freelancer_id, cover_letter, bid_cents) ' ||
    'values ((select id from public.projects where slug = %L), %L, %L, 10000)',
    'phase-13-closed-project', :'bob_id',
    'An active freelancer cannot apply after a client closes the project.'),
  'P13: freelancer cannot apply to a closed project');
select tests.assert_rowcount(
  format('update public.proposals set status = %L where project_id = ' ||
    '(select id from public.projects where slug = %L) and freelancer_id = %L and status = %L',
    'withdrawn', 'build-a-react-dashboard-mvp', :'bob_id', 'accepted'),
  0, 'P14: freelancer cannot change an accepted proposal through direct RLS');

reset role;
set role service_role;
select public.admin_update_user(:'dave_id', :'alice_id', null, 'suspended', null);

reset role;
set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_error(
  format('insert into public.projects (client_id, title, slug, description) values (%L, %L, %L, %L)',
    :'alice_id', 'Suspended client project', 'phase13-suspended-project',
    'A suspended client cannot create a project directly through Supabase.'),
  'P13: suspended client cannot create a project');
select tests.assert_rowcount(
  format('update public.projects set title = %L where slug = %L',
    'Suspended client edit attempt', 'phase13-client-project'),
  0, 'P13: suspended client cannot update project content');

reset role;
set role service_role;
select public.admin_update_user(:'dave_id', :'alice_id', null, 'active', null);

reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_rowcount(
  format('update public.profiles set headline = %L where id = %L',
    'Suspended account update attempt', :'carol_id'),
  0, 'P13: suspended user cannot update their profile');

reset role;
set role service_role;
select public.admin_update_user(:'dave_id', :'bob_id', null, 'deactivated', null);

reset role;
set request.jwt.claim.sub = :'bob_id';
set role authenticated;
select tests.assert_rowcount(
  format('update public.profiles set headline = %L where id = %L',
    'Deactivated account update attempt', :'bob_id'),
  0, 'P13: deactivated user cannot update their profile');

reset role;
set request.jwt.claim.sub = :'alice_id';
set role authenticated;
select tests.assert_error(
  format('insert into public.dispute_evidence (dispute_id, uploaded_by, file_path) ' ||
    'values ((select id from public.disputes where order_id = %L), %L, %L)',
    :'order2_id', :'alice_id', 'evidence/late-note.txt'),
  'P13: participant cannot add evidence to a resolved dispute');

reset role;
set role service_role;
select public.admin_update_user(:'dave_id', :'carol_id', 'admin', 'active', null);
select public.admin_update_user(:'dave_id', :'carol_id', null, 'suspended', null);

reset role;
set request.jwt.claim.sub = :'carol_id';
set role authenticated;
select tests.assert_query_count(
  'select count(*) from public.audit_logs',
  0, 'P14: suspended admin cannot read audit logs through direct RLS');
select tests.assert_rowcount(
  format('update public.gigs set description = %L where id = %L',
    'A suspended admin must not mutate marketplace data through direct RLS.', :'gig1_id'),
  0, 'P14: suspended admin cannot use admin gig policies');

reset role;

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

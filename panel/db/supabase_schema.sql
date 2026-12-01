-- Infy Ajans Paneli — Supabase/PostgreSQL hedef şeması (rol tabanlı RLS)
-- Uygulama şu an aynı modeli yerel SQLite ile çalıştırıyor; Supabase projesi açıldığında bu dosya
-- `supabase db push` veya SQL Editor ile uygulanır.
create type app_role as enum ('owner','pm','ir','finance','client');

create table workspaces(id bigint generated always as identity primary key, name text not null, is_demo boolean default false);
create table members(user_id uuid references auth.users on delete cascade, ws bigint references workspaces, role app_role not null, primary key(user_id, ws));

create or replace function has_role(p_ws bigint, roles app_role[]) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from members m where m.user_id = auth.uid() and m.ws = p_ws and m.role = any(roles)) $$;

create table brands(id bigint generated always as identity primary key, ws bigint not null references workspaces, name text not null, sector text, owner_id uuid, est_budget numeric(14,2), currency char(3) default 'TRY', next_step text, follow_up date, contacts jsonb default '[]', notes text, created_at timestamptz default now());
create table opportunities(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint references brands, title text, owner_id uuid, est_budget numeric(14,2), currency char(3), stage text, next_step text, follow_up date, approved_quote_id bigint, created_at timestamptz default now());
create table influencers(id bigint generated always as identity primary key, ws bigint not null, name text not null, city text, language text, categories text, manager text, contact_email text, contact_phone text, portfolio text, availability text, notes text, audience jsonb, audience_source text, audience_updated date, created_at timestamptz default now());
create table accounts(id bigint generated always as identity primary key, influencer_id bigint references influencers on delete cascade, platform text, handle text, url text, followers bigint, er numeric, metric_source text, metric_updated date, unique(platform, handle));
-- Satış fiyatı ve alış fiyatı ayrı tablolarda: alış fiyatına yalnızca owner/ir/finance erişir
create table prices(id bigint generated always as identity primary key, influencer_id bigint references influencers on delete cascade, ws bigint not null, item_type text, sell_price numeric(14,2), currency char(3), valid_until date, created_at timestamptz default now());
create table price_costs(price_id bigint primary key references prices on delete cascade, ws bigint not null, buy_price numeric(14,2));
create table shortlists(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint references brands, opportunity_id bigint references opportunities, name text, created_at timestamptz default now());
create table shortlist_items(shortlist_id bigint references shortlists on delete cascade, influencer_id bigint references influencers, note text, primary key(shortlist_id, influencer_id));
create table quotes(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint, opportunity_id bigint, shortlist_id bigint, package_name text, version int, currency char(3), service_fee_pct numeric, discount numeric(14,2), vat_pct numeric, payment_term text, valid_until date, ad_usage_months int, client_notes text, status text, approved_at timestamptz, approved_by uuid, created_at timestamptz default now(), unique(opportunity_id, package_name, version));
create unique index one_approved_per_opp on quotes(opportunity_id) where status = 'onaylandı';
create table quote_internal(quote_id bigint primary key references quotes on delete cascade, ws bigint not null, internal_notes text);
create table quote_lines(id bigint generated always as identity primary key, quote_id bigint references quotes on delete cascade, ws bigint not null, influencer_id bigint, item_type text, qty int, unit_price numeric(14,2), client_note text);
create table quote_line_costs(line_id bigint primary key references quote_lines on delete cascade, ws bigint not null, unit_cost numeric(14,2));
create table campaigns(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint references brands, quote_id bigint unique references quotes, name text, owner_id uuid, brief text, budget numeric(14,2), currency char(3), status text, start_date date, end_date date, created_at timestamptz default now());
create table deliverables(id bigint generated always as identity primary key, campaign_id bigint references campaigns, ws bigint not null, influencer_id bigint, type text, status text check (status in ('taslak','ic_kontrol','marka_onayi','revize','yayina_hazir','yayinda')), due_date date, publish_date date, link text, file_url text, version int default 1, organic_usage boolean, paid_ad_permission boolean, usage_platform text, usage_start date, usage_end date, metrics jsonb);
create table approvals(id bigint generated always as identity primary key, deliverable_id bigint references deliverables, decision text, comment text, version int, at timestamptz default now(), share_token text);
create table share_links(token text primary key, campaign_id bigint references campaigns, created_by uuid, revoked boolean default false, created_at timestamptz default now());
create table tasks(id bigint generated always as identity primary key, ws bigint not null, campaign_id bigint, deliverable_id bigint, title text, assignee_id uuid, due_date date, done boolean default false, source_key text unique);
create table finance_entries(id bigint generated always as identity primary key, ws bigint not null, campaign_id bigint references campaigns, kind text check (kind in ('invoice','collection','cost','payment','refund','overhead')), category text, amount numeric(14,2), currency char(3), fx_rate numeric(14,6) default 1, fx_date date, date date, due_date date, status text, is_barter boolean default false, external_source text, external_id text, synced_at timestamptz, unique(external_source, external_id));
create table sync_log(id bigint generated always as identity primary key, ws bigint, source text, external_id text, idempotency_key text unique, status text, error text, at timestamptz default now());
create table audit(id bigint generated always as identity primary key, ws bigint, user_id uuid, action text, entity text, entity_id bigint, detail jsonb, at timestamptz default now());

-- RLS
do $$ declare t text; begin
  foreach t in array array['brands','opportunities','influencers','prices','shortlists','quotes','quote_lines','campaigns','deliverables','tasks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy staff_read on %I for select using (has_role(ws, array[''owner'',''pm'',''ir'',''finance'']::app_role[]))', t);
  end loop;
end $$;
create policy brand_write on brands for all using (has_role(ws, array['owner','pm']::app_role[]));
create policy inf_write on influencers for all using (has_role(ws, array['owner','pm','ir']::app_role[]));
create policy quote_write on quotes for all using (has_role(ws, array['owner','pm']::app_role[]));
create policy camp_write on campaigns for all using (has_role(ws, array['owner','pm']::app_role[]));
create policy deliv_write on deliverables for all using (has_role(ws, array['owner','pm','ir']::app_role[]));
alter table price_costs enable row level security;
create policy cost_read on price_costs for all using (has_role(ws, array['owner','ir','finance']::app_role[]));
alter table quote_line_costs enable row level security;
create policy qcost_read on quote_line_costs for all using (has_role(ws, array['owner','ir','finance']::app_role[]));
alter table quote_internal enable row level security;
create policy qint on quote_internal for all using (has_role(ws, array['owner','pm','ir','finance']::app_role[]));
alter table finance_entries enable row level security;
create policy fin_read on finance_entries for select using (has_role(ws, array['owner','pm','finance']::app_role[]));
create policy fin_write on finance_entries for insert with check (has_role(ws, array['owner','finance']::app_role[]));
create policy fin_upd on finance_entries for update using (has_role(ws, array['owner','finance']::app_role[]));
alter table audit enable row level security;
create policy audit_read on audit for select using (has_role(ws, array['owner','pm','finance']::app_role[]));
-- Müşteri (client) rolü tablolara doğrudan erişmez; yalnızca token doğrulayan security definer fonksiyonu kullanır:
create or replace function client_campaign(p_token text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('campaign', jsonb_build_object('name', c.name, 'brief', c.brief),
    'deliverables', (select jsonb_agg(jsonb_build_object('id', d.id, 'type', d.type, 'status', d.status, 'version', d.version, 'file_url', d.file_url, 'link', d.link)) from deliverables d where d.campaign_id = c.id))
  from share_links s join campaigns c on c.id = s.campaign_id where s.token = p_token and not s.revoked $$;

-- ---------- Kampanya sonrası özellikler (Kasım 2026) ----------
-- Kullanım hakkı süresi ve teslim anı (karne: zamanında teslim ölçümü)
alter table deliverables add column if not exists usage_months int;
alter table deliverables add column if not exists delivered_at timestamptz;
-- Influencer'a ödenecekler (alış fiyatı içerir → yalnızca owner/ir/finance okur, owner/finance yazar)
create table influencer_payables(id bigint generated always as identity primary key, ws bigint not null, campaign_id bigint not null references campaigns on delete cascade, influencer_id bigint not null references influencers, source text default 'manuel', amount numeric(14,2) not null, currency char(3) default 'TRY', fx_rate numeric(14,6) default 1, due_date date, doc_type text default 'fatura' check (doc_type in ('fatura','smm','gider_pusulasi','yok')), doc_received boolean default false, doc_no text, status text default 'bekliyor' check (status in ('bekliyor','odendi','iptal')), paid_at date, finance_entry_id bigint references finance_entries, note text, created_by uuid, created_at timestamptz default now());
create unique index ux_payable_quote on influencer_payables(campaign_id, influencer_id) where source = 'teklif';
alter table influencer_payables enable row level security;
create policy pay_read on influencer_payables for select using (has_role(ws, array['owner','ir','finance']::app_role[]));
create policy pay_write on influencer_payables for all using (has_role(ws, array['owner','finance']::app_role[])) with check (has_role(ws, array['owner','finance']::app_role[]));
-- Meta Ads bağlantısı (kampanya başına)
create table meta_ad_links(campaign_id bigint primary key references campaigns on delete cascade, ws bigint not null, ad_account_id text, meta_campaign_ids text not null, billing text default 'ajans' check (billing in ('ajans','musteri')), fx_rate numeric(14,6), last_metrics jsonb, last_sync_at timestamptz, last_error text, updated_at timestamptz default now());
alter table meta_ad_links enable row level security;
create policy meta_read on meta_ad_links for select using (has_role(ws, array['owner','pm','finance']::app_role[]));
create policy meta_write on meta_ad_links for all using (has_role(ws, array['owner','finance']::app_role[])) with check (has_role(ws, array['owner','finance']::app_role[]));
-- Influencer brief / sözleşme (sürümlü; sözleşme ücret içerdiği için alış görebilen rollere açık)
create table influencer_docs(id bigint generated always as identity primary key, ws bigint not null, campaign_id bigint not null references campaigns on delete cascade, influencer_id bigint not null references influencers, kind text not null check (kind in ('brief','sozlesme')), version int not null, content jsonb not null, created_by uuid, created_at timestamptz default now(), unique(campaign_id, influencer_id, kind, version));
alter table influencer_docs enable row level security;
create policy doc_brief_read on influencer_docs for select using (kind = 'brief' and has_role(ws, array['owner','pm','ir','finance']::app_role[]));
create policy doc_contract_read on influencer_docs for select using (kind = 'sozlesme' and has_role(ws, array['owner','ir','finance']::app_role[]));
create policy doc_write on influencer_docs for insert with check ((kind = 'brief' and has_role(ws, array['owner','pm','ir']::app_role[])) or (kind = 'sozlesme' and has_role(ws, array['owner','ir','finance']::app_role[])));
-- İşlem geçmişi yalnızca eklenir: güncelleme/silme politikası tanımlanmaz (RLS açıkken varsayılan olarak reddedilir)
create policy audit_insert on audit for insert with check (has_role(ws, array['owner','pm','ir','finance']::app_role[]));
-- Not: Supabase'e geçişte şifre, iki adımlı doğrulama ve oturum yönetimi Supabase Auth (MFA/TOTP) ile yapılır; users tablosundaki pw/totp alanları taşınmaz.

-- ---------- Canva Connect ----------
create table canva_connections(ws bigint primary key, display_name text, access_token_enc text not null, refresh_token_enc text, expires_at bigint, scope text, connected_by uuid, connected_at timestamptz, last_error text, updated_at timestamptz default now());
alter table canva_connections enable row level security; -- yalnızca sunucu (service role) erişir; istemci politikası tanımlanmaz
create table canva_settings(ws bigint primary key, brand_template_id text, template_title text, mapping jsonb, updated_at timestamptz default now());
alter table canva_settings enable row level security;
create policy canva_settings_read on canva_settings for select using (has_role(ws, array['owner','pm','ir','finance']::app_role[]));
create table canva_assets(ws bigint not null, source_key text not null, asset_id text not null, created_at timestamptz default now(), primary key(ws, source_key));
alter table canva_assets enable row level security;
create table canva_designs(id bigint generated always as identity primary key, ws bigint not null, campaign_id bigint references campaigns on delete cascade, shortlist_id bigint, quote_id bigint references quotes on delete cascade, brand_template_id text, job_id text, status text default 'in_progress' check (status in ('in_progress','success','failed')), design_id text, title text, edit_url text, view_url text, part int default 1, parts int default 1, error text, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now());
alter table canva_designs enable row level security;
create policy canva_designs_read on canva_designs for select using (has_role(ws, array['owner','pm','ir','finance']::app_role[]));

-- Raporlar (Instagram video sonuçları, geçmiş analizi, yapay zekâ yorumu)
create table reports(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint not null references brands, campaign_id bigint references campaigns on delete set null, title text not null, period_start date, period_end date, notes text, ai_comment jsonb, ai_engine text, ai_model text, ai_at timestamptz, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now());
create table report_posts(id bigint generated always as identity primary key, report_id bigint not null references reports on delete cascade, sort int default 0, url text not null, shortcode text, platform text default 'instagram', influencer_id bigint references influencers on delete set null, handle text, media_type text, posted_at date, views bigint, likes bigint, comments bigint, saves bigint, shares bigint, followers bigint, sources jsonb, fetched_at timestamptz, fetch_error text, created_at timestamptz default now());
create table report_insights(id bigint generated always as identity primary key, ws bigint not null, scope_key text not null, data jsonb not null, engine text, model text, created_by uuid, created_at timestamptz default now());
alter table reports enable row level security; alter table report_posts enable row level security; alter table report_insights enable row level security;
create policy reports_read on reports for select using (has_role(ws, array['owner','pm','ir','finance']::app_role[]));
create policy reports_write on reports for all using (has_role(ws, array['owner','pm','ir']::app_role[])) with check (has_role(ws, array['owner','pm','ir']::app_role[]));
create policy report_posts_read on report_posts for select using (exists (select 1 from reports r where r.id=report_id and has_role(r.ws, array['owner','pm','ir','finance']::app_role[])));
create policy report_posts_write on report_posts for all using (exists (select 1 from reports r where r.id=report_id and has_role(r.ws, array['owner','pm','ir']::app_role[])));
create policy report_insights_read on report_insights for select using (has_role(ws, array['owner','pm','ir','finance']::app_role[]));
create policy report_insights_write on report_insights for insert with check (has_role(ws, array['owner','pm','ir']::app_role[]));

-- Teklif ↔ PDF sunum bağlantısı, Claude bağlantısı anahtarları, Infy Asistan kayıtları
alter table proposals add column if not exists quote_id bigint references quotes on delete set null;
create table api_tokens(id bigint generated always as identity primary key, user_id uuid not null, ws bigint not null, name text, prefix text, token_hash text not null unique, created_at timestamptz default now(), last_used_at timestamptz, revoked_at timestamptz);
create table briefings(id bigint generated always as identity primary key, ws bigint not null, user_id uuid not null, date date not null, text jsonb, engine text, model text, created_at timestamptz default now(), unique(ws, user_id, date));
create table campaign_ideas(id bigint generated always as identity primary key, campaign_id bigint not null references campaigns on delete cascade, data jsonb not null, note text, engine text, model text, created_by uuid, created_at timestamptz default now());
create table brand_digests(id bigint generated always as identity primary key, ws bigint not null, brand_id bigint not null references brands on delete cascade, week_start date, subject text, body text, data jsonb, engine text, model text, created_by uuid, created_at timestamptz default now());
create table mail_triage(id bigint generated always as identity primary key, ws bigint not null, user_id uuid not null, thread_id text not null, data jsonb, created_at timestamptz default now(), unique(ws, user_id, thread_id));
alter table api_tokens enable row level security; alter table briefings enable row level security; alter table campaign_ideas enable row level security; alter table brand_digests enable row level security; alter table mail_triage enable row level security;
create policy api_tokens_own on api_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy briefings_own on briefings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy mail_triage_own on mail_triage for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy campaign_ideas_rw on campaign_ideas for all using (exists (select 1 from campaigns c where c.id=campaign_id and has_role(c.ws, array['owner','pm','ir']::app_role[])));
create policy brand_digests_rw on brand_digests for all using (has_role(ws, array['owner','pm']::app_role[])) with check (has_role(ws, array['owner','pm']::app_role[]));

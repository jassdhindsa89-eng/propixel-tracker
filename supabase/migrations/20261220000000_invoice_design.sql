-- Step 4c: invoice design. Each business can make its invoices look like
-- its own template: logo, two brand colours, payment methods and notes.
-- These live on businesses, so the existing owner-only update policy and
-- member-only read policy cover them.
alter table public.businesses
  add column legal_name text not null default '' check (char_length(legal_name) <= 120),
  add column website text not null default '' check (char_length(website) <= 120),
  add column registration_note text not null default '' check (char_length(registration_note) <= 120),
  add column tagline text not null default '' check (char_length(tagline) <= 200),
  add column brand_color text not null default '' check (brand_color = '' or brand_color ~ '^#[0-9a-f]{6}$'),
  add column accent_color text not null default '' check (accent_color = '' or accent_color ~ '^#[0-9a-f]{6}$'),
  -- A small PNG or JPEG, stored inline (the app shrinks it before saving).
  add column logo_data_url text not null default '' check (
    logo_data_url = ''
    or (char_length(logo_data_url) <= 400000 and logo_data_url ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$')
  ),
  add column payment_methods text not null default '' check (char_length(payment_methods) <= 2000),
  add column invoice_notes text not null default '' check (char_length(invoice_notes) <= 1000);

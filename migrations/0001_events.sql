-- One row per anonymous event. No user IDs, IP addresses or usernames.
CREATE TABLE events (
  day TEXT NOT NULL,      -- YYYY-MM-DD (UTC)
  type TEXT NOT NULL,     -- visit | start | done | example
  page TEXT NOT NULL,     -- home, dashboard, example, or a guide/landing page's path
  source TEXT NOT NULL,   -- utm_source, else the referring site, else 'direct'
  campaign TEXT NOT NULL, -- utm_campaign or ''
  back TEXT NOT NULL,     -- days since this browser last analysed: new | 0 | 1-7 | 8-30 | 30+
  country TEXT NOT NULL,  -- two-letter code from Cloudflare
  platform TEXT NOT NULL,
  mode TEXT NOT NULL
);
CREATE INDEX events_day ON events (day);

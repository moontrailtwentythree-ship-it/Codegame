-- =====================================================================
-- PulseLine US — Supabase Free PostgreSQL Schema (100% Free Tier)
-- Run this once in Supabase -> SQL Editor -> New Query -> Run
-- =====================================================================

CREATE TABLE IF NOT EXISTS pl_accounts (
  username TEXT PRIMARY KEY,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pl_numbers (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES pl_accounts(username) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  area_city TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pl_numbers_user ON pl_numbers(username);

CREATE TABLE IF NOT EXISTS pl_threads (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES pl_accounts(username) ON DELETE CASCADE,
  from_phone TEXT NOT NULL,
  to_phone TEXT NOT NULL,
  to_city TEXT NOT NULL,
  behavior TEXT NOT NULL,           -- 'no_reply' | 'engaged' | 'busy_cutoff'
  cutoff_after INT NOT NULL DEFAULT 2,
  ai_replies_sent INT NOT NULL DEFAULT 0,
  closed BOOLEAN NOT NULL DEFAULT FALSE,
  user_gender TEXT DEFAULT NULL,    -- 'male' | 'female' | NULL
  persona_gender TEXT DEFAULT NULL, -- 'female' | 'male' | NULL
  persona_name TEXT DEFAULT NULL,
  persona_bio TEXT DEFAULT NULL,
  streak_count INT NOT NULL DEFAULT 0,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(username, from_phone, to_phone)
);
CREATE INDEX IF NOT EXISTS idx_pl_threads_user_from ON pl_threads(username, from_phone);

CREATE TABLE IF NOT EXISTS pl_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES pl_threads(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,             -- 'me' | 'them'
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deliver_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_by_user BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_pl_messages_thread ON pl_messages(thread_id, deliver_at);

CREATE TABLE IF NOT EXISTS pl_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

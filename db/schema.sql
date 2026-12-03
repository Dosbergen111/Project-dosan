CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 1000,
  league TEXT NOT NULL DEFAULT 'Silver',
  energy INTEGER NOT NULL DEFAULT 5 CHECK (energy BETWEEN 0 AND 5),
  role TEXT NOT NULL DEFAULT 'user',
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  is_premium BOOLEAN NOT NULL DEFAULT FALSE,
  last_energy_update TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS about TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_data TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_status VARCHAR(20) NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_energy_check;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_energy_check'
      AND conrelid = 'users'::regclass
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_energy_check CHECK (energy BETWEEN 0 AND 999);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_avatar_status_check'
      AND conrelid = 'users'::regclass
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_avatar_status_check
      CHECK (avatar_status IN ('none', 'pending', 'approved', 'rejected'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS globalchat (
  id SERIAL PRIMARY KEY,
  userid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  sentat TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gamehistory (
  id SERIAL PRIMARY KEY,
  userid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  fen TEXT NOT NULL,
  moves TEXT NOT NULL,
  game_mode TEXT,
  player_color TEXT,
  opponent_level INTEGER,
  save_key TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS game_mode TEXT;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS player_color TEXT;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS opponent_level INTEGER;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS save_key TEXT;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS daily_matches (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_date DATE NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  elo INTEGER NOT NULL,
  elo_change INTEGER NOT NULL,
  league TEXT NOT NULL,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, match_date)
);

ALTER TABLE daily_matches ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS puzzles (
  id TEXT PRIMARY KEY,
  fen TEXT NOT NULL,
  moves TEXT NOT NULL,
  rating INTEGER NOT NULL,
  themes TEXT[] NOT NULL DEFAULT '{}',
  popularity INTEGER NOT NULL DEFAULT 0,
  nb_plays INTEGER NOT NULL DEFAULT 0,
  game_url TEXT,
  opening_tags TEXT[] NOT NULL DEFAULT '{}',
  source TEXT NOT NULL CHECK (source IN ('lichess', 'admin')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  solved BOOLEAN NOT NULL,
  time_ms INTEGER NOT NULL CHECK (time_ms >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS puzzle_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL DEFAULT 1200 CHECK (rating BETWEEN 100 AND 4000),
  streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  solved INTEGER NOT NULL DEFAULT 0 CHECK (solved >= 0 AND solved <= attempts),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS puzzle_assignments (
  id BIGSERIAL PRIMARY KEY,
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'solved', 'skipped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS openings (
  id TEXT PRIMARY KEY,
  eco TEXT NOT NULL,
  name TEXT NOT NULL,
  pgn TEXT NOT NULL,
  uci TEXT NOT NULL,
  epd TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS achievements (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  goal INTEGER NOT NULL CHECK (goal > 0)
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL REFERENCES achievements(code) ON DELETE CASCADE,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, code)
);

CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_published BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS rating_history (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  elo INTEGER NOT NULL,
  game_id INTEGER REFERENCES gamehistory(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS energy_spends (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('computer', 'daily', 'online-create', 'online-join')),
  amount INTEGER NOT NULL CHECK (amount IN (0, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, request_key)
);

CREATE TABLE IF NOT EXISTS online_rooms (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'finished')),
  fen TEXT NOT NULL,
  turn TEXT NOT NULL CHECK (turn IN ('white', 'black')),
  moves_json JSONB NOT NULL DEFAULT '[]',
  white_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  black_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  white_token TEXT NOT NULL,
  black_token TEXT,
  winner TEXT CHECK (winner IN ('white', 'black', 'draw')),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  white_username TEXT NOT NULL DEFAULT 'Гость',
  black_username TEXT,
  white_last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  black_last_seen_at TIMESTAMPTZ,
  draw_offered_by TEXT CHECK (draw_offered_by IN ('white', 'black')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_elo ON users (elo DESC);
CREATE INDEX IF NOT EXISTS idx_globalchat_userid ON globalchat (userid);
CREATE INDEX IF NOT EXISTS idx_globalchat_sentat ON globalchat (sentat DESC);
CREATE INDEX IF NOT EXISTS idx_gamehistory_user_created_at
  ON gamehistory (userid, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gamehistory_user_save_key
  ON gamehistory (userid, save_key) WHERE save_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_daily_matches_match_date ON daily_matches (match_date);
CREATE INDEX IF NOT EXISTS idx_puzzles_rating ON puzzles (rating);
CREATE INDEX IF NOT EXISTS idx_puzzles_themes ON puzzles USING GIN (themes);
CREATE UNIQUE INDEX IF NOT EXISTS idx_puzzles_unique_fen_moves ON puzzles (fen, moves);
CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_user_created_at
  ON puzzle_attempts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_puzzle_assignments_user_status
  ON puzzle_assignments (user_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_puzzle_assignments_pending
  ON puzzle_assignments (puzzle_id, user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_puzzle_assignments_puzzle_status
  ON puzzle_assignments (puzzle_id, status);
CREATE INDEX IF NOT EXISTS idx_puzzle_stats_rating ON puzzle_stats (rating DESC);
CREATE INDEX IF NOT EXISTS idx_openings_eco ON openings (eco);
CREATE INDEX IF NOT EXISTS idx_openings_name ON openings (name);
CREATE INDEX IF NOT EXISTS idx_user_achievements_user
  ON user_achievements (user_id, earned_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_published
  ON news (published_at DESC) WHERE is_published = TRUE;
CREATE INDEX IF NOT EXISTS idx_rating_history_user_created_at
  ON rating_history (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_online_rooms_status_updated_at
  ON online_rooms (status, updated_at DESC);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE globalchat ENABLE ROW LEVEL SECURITY;
ALTER TABLE gamehistory ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE puzzle_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE puzzle_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE puzzle_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE news ENABLE ROW LEVEL SECURITY;
ALTER TABLE rating_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_spends ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_rooms ENABLE ROW LEVEL SECURITY;

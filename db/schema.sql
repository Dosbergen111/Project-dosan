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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS game_mode TEXT;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS player_color TEXT;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS opponent_level INTEGER;
ALTER TABLE gamehistory ADD COLUMN IF NOT EXISTS save_key TEXT;

CREATE TABLE IF NOT EXISTS daily_matches (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_date DATE NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  elo INTEGER NOT NULL,
  elo_change INTEGER NOT NULL,
  league TEXT NOT NULL,
  PRIMARY KEY (user_id, match_date)
);

CREATE INDEX IF NOT EXISTS idx_users_elo ON users (elo DESC);
CREATE INDEX IF NOT EXISTS idx_globalchat_userid ON globalchat (userid);
CREATE INDEX IF NOT EXISTS idx_globalchat_sentat ON globalchat (sentat DESC);
CREATE INDEX IF NOT EXISTS idx_gamehistory_user_created_at
  ON gamehistory (userid, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gamehistory_user_save_key
  ON gamehistory (userid, save_key) WHERE save_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_daily_matches_match_date ON daily_matches (match_date);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE globalchat ENABLE ROW LEVEL SECURITY;
ALTER TABLE gamehistory ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_matches ENABLE ROW LEVEL SECURITY;

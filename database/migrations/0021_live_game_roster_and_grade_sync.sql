-- Migration 0019: Link graded activities to live game sessions and track question set IDs on live games

ALTER TABLE live_games
  ADD COLUMN IF NOT EXISTS set_id VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_live_games_teacher_set
  ON live_games (teacher_id, set_id);

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS live_game_id BIGINT REFERENCES live_games(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_activities_live_game_id
  ON activities (live_game_id);

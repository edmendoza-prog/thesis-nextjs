-- Migration 0022: Persist participation mode and team assignments for live games

ALTER TABLE live_games
  ADD COLUMN IF NOT EXISTS participation_mode VARCHAR(20) NOT NULL DEFAULT 'teams';

ALTER TABLE live_games
  ADD COLUMN IF NOT EXISTS teams_config JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE live_game_results
  ADD COLUMN IF NOT EXISTS team_id VARCHAR(64);

ALTER TABLE live_game_results
  ADD COLUMN IF NOT EXISTS team_name VARCHAR(120);

-- Pins are account preferences, never membership or permission grants.
ALTER TABLE user_preferences ADD COLUMN pinned_spaces TEXT[] NOT NULL DEFAULT '{}';

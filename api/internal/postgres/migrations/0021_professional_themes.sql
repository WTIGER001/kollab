ALTER TABLE user_preferences
    DROP CONSTRAINT user_preferences_theme_preset_check,
    ADD CONSTRAINT user_preferences_theme_preset_check
        CHECK (theme_preset IN ('default', 'fjord', 'editorial', 'grove', 'neobrutal', 'iris', 'workbench', 'bordeaux', 'cobalt', 'dune'));

-- Only upgrade the untouched seed. A change in either mode preserves the entire pair.
UPDATE workspace_themes
SET light_mode = '{"primary":"#345b89","secondary":"#49667d","accent":"#216d72","background":"#f5f7fa","paper":"#ffffff","border":"#d6dee7","textPrimary":"#182637","textSecondary":"#526176"}'::jsonb,
    dark_mode = '{"primary":"#94bcea","secondary":"#a1b4c8","accent":"#79ccc3","background":"#151b24","paper":"#202936","border":"#374558","textPrimary":"#e9eff7","textSecondary":"#afbed0"}'::jsonb
WHERE id = 'theme_default' AND is_default
  AND light_mode = '{"primary":"#8b5cf6","secondary":"#6366f1","background":"#f8fafc","paper":"#ffffff","textPrimary":"#0f172a","textSecondary":"#475569","border":"#e2e8f0","accent":"#3b82f6"}'::jsonb
  AND dark_mode = '{"primary":"#5b5bd6","secondary":"#6366f1","background":"#15171c","paper":"#20232b","textPrimary":"#ffffff","textSecondary":"#cbd5e1","border":"#334155","accent":"#3b82f6"}'::jsonb;

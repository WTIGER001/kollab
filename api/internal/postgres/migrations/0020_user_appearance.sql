ALTER TABLE user_preferences
    ADD COLUMN theme_preset TEXT NOT NULL DEFAULT 'default'
        CHECK (theme_preset IN ('default', 'workbench', 'editorial', 'neobrutal')),
    ADD COLUMN compact_pages BOOLEAN NOT NULL DEFAULT FALSE;

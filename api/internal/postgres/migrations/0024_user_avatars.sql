-- Keep thumbnails out of the identity row refreshed on each OIDC request.
CREATE TABLE user_avatars (
    user_id VARCHAR(255) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    png BYTEA NOT NULL CHECK (octet_length(png) BETWEEN 1 AND 196608)
);

CREATE TRIGGER log_user_avatars AFTER INSERT OR UPDATE OR DELETE ON user_avatars
    FOR EACH ROW EXECUTE FUNCTION log_db_operation();

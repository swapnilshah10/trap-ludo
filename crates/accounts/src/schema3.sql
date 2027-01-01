-- Version 3. Only adds: tokens per player. Every game before it had 2, and the
-- program of version 2 still works with this schema.

ALTER TABLE games
    ADD COLUMN pieces smallint NOT NULL DEFAULT 2 CHECK (pieces BETWEEN 1 AND 4);

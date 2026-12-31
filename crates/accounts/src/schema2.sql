-- Version 2. Every new column has a default or may be NULL, and nothing old
-- changes, so the program of version 1 still works with this schema.

ALTER TABLE games
    ADD COLUMN length text NOT NULL DEFAULT 'normal' CHECK (length IN ('normal', 'blitz')),
    ADD COLUMN teams  boolean NOT NULL DEFAULT false,
    ADD COLUMN traps  text NOT NULL DEFAULT 'classic' CHECK (traps IN ('classic', 'mixed'));

ALTER TABLE game_players
    ADD COLUMN fakes_believed integer NOT NULL DEFAULT 0,
    -- NULL in rows of version 1: there the winner is the one with place 1. Not
    -- called "won": the stats query of version 1 uses that name for itself.
    ADD COLUMN is_winner      boolean,
    -- How often the trap of seat 0, 1, 2 and 3 caught this seat. NULL in rows
    -- of version 1: there it is counted from games.events.
    ADD COLUMN trapped_by     integer[];

-- The first finished run of each person and board. Without a person it is gone.
CREATE TABLE daily_runs (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    number      integer NOT NULL CHECK (number > 0),
    user_id     bigint REFERENCES users ON DELETE CASCADE,
    guest_id    bigint REFERENCES guests ON DELETE CASCADE,
    rolls       integer NOT NULL CHECK (rolls > 0),
    seconds     integer NOT NULL,
    finished_at timestamptz NOT NULL,
    CHECK (num_nonnulls(user_id, guest_id) = 1),
    UNIQUE (user_id, number),
    UNIQUE (guest_id, number)
);
CREATE INDEX daily_runs_number ON daily_runs (number, rolls);

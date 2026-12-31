-- Version 1. Later changes are new files, see MIGRATIONS in db.rs.

CREATE TABLE users (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    google_sub   text NOT NULL UNIQUE,
    email        text NOT NULL,
    name         text NOT NULL,
    picture      text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
    token_hash bytea PRIMARY KEY CHECK (length(token_hash) = 32),
    user_id    bigint NOT NULL REFERENCES users ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- One browser. After sign-in it belongs to that account and never to another.
CREATE TABLE guests (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_hash      bytea NOT NULL UNIQUE CHECK (length(id_hash) = 32),
    user_id      bigint REFERENCES users ON DELETE SET NULL,
    -- The account was deleted. A game that was still running must not store
    -- the name again.
    forgotten    boolean NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guests_user ON guests (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE games (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Made when the game was queued, so saving it again changes nothing.
    save_key     bytea NOT NULL UNIQUE,
    mode         text NOT NULL CHECK (mode IN ('online', 'local')),
    game_no      integer NOT NULL,
    started_at   timestamptz NOT NULL,
    ended_at     timestamptz NOT NULL,
    seconds      integer NOT NULL CHECK (seconds >= 0),
    finished     boolean NOT NULL,
    winner_seat  smallint,
    player_count smallint NOT NULL,
    markers      jsonb NOT NULL,
    events       jsonb NOT NULL
);

CREATE TABLE game_players (
    game_id         bigint NOT NULL REFERENCES games ON DELETE CASCADE,
    seat            smallint NOT NULL,
    name            text NOT NULL,
    bot             text CHECK (bot IN ('easy', 'medium', 'hard')),
    -- At most one of the two is set.
    user_id         bigint REFERENCES users ON DELETE SET NULL,
    guest_id        bigint REFERENCES guests ON DELETE SET NULL,
    place           smallint,
    final_progress  smallint NOT NULL,
    rolls           integer NOT NULL,
    sixes           integer NOT NULL,
    traps_landed    integer NOT NULL,
    times_trapped   integer NOT NULL,
    fakes           integer NOT NULL,
    captures        integer NOT NULL,
    times_captured  integer NOT NULL,
    snakes          integer NOT NULL,
    ladders         integer NOT NULL,
    bonus_rolls     integer NOT NULL,
    autopilot_turns integer NOT NULL,
    left_early      boolean NOT NULL,
    PRIMARY KEY (game_id, seat)
);
CREATE INDEX game_players_user ON game_players (user_id, game_id DESC) WHERE user_id IS NOT NULL;
CREATE INDEX game_players_guest ON game_players (guest_id, game_id DESC) WHERE guest_id IS NOT NULL;

CREATE TABLE track_events (
    id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    guest_id bigint REFERENCES guests ON DELETE CASCADE,
    day      date NOT NULL,
    name     text NOT NULL,
    value    text,
    device   text NOT NULL CHECK (device IN ('phone', 'tablet', 'desktop'))
);
CREATE INDEX track_events_day ON track_events (day, name);
CREATE INDEX track_events_guest ON track_events (guest_id) WHERE guest_id IS NOT NULL;

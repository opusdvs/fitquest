-- +goose Up
CREATE TABLE workouts (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES accounts (id),
    started_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);

CREATE INDEX workouts_history_idx ON workouts (owner_id, started_at DESC, id DESC);

CREATE TABLE workout_exercises (
    id uuid PRIMARY KEY,
    workout_id uuid NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    exercise_id uuid NOT NULL CONSTRAINT workout_exercises_catalog_fk REFERENCES exercises (id),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND btrim(name) <> ''),
    type text NOT NULL CHECK (type IN ('strength', 'cardio')),
    position integer NOT NULL CHECK (position >= 0),
    UNIQUE (workout_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX workout_exercises_catalog_idx ON workout_exercises (exercise_id);

CREATE TABLE workout_sets (
    id uuid PRIMARY KEY,
    workout_exercise_id uuid NOT NULL REFERENCES workout_exercises (id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 0),
    repetitions integer,
    weight_grams integer,
    duration_seconds integer,
    distance_meters integer,
    UNIQUE (workout_exercise_id, position),
    CHECK (
        (
            repetitions IS NOT NULL AND repetitions BETWEEN 1 AND 10000
            AND weight_grams IS NOT NULL AND weight_grams BETWEEN 0 AND 2000000
            AND duration_seconds IS NULL AND distance_meters IS NULL
        )
        OR (
            repetitions IS NULL AND weight_grams IS NULL
            AND duration_seconds IS NOT NULL AND duration_seconds BETWEEN 1 AND 604800
            AND (distance_meters IS NULL OR distance_meters BETWEEN 0 AND 1000000)
        )
    )
);

-- +goose Down
DROP TABLE workout_sets;
DROP TABLE workout_exercises;
DROP TABLE workouts;

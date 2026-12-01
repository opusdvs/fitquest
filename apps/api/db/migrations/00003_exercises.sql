-- +goose Up
CREATE TABLE exercise_categories (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE TABLE exercises (
    id uuid PRIMARY KEY,
    category_id uuid NOT NULL CONSTRAINT exercises_category_fk REFERENCES exercise_categories (id),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120 AND btrim(name) <> ''),
    type text NOT NULL CHECK (type IN ('strength', 'cardio')),
    owner_id uuid CONSTRAINT exercises_owner_fk REFERENCES accounts (id)
);

CREATE INDEX exercises_owner_id_idx ON exercises (owner_id);
CREATE INDEX exercises_category_id_idx ON exercises (category_id);

INSERT INTO exercise_categories (id, code, name) VALUES
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0020', 'upper-body', 'Верх тела'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0040', 'lower-body', 'Низ тела'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0041', 'cardio', 'Кардио');

INSERT INTO exercises (id, category_id, name, type) VALUES
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0042', '38f6197a-d7a3-479c-b99b-e9ed0d7f0020', 'Жим гантелей', 'strength'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0043', '38f6197a-d7a3-479c-b99b-e9ed0d7f0020', 'Подтягивания', 'strength'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0044', '38f6197a-d7a3-479c-b99b-e9ed0d7f0040', 'Приседания', 'strength'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0045', '38f6197a-d7a3-479c-b99b-e9ed0d7f0040', 'Выпады', 'strength'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0046', '38f6197a-d7a3-479c-b99b-e9ed0d7f0041', 'Бег', 'cardio'),
    ('38f6197a-d7a3-479c-b99b-e9ed0d7f0047', '38f6197a-d7a3-479c-b99b-e9ed0d7f0041', 'Велотренажёр', 'cardio');

-- +goose Down
DROP TABLE exercises;
DROP TABLE exercise_categories;

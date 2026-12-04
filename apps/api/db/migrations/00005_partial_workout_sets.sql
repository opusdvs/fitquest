-- +goose Up
ALTER TABLE workout_sets DROP CONSTRAINT workout_sets_check,
    ADD CONSTRAINT workout_sets_metrics_check CHECK (
        repetitions BETWEEN 1 AND 10000
        AND weight_grams BETWEEN 0 AND 2000000
        AND duration_seconds BETWEEN 1 AND 604800
        AND distance_meters BETWEEN 0 AND 1000000
        AND ((duration_seconds IS NULL AND distance_meters IS NULL)
            OR (repetitions IS NULL AND weight_grams IS NULL))
    );

-- +goose Down
LOCK TABLE workout_exercises, workout_sets IN ACCESS EXCLUSIVE MODE;
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (
        SELECT FROM workout_exercises e LEFT JOIN workout_sets s ON s.workout_exercise_id = e.id
        WHERE s.id IS NULL
           OR (e.type = 'strength' AND (s.repetitions IS NULL OR s.weight_grams IS NULL))
           OR (e.type = 'cardio' AND s.duration_seconds IS NULL)
    ) THEN
        RAISE EXCEPTION 'Cannot downgrade: workouts contain exercises without sets or incomplete sets';
    END IF;
END;
$$;
-- +goose StatementEnd
ALTER TABLE workout_sets DROP CONSTRAINT workout_sets_metrics_check,
    ADD CONSTRAINT workout_sets_check CHECK (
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
    );

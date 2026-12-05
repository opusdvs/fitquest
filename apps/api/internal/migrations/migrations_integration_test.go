//go:build integration

package migrations_test

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type migrationTest struct {
	t      *testing.T
	conn   *pgx.Conn
	dsn    string
	schema string
}

func newMigrationTest(t *testing.T) migrationTest {
	t.Helper()
	dsn := os.Getenv("FITQUEST_TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("FITQUEST_TEST_DATABASE_URL must point to a dedicated test database")
	}
	config, err := pgx.ParseConfig(dsn)
	if err != nil {
		t.Fatal("cannot configure test database")
	}
	if config.RuntimeParams["options"] != "" || config.RuntimeParams["search_path"] != "" {
		t.Fatal("test database connection must not override the migration search path")
	}
	conn, err := pgx.Connect(t.Context(), dsn)
	if err != nil {
		t.Fatal("cannot connect to test database")
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })

	schema := "migration_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	identifier := pgx.Identifier{schema}.Sanitize()
	if _, err := conn.Exec(t.Context(), "CREATE SCHEMA "+identifier); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := conn.Exec(context.Background(), "DROP SCHEMA "+identifier+" CASCADE"); err != nil {
			t.Errorf("remove test schema: %v", err)
		}
	})
	if _, err := conn.Exec(t.Context(), "SET search_path TO "+identifier); err != nil {
		t.Fatal(err)
	}
	return migrationTest{t: t, conn: conn, dsn: dsn, schema: schema}
}

func (m migrationTest) runGoose(allowReset bool, expectFailure string, args ...string) {
	m.t.Helper()
	commandArgs := append([]string{"tool", "goose", "-dir", "../../db/migrations", "postgres", m.dsn}, args...)
	cmd := exec.CommandContext(m.t.Context(), "go", commandArgs...)
	options := "-c search_path=" + m.schema
	if allowReset {
		options += " -c fitquest.allow_catalog_reset=on"
	}
	cmd.Env = append(os.Environ(), "PGOPTIONS="+options)
	output, err := cmd.CombinedOutput()
	// The URL may contain credentials, so never print CLI output.
	if expectFailure != "" {
		if err == nil || !strings.Contains(string(output), expectFailure) {
			m.t.Fatalf("goose %s did not refuse as expected (output omitted)", strings.Join(args, " "))
		}
		return
	}
	if err != nil {
		m.t.Fatalf("goose %s failed: %v (output omitted)", strings.Join(args, " "), err)
	}
	if len(output) == 0 {
		m.t.Fatal("goose produced no output")
	}
}

func (m migrationTest) exec(sql string, args ...any) {
	m.t.Helper()
	if _, err := m.conn.Exec(m.t.Context(), sql, args...); err != nil {
		m.t.Fatal(err)
	}
}

func (m migrationTest) assertCount(want int, sql string, args ...any) {
	m.t.Helper()
	var count int
	if err := m.conn.QueryRow(m.t.Context(), sql, args...).Scan(&count); err != nil {
		m.t.Fatal(err)
	}
	if count != want {
		m.t.Fatalf("count = %d, want %d for %s", count, want, sql)
	}
}

func (m migrationTest) createAccount() string {
	m.t.Helper()
	accountID := uuid.NewString()
	m.exec(`INSERT INTO accounts (id, email, normalized_email, time_zone)
		VALUES ($1, 'migration@example.test', 'migration@example.test', 'UTC')`, accountID)
	return accountID
}

func TestMigrationsUpgradeAndRollback(t *testing.T) {
	m := newMigrationTest(t)
	m.runGoose(false, "", "up-to", "2")
	accountID := m.createAccount()
	m.runGoose(false, "", "up-to", "5")
	m.runGoose(false, "", "up-to", "5")
	assertMigrationState(t, m.conn, accountID, true)

	m.runGoose(false, "", "down-to", "2")
	assertMigrationState(t, m.conn, accountID, false)
	m.runGoose(false, "", "up-to", "5")
	assertMigrationState(t, m.conn, accountID, true)
}

func TestCatalogMigrationCleanInstall(t *testing.T) {
	m := newMigrationTest(t)
	m.runGoose(false, "", "up")
	m.runGoose(false, "", "up")
	m.assertCatalog()
	m.assertExerciseDetails()
}

func TestCatalogMigrationRequiresApprovalForEachKindOfUserData(t *testing.T) {
	t.Run("personal exercise without workout", func(t *testing.T) {
		m := newMigrationTest(t)
		m.runGoose(false, "", "up-to", "5")
		accountID := m.createAccount()
		personalID := uuid.NewString()
		m.exec(`INSERT INTO exercises (id, category_id, name, type, owner_id)
			VALUES ($1, '38f6197a-d7a3-479c-b99b-e9ed0d7f0020', 'Личное упражнение', 'strength', $2)`,
			personalID, accountID)

		m.assertCount(0, "SELECT count(*) FROM workout_exercises")
		m.runGoose(false, "Catalog reset will delete", "up-to", "6")
		m.assertCount(7, "SELECT count(*) FROM exercises")
		m.assertCount(1, "SELECT count(*) FROM exercises WHERE id = $1 AND owner_id = $2", personalID, accountID)

		m.runGoose(true, "", "up-to", "6")
		m.assertCatalog()
		m.assertCount(0, "SELECT count(*) FROM exercises WHERE owner_id IS NOT NULL")
		m.assertCount(1, "SELECT count(*) FROM accounts WHERE id = $1", accountID)
	})

	t.Run("workout with shared exercise only", func(t *testing.T) {
		m := newMigrationTest(t)
		m.runGoose(false, "", "up-to", "5")
		accountID := m.createAccount()
		workoutID := uuid.NewString()
		m.exec(`INSERT INTO workouts (id, owner_id, started_at, created_at, updated_at)
			VALUES ($1, $2, now(), now(), now())`, workoutID, accountID)
		m.exec(`INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
			VALUES ($1, $2, '38f6197a-d7a3-479c-b99b-e9ed0d7f0042', 'Жим гантелей', 'strength', 0)`,
			uuid.NewString(), workoutID)

		m.assertCount(0, "SELECT count(*) FROM exercises WHERE owner_id IS NOT NULL")
		m.runGoose(false, "Catalog reset will delete", "up-to", "6")
		m.assertCount(6, "SELECT count(*) FROM exercises")
		m.assertCount(1, "SELECT count(*) FROM workouts WHERE id = $1 AND owner_id = $2", workoutID, accountID)
		m.assertCount(1, "SELECT count(*) FROM workout_exercises WHERE workout_id = $1", workoutID)

		m.runGoose(true, "", "up-to", "6")
		m.assertCatalog()
		m.assertCount(0, "SELECT count(*) FROM workouts")
		m.assertCount(0, "SELECT count(*) FROM workout_exercises")
		m.assertCount(1, "SELECT count(*) FROM accounts WHERE id = $1", accountID)
	})
}

func TestCatalogMigrationRequiresApprovalAndPreservesEmptyWorkouts(t *testing.T) {
	m := newMigrationTest(t)
	m.runGoose(false, "", "up-to", "5")
	accountID := m.createAccount()
	personalID := uuid.NewString()
	oldWorkoutID, sharedWorkoutID, emptyWorkoutID := uuid.NewString(), uuid.NewString(), uuid.NewString()
	workoutExerciseID := uuid.NewString()
	m.exec(`INSERT INTO exercises (id, category_id, name, type, owner_id)
		VALUES ($1, '38f6197a-d7a3-479c-b99b-e9ed0d7f0020', 'Личное упражнение', 'strength', $2)`,
		personalID, accountID)
	m.exec(`INSERT INTO workouts (id, owner_id, started_at, created_at, updated_at)
		VALUES ($1, $4, now(), now(), now()), ($2, $4, now(), now(), now()), ($3, $4, now(), now(), now())`,
		oldWorkoutID, sharedWorkoutID, emptyWorkoutID, accountID)
	m.exec(`INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
		VALUES ($1, $2, $3, 'Личное упражнение', 'strength', 0)`,
		workoutExerciseID, oldWorkoutID, personalID)
	m.exec(`INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
		VALUES ($1, $2, '38f6197a-d7a3-479c-b99b-e9ed0d7f0042', 'Жим гантелей', 'strength', 0)`,
		uuid.NewString(), sharedWorkoutID)
	m.exec(`INSERT INTO workout_sets (id, workout_exercise_id, position, repetitions, weight_grams)
		VALUES ($1, $2, 0, 10, 5000)`, uuid.NewString(), workoutExerciseID)

	m.runGoose(false, "Catalog reset will delete", "up-to", "6")
	m.assertCount(7, "SELECT count(*) FROM exercises")
	m.assertCount(3, "SELECT count(*) FROM workouts")
	m.assertCount(1, "SELECT count(*) FROM workout_sets")

	m.runGoose(true, "", "up-to", "6")
	m.assertCatalog()
	m.assertCount(1, "SELECT count(*) FROM accounts WHERE id = $1", accountID)
	m.assertCount(1, "SELECT count(*) FROM workouts")
	m.assertCount(1, "SELECT count(*) FROM workouts WHERE id = $1 AND owner_id = $2", emptyWorkoutID, accountID)
	m.assertCount(0, "SELECT count(*) FROM workout_exercises")
	m.assertCount(0, "SELECT count(*) FROM workout_sets")
	m.assertCount(0, "SELECT count(*) FROM exercises WHERE id = $1 OR owner_id IS NOT NULL", personalID)
	m.assertCount(0, "SELECT count(*) FROM exercise_categories WHERE code IN ('upper-body', 'lower-body')")
	m.assertCount(0, "SELECT count(*) FROM exercises WHERE id = '38f6197a-d7a3-479c-b99b-e9ed0d7f0042'")

	m.runGoose(false, "Catalog reset is irreversible", "down")
	m.assertCatalog()

	// Rerun only the seed, not the reset, after creating new user data.
	newPersonalID := uuid.NewString()
	m.exec(`INSERT INTO exercises (id, category_id, name, type, owner_id)
		SELECT $1, id, 'Новое личное упражнение', 'strength', $2 FROM exercise_categories WHERE code = 'chest'`,
		newPersonalID, accountID)
	m.exec(`INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
		VALUES ($1, $2, $3, 'Новое личное упражнение', 'strength', 0)`,
		uuid.NewString(), emptyWorkoutID, newPersonalID)
	m.exec(`INSERT INTO exercise_favorites(account_id, exercise_id)
		VALUES ($1, $2)`, accountID, newPersonalID)
	seed := catalogSeed(t)
	m.exec(seed)
	m.exec(seed)
	m.runGoose(false, "", "up-to", "6")
	m.assertCatalog()
	m.assertCount(301, "SELECT count(*) FROM exercises")
	m.assertCount(1, "SELECT count(*) FROM exercises WHERE id = $1 AND owner_id = $2", newPersonalID, accountID)
	m.assertCount(1, "SELECT count(*) FROM workout_exercises WHERE exercise_id = $1", newPersonalID)
	m.assertCount(1, "SELECT count(*) FROM exercise_favorites WHERE account_id = $1 AND exercise_id = $2", accountID, newPersonalID)

	// Both foreign keys clean up favorites; account/workout deletion still follows existing order.
	m.exec("DELETE FROM workouts WHERE id = $1", emptyWorkoutID)
	m.exec("DELETE FROM exercises WHERE id = $1", newPersonalID)
	m.assertCount(0, "SELECT count(*) FROM exercise_favorites")
	m.exec(`INSERT INTO exercise_favorites(account_id, exercise_id)
		VALUES ($1, '50fcfdbe-c90f-5eef-bc04-cc794b1f0330')`, accountID)
	m.exec("DELETE FROM accounts WHERE id = $1", accountID)
	m.assertCount(0, "SELECT count(*) FROM exercise_favorites")
}

func catalogSeed(t *testing.T) string {
	t.Helper()
	migration, err := os.ReadFile("../../db/migrations/00006_exercise_catalog.sql")
	if err != nil {
		t.Fatal(err)
	}
	_, seed, ok := strings.Cut(string(migration), "-- BEGIN CATALOG SEED")
	if !ok {
		t.Fatal("missing catalog seed start marker")
	}
	seed, _, ok = strings.Cut(seed, "-- END CATALOG SEED")
	if !ok {
		t.Fatal("missing catalog seed end marker")
	}
	return seed
}

func TestExerciseDetailsMigrationPreservesUserData(t *testing.T) {
	m := newMigrationTest(t)
	m.runGoose(false, "", "up-to", "6")
	accountID := m.createAccount()
	personalID, workoutID := uuid.NewString(), uuid.NewString()
	exerciseID, setID := uuid.NewString(), uuid.NewString()
	const presetID = "50fcfdbe-c90f-5eef-bc04-cc794b1f0330"
	m.exec(`INSERT INTO exercises (id, category_id, name, type, owner_id)
		SELECT $1, id, 'Личный жим', 'strength', $2 FROM exercise_categories WHERE code = 'chest'`,
		personalID, accountID)
	m.exec(`INSERT INTO exercise_favorites(account_id, exercise_id) VALUES ($1, $2), ($1, $3)`,
		accountID, personalID, presetID)
	m.exec(`INSERT INTO workouts (id, owner_id, started_at, created_at, updated_at)
		VALUES ($1, $2, now(), now(), now())`, workoutID, accountID)
	m.exec(`INSERT INTO workout_exercises (id, workout_id, exercise_id, name, type, position)
		VALUES ($1, $2, $3, 'Личный жим', 'strength', 0)`, exerciseID, workoutID, personalID)
	m.exec(`INSERT INTO workout_sets (id, workout_exercise_id, position, repetitions, weight_grams)
		VALUES ($1, $2, 0, 10, 5000)`, setID, exerciseID)

	assertUserData := func() {
		t.Helper()
		m.assertCatalog()
		m.assertCount(301, "SELECT count(*) FROM exercises")
		m.assertCount(1, "SELECT count(*) FROM accounts WHERE id = $1", accountID)
		m.assertCount(1, "SELECT count(*) FROM exercises WHERE id = $1 AND owner_id = $2", personalID, accountID)
		m.assertCount(2, "SELECT count(*) FROM exercise_favorites WHERE account_id = $1", accountID)
		m.assertCount(1, "SELECT count(*) FROM workouts WHERE id = $1 AND owner_id = $2", workoutID, accountID)
		m.assertCount(1, `SELECT count(*) FROM workout_exercises
			WHERE id = $1 AND workout_id = $2 AND exercise_id = $3 AND position = 0`, exerciseID, workoutID, personalID)
		m.assertCount(1, `SELECT count(*) FROM workout_sets
			WHERE id = $1 AND workout_exercise_id = $2 AND repetitions = 10 AND weight_grams = 5000`,
			setID, exerciseID)
	}

	m.runGoose(false, "", "up-to", "7")
	m.runGoose(false, "", "up-to", "7")
	assertUserData()
	m.assertExerciseDetails()
	m.runGoose(false, "", "down-to", "6")
	assertUserData()
	m.assertCount(0, `SELECT count(*) FROM pg_tables
		WHERE schemaname = current_schema() AND tablename IN ('exercise_details', 'exercise_related')`)
	m.runGoose(false, "", "up-to", "7")
	assertUserData()
	m.assertExerciseDetails()
}

func (m migrationTest) assertExerciseDetails() {
	m.t.Helper()
	m.assertCount(300, "SELECT count(*) FROM exercise_details")
	m.assertCount(0, `SELECT count(*) FROM exercises e LEFT JOIN exercise_details d ON d.exercise_id = e.id
		WHERE e.owner_id IS NULL AND d.exercise_id IS NULL`)
	m.assertCount(0, `SELECT count(*) FROM exercise_details d JOIN exercises e ON e.id = d.exercise_id
		WHERE e.owner_id IS NOT NULL`)
	m.assertCount(300, "SELECT count(DISTINCT exercise_id) FROM exercise_related")
}

func (m migrationTest) assertCatalog() {
	m.t.Helper()
	m.assertCount(13, "SELECT count(*) FROM exercise_categories")
	m.assertCount(13, "SELECT count(DISTINCT category_id) FROM exercises WHERE owner_id IS NULL")
	m.assertCount(300, "SELECT count(*) FROM exercises WHERE owner_id IS NULL")
	m.assertCount(280, "SELECT count(*) FROM exercises WHERE type = 'strength' AND owner_id IS NULL")
	m.assertCount(20, "SELECT count(*) FROM exercises WHERE type = 'cardio' AND owner_id IS NULL")
	m.assertCount(300,
		"SELECT count(DISTINCT replace(lower(btrim(name)), 'ё', 'е')) FROM exercises WHERE owner_id IS NULL")
	m.assertCount(8, `SELECT count(DISTINCT unnest_equipment) FROM exercises
		CROSS JOIN LATERAL unnest(equipment) AS unnest_equipment WHERE owner_id IS NULL`)
	m.assertCount(2, "SELECT count(DISTINCT movement_type) FROM exercises WHERE owner_id IS NULL")
	m.assertCount(0, `SELECT count(*) FROM exercises WHERE owner_id IS NULL
		AND (cardinality(alternatives) = 0 OR cardinality(equipment) = 0)`)
	m.assertCount(0, "SELECT count(*) FROM exercises WHERE type = 'cardio' AND movement_type IS NOT NULL")
	m.assertCount(1, `SELECT count(*) FROM exercises
		WHERE id = '50fcfdbe-c90f-5eef-bc04-cc794b1f0330' AND name = 'Жим гантелей лёжа'`)
}

func assertMigrationState(t *testing.T, conn *pgx.Conn, accountID string, catalogExists bool) {
	t.Helper()
	var accounts int
	if err := conn.QueryRow(t.Context(), "SELECT count(*) FROM accounts WHERE id = $1", accountID).Scan(&accounts); err != nil {
		t.Fatal(err)
	}
	if accounts != 1 {
		t.Fatalf("account count = %d, want 1", accounts)
	}
	for _, table := range []string{"exercises", "workouts", "workout_exercises", "workout_sets"} {
		var tableExists bool
		if err := conn.QueryRow(t.Context(), "SELECT to_regclass($1) IS NOT NULL", table).Scan(&tableExists); err != nil {
			t.Fatal(err)
		}
		if tableExists != catalogExists {
			t.Fatalf("table %s exists = %v, want %v", table, tableExists, catalogExists)
		}
	}
	if !catalogExists {
		return
	}
	for _, check := range []struct {
		table string
		want  int
	}{{table: "exercise_categories", want: 3}, {table: "exercises", want: 6}} {
		var count int
		query := fmt.Sprintf("SELECT count(*) FROM %s", pgx.Identifier{check.table}.Sanitize())
		if err := conn.QueryRow(t.Context(), query).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != check.want {
			t.Errorf("%s count = %d, want %d", check.table, count, check.want)
		}
	}
}

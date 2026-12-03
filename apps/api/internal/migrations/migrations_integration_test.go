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

func TestMigrationsUpgradeAndRollback(t *testing.T) {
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

	runGoose := func(args ...string) {
		t.Helper()
		commandArgs := append([]string{"tool", "goose", "-dir", "../../db/migrations", "postgres", dsn}, args...)
		cmd := exec.CommandContext(t.Context(), "go", commandArgs...)
		cmd.Env = append(os.Environ(), "PGOPTIONS=-c search_path="+schema)
		if output, err := cmd.CombinedOutput(); err != nil {
			// The connection URL may contain credentials, so do not print tool output.
			t.Fatalf("goose %s failed: %v (output omitted)", strings.Join(args, " "), err)
		} else if len(output) == 0 {
			t.Fatal("goose produced no output")
		}
	}

	runGoose("up-to", "2")
	accountID := uuid.NewString()
	_, err = conn.Exec(t.Context(), `INSERT INTO accounts (id, email, normalized_email, time_zone)
		VALUES ($1, 'migration@example.test', 'migration@example.test', 'UTC')`, accountID)
	if err != nil {
		t.Fatal(err)
	}
	runGoose("up")
	runGoose("up")
	assertMigrationState(t, conn, accountID, true)

	runGoose("down-to", "2")
	assertMigrationState(t, conn, accountID, false)
	runGoose("up")
	assertMigrationState(t, conn, accountID, true)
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

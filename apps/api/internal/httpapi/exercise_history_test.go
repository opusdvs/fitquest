package httpapi

import (
	"testing"
	"time"
)

func TestExerciseHistoryFilters(t *testing.T) {
	const id = "38f6197a-d7a3-479c-b99b-e9ed0d7f0042"
	filter, limit, err := exerciseHistoryQuery(id, "before=2026-12-01T22:00:00%2B02:00&excludeWorkoutId="+id+"&limit=1")
	if err != nil || limit != 1 || filter.ExcludeWorkoutID == nil || filter.ExcludeWorkoutID.String() != id ||
		filter.Before == nil || filter.Before.Format(time.RFC3339) != "2026-12-01T20:00:00Z" {
		t.Fatalf("filter = %+v, limit = %d, error = %v", filter, limit, err)
	}
	for _, q := range []string{
		"excludeWorkoutId=", "excludeWorkoutId=" + id + "&excludeWorkoutId=" + id,
		"from=2026-12-04", "before=", "before=2026-12-01T00:00:00Z&before=2026-12-01T00:00:00Z",
		"from=2026-12-02T00:00:00Z&before=2026-12-01T00:00:00Z", "limit=0", "cursor=broken",
	} {
		if _, _, err := exerciseHistoryQuery(id, q); err == nil {
			t.Errorf("accepted invalid query %q", q)
		}
	}
	if _, _, err := exerciseHistoryQuery("exercise", ""); err == nil {
		t.Error("accepted invalid exercise ID")
	}
}

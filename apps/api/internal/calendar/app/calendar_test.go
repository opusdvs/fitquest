package app

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

type calendarFixture struct {
	zone   string
	starts []time.Time
}

func (f calendarFixture) ActiveProfile(context.Context, uuid.UUID) (users.Profile, error) {
	return users.Profile{TimeZone: f.zone}, nil
}

func (f calendarFixture) ListInRange(_ context.Context, _ uuid.UUID, start, end time.Time) ([]workouts.Summary, error) {
	var items []workouts.Summary
	for _, instant := range f.starts {
		if !instant.Before(start) && instant.Before(end) {
			items = append(items, workouts.Summary{StartedAt: instant})
		}
	}
	return items, nil
}

func TestMonthLocalDates(t *testing.T) {
	tests := []struct {
		name, zone, month string
		starts            []string
		want              map[string][]int
	}{
		{
			name: "month bounds and repeated hour", zone: "Europe/Vilnius", month: "2026-10",
			starts: []string{
				"2026-09-30T20:59:59Z", "2026-09-30T21:00:00Z",
				"2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z",
				"2026-10-31T21:59:59Z", "2026-10-31T22:00:00Z",
			},
			want: map[string][]int{"2026-10-01": {1}, "2026-10-25": {2, 3}, "2026-10-31": {4}},
		},
		{
			name: "repeated midnight", zone: "America/Havana", month: "2015-11",
			starts: []string{"2015-11-01T03:59:59Z", "2015-11-01T04:00:00Z", "2015-11-01T05:00:00Z"},
			want:   map[string][]int{"2015-11-01": {1, 2}},
		},
		{
			name: "skipped midnight", zone: "Africa/Cairo", month: "2014-08",
			starts: []string{"2014-07-31T21:59:59Z", "2014-07-31T22:00:00Z"},
			want:   map[string][]int{"2014-08-01": {1}},
		},
		{
			name: "earliest supported month", zone: "UTC", month: "0001-01",
			starts: []string{"0001-01-01T00:00:00Z"},
			want:   map[string][]int{"0001-01-01": {0}},
		},
		{
			name: "latest supported month", zone: "UTC", month: "9999-12",
			starts: []string{"9999-12-31T23:59:59Z"},
			want:   map[string][]int{"9999-12-31": {0}},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			fixture := calendarFixture{zone: test.zone}
			for _, value := range test.starts {
				instant, err := time.Parse(time.RFC3339, value)
				if err != nil {
					t.Fatal(err)
				}
				fixture.starts = append(fixture.starts, instant)
			}
			month, err := time.Parse("2006-01", test.month)
			if err != nil {
				t.Fatal(err)
			}
			result, err := New(fixture, fixture).Month(t.Context(), uuid.New(), month)
			if err != nil {
				t.Fatal(err)
			}
			if result.TimeZone != test.zone || len(result.Days) != len(test.want) {
				t.Fatalf("unexpected month: %+v", result)
			}
			last := ""
			for _, day := range result.Days {
				date := day.Date.Format(time.DateOnly)
				if date <= last {
					t.Fatalf("day %s follows %s", date, last)
				}
				last = date
				var got, want []time.Time
				for _, item := range day.Workouts {
					got = append(got, item.StartedAt)
				}
				for _, i := range test.want[date] {
					want = append(want, fixture.starts[i])
				}
				if !reflect.DeepEqual(got, want) {
					t.Errorf("%s: got %v, want %v", date, got, want)
				}
			}
		})
	}
}

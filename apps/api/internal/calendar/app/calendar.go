package app

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"
	users "github.com/opusdvs/fitquest/apps/api/internal/users/app"
	workouts "github.com/opusdvs/fitquest/apps/api/internal/workouts/app"
)

type profileReader interface {
	ActiveProfile(context.Context, uuid.UUID) (users.Profile, error)
}

type workoutReader interface {
	ListInRange(context.Context, uuid.UUID, time.Time, time.Time) ([]workouts.Summary, error)
}

type Day struct {
	Date     time.Time
	Workouts []workouts.Summary
}

type Month struct {
	TimeZone string
	Days     []Day
}

type Service struct {
	profiles profileReader
	workouts workoutReader
}

func New(profiles profileReader, workouts workoutReader) Service {
	return Service{profiles: profiles, workouts: workouts}
}

func (s Service) Month(ctx context.Context, owner uuid.UUID, month time.Time) (Month, error) {
	profile, err := s.profiles.ActiveProfile(ctx, owner)
	if err != nil {
		return Month{}, err
	}
	zone, err := time.LoadLocation(profile.TimeZone)
	if err != nil {
		return Month{}, err
	}

	// Widen the UTC range to cover IANA offsets. Local midnight can be skipped or repeated.
	const offsetMargin = 24 * time.Hour
	start := time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC)
	items, err := s.workouts.ListInRange(ctx, owner, start.Add(-offsetMargin), start.AddDate(0, 1, 0).Add(offsetMargin))
	if err != nil {
		return Month{}, err
	}

	days := make([]Day, 0)
	index := make(map[int]int)
	for _, item := range items {
		year, localMonth, day := item.StartedAt.In(zone).Date()
		if year != start.Year() || localMonth != start.Month() {
			continue
		}
		position, exists := index[day]
		if !exists {
			position = len(days)
			index[day] = position
			days = append(days, Day{Date: start.AddDate(0, 0, day-1)})
		}
		days[position].Workouts = append(days[position].Workouts, item)
	}
	slices.SortFunc(days, func(a, b Day) int { return a.Date.Compare(b.Date) })
	return Month{TimeZone: profile.TimeZone, Days: days}, nil
}

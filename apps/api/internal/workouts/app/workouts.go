package app

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/workouts/domain"
)

var (
	ErrNotFound        = errors.New("workout or exercise not found")
	ErrInactiveSession = errors.New("workout owner session is inactive")
)

type Invalid struct {
	Field   string
	Message string
}

func (Invalid) Error() string { return "invalid workout" }

type Set = domain.Set

type Input struct {
	StartedAt time.Time
	Exercises []ExerciseInput
}

type ExerciseInput struct {
	ID         *uuid.UUID
	ExerciseID uuid.UUID
	Sets       []Set
}

type Summary struct {
	ID        uuid.UUID
	StartedAt time.Time
}

type Workout struct {
	Summary
	Exercises []Exercise
}

type Exercise struct {
	ID         uuid.UUID
	ExerciseID uuid.UUID
	Name       string
	Type       string
	Sets       []Set
}

type Page struct {
	Items []Summary
	Next  *Summary
}

type ExerciseHistoryFilter struct {
	ExerciseID       uuid.UUID
	From, Before     *time.Time
	ExcludeWorkoutID *uuid.UUID
	After            *Summary
}

type ExerciseHistoryPage struct {
	Items []Workout
	Next  *Summary
}

type Store interface {
	ListExerciseHistory(context.Context, uuid.UUID, ExerciseHistoryFilter, int) ([]Workout, error)
	Transact(context.Context, uuid.UUID, uuid.UUID, func(Tx) error) error
	Get(context.Context, uuid.UUID, uuid.UUID) (Workout, error)
	List(context.Context, uuid.UUID, *Summary, int) ([]Summary, error)
	ListInRange(context.Context, uuid.UUID, time.Time, time.Time) ([]Summary, error)
}

type Tx interface {
	Get(context.Context, uuid.UUID, uuid.UUID) (Workout, error)
	Lock(context.Context, uuid.UUID, uuid.UUID) error
	FindAvailable(context.Context, uuid.UUID, uuid.UUID) (name, kind string, err error)
	Insert(context.Context, uuid.UUID, Workout) error
	Update(context.Context, uuid.UUID, Workout, []uuid.UUID) error
	Delete(context.Context, uuid.UUID, uuid.UUID) error
}

type Service struct {
	store Store
}

func New(store Store) Service {
	return Service{store: store}
}

func (s Service) Get(ctx context.Context, owner, id uuid.UUID) (Workout, error) {
	return s.store.Get(ctx, owner, id)
}

func (s Service) List(ctx context.Context, owner uuid.UUID, after *Summary, limit int) (Page, error) {
	if limit < 1 || limit > 100 {
		return Page{}, Invalid{Field: "limit", Message: "Укажите размер страницы от 1 до 100."}
	}
	items, err := s.store.List(ctx, owner, after, limit+1)
	if err != nil {
		return Page{}, err
	}
	if len(items) <= limit {
		return Page{Items: items}, nil
	}
	next := items[limit-1]
	return Page{Items: items[:limit], Next: &next}, nil
}

func (s Service) ExerciseHistory(
	ctx context.Context,
	owner uuid.UUID,
	filter ExerciseHistoryFilter,
	limit int,
) (ExerciseHistoryPage, error) {
	if limit < 1 || limit > 100 {
		return ExerciseHistoryPage{}, Invalid{Field: "limit", Message: "Укажите размер страницы от 1 до 100."}
	}
	items, err := s.store.ListExerciseHistory(ctx, owner, filter, limit+1)
	if err != nil {
		return ExerciseHistoryPage{}, err
	}
	if len(items) <= limit {
		return ExerciseHistoryPage{Items: items}, nil
	}
	return ExerciseHistoryPage{Items: items[:limit], Next: &items[limit-1].Summary}, nil
}

func (s Service) ListInRange(ctx context.Context, owner uuid.UUID, start, end time.Time) ([]Summary, error) {
	return s.store.ListInRange(ctx, owner, start, end)
}

func (s Service) Create(ctx context.Context, owner, session uuid.UUID, input Input) (Workout, error) {
	if err := validate(input, false); err != nil {
		return Workout{}, err
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return Workout{}, err
	}
	var saved Workout
	err = s.store.Transact(ctx, owner, session, func(tx Tx) error {
		workout, _, err := assemble(ctx, tx, owner, id, input, nil)
		if err != nil {
			return err
		}
		if err := tx.Insert(ctx, owner, workout); err != nil {
			return err
		}
		saved, err = tx.Get(ctx, owner, id)
		return err
	})
	if err != nil {
		return Workout{}, err
	}
	return saved, nil
}

func (s Service) Replace(ctx context.Context, owner, session, id uuid.UUID, input Input) (Workout, error) {
	var saved Workout
	err := s.store.Transact(ctx, owner, session, func(tx Tx) error {
		if err := tx.Lock(ctx, owner, id); err != nil {
			return err
		}
		if err := validate(input, true); err != nil {
			return err
		}
		previous, err := tx.Get(ctx, owner, id)
		if err != nil {
			return err
		}
		workout, retained, err := assemble(ctx, tx, owner, id, input, previous.Exercises)
		if err != nil {
			return err
		}
		if err := tx.Update(ctx, owner, workout, retained); err != nil {
			return err
		}
		saved, err = tx.Get(ctx, owner, id)
		return err
	})
	if err != nil {
		return Workout{}, err
	}
	return saved, nil
}

func (s Service) Delete(ctx context.Context, owner, session, id uuid.UUID) error {
	return s.store.Transact(ctx, owner, session, func(tx Tx) error {
		if err := tx.Lock(ctx, owner, id); err != nil {
			return err
		}
		return tx.Delete(ctx, owner, id)
	})
}

func validate(input Input, replacing bool) error {
	year := input.StartedAt.UTC().Year()
	if year < 1 || year > 9999 {
		return Invalid{Field: "/startedAt", Message: "Укажите дату в пределах допустимых лет."}
	}
	if len(input.Exercises) == 0 {
		return Invalid{Field: "/exercises", Message: "Добавьте хотя бы одно упражнение."}
	}
	seen := make(map[uuid.UUID]struct{}, len(input.Exercises))
	for exerciseIndex, exercise := range input.Exercises {
		path := fmt.Sprintf("/exercises/%d", exerciseIndex)
		if exercise.ID != nil {
			if _, duplicate := seen[*exercise.ID]; duplicate || !replacing {
				return Invalid{Field: path + "/id", Message: "Укажите уникальный ID упражнения в тренировке."}
			}
			seen[*exercise.ID] = struct{}{}
		}
		for setIndex, set := range exercise.Sets {
			if field := set.InvalidField(); field != "" {
				return Invalid{
					Field:   fmt.Sprintf("%s/sets/%d/%s", path, setIndex, field),
					Message: "Проверьте значение и допустимость поля для выбранного типа подхода.",
				}
			}
		}
	}
	return nil
}

func assemble(ctx context.Context, tx Tx, owner, id uuid.UUID, input Input, previous []Exercise) (Workout, []uuid.UUID, error) {
	workout := Workout{
		Summary:   Summary{ID: id, StartedAt: input.StartedAt.UTC().Truncate(time.Microsecond)},
		Exercises: make([]Exercise, 0, len(input.Exercises)),
	}
	oldByID := make(map[uuid.UUID]Exercise, len(previous))
	for _, exercise := range previous {
		oldByID[exercise.ID] = exercise
	}
	retained := make([]uuid.UUID, 0, len(previous))
	for index, item := range input.Exercises {
		exercise, err := resolve(ctx, tx, owner, item, oldByID)
		if err != nil {
			return Workout{}, nil, err
		}
		for setIndex, set := range item.Sets {
			if set.Type != exercise.Type {
				return Workout{}, nil, Invalid{
					Field:   fmt.Sprintf("/exercises/%d/sets/%d/type", index, setIndex),
					Message: "Тип подхода должен совпадать с типом упражнения.",
				}
			}
		}
		if item.ID != nil {
			retained = append(retained, *item.ID)
		}
		workout.Exercises = append(workout.Exercises, exercise)
	}
	return workout, retained, nil
}

func resolve(ctx context.Context, tx Tx, owner uuid.UUID, item ExerciseInput, oldByID map[uuid.UUID]Exercise) (Exercise, error) {
	var exercise Exercise
	if item.ID != nil {
		var found bool
		exercise, found = oldByID[*item.ID]
		if !found {
			return Exercise{}, ErrNotFound
		}
	} else {
		id, err := uuid.NewRandom()
		if err != nil {
			return Exercise{}, err
		}
		exercise.ID = id
	}
	if item.ID == nil || exercise.ExerciseID != item.ExerciseID {
		name, kind, err := tx.FindAvailable(ctx, owner, item.ExerciseID)
		if err != nil {
			return Exercise{}, err
		}
		exercise.ExerciseID, exercise.Name, exercise.Type = item.ExerciseID, name, kind
	}
	exercise.Sets = item.Sets
	return exercise, nil
}

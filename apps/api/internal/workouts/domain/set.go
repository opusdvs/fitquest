package domain

const (
	Strength = "strength"
	Cardio   = "cardio"
)

type Set struct {
	Type            string
	Repetitions     *int
	WeightGrams     *int
	DurationSeconds *int
	DistanceMeters  *int
}

func (s Set) InvalidField() string {
	switch s.Type {
	case Strength:
		switch {
		case !inRange(s.Repetitions, 1, 10000):
			return "repetitions"
		case !inRange(s.WeightGrams, 0, 2000000):
			return "weightGrams"
		case s.DurationSeconds != nil:
			return "durationSeconds"
		case s.DistanceMeters != nil:
			return "distanceMeters"
		}
	case Cardio:
		switch {
		case !inRange(s.DurationSeconds, 1, 604800):
			return "durationSeconds"
		case s.DistanceMeters != nil && !inRange(s.DistanceMeters, 0, 1000000):
			return "distanceMeters"
		case s.Repetitions != nil:
			return "repetitions"
		case s.WeightGrams != nil:
			return "weightGrams"
		}
	default:
		return "type"
	}
	return ""
}

func inRange(value *int, min, max int) bool {
	return value != nil && *value >= min && *value <= max
}

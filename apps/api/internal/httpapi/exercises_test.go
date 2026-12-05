package httpapi

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"
	exercises "github.com/opusdvs/fitquest/apps/api/internal/exercises/app"
)

func TestExerciseDetailsResponseOptionalFields(t *testing.T) {
	category := exercises.Category{ID: uuid.New(), Code: "chest", Name: "Грудь"}
	details := exercises.ExerciseDetails{
		Exercise: exercises.Exercise{
			ID: uuid.New(), CategoryID: category.ID, Name: "Личный жим", Personal: true,
			Type: exercises.Strength, Alternatives: []string{}, Equipment: []exercises.Equipment{},
		},
		Category: category,
	}
	emptyJSON, err := json.Marshal(exerciseDetailsResponse(details))
	if err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{
		"description", "primaryMuscles", "secondaryMuscles", "technique", "commonMistakes", "relatedExercises",
	} {
		if strings.Contains(string(emptyJSON), "\""+field+"\"") {
			t.Errorf("empty optional field %s should be omitted", field)
		}
	}
	details.Description = "Жим для грудных мышц"
	details.PrimaryMuscles = []string{"Грудные мышцы"}
	details.SecondaryMuscles = []string{"Трицепсы"}
	details.Technique = []string{"Первый шаг", "Следующий шаг"}
	details.CommonMistakes = []string{"Не меняйте положение кистей"}
	details.RelatedExercises = []exercises.RelatedExercise{{ID: uuid.New(), Name: "Другой жим"}}
	response := exerciseDetailsResponse(details)
	if response.Description == nil || *response.Description != details.Description ||
		response.Technique == nil || (*response.Technique)[1] != details.Technique[1] ||
		response.RelatedExercises == nil || (*response.RelatedExercises)[0].Id != details.RelatedExercises[0].ID {
		t.Fatalf("details lost in the response: %+v", response)
	}
}

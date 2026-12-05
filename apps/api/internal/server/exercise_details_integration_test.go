//go:build integration

package server_test

import (
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/opusdvs/fitquest/apps/api/internal/api"
)

func TestExerciseDetailsCatalog(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "details-catalog@example.test")
	session, _ := e.login(t, string(owner.Email), nil)
	token := session.AccessToken
	presets := readBody[api.Exercises](t, e.expect(t,
		catalogRequest(http.MethodGet, "/exercises", token, ""), http.StatusOK, ""))
	byID := make(map[uuid.UUID]api.Exercise, len(presets))
	for _, item := range presets {
		byID[item.Id] = item
	}
	if len(byID) != 300 {
		t.Fatalf("expected 300 unique presets, got %d", len(byID))
	}
	descriptions := make(map[string]bool, len(presets))
	for _, item := range presets {
		path := "/exercises/" + item.Id.String()
		details := readBody[api.ExerciseDetails](t, e.expect(t,
			catalogRequest(http.MethodGet, path, token, ""), http.StatusOK, ""))
		if !reflect.DeepEqual(details.Exercise, item) || details.Category.Id != item.CategoryId {
			t.Fatalf("details do not match catalog entry %s", item.Name)
		}
		if details.Description == nil || strings.TrimSpace(*details.Description) == "" {
			t.Fatalf("missing description: %s", item.Name)
		}
		if descriptions[*details.Description] {
			t.Fatalf("duplicate description: %s", item.Name)
		}
		descriptions[*details.Description] = true
		for field, values := range map[string]*[]string{
			"primary muscles": details.PrimaryMuscles, "technique": details.Technique,
			"common mistakes": details.CommonMistakes,
		} {
			if values == nil || len(*values) == 0 {
				t.Fatalf("%s has no %s", item.Name, field)
			}
			for _, value := range *values {
				if strings.TrimSpace(value) == "" {
					t.Fatalf("%s has a blank %s value", item.Name, field)
				}
			}
		}
		muscles := make(map[string]bool)
		for _, values := range []*[]string{details.PrimaryMuscles, details.SecondaryMuscles} {
			if values == nil {
				continue
			}
			for _, value := range *values {
				key := strings.ToLower(strings.TrimSpace(value))
				if key == "" || muscles[key] {
					t.Fatalf("blank or repeated muscle for %s: %q", item.Name, value)
				}
				muscles[key] = true
			}
		}
		if details.RelatedExercises == nil || len(*details.RelatedExercises) == 0 {
			t.Fatalf("missing related exercises: %s", item.Name)
		}
		seen := make(map[uuid.UUID]bool)
		for _, related := range *details.RelatedExercises {
			target, exists := byID[related.Id]
			if !exists || target.Name != related.Name || target.Type != item.Type ||
				related.Id == item.Id || seen[related.Id] {
				t.Fatalf("invalid related exercise for %s: %+v", item.Name, related)
			}
			seen[related.Id] = true
		}
	}
}

func TestExerciseDetailsIsolation(t *testing.T) {
	e := setup(t)
	owner := e.register(t, "details-owner@example.test")
	other := e.register(t, "details-other@example.test")
	session, cookie := e.login(t, string(owner.Email), nil)
	otherSession, _ := e.login(t, string(other.Email), nil)
	token, otherToken := session.AccessToken, otherSession.AccessToken
	get := func(id uuid.UUID, bearer string) api.ExerciseDetails {
		t.Helper()
		path := "/exercises/" + id.String()
		return readBody[api.ExerciseDetails](t, e.expect(t,
			catalogRequest(http.MethodGet, path, bearer, ""), http.StatusOK, ""))
	}
	create := func(name, bearer string) api.Exercise {
		t.Helper()
		body := exerciseForm(upperBodyCategory, name, "strength")
		return readBody[api.Exercise](t, e.expect(t,
			catalogRequest(http.MethodPost, "/exercises", bearer, body), http.StatusCreated, ""))
	}

	personal := create("Личное упражнение", token)
	otherPersonal := create("Другое личное упражнение", otherToken)
	details := get(personal.Id, token)
	if !reflect.DeepEqual(details.Exercise, personal) || details.Category.Id != personal.CategoryId {
		t.Fatalf("unexpected personal exercise details: %+v", details)
	}
	if details.Description != nil || details.PrimaryMuscles != nil || details.SecondaryMuscles != nil ||
		details.Technique != nil || details.CommonMistakes != nil || details.RelatedExercises != nil {
		t.Fatal("empty optional fields should be omitted for personal exercises")
	}
	for _, id := range []uuid.UUID{personal.Id, uuid.New()} {
		e.expect(t, catalogRequest(http.MethodGet, "/exercises/"+id.String(), otherToken, ""),
			http.StatusNotFound, api.ErrorCodeNotFound)
	}

	// Relationships must not expose inaccessible exercises, even when the source
	// is available to the caller. The fixtures are isolated personal records.
	preset := uuid.MustParse(strengthExerciseID)
	_, err := e.pool.Exec(t.Context(), `
		INSERT INTO exercise_related (exercise_id, related_exercise_id, position)
		VALUES ($1, $2, 1), ($1, $3, 2)`, personal.Id, otherPersonal.Id, preset)
	if err != nil {
		t.Fatal(err)
	}
	related := get(personal.Id, token).RelatedExercises
	if related == nil || len(*related) != 1 || (*related)[0].Id != preset {
		t.Fatalf("unexpected available relationships: %v", related)
	}

	path := "/exercises/" + strengthExerciseID
	e.expect(t, catalogRequest(http.MethodPut, path+"/favorite", token, ""),
		http.StatusNoContent, "")
	if !get(preset, token).Exercise.Favorite || get(preset, otherToken).Exercise.Favorite {
		t.Fatal("favorite state must be specific to the caller")
	}
	e.expect(t, catalogRequest(http.MethodDelete, path+"/favorite", token, ""),
		http.StatusNoContent, "")
	if get(preset, token).Exercise.Favorite {
		t.Fatal("favorite state remained after removal")
	}
	e.expect(t, cookieRequest("/auth/logout", cookie), http.StatusNoContent, "")
	e.expect(t, catalogRequest(http.MethodGet, path, token, ""),
		http.StatusUnauthorized, api.ErrorCodeSessionRequired)
}

package server_test

import (
	"context"
	"fmt"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
)

const contractPath = "../../../../contracts/openapi/fitquest.yaml"

func loadContract(t *testing.T) *openapi3.T {
	t.Helper()
	doc, err := openapi3.NewLoader().LoadFromFile(contractPath)
	if err != nil {
		t.Fatal(err)
	}
	return doc
}

func validateContractExamples(ctx context.Context, doc *openapi3.T) error {
	// Document validation checks parameter and media-type examples.
	if err := doc.Validate(ctx); err != nil {
		return err
	}
	// OpenAPI 3.1 treats schema examples as annotations; validate them explicitly.
	for name, ref := range doc.Components.Schemas {
		if err := checkSchemaExamples(ref, make(map[*openapi3.Schema]bool)); err != nil {
			return fmt.Errorf("schema %s: %w", name, err)
		}
	}
	// Header.Validate checks the schema but does not check header-level examples.
	checkHeaders := func(headers openapi3.Headers) error {
		for name, ref := range headers {
			header := ref.Value
			if header.Schema == nil {
				continue
			}
			validate := func(value any) error {
				if err := header.Schema.Value.VisitJSON(value, openapi3.EnableJSONSchema2020()); err != nil {
					return fmt.Errorf("header %s example: %w", name, err)
				}
				return nil
			}
			if header.Example != nil {
				if err := validate(header.Example); err != nil {
					return err
				}
			}
			for _, example := range header.Examples {
				if err := validate(example.Value.Value); err != nil {
					return err
				}
			}
		}
		return nil
	}
	if err := checkHeaders(doc.Components.Headers); err != nil {
		return err
	}
	for _, response := range doc.Components.Responses {
		if err := checkHeaders(response.Value.Headers); err != nil {
			return err
		}
	}
	for _, path := range doc.Paths.Map() {
		for _, op := range path.Operations() {
			for _, response := range op.Responses.Map() {
				if err := checkHeaders(response.Value.Headers); err != nil {
					return fmt.Errorf("%s: %w", op.OperationID, err)
				}
			}
		}
	}
	return nil
}

// Check nested component schemas as well as their root annotations.
func checkSchemaExamples(ref *openapi3.SchemaRef, visited map[*openapi3.Schema]bool) error {
	if ref == nil || visited[ref.Value] {
		return nil
	}
	schema := ref.Value
	visited[schema] = true
	examples := append([]any{}, schema.Examples...)
	if schema.Example != nil {
		examples = append(examples, schema.Example)
	}
	for _, example := range examples {
		if err := schema.VisitJSON(example, openapi3.EnableJSONSchema2020()); err != nil {
			return fmt.Errorf("invalid schema example: %w", err)
		}
	}
	for name, property := range schema.Properties {
		if err := checkSchemaExamples(property, visited); err != nil {
			return fmt.Errorf("property %s: %w", name, err)
		}
	}
	for _, group := range []openapi3.SchemaRefs{schema.OneOf, schema.AnyOf, schema.AllOf} {
		for _, child := range group {
			if err := checkSchemaExamples(child, visited); err != nil {
				return err
			}
		}
	}
	for _, child := range []*openapi3.SchemaRef{schema.Items, schema.AdditionalProperties.Schema} {
		if err := checkSchemaExamples(child, visited); err != nil {
			return err
		}
	}
	return nil
}

func TestContractExamples(t *testing.T) {
	if err := validateContractExamples(t.Context(), loadContract(t)); err != nil {
		t.Fatal(err)
	}
}

func TestEmptyWorkoutSchema(t *testing.T) {
	doc := loadContract(t)
	for _, name := range []string{"CreateWorkoutInput", "ReplaceWorkoutInput", "Workout"} {
		t.Run(name, func(t *testing.T) {
			schema := doc.Components.Schemas[name].Value
			body := map[string]any{
				"startedAt": "2026-11-30T20:15:00Z",
				"exercises": []any{},
			}
			if name == "Workout" {
				body["id"] = "38f6197a-d7a3-479c-b99b-e9ed0d7f0030"
			}
			validate := func() error {
				return schema.VisitJSON(body, openapi3.EnableJSONSchema2020())
			}
			if err := validate(); err != nil {
				t.Fatalf("empty workout rejected: %v", err)
			}
			delete(body, "exercises")
			if err := validate(); err == nil {
				t.Error("missing exercises accepted")
			}
			body["exercises"] = nil
			if err := validate(); err == nil {
				t.Error("null exercises accepted")
			}
			body["exercises"] = map[string]any{}
			if err := validate(); err == nil {
				t.Error("non-array exercises accepted")
			}
			body["exercises"] = []any{}
			delete(body, "startedAt")
			if err := validate(); err == nil {
				t.Error("missing start time accepted")
			}
		})
	}
}

func TestContractExamplesRejectInvalidValues(t *testing.T) {
	cases := map[string]func(*openapi3.T){
		"request": func(doc *openapi3.T) {
			doc.Components.RequestBodies["RegisterAccount"].Value.Content["application/json"].Example = map[string]any{}
		},
		"referenced response": func(doc *openapi3.T) {
			doc.Components.Examples["Profile"].Value.Value = map[string]any{}
		},
		"parameter": func(doc *openapi3.T) {
			doc.Components.Parameters["CalendarMonthQuery"].Value.Example = "invalid month"
		},
		"schema": func(doc *openapi3.T) {
			doc.Components.Schemas["TimeZone"].Value.Examples = []any{42}
		},
		"nested schema": func(doc *openapi3.T) {
			doc.Components.Schemas["RegisterAccountInput"].Value.Properties["password"].Value.Examples = []any{42}
		},
		"header": func(doc *openapi3.T) {
			doc.Components.Headers["RetryAfter"].Value.Example = -1
		},
	}
	for name, corrupt := range cases {
		t.Run(name, func(t *testing.T) {
			doc := loadContract(t)
			corrupt(doc)
			if err := validateContractExamples(t.Context(), doc); err == nil {
				t.Fatal("invalid example accepted")
			}
		})
	}
}

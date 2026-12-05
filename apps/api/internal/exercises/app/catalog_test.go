package app

import (
	"strings"
	"testing"
)

func TestNormalize(t *testing.T) {
	cases := map[string]string{
		"  ЖИМ　ГАНТЕЛЕЙ\tЛЁЖА  ": "жим гантелей лежа",
		"Dumbbell  bench\nPRESS": "dumbbell bench press",
		"100%_":                  "100%_",
		"\t　\n":                  "",
	}
	for input, want := range cases {
		if got := normalize(input); got != want {
			t.Errorf("normalize(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestInvalidAlternatives(t *testing.T) {
	for _, tc := range []struct {
		name   string
		values []string
		want   bool
	}{
		{name: "absent", values: nil, want: false},
		{name: "distinct", values: []string{"Другой жим", strings.Repeat("я", 120)}, want: false},
		{name: "same as primary", values: []string{"ЖИМ　ЛЕЖА"}, want: true},
		{name: "same after normalization", values: []string{"Ёлка", "елка"}, want: true},
		{name: "empty", values: []string{"　 "}, want: true},
		{name: "nul", values: []string{"а\x00б"}, want: true},
		{name: "too long", values: []string{strings.Repeat("я", 121)}, want: true},
		{name: "too many", values: make([]string, 11), want: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := invalidAlternatives("Жим лёжа", trimAlternatives(tc.values))
			if got != tc.want {
				t.Fatalf("invalidAlternatives = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestInvalidEquipment(t *testing.T) {
	for _, tc := range []struct {
		name   string
		values []Equipment
		want   bool
	}{
		{name: "absent", values: nil},
		{name: "valid", values: []Equipment{"machine", "band"}},
		{name: "duplicate", values: []Equipment{"barbell", "barbell"}, want: true},
		{name: "unknown", values: []Equipment{"other"}, want: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := invalidEquipment(tc.values); got != tc.want {
				t.Fatalf("invalidEquipment = %v, want %v", got, tc.want)
			}
		})
	}
}

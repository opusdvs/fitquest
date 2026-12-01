package docs

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestDocumentationEnvironments(t *testing.T) {
	for _, env := range []string{"local", "test", "", "production"} {
		mux := http.NewServeMux()
		Register(mux, env)
		for _, path := range []string{"/docs/", "/docs/fitquest.yaml", "/docs/swagger-ui-bundle.js"} {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			want := http.StatusNotFound
			if env == "local" || env == "test" {
				want = http.StatusOK
			}
			if w.Code != want {
				t.Errorf("%s %s: got %d, want %d", env, path, w.Code, want)
			}
		}
	}
}

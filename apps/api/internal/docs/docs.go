package docs

import (
	"embed"
	"net/http"
)

//go:embed index.html swagger-initializer.js assets/*
var files embed.FS

// Register exposes Swagger UI in the local and test environments.
func Register(mux *http.ServeMux, environment string) {
	if environment != "local" && environment != "test" {
		return
	}

	mux.HandleFunc("GET /docs", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/docs/", http.StatusPermanentRedirect)
	})
	mux.HandleFunc("GET /docs/{$}", asset("index.html", "text/html; charset=utf-8"))
	mux.HandleFunc("GET /docs/swagger-initializer.js", asset("swagger-initializer.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /docs/swagger-ui-bundle.js", asset("assets/swagger-ui-bundle.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /docs/swagger-ui.css", asset("assets/swagger-ui.css", "text/css; charset=utf-8"))
	mux.HandleFunc("GET /docs/favicon-32x32.png", asset("assets/favicon-32x32.png", "image/png"))
	mux.HandleFunc("GET /docs/fitquest.yaml", asset("assets/fitquest.yaml", "application/yaml"))
}

func asset(name, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeFileFS(w, r, files, name)
	}
}

package docs

import (
	"embed"
	"io/fs"
	"net/http"
)

//go:embed assets/*
var files embed.FS

// Register exposes documentation only in explicitly selected non-production modes.
func Register(mux *http.ServeMux, environment string) {
	if environment != "local" && environment != "test" {
		return
	}
	assets, err := fs.Sub(files, "assets")
	if err != nil {
		panic(err)
	}
	mux.HandleFunc("GET /docs", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/docs/", http.StatusPermanentRedirect)
	})
	mux.HandleFunc("GET /docs/{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html><html><head><title>FitQuest API</title><link rel="stylesheet" href="/docs/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="/docs/swagger-ui-bundle.js"></script><script src="/docs/swagger-ui-standalone-preset.js"></script><script>window.onload = () => SwaggerUIBundle({url: '/docs/fitquest.yaml', dom_id: '#swagger-ui', presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset]});</script></body></html>`))
	})
	mux.Handle("GET /docs/", http.StripPrefix("/docs/", http.FileServer(http.FS(assets))))
}

package main

import (
	"log"
	"net/http"
	"os"

	"github.com/opusdvs/fitquest/apps/api/internal/docs"
)

func main() {
	mux := http.NewServeMux()
	docs.Register(mux, os.Getenv("FITQUEST_ENV"))
	log.Fatal(http.ListenAndServe("127.0.0.1:8080", mux))
}

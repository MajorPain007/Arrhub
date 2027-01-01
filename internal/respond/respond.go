package respond

import (
	"encoding/json"
	"net/http"
)

const maxBody = 64 << 10

func JSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func Error(w http.ResponseWriter, code int, msg string) {
	JSON(w, code, map[string]string{"error": msg})
}

type Problem struct {
	Text string            `json:"error"`
	Code string            `json:"code,omitempty"`
	Args map[string]string `json:"args,omitempty"`
}

func (p Problem) Error() string { return p.Text }

func Coded(w http.ResponseWriter, status int, code, msg string, args map[string]string) {
	JSON(w, status, Problem{msg, code, args})
}

func Decode(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody)).Decode(v); err != nil {
		Error(w, http.StatusBadRequest, "invalid JSON body: "+err.Error())
		return false
	}
	return true
}

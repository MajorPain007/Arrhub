package respond_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/MajorPain007/arrhub/internal/respond"
)

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("body %q is not JSON: %v", rec.Body.String(), err)
	}
	return out
}

func TestCodedWritesStatusErrorCodeAndArgs(t *testing.T) {
	rec := httptest.NewRecorder()
	respond.Coded(rec, http.StatusTooManyRequests, "too_many", "too many logins, try again in 30 s", map[string]string{"seconds": "30"})
	if rec.Code != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	out := decode(t, rec)
	if out["error"] != "too many logins, try again in 30 s" || out["code"] != "too_many" {
		t.Errorf("body = %v", out)
	}
	if !reflect.DeepEqual(out["args"], map[string]any{"seconds": "30"}) {
		t.Errorf("args = %v, want seconds=30", out["args"])
	}
}

func TestCodedOmitsArgsWhenNilOrEmpty(t *testing.T) {
	for name, args := range map[string]map[string]string{"nil": nil, "empty": {}} {
		t.Run(name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			respond.Coded(rec, http.StatusUnauthorized, "login_required", "login required", args)
			out := decode(t, rec)
			if _, ok := out["args"]; ok {
				t.Errorf("body %v has args, want none", out)
			}
			if out["code"] != "login_required" || out["error"] != "login required" {
				t.Errorf("body = %v", out)
			}
			if rec.Code != http.StatusUnauthorized {
				t.Errorf("status = %d, want 401", rec.Code)
			}
		})
	}
}

func TestErrorWritesNoCode(t *testing.T) {
	rec := httptest.NewRecorder()
	respond.Error(rec, http.StatusBadRequest, "name is missing")
	out := decode(t, rec)
	if _, ok := out["code"]; ok {
		t.Errorf("body %v has a code", out)
	}
	if _, ok := out["args"]; ok {
		t.Errorf("body %v has args", out)
	}
	if out["error"] != "name is missing" || rec.Code != http.StatusBadRequest {
		t.Errorf("status %d body %v", rec.Code, out)
	}
}

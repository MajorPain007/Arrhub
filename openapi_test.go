package main

import (
	"encoding/json"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"net/http"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"testing"
)

type specDoc struct {
	OpenAPI string `json:"openapi"`
	Info    struct {
		Version string `json:"version"`
	} `json:"info"`
	Paths      map[string]map[string]any `json:"paths"`
	Components struct {
		Schemas map[string]any `json:"schemas"`
	} `json:"components"`
}

type sourcePattern struct {
	method, path, raw string
}

func scanPatterns(t *testing.T) []sourcePattern {
	t.Helper()
	var out []sourcePattern
	err := filepath.WalkDir(".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			switch d.Name() {
			case "node_modules", "testenv", ".git":
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(p, ".go") || strings.HasSuffix(p, "_test.go") {
			return nil
		}
		f, err := parser.ParseFile(token.NewFileSet(), p, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(f, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || (sel.Sel.Name != "Handle" && sel.Sel.Name != "HandleFunc") {
				return true
			}
			lit, ok := call.Args[0].(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			raw, err := strconv.Unquote(lit.Value)
			if err != nil {
				return true
			}
			sp := sourcePattern{raw: raw, path: raw}
			if m, rest, found := strings.Cut(raw, " "); found {
				sp.method, sp.path = m, strings.TrimSpace(rest)
			}
			out = append(out, sp)
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatalf("scan source: %v", err)
	}
	return out
}

func loadSpec(t *testing.T, e *tokenEnv) (specDoc, map[string]any) {
	t.Helper()
	rec := e.do(http.MethodGet, "/api/openapi.json", "", e.admin...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/openapi.json = %d, want 200 (body %q)", rec.Code, rec.Body.String())
	}
	var doc specDoc
	if err := json.Unmarshal(rec.Body.Bytes(), &doc); err != nil {
		t.Fatalf("openapi.json is not valid JSON: %v", err)
	}
	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	return doc, raw
}

func TestOpenAPIServedAndProtected(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	rec := e.do(http.MethodGet, "/api/openapi.json", "", e.admin...)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/openapi.json = %d, want 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want application/json", ct)
	}
	doc, _ := loadSpec(t, e)
	if !strings.HasPrefix(doc.OpenAPI, "3.") {
		t.Errorf("openapi = %q, want a 3.x version", doc.OpenAPI)
	}
	if doc.Info.Version == "" {
		t.Error("info.version is empty")
	}
	if rec := e.do(http.MethodGet, "/api/openapi.json", "", "X-Arrhub", "1"); rec.Code != http.StatusUnauthorized {
		t.Errorf("GET /api/openapi.json without session = %d, want 401", rec.Code)
	}
}

func TestOpenAPIDescribesEveryRoute(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	doc, _ := loadSpec(t, e)
	patterns := scanPatterns(t)

	have := map[string]bool{}
	for _, p := range patterns {
		have[p.raw] = true
	}
	for _, want := range []string{"GET /api/diag", "POST /api/tokens", "GET /healthz", "GET /api/openapi.json", "/api/i/", "/"} {
		if !have[want] {
			t.Fatalf("source scan did not find pattern %q (found %d patterns): scan is broken", want, len(patterns))
		}
	}

	var withMethod, mounts []sourcePattern
	for _, p := range patterns {
		if p.method != "" {
			withMethod = append(withMethod, p)
		} else {
			mounts = append(mounts, p)
		}
	}

	for _, p := range withMethod {
		if _, ok := doc.Paths[p.path][strings.ToLower(p.method)]; !ok {
			t.Errorf("route %q is not described in openapi.json (missing paths[%q][%q])", p.raw, p.path, strings.ToLower(p.method))
		}
	}

	for _, m := range mounts {
		covered := false
		for path := range doc.Paths {
			if strings.HasPrefix(path, m.path) {
				covered = true
				break
			}
		}
		if !covered {
			t.Errorf("mount %q is not covered by any described path", m.raw)
		}
	}

	exact := map[string]bool{}
	for _, p := range withMethod {
		exact[p.method+" "+p.path] = true
	}
	hasMethodBelow := func(mount string) bool {
		for _, p := range withMethod {
			if strings.HasPrefix(p.path, mount) {
				return true
			}
		}
		return false
	}
	paths := make([]string, 0, len(doc.Paths))
	for path := range doc.Paths {
		paths = append(paths, path)
	}
	sort.Strings(paths)
	for _, path := range paths {
		for method := range doc.Paths[path] {
			if exact[strings.ToUpper(method)+" "+path] {
				continue
			}
			stale := true
			for _, m := range mounts {
				if (path == m.path || strings.HasPrefix(path, m.path)) && (path == m.path || !hasMethodBelow(m.path)) {
					stale = false
					break
				}
			}
			if stale {
				t.Errorf("openapi.json describes %s %s, but no such route is registered", strings.ToUpper(method), path)
			}
		}
	}
}

type schemaChecker struct {
	t       *testing.T
	schemas map[string]any
}

func (c *schemaChecker) resolve(s map[string]any) map[string]any {
	for {
		ref, ok := s["$ref"].(string)
		if !ok {
			return s
		}
		name, ok := strings.CutPrefix(ref, "#/components/schemas/")
		if !ok {
			c.t.Fatalf("unsupported $ref %q", ref)
		}
		next, ok := c.schemas[name].(map[string]any)
		if !ok {
			c.t.Fatalf("$ref %q points to a missing schema", ref)
		}
		s = next
	}
}

func (c *schemaChecker) check(where string, schema map[string]any, v any) {
	c.t.Helper()
	schema = c.resolve(schema)
	for _, k := range []string{"allOf", "oneOf", "anyOf"} {
		if subs, ok := schema[k].([]any); ok {
			for _, sub := range subs {
				if sm, ok := sub.(map[string]any); ok {
					c.check(where, sm, v)
				}
			}
		}
	}
	switch val := v.(type) {
	case map[string]any:
		props, _ := schema["properties"].(map[string]any)
		_, hasAdditional := schema["additionalProperties"]
		_, composed := schema["allOf"]
		_, composedOne := schema["oneOf"]
		_, composedAny := schema["anyOf"]
		for _, k := range sortedKeys(val) {
			sub, ok := props[k].(map[string]any)
			if !ok {
				if hasAdditional || composed || composedOne || composedAny {
					if ap, isMap := schema["additionalProperties"].(map[string]any); isMap {
						c.check(where+"."+k, ap, val[k])
					}
					continue
				}
				c.t.Errorf("%s: field %q is returned but not described in the schema", where, k)
				continue
			}
			c.check(where+"."+k, sub, val[k])
		}
	case []any:
		items, ok := schema["items"].(map[string]any)
		if !ok {
			if _, composed := schema["oneOf"]; composed {
				return
			}
			if _, composed := schema["anyOf"]; composed {
				return
			}
			if _, composed := schema["allOf"]; composed {
				return
			}
			c.t.Errorf("%s: array returned but schema has no items", where)
			return
		}
		for i, el := range val {
			c.check(where+"["+strconv.Itoa(i)+"]", items, el)
		}
	}
}

func sortedKeys(m map[string]any) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func responseSchema(t *testing.T, doc specDoc, method, path string, status int) map[string]any {
	t.Helper()
	op, ok := doc.Paths[path][strings.ToLower(method)].(map[string]any)
	if !ok {
		t.Fatalf("%s %s is not described in openapi.json", method, path)
	}
	resps, _ := op["responses"].(map[string]any)
	resp, ok := resps[strconv.Itoa(status)].(map[string]any)
	if !ok {
		t.Fatalf("%s %s: response %d is not described", method, path, status)
	}
	content, _ := resp["content"].(map[string]any)
	mt, _ := content["application/json"].(map[string]any)
	schema, ok := mt["schema"].(map[string]any)
	if !ok {
		t.Fatalf("%s %s: response %d has no application/json schema", method, path, status)
	}
	return schema
}

func TestOpenAPIResponseSchemasCoverAnswerFields(t *testing.T) {
	e := newTokenEnv(t, newUpstream(t), modeLocal)
	doc, _ := loadSpec(t, e)

	for range 5 {
		e.do(http.MethodGet, "/api/instances", "", bearer("ah_wrongwrongwrongwrongwrongwrongwrongwrongwro")...)
	}

	e.create("openapi", "read")
	e.do(http.MethodPost, clientLogURL, clientLogBody, e.admin...)
	createBody, _ := json.Marshal(map[string]string{"name": "second", "scope": "read"})

	cases := []struct {
		name, method, path, body string
		headers                  []string
		status                   int
		nonEmpty                 []string
	}{
		{"diag", http.MethodGet, "/api/diag", "", e.admin, http.StatusOK, []string{"locks", "instances"}},
		{"instances", http.MethodGet, "/api/instances", "", e.admin, http.StatusOK, nil},
		{"clientlog", http.MethodGet, clientLogURL, "", e.admin, http.StatusOK, []string{"entries"}},
		{"queue", http.MethodGet, "/api/activity/queue", "", e.admin, http.StatusOK, []string{"items"}},
		{"history", http.MethodGet, "/api/activity/history", "", e.admin, http.StatusOK, nil},
		{"auth status", http.MethodGet, "/api/auth/status", "", e.admin, http.StatusOK, nil},
		{"tokens list", http.MethodGet, "/api/tokens", "", e.admin, http.StatusOK, nil},
		{"tokens create", http.MethodPost, "/api/tokens", string(createBody), e.admin, http.StatusCreated, nil},
	}
	c := &schemaChecker{t: t, schemas: doc.Components.Schemas}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := e.do(tc.method, tc.path, tc.body, tc.headers...)
			if rec.Code != tc.status {
				t.Fatalf("%s %s = %d, want %d (body %q)", tc.method, tc.path, rec.Code, tc.status, rec.Body.String())
			}
			var v any
			if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
				t.Fatalf("answer is not JSON: %v", err)
			}
			for _, k := range tc.nonEmpty {
				obj, _ := v.(map[string]any)
				if list, _ := obj[k].([]any); len(list) == 0 {
					t.Fatalf("answer has no %q entries, test cannot check their fields: %s", k, rec.Body.String())
				}
			}
			c.t = t
			c.check(tc.method+" "+tc.path, responseSchema(t, doc, tc.method, tc.path, tc.status), v)
		})
	}
}

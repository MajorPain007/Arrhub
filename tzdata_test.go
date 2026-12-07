package main

import (
	"go/parser"
	"go/token"
	"testing"
)

func TestBinaryCarriesTimeZoneData(t *testing.T) {
	f, err := parser.ParseFile(token.NewFileSet(), "main.go", nil, parser.ImportsOnly)
	if err != nil {
		t.Fatal(err)
	}
	for _, imp := range f.Imports {
		if imp.Path.Value == `"time/tzdata"` && imp.Name != nil && imp.Name.Name == "_" {
			return
		}
	}
	t.Fatal(`main.go must import _ "time/tzdata" so that TZ works without zone files in the image`)
}

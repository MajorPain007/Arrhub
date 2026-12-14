package config

import (
	"fmt"
	"slices"
	"strings"
)

var DateFormats = []string{"DD.MM.YYYY", "YYYY-MM-DD", "MM/DD/YYYY", "MM/D/YYYY", "DD/MM/YYYY", "DD-MM-YYYY", "DD MMM YYYY", "MMM D YYYY"}

var formatChoices = []struct {
	name    string
	allowed []string
	value   func(Formats) string
}{
	{"date", DateFormats, func(f Formats) string { return f.Date }},
	{"time", []string{"24h", "12h"}, func(f Formats) string { return f.Time }},
	{"decimal", []string{"comma", "point"}, func(f Formats) string { return f.Decimal }},
	{"weekStart", []string{"monday", "sunday"}, func(f Formats) string { return f.WeekStart }},
}

type Formats struct {
	Date      string `json:"date"`
	Time      string `json:"time"`
	Decimal   string `json:"decimal"`
	WeekStart string `json:"weekStart"`
}

func (f Formats) validate() error {
	for _, c := range formatChoices {
		if v := c.value(f); v != "" && !slices.Contains(c.allowed, v) {
			return invalidError(fmt.Sprintf("formats %s: unknown value %q, allowed: empty (like the system), %s", c.name, v, strings.Join(c.allowed, ", ")))
		}
	}
	return nil
}

func (c *Config) Formats() Formats {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.file.Formats
}

func (c *Config) SetFormats(f Formats) error {
	if err := f.validate(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	next := c.file
	next.Formats = f
	return c.save(next)
}

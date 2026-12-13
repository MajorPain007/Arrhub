package config

import (
	"fmt"
	"slices"
	"strings"
)

var LayoutSections = []string{"recent", "coming", "needs", "stats", "apps"}

type Layout struct {
	Order  []string `json:"order"`
	Hidden []string `json:"hidden"`
}

type invalidError string

func (e invalidError) Error() string { return string(e) }

func (invalidError) Is(target error) bool { return target == ErrInvalid }

func (l Layout) validate() error {
	for name, list := range map[string][]string{"order": l.Order, "hidden": l.Hidden} {
		seen := map[string]bool{}
		for _, s := range list {
			switch {
			case !slices.Contains(LayoutSections, s):
				return invalidError(fmt.Sprintf("layout %s: unknown section %q, allowed: %s", name, s, strings.Join(LayoutSections, ", ")))
			case seen[s]:
				return invalidError(fmt.Sprintf("layout %s: section %q is listed twice", name, s))
			}
			seen[s] = true
		}
	}
	return nil
}

func (c *Config) Layout() Layout {
	c.mu.Lock()
	defer c.mu.Unlock()
	l := c.file.Layout
	if l.Order == nil {
		l.Order = slices.Clone(LayoutSections)
	}
	if l.Hidden == nil {
		l.Hidden = []string{}
	}
	return Layout{Order: slices.Clone(l.Order), Hidden: slices.Clone(l.Hidden)}
}

func (c *Config) SetLayout(l Layout) error {
	if err := l.validate(); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	f := c.file
	f.Layout = Layout{Order: slices.Clone(l.Order), Hidden: slices.Clone(l.Hidden)}
	return c.save(f)
}

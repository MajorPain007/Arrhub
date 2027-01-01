package config

import "slices"

var Languages = []string{"en", "de"}

func (c *Config) Language() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.file.Language
}

func (c *Config) SetLanguage(lang string) error {
	if !slices.Contains(Languages, lang) {
		return ErrInvalidLanguage
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.file.Language == lang {
		return nil
	}
	f := c.file
	f.Language = lang
	return c.save(f)
}

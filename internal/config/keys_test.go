package config_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/MajorPain007/arrhub/internal/config"
)

func TestURLWithCredentialsIsRejected(t *testing.T) {
	in := validInstance()
	in.URL = "http://user:secretpass@sonarr:8989"
	err := mustLoad(t, t.TempDir()).Add(in)
	if !errors.Is(err, config.ErrInvalid) {
		t.Fatalf("Add = %v, want ErrInvalid", err)
	}
	if strings.Contains(err.Error(), "secretpass") {
		t.Errorf("error contains the password: %v", err)
	}
	if _, err := config.Load([]string{"ARRHUB_CONFIG_DIR=" + t.TempDir(), "ARRHUB_S_TYPE=sonarr", "ARRHUB_S_URL=http://u:secretpass@s:8989", "ARRHUB_S_APIKEY=k"}); err == nil || strings.Contains(err.Error(), "secretpass") {
		t.Errorf("Load = %v, want an error without the password", err)
	}
}

func TestEmptyKeyIsKeptOnlyForTheSameHost(t *testing.T) {
	for url, kept := range map[string]bool{
		"http://sonarr:8989":          true,
		"http://SONARR:8989/base":     true,
		"https://sonarr:8989":         false,
		"http://sonarr:8990":          false,
		"http://elsewhere.example:80": false,
	} {
		c := mustLoad(t, t.TempDir())
		if err := c.Add(validInstance()); err != nil {
			t.Fatal(err)
		}
		upd := validInstance()
		upd.URL, upd.APIKey = url, ""
		err := c.Update(upd)
		if kept {
			if err != nil || c.Instances()[0].APIKey != "key1" {
				t.Errorf("%s: err = %v, key = %q, want the old key kept", url, err, c.Instances()[0].APIKey)
			}
			continue
		}
		if !errors.Is(err, config.ErrInvalid) || c.Instances()[0].URL != "http://sonarr:8989" {
			t.Errorf("%s: err = %v, url = %q, want ErrInvalid and no change", url, err, c.Instances()[0].URL)
		}
	}
}

func TestInvalidURLWithEmptyKeyNamesTheURL(t *testing.T) {
	c := mustLoad(t, t.TempDir())
	if err := c.Add(validInstance()); err != nil {
		t.Fatal(err)
	}
	upd := validInstance()
	upd.URL, upd.APIKey = "ftp://sonarr:8989", ""
	err := c.Update(upd)
	if !errors.Is(err, config.ErrInvalid) || !strings.Contains(err.Error(), "http or https URL") || strings.Contains(err.Error(), "API key") {
		t.Errorf("Update = %v, want the URL message", err)
	}
}

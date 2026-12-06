package api

import "regexp"

type coverImage struct {
	CoverType string `json:"coverType"`
	URL       string `json:"url"`
}

var coverQuery = regexp.MustCompile(`^[^?#]*\?(lastWrite=[0-9]+|h=[0-9a-f]+)$`)

func coverVersion(images []coverImage, kind string) string {
	for _, i := range images {
		if i.CoverType == kind {
			if m := coverQuery.FindStringSubmatch(i.URL); m != nil {
				return m[1]
			}
		}
	}
	return ""
}

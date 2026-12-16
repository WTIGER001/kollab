package blocks

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// AssetView is operator-controlled. No user-supplied base URL, credential or AQL.
type AssetView struct {
	Tickets    bool              `json:"tickets"`
	Team       string            `json:"team"`
	Project    string            `json:"project"`
	User       string            `json:"user"`
	Name       string            `json:"name"`
	Server     string            `json:"server"`
	Token      string            `json:"token"`
	Schema     int               `json:"schema"`
	Query      string            `json:"query"`
	Keys       []string          `json:"keys"`
	Attributes map[string]string `json:"attributes"`
}
type Asset struct {
	ID             int                 `json:"-"`
	CanShowTickets bool                `json:"canShowTickets,omitempty"`
	Links          []string            `json:"links,omitempty"`
	Key            string              `json:"key"`
	Label          string              `json:"label"`
	Type           string              `json:"type"`
	Values         map[string][]string `json:"values"`
}
type assetResponse struct {
	Objects []struct {
		ID    int    `json:"id"`
		Key   string `json:"objectKey"`
		Label string `json:"label"`
		Type  struct {
			Name           string
			ObjectSchemaID int
		} `json:"objectType"`
		Attributes []struct {
			ID     int `json:"objectTypeAttributeId"`
			Values []struct {
				Display   string `json:"displayValue"`
				Reference *struct {
					Key string `json:"objectKey"`
				} `json:"referencedObject"`
				Value any `json:"value"`
			} `json:"objectAttributeValues"`
		} `json:"attributes"`
	} `json:"objectEntries"`
}

var objectKey = regexp.MustCompile("^[A-Za-z0-9_-]+-[0-9]+$")

func (v AssetView) Read(ctx context.Context, client *http.Client, page int) ([]Asset, error) {
	return v.ReadPages(ctx, client, page, 1)
}

func (v AssetView) readPage(ctx context.Context, client *http.Client, page int) (*assetResponse, error) {
	u, err := url.Parse(v.Server)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || v.Token == "" || v.Schema < 1 || page < 1 || page > 10000 {
		return nil, ErrDenied
	}
	query := v.Query
	if len(v.Keys) > 0 {
		for _, k := range v.Keys {
			if !objectKey.MatchString(k) {
				return nil, ErrDenied
			}
		}
		query = "Key IN (\"" + strings.Join(v.Keys, "\",\"") + "\")"
	}
	if query == "" {
		return nil, ErrDenied
	}
	payload, _ := json.Marshal(map[string]any{"page": page, "resultsPerPage": 25, "objectSchemaId": v.Schema, "qlQuery": query, "includeAttributes": true})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(v.Server, "/")+"/rest/assets/1.0/object/navlist/aql", bytes.NewReader(payload))
	if err != nil {
		return nil, ErrDenied
	}
	req.Header.Set("Authorization", "Bearer "+v.Token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	isolated := *client
	isolated.Timeout = 10 * time.Second
	isolated.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := isolated.Do(req)
	if err != nil {
		return nil, errors.New("assets unavailable")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, ErrDenied
	}
	var raw assetResponse
	data, err := io.ReadAll(io.LimitReader(res.Body, (4<<20)+1))
	if err != nil || len(data) > 4<<20 || json.Unmarshal(data, &raw) != nil || raw.Objects == nil || len(raw.Objects) > 25 {
		return nil, errors.New("invalid assets response")
	}
	return &raw, nil
}

// Only show a reference after both endpoints passed the same approved projection.
// A page error invalidates the entire window.
func (v AssetView) ReadPages(ctx context.Context, client *http.Client, page, count int) ([]Asset, error) {
	if count < 1 || count > 3 || page < 1 || page > 10001-count {
		return nil, ErrDenied
	}
	var raw assetResponse
	for i := 0; i < count; i++ {
		result, err := v.readPage(ctx, client, page+i)
		if err != nil {
			return nil, err
		}
		raw.Objects = append(raw.Objects, result.Objects...)
		if len(result.Objects) < 25 {
			break
		}
	}
	out := []Asset{}
	visible := map[string]bool{}
	for _, o := range raw.Objects {
		if visible[o.Key] || !objectKey.MatchString(o.Key) || len(v.Keys) > 0 && !slices.Contains(v.Keys, o.Key) {
			return nil, ErrDenied
		}
		visible[o.Key] = true
	}
	for _, o := range raw.Objects {
		if o.Type.ObjectSchemaID != v.Schema {
			return nil, ErrDenied
		}
		a := Asset{ID: o.ID, CanShowTickets: v.Tickets && o.ID > 0, Key: o.Key, Label: o.Label, Type: o.Type.Name, Values: map[string][]string{}}
		for _, attr := range o.Attributes {
			label := v.Attributes[strconv.Itoa(attr.ID)]
			if label == "" {
				continue
			}
			for _, item := range attr.Values {
				if item.Reference != nil {
					if k := item.Reference.Key; visible[k] {
						a.Links = append(a.Links, k)
						a.Values[label] = append(a.Values[label], k)
					}
					continue
				}
				value := item.Display
				if value == "" {
					switch item.Value.(type) {
					case float64, bool, string:
						value = fmt.Sprint(item.Value)
					}
				}
				if value != "" {
					a.Values[label] = append(a.Values[label], value)
				}
			}
		}
		out = append(out, a)
	}
	return out, nil
}

type Ticket struct {
	Key   string `json:"key"`
	Title string `json:"title"`
	Link  string `json:"link"`
}

// The numeric ID is always obtained from a fresh scoped query.
func (v AssetView) Related(ctx context.Context, client *http.Client, asset Asset) ([]Ticket, error) {
	if !v.Tickets || asset.ID < 1 || !asset.CanShowTickets {
		return nil, ErrDenied
	}
	base := strings.TrimRight(v.Server, "/")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("%s/rest/assets/1.0/objectconnectedtickets/%d/tickets", base, asset.ID), nil)
	if err != nil || req.URL.Scheme != "https" {
		return nil, ErrDenied
	}
	req.Header.Set("Authorization", "Bearer "+v.Token)
	req.Header.Set("Accept", "application/json")
	isolated := *client
	isolated.Timeout = 10 * time.Second
	isolated.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := isolated.Do(req)
	if err != nil {
		return nil, ErrDenied
	}
	defer res.Body.Close()
	var result struct {
		Tickets []Ticket `json:"tickets"`
	}
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&result) != nil || result.Tickets == nil {
		return nil, ErrDenied
	}
	for i, t := range result.Tickets {
		if !objectKey.MatchString(t.Key) {
			return nil, ErrDenied
		}
		result.Tickets[i].Link = base + "/browse/" + t.Key
	}
	return result.Tickets, nil
}

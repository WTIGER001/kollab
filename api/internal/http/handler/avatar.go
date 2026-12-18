package handler

import (
	"bytes"
	"encoding/json"
	"image"
	"image/draw"
	"image/png"
	"io"
	"net/http"

	"kollab/api/internal/domain"
	"kollab/api/internal/http/middleware"
)

type AvatarHandler struct {
	Users domain.UserRepository
}

type avatarPayload struct {
	PNG []byte `json:"png"`
}

func writeAvatar(w http.ResponseWriter, data []byte) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(avatarPayload{PNG: data})
}

func (h AvatarHandler) Get(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("userId")
	if id == "" {
		http.Error(w, "Missing user ID", http.StatusBadRequest)
		return
	}
	data, err := h.Users.GetAvatar(r.Context(), id)
	if err != nil {
		http.Error(w, "Could not load avatar", http.StatusInternalServerError)
		return
	}
	writeAvatar(w, data)
}

func (h AvatarHandler) Put(w http.ResponseWriter, r *http.Request) {
	const size = 192
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 256<<10))
	if err != nil {
		http.Error(w, "Avatar upload too large", http.StatusRequestEntityTooLarge)
		return
	}
	var payload avatarPayload
	if json.Unmarshal(body, &payload) != nil {
		http.Error(w, "Invalid avatar upload", http.StatusBadRequest)
		return
	}
	// Check dimensions before allocating pixels, then discard metadata and trailing bytes.
	cfg, err := png.DecodeConfig(bytes.NewReader(payload.PNG))
	if err != nil || cfg.Width != size || cfg.Height != size {
		http.Error(w, "Expected a 192 by 192 PNG", http.StatusBadRequest)
		return
	}
	src, err := png.Decode(bytes.NewReader(payload.PNG))
	if err != nil {
		http.Error(w, "Invalid avatar image", http.StatusBadRequest)
		return
	}
	dst := image.NewNRGBA(src.Bounds())
	draw.Draw(dst, dst.Bounds(), src, image.Point{}, draw.Src)
	var buf bytes.Buffer
	if err := png.Encode(&buf, dst); err != nil {
		http.Error(w, "Could not encode avatar", http.StatusInternalServerError)
		return
	}
	h.save(w, r, buf.Bytes())
}

func (h AvatarHandler) Delete(w http.ResponseWriter, r *http.Request) {
	h.save(w, r, nil)
}

func (h AvatarHandler) save(w http.ResponseWriter, r *http.Request, data []byte) {
	id, ok := middleware.GetUserID(r.Context())
	if !ok || id == "" {
		http.Error(w, "Sign in required", http.StatusUnauthorized)
		return
	}
	if err := h.Users.SetAvatar(r.Context(), id, data); err != nil {
		http.Error(w, "Could not save avatar", http.StatusInternalServerError)
		return
	}
	writeAvatar(w, data)
}

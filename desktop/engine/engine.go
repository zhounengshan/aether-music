package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed all:web
var embeddedWeb embed.FS

const (
	flacBase   = "https://flac.music.hi.cn"
	aliyunBase = "https://www.wuhaoxuesheng.cn/suiwoting/api/"
	defaultUA  = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

type SongItem struct {
	ID         string         `json:"id"`
	MediaID    string         `json:"media_id,omitempty"`
	Name       string         `json:"name"`
	Artist     string         `json:"artist"`
	AlbumName  string         `json:"album_name"`
	Platform   string         `json:"platform"`
	GdSource   string         `json:"gdSource,omitempty"`
	PicURL     string         `json:"pic_url"`
	LyricID    string         `json:"lyric_id,omitempty"`
	Duration   int            `json:"duration"`
	HasSQ      bool           `json:"hasSQ"`
	HasHQ      bool           `json:"hasHQ"`
	Time       string         `json:"time,omitempty"`
	Sign       string         `json:"sign,omitempty"`
	Minfo      []QualityInfo  `json:"minfo"`
	AltSources []SongItem     `json:"_altSources,omitempty"`
}

type QualityInfo struct {
	Format  string `json:"format"`
	Bitrate string `json:"bitrate"`
	Size    string `json:"size"`
}

type SearchResult struct {
	List    []SongItem `json:"list"`
	Total   int        `json:"total"`
	HasMore bool       `json:"has_more"`
}

type DomesticEngine struct {
	client     *http.Client
	cookieMu   sync.Mutex
	flacCookie string
	cookieExp  time.Time
}

func NewDomesticEngine() *DomesticEngine {
	transport := &http.Transport{
		Proxy:               http.ProxyFromEnvironment,
		MaxIdleConns:        64,
		MaxIdleConnsPerHost: 16,
		IdleConnTimeout:     60 * time.Second,
		DialContext: (&net.Dialer{
			Timeout:   4 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
	}
	return &DomesticEngine{
		client: &http.Client{
			Transport: transport,
			Timeout:   8 * time.Second,
		},
	}
}

func (e *DomesticEngine) ensureFlacCookie() string {
	e.cookieMu.Lock()
	if e.flacCookie != "" && time.Now().Before(e.cookieExp) {
		c := e.flacCookie
		e.cookieMu.Unlock()
		return c
	}
	e.cookieMu.Unlock()

	req, _ := http.NewRequest("GET", flacBase+"/", nil)
	req.Header.Set("User-Agent", defaultUA)
	resp, err := e.client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)

	if sc := resp.Header.Get("Set-Cookie"); sc != "" {
		c := strings.Split(sc, ";")[0]
		e.cookieMu.Lock()
		e.flacCookie = c
		e.cookieExp = time.Now().Add(25 * time.Minute)
		e.cookieMu.Unlock()
		return c
	}
	return ""
}

func (e *DomesticEngine) callFlacRaw(act string, form url.Values) ([]byte, int, error) {
	cookie := e.ensureFlacCookie()
	endpoint := flacBase + "/ajax.php?act=" + url.QueryEscape(act)
	req, err := http.NewRequest("POST", endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, 500, err
	}
	req.Header.Set("User-Agent", defaultUA)
	req.Header.Set("Referer", flacBase+"/")
	req.Header.Set("Origin", flacBase)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}

	resp, err := e.client.Do(req)
	if err != nil {
		return nil, 502, err
	}
	defer resp.Body.Close()

	if sc := resp.Header.Get("Set-Cookie"); sc != "" {
		c := strings.Split(sc, ";")[0]
		e.cookieMu.Lock()
		e.flacCookie = c
		e.cookieExp = time.Now().Add(25 * time.Minute)
		e.cookieMu.Unlock()
	}

	body, err := io.ReadAll(resp.Body)
	return body, resp.StatusCode, err
}

// Search Node 1: flac.music.hi.cn (Direct Domestic Kuwo FLAC Lossless, up to 2,500+ results)
func (e *DomesticEngine) searchFlacKuwo(keyword string, page, size int) (*SearchResult, error) {
	if size > 50 {
		size = 50
	}
	form := url.Values{}
	form.Set("platform", "kuwo")
	form.Set("keyword", keyword)
	form.Set("page", strconv.Itoa(page))
	form.Set("size", strconv.Itoa(size))

	body, _, err := e.callFlacRaw("search", form)
	if err != nil {
		return nil, err
	}

	var raw struct {
		Code int    `json:"code"`
		Msg  string `json:"msg"`
		Data struct {
			List    []map[string]any `json:"list"`
			Total   any              `json:"total"`
			HasMore *bool            `json:"has_more"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &raw); err != nil || raw.Code != 0 {
		return nil, fmt.Errorf("flac search error")
	}

	items := make([]SongItem, 0, len(raw.Data.List))
	for _, m := range raw.Data.List {
		id := anyToString(m["id"])
		mediaID := anyToString(m["media_id"])
		if id == "" {
			id = mediaID
		}
		if id == "" {
			continue
		}
		var minfo []QualityInfo
		hasSQ := false
		if arr, ok := m["minfo"].([]any); ok {
			for _, elem := range arr {
				if qm, ok := elem.(map[string]any); ok {
					fmtStr := anyToString(qm["format"])
					brStr := anyToString(qm["bitrate"])
					szStr := anyToString(qm["size"])
					if strings.EqualFold(fmtStr, "flac") {
						hasSQ = true
					}
					minfo = append(minfo, QualityInfo{Format: fmtStr, Bitrate: brStr, Size: szStr})
				}
			}
		}
		if len(minfo) == 0 {
			minfo = []QualityInfo{{Format: "mp3", Bitrate: "320"}, {Format: "mp3", Bitrate: "128"}}
		}
		items = append(items, SongItem{
			ID:        id,
			MediaID:   mediaID,
			Name:      anyToString(m["name"]),
			Artist:    anyToString(m["artist"]),
			AlbumName: anyToString(m["album_name"]),
			Platform:  "kuwo",
			PicURL:    anyToString(m["pic_url"]),
			Duration:  anyToInt(m["duration"]),
			HasSQ:     hasSQ,
			HasHQ:     true,
			Time:      anyToString(m["time"]),
			Sign:      anyToString(m["sign"]),
			Minfo:     minfo,
		})
	}

	total := anyToInt(raw.Data.Total)
	if total < len(items) {
		total = len(items)
	}
	hasMore := false
	if raw.Data.HasMore != nil {
		hasMore = *raw.Data.HasMore
	} else {
		hasMore = len(items) >= 15 && page*size < total
	}
	return &SearchResult{List: items, Total: total, HasMore: hasMore}, nil
}

// Search Node 2: Official Domestic NetEase Cloud Music API (50/page, 300-600+ songs!)
func (e *DomesticEngine) searchNetEaseOfficial(keyword string, page, size int) (*SearchResult, error) {
	if size <= 0 || size > 50 {
		size = 50
	}
	offset := (page - 1) * size
	apiURL := fmt.Sprintf("https://music.163.com/api/cloudsearch/pc?s=%s&type=1&limit=%d&offset=%d",
		url.QueryEscape(keyword), size, offset)
	req, _ := http.NewRequest("GET", apiURL, nil)
	req.Header.Set("User-Agent", defaultUA)
	req.Header.Set("Referer", "https://music.163.com/")
	req.Header.Set("Cookie", "os=pc; appver=2.9.7")

	resp, err := e.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	var parsed struct {
		Code   int `json:"code"`
		Result struct {
			SongCount int `json:"songCount"`
			Songs     []struct {
				ID   int64  `json:"id"`
				Name string `json:"name"`
				DT   int    `json:"dt"`
				Ar   []struct {
					Name string `json:"name"`
				} `json:"ar"`
				Al struct {
					Name   string `json:"name"`
					PicURL string `json:"picUrl"`
				} `json:"al"`
				Privilege struct {
					MaxBr int `json:"maxbr"`
				} `json:"privilege"`
			} `json:"songs"`
		} `json:"result"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || parsed.Code != 200 {
		return nil, fmt.Errorf("netease search error")
	}

	items := make([]SongItem, 0, len(parsed.Result.Songs))
	for _, s := range parsed.Result.Songs {
		if s.ID == 0 {
			continue
		}
		artists := make([]string, 0, len(s.Ar))
		for _, a := range s.Ar {
			if a.Name != "" {
				artists = append(artists, a.Name)
			}
		}
		idStr := strconv.FormatInt(s.ID, 10)
		pic := s.Al.PicURL
		if strings.HasPrefix(pic, "http://") {
			pic = "https://" + strings.TrimPrefix(pic, "http://")
		}
		items = append(items, SongItem{
			ID:        idStr,
			Name:      s.Name,
			Artist:    strings.Join(artists, " / "),
			AlbumName: s.Al.Name,
			Platform:  "gd:netease",
			GdSource:  "netease",
			PicURL:    pic,
			LyricID:   idStr,
			Duration:  s.DT / 1000,
			HasSQ:     s.Privilege.MaxBr >= 999000,
			HasHQ:     true,
			Minfo: []QualityInfo{
				{Format: "mp3", Bitrate: "320"},
				{Format: "flac", Bitrate: "999"},
				{Format: "mp3", Bitrate: "128"},
			},
		})
	}

	total := parsed.Result.SongCount
	hasMore := len(items) > 0 && offset+len(items) < total
	return &SearchResult{List: items, Total: total, HasMore: hasMore}, nil
}

// Search Node 3: Official Domestic Kuwo Search (backup/expansion when flac kuwo returns fewer tracks)
func (e *DomesticEngine) searchKuwoOfficial(keyword string, page, size int) (*SearchResult, error) {
	if size <= 0 || size > 50 {
		size = 50
	}
	pn := page - 1
	if pn < 0 {
		pn = 0
	}
	apiURL := fmt.Sprintf("https://search.kuwo.cn/r.s?all=%s&ft=music&itemset=web_2013&client=kt&pn=%d&rn=%d&rformat=json&encoding=utf8",
		url.QueryEscape(keyword), pn, size)
	req, _ := http.NewRequest("GET", apiURL, nil)
	req.Header.Set("User-Agent", defaultUA)
	resp, err := e.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	// Kuwo r.s uses single quotes in JSON keys/values
	rawStr := strings.ReplaceAll(string(body), "'", "\"")
	var parsed struct {
		Total   string `json:"TOTAL"`
		AbsList []struct {
			MusicRID string `json:"MUSICRID"`
			Name     string `json:"NAME"`
			Artist   string `json:"ARTIST"`
			Album    string `json:"ALBUM"`
			Duration string `json:"DURATION"`
			WebAlb   string `json:"web_albumpic_short"`
		} `json:"abslist"`
	}
	if err := json.Unmarshal([]byte(rawStr), &parsed); err != nil {
		return nil, err
	}

	items := make([]SongItem, 0, len(parsed.AbsList))
	for _, s := range parsed.AbsList {
		rid := strings.TrimPrefix(s.MusicRID, "MUSIC_")
		if rid == "" {
			continue
		}
		pic := ""
		if s.WebAlb != "" {
			pic = "https://img2.kuwo.cn/star/albumcover/" + s.WebAlb
		}
		dur, _ := strconv.Atoi(s.Duration)
		items = append(items, SongItem{
			ID:        rid,
			Name:      htmlUnescapeBasic(s.Name),
			Artist:    strings.ReplaceAll(htmlUnescapeBasic(s.Artist), "&", " / "),
			AlbumName: htmlUnescapeBasic(s.Album),
			Platform:  "kuwo",
			PicURL:    pic,
			Duration:  dur,
			HasSQ:     true,
			HasHQ:     true,
			Minfo: []QualityInfo{
				{Format: "flac", Bitrate: "2000"},
				{Format: "mp3", Bitrate: "320"},
				{Format: "mp3", Bitrate: "128"},
			},
		})
	}
	total, _ := strconv.Atoi(parsed.Total)
	hasMore := len(items) > 0 && page*size < total
	return &SearchResult{List: items, Total: total, HasMore: hasMore}, nil
}

// Concurrent Multi-Source Fused Search (Mainland China Direct — 60-100+ songs/page, up to 2,500+ total!)
func (e *DomesticEngine) searchAutoFused(keyword string, page, size int) (*SearchResult, error) {
	if size <= 0 {
		size = 50
	}
	var wg sync.WaitGroup
	var kwRes, wyRes, kwOffRes *SearchResult
	var kwErr, wyErr error

	wg.Add(3)
	go func() {
		defer wg.Done()
		kwRes, kwErr = e.searchFlacKuwo(keyword, page, size)
	}()
	go func() {
		defer wg.Done()
		wyRes, wyErr = e.searchNetEaseOfficial(keyword, page, size)
	}()
	go func() {
		defer wg.Done()
		kwOffRes, _ = e.searchKuwoOfficial(keyword, page, size)
	}()
	wg.Wait()

	// Build primary & secondary pools
	var primary []SongItem
	if kwRes != nil && len(kwRes.List) > 0 {
		primary = append(primary, kwRes.List...)
	}
	if kwOffRes != nil && len(kwOffRes.List) > 0 && len(primary) < size {
		primary = appendUniqueByKey(primary, kwOffRes.List)
	}

	var secondary []SongItem
	if wyRes != nil && len(wyRes.List) > 0 {
		secondary = wyRes.List
	}

	if len(primary) == 0 && len(secondary) == 0 {
		if kwErr != nil {
			return nil, kwErr
		}
		if wyErr != nil {
			return nil, wyErr
		}
		return &SearchResult{List: []SongItem{}, Total: 0, HasMore: false}, nil
	}

	fused := fuseSongLists(primary, secondary)

	// Calculate combined true total across domestic engines
	total := len(fused)
	if kwRes != nil && kwRes.Total > total {
		total = kwRes.Total
	}
	if wyRes != nil {
		if total < wyRes.Total {
			total = wyRes.Total
		} else if kwRes != nil && kwRes.Total > 0 && wyRes.Total > 0 {
			// Combined unique catalog estimate
			combined := kwRes.Total + wyRes.Total/2
			if combined > total {
				total = combined
			}
		}
	}
	if kwOffRes != nil && kwOffRes.Total > total {
		total = kwOffRes.Total
	}

	hasMore := (kwRes != nil && kwRes.HasMore) || (wyRes != nil && wyRes.HasMore) || (kwOffRes != nil && kwOffRes.HasMore)
	return &SearchResult{
		List:    fused,
		Total:   total,
		HasMore: hasMore,
	}, nil
}

// Official Domestic NetEase Lyric Fetch (~120ms!)
func (e *DomesticEngine) fetchNetEaseLyric(songID string) string {
	apiURL := "https://music.163.com/api/song/lyric?id=" + url.QueryEscape(songID) + "&lv=1&tv=1"
	req, _ := http.NewRequest("GET", apiURL, nil)
	req.Header.Set("User-Agent", defaultUA)
	req.Header.Set("Referer", "https://music.163.com/")
	resp, err := e.client.Do(req)
	if err == nil {
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		var parsed struct {
			Lrc struct {
				Lyric string `json:"lyric"`
			} `json:"lrc"`
			TLyric struct {
				Lyric string `json:"lyric"`
			} `json:"tlyric"`
		}
		if json.Unmarshal(body, &parsed) == nil && strings.Contains(parsed.Lrc.Lyric, "[") {
			if parsed.TLyric.Lyric != "" {
				return parsed.Lrc.Lyric + "\n" + parsed.TLyric.Lyric
			}
			return parsed.Lrc.Lyric
		}
	}
	return ""
}

// Official Domestic Kuwo Mobile Lyric Fallback
func (e *DomesticEngine) fetchKuwoLyricFallback(songID string) string {
	apiURL := "https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=" + url.QueryEscape(songID)
	req, _ := http.NewRequest("GET", apiURL, nil)
	req.Header.Set("User-Agent", defaultUA)
	resp, err := e.client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	var parsed struct {
		Data struct {
			LrcList []struct {
				LineLyric string `json:"lineLyric"`
				Time      string `json:"time"`
			} `json:"lrclist"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &parsed) != nil || len(parsed.Data.LrcList) == 0 {
		return ""
	}
	var sb strings.Builder
	for _, line := range parsed.Data.LrcList {
		sec, err := strconv.ParseFloat(line.Time, 64)
		if err != nil {
			continue
		}
		mins := int(sec) / 60
		rem := sec - float64(mins*60)
		sb.WriteString(fmt.Sprintf("[%02d:%05.2f]%s\n", mins, rem, line.LineLyric))
	}
	return sb.String()
}

// HTTP Handler for /api/proxy
func (e *DomesticEngine) handleProxy(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Range")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	act := strings.TrimSpace(r.URL.Query().Get("act"))
	if act == "ping" {
		writeJSON(w, 200, map[string]any{
			"code":     0,
			"msg":      "pong",
			"provider": "desktop-domestic",
		})
		return
	}

	if act == "download" || act == "stream" {
		e.handleMediaProxy(w, r, act == "download")
		return
	}

	_ = r.ParseForm()
	form := r.Form

	switch act {
	case "search":
		platform := form.Get("platform")
		keyword := strings.TrimSpace(form.Get("keyword"))
		page, _ := strconv.Atoi(form.Get("page"))
		if page < 1 {
			page = 1
		}
		size, _ := strconv.Atoi(form.Get("size"))
		if size <= 0 {
			size = 50
		}

		if platform == "" || platform == "auto" {
			res, err := e.searchAutoFused(keyword, page, size)
			if err != nil {
				writeJSON(w, 502, map[string]any{"code": -1, "msg": err.Error()})
				return
			}
			writeJSON(w, 200, map[string]any{"code": 0, "data": res})
			return
		}
		if strings.HasPrefix(platform, "gd:") {
			res, err := e.searchNetEaseOfficial(keyword, page, size)
			if err != nil {
				writeJSON(w, 502, map[string]any{"code": -1, "msg": err.Error()})
				return
			}
			writeJSON(w, 200, map[string]any{"code": 0, "data": res})
			return
		}
		// Direct pass-through to domestic flac.music.hi.cn (kuwo / myhkw / quark)
		body, status, err := e.callFlacRaw("search", form)
		if err != nil {
			writeJSON(w, 502, map[string]any{"code": -1, "msg": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=UTF-8")
		w.WriteHeader(status)
		_, _ = w.Write(body)
		return

	case "getLyric":
		platform := form.Get("platform")
		songid := form.Get("songid")
		if strings.HasPrefix(platform, "gd:") {
			lrc := e.fetchNetEaseLyric(songid)
			writeJSON(w, 200, map[string]any{"code": 0, "data": lrc})
			return
		}
		body, status, err := e.callFlacRaw("getLyric", form)
		if err == nil && status == 200 {
			var parsed map[string]any
			if json.Unmarshal(body, &parsed) == nil && anyToInt(parsed["code"]) == 0 && anyToString(parsed["data"]) != "" {
				w.Header().Set("Content-Type", "application/json; charset=UTF-8")
				_, _ = w.Write(body)
				return
			}
		}
		// Fallback to Kuwo mobile domestic lyrics
		if platform == "kuwo" && songid != "" {
			if lrc := e.fetchKuwoLyricFallback(songid); lrc != "" {
				writeJSON(w, 200, map[string]any{"code": 0, "data": lrc})
				return
			}
		}
		writeJSON(w, 200, map[string]any{"code": 0, "data": ""})
		return

	case "getUrl":
		body, status, err := e.callFlacRaw("getUrl", form)
		if err == nil && status == 200 {
			var parsed map[string]any
			if json.Unmarshal(body, &parsed) == nil && anyToInt(parsed["code"]) == 0 {
				w.Header().Set("Content-Type", "application/json; charset=UTF-8")
				_, _ = w.Write(body)
				return
			}
		}
		// Fallback to domestic Aliyun Kuwo node
		if form.Get("platform") == "kuwo" {
			q := url.Values{}
			for k, vals := range form {
				if len(vals) > 0 {
					q.Set(k, vals[0])
				}
			}
			req, _ := http.NewRequest("GET", aliyunBase+"url?"+q.Encode(), nil)
			req.Header.Set("User-Agent", defaultUA)
			if resp, err2 := e.client.Do(req); err2 == nil {
				defer resp.Body.Close()
				b2, _ := io.ReadAll(resp.Body)
				w.Header().Set("Content-Type", "application/json; charset=UTF-8")
				_, _ = w.Write(b2)
				return
			}
		}
		if err != nil {
			writeJSON(w, 502, map[string]any{"code": -1, "msg": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=UTF-8")
		w.WriteHeader(status)
		_, _ = w.Write(body)
		return

	case "song", "album", "playlist", "getShare":
		body, status, err := e.callFlacRaw(act, form)
		if err != nil {
			writeJSON(w, 502, map[string]any{"code": -1, "msg": err.Error()})
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=UTF-8")
		w.WriteHeader(status)
		_, _ = w.Write(body)
		return

	default:
		writeJSON(w, 400, map[string]any{"code": -1, "msg": "Unsupported action: " + act})
	}
}

func (e *DomesticEngine) handleMediaProxy(w http.ResponseWriter, r *http.Request, asDownload bool) {
	target := strings.TrimSpace(r.URL.Query().Get("url"))
	if !strings.HasPrefix(target, "http://") && !strings.HasPrefix(target, "https://") {
		http.Error(w, "Invalid URL", http.StatusBadRequest)
		return
	}
	req, err := http.NewRequest("GET", target, nil)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.Header.Set("User-Agent", defaultUA)
	if rng := r.Header.Get("Range"); rng != "" {
		req.Header.Set("Range", rng)
	}

	streamClient := &http.Client{Timeout: 0}
	resp, err := streamClient.Do(req)
	if err != nil {
		http.Error(w, "Upstream media error: "+err.Error(), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	for _, hdr := range []string{"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"} {
		if v := resp.Header.Get(hdr); v != "" {
			w.Header().Set(hdr, v)
		}
	}
	if asDownload {
		fn := strings.TrimSpace(r.URL.Query().Get("filename"))
		if fn == "" {
			fn = "suiwoting-music.mp3"
		}
		w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(fn))
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

// --- Fusion & Normalization Helpers ---

var (
	normRe       = regexp.MustCompile(`[\(\[（【《》\]\)\-—_·&、,/，\\|\+\s]+`)
	bracketRe    = regexp.MustCompile(`[\(\[（【].*?[\)\]）】]`)
	artistSplitR = regexp.MustCompile(`[&、,/，\\|+·\s]+`)
)

func normStr(s string) string {
	return normRe.ReplaceAllString(strings.ToLower(strings.TrimSpace(s)), "")
}

func cleanTitle(s string) string {
	c := strings.TrimSpace(bracketRe.ReplaceAllString(s, ""))
	if c == "" {
		return s
	}
	return c
}

func artistsOverlap(a, b string) bool {
	ta := artistSplitR.Split(a, -1)
	tb := artistSplitR.Split(b, -1)
	var na, nb []string
	for _, x := range ta {
		if v := normStr(x); v != "" {
			na = append(na, v)
		}
	}
	for _, x := range tb {
		if v := normStr(x); v != "" {
			nb = append(nb, v)
		}
	}
	if len(na) == 0 || len(nb) == 0 {
		return false
	}
	for _, x := range na {
		for _, y := range nb {
			if x == y || (len([]rune(x)) >= 2 && strings.Contains(y, x)) || (len([]rune(y)) >= 2 && strings.Contains(x, y)) {
				return true
			}
		}
	}
	return false
}

func songsLikelySame(a, b SongItem) bool {
	na, nb := normStr(a.Name), normStr(b.Name)
	ca, cb := normStr(cleanTitle(a.Name)), normStr(cleanTitle(b.Name))
	if na == "" || nb == "" {
		return false
	}
	if na != nb && (ca == "" || cb == "" || ca != cb) {
		return false
	}
	if a.Artist == "" || b.Artist == "" {
		return true
	}
	return artistsOverlap(a.Artist, b.Artist)
}

func songKey(s SongItem) string {
	sid := s.MediaID
	if sid == "" {
		sid = s.ID
	}
	return s.Platform + ":" + sid
}

func appendUniqueByKey(base, more []SongItem) []SongItem {
	seen := make(map[string]bool, len(base))
	for _, s := range base {
		seen[songKey(s)] = true
	}
	for _, s := range more {
		k := songKey(s)
		if !seen[k] {
			seen[k] = true
			base = append(base, s)
		}
	}
	return base
}

func fuseSongLists(primary, secondary []SongItem) []SongItem {
	fused := make([]SongItem, 0, len(primary)+len(secondary))
	seen := make(map[string]bool, len(primary)+len(secondary))

	for _, item := range primary {
		k := songKey(item)
		if seen[k] {
			continue
		}
		seen[k] = true
		fused = append(fused, item)
	}

	var extras []SongItem
	for _, item := range secondary {
		k := songKey(item)
		if seen[k] {
			continue
		}
		seen[k] = true

		matchedIdx := -1
		for i := range fused {
			if songsLikelySame(fused[i], item) {
				matchedIdx = i
				break
			}
		}
		if matchedIdx >= 0 {
			fused[matchedIdx].AltSources = append(fused[matchedIdx].AltSources, item)
			if fused[matchedIdx].PicURL == "" && item.PicURL != "" {
				fused[matchedIdx].PicURL = item.PicURL
			}
			if fused[matchedIdx].Duration <= 0 && item.Duration > 0 {
				fused[matchedIdx].Duration = item.Duration
			}
		} else {
			extras = append(extras, item)
		}
	}

	// Interleave primary (Kuwo FLAC) and unique secondary (NetEase Official) smoothly after top 10
	if len(fused) <= 10 || len(extras) == 0 {
		return append(fused, extras...)
	}
	out := make([]SongItem, 0, len(fused)+len(extras))
	out = append(out, fused[:10]...)
	pIdx, sIdx := 10, 0
	for pIdx < len(fused) || sIdx < len(extras) {
		for c := 0; c < 3 && pIdx < len(fused); c++ {
			out = append(out, fused[pIdx])
			pIdx++
		}
		for c := 0; c < 2 && sIdx < len(extras); c++ {
			out = append(out, extras[sIdx])
			sIdx++
		}
	}
	return out
}

func htmlUnescapeBasic(s string) string {
	r := strings.NewReplacer("&amp;", "&", "&quot;", "\"", "&#39;", "'", "&apos;", "'", "&lt;", "<", "&gt;", ">", "&nbsp;", " ")
	return r.Replace(s)
}

func anyToString(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		if t == float64(int64(t)) {
			return strconv.FormatInt(int64(t), 10)
		}
		return strconv.FormatFloat(t, 'f', -1, 64)
	case int:
		return strconv.Itoa(t)
	case int64:
		return strconv.FormatInt(t, 10)
	case json.Number:
		return t.String()
	default:
		return ""
	}
}

func anyToInt(v any) int {
	switch t := v.(type) {
	case float64:
		return int(t)
	case int:
		return t
	case int64:
		return int(t)
	case string:
		n, _ := strconv.Atoi(strings.TrimSpace(t))
		return n
	default:
		return 0
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=UTF-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// StartLocalServer launches the embedded UI + Domestic Music Engine on an available localhost port.
func StartLocalServer(preferredPort int) (string, *http.Server, error) {
	engine := NewDomesticEngine()
	subFS, err := fs.Sub(embeddedWeb, "web")
	if err != nil {
		return "", nil, err
	}
	fileServer := http.FileServer(http.FS(subFS))

	mux := http.NewServeMux()
	mux.HandleFunc("/api/proxy", engine.handleProxy)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		fileServer.ServeHTTP(w, r)
	})

	addr := fmt.Sprintf("127.0.0.1:%d", preferredPort)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			return "", nil, err
		}
	}

	srv := &http.Server{Handler: mux}
	go func() {
		_ = srv.Serve(ln)
	}()

	return "http://" + ln.Addr().String(), srv, nil
}

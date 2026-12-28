//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2"
)

var (
	dwmapi                = syscall.NewLazyDLL("dwmapi.dll")
	procDwmSetWindowAttr  = dwmapi.NewProc("DwmSetWindowAttribute")
	user32                = syscall.NewLazyDLL("user32.dll")
	procLoadImageW        = user32.NewProc("LoadImageW")
	procSendMessageW      = user32.NewProc("SendMessageW")
	kernel32              = syscall.NewLazyDLL("kernel32.dll")
	procGetModuleHandleW  = kernel32.NewProc("GetModuleHandleW")
)

func applyDarkTitleBarAndIcon(hwnd uintptr) {
	if hwnd == 0 {
		return
	}
	// Enable Windows 10/11 Immersive Dark Mode titlebar (DWMWA_USE_IMMERSIVE_DARK_MODE = 20)
	var dark int32 = 1
	_, _, _ = procDwmSetWindowAttr.Call(hwnd, 20, uintptr(unsafe.Pointer(&dark)), unsafe.Sizeof(dark))
	// Set embedded PE icon resource ID 1 for window titlebar & taskbar
	hInst, _, _ := procGetModuleHandleW.Call(0)
	const imageIcon = 1
	const lrDefaultSize = 0x00000040
	const wmSetIcon = 0x0080
	if hIconBig, _, _ := procLoadImageW.Call(hInst, 1, imageIcon, 0, 0, lrDefaultSize); hIconBig != 0 {
		_, _, _ = procSendMessageW.Call(hwnd, wmSetIcon, 1, hIconBig)
		_, _, _ = procSendMessageW.Call(hwnd, wmSetIcon, 0, hIconBig)
	}
}

func main() {
	urlStr, srv, err := StartLocalServer(39278)
	if err != nil {
		os.Exit(1)
	}
	defer srv.Close()

	// Store WebView2 user data (localStorage playlists/favorites/settings) persistently in %APPDATA%\SuiWoTing
	dataDir := ""
	if appData, err := os.UserConfigDir(); err == nil {
		dataDir = filepath.Join(appData, "SuiWoTing", "WebView2")
		_ = os.MkdirAll(dataDir, 0o755)
	}

	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		DataPath:  dataDir,
		WindowOptions: webview2.WindowOptions{
			Title:  "随我听 · 无损音乐桌面版",
			Width:  1320,
			Height: 840,
			IconId: 1,
			Center: true,
		},
	})
	if w == nil {
		// Graceful fallback on very old Windows machines without Edge WebView2 Runtime:
		// Open in default browser while keeping the domestic local engine alive!
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", urlStr).Start()
		select {}
	}
	defer w.Destroy()

	applyDarkTitleBarAndIcon(uintptr(w.Window()))
	w.SetSize(1320, 840, webview2.HintNone)
	w.SetSize(960, 620, webview2.HintMin)
	w.Navigate(urlStr)
	w.Run()
}

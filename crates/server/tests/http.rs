//! Static files, health, origin check and shutdown.

mod common;

use std::{path::PathBuf, sync::LazyLock};

use axum::{Router, routing::get};
use common::*;
use server::{Config, Services};
use tokio_tungstenite::{
    connect_async,
    tungstenite::{Error, Message, client::IntoClientRequest},
};

/// Written once: the tests run at the same time and share the files.
fn web_dir() -> PathBuf {
    static DIR: LazyLock<PathBuf> = LazyLock::new(write_web_dir);
    DIR.clone()
}

fn write_web_dir() -> PathBuf {
    let dir = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("web");
    std::fs::create_dir_all(dir.join("assets")).unwrap();
    std::fs::create_dir_all(dir.join("pages")).unwrap();
    std::fs::write(dir.join("pages/home.html"), "<h1>Home</h1>").unwrap();
    std::fs::write(dir.join("pages/how-to-play.html"), "<h1>Guide</h1>").unwrap();
    std::fs::write(dir.join("index.html"), "<h1>Trap Ludo</h1>").unwrap();
    std::fs::write(dir.join("pages/ludo-2-player.html"), "<h1>Two</h1>").unwrap();
    std::fs::write(dir.join("assets/app-abc123.js"), "let x = 1;".repeat(200)).unwrap();
    std::fs::write(dir.join("icon.svg"), "<svg/>").unwrap();
    for name in ["sw.js", "manifest.webmanifest", "assets/engine-abc.wasm"] {
        std::fs::write(dir.join(name), "x").unwrap();
    }
    dir
}

#[tokio::test]
async fn static_files() {
    let s = start(Config {
        web_dir: web_dir(),
        ..fast()
    })
    .await;
    for (path, status, text, listed) in [
        ("/", 200, "<h1>Home</h1>", true),
        ("/?utm_source=x", 200, "<h1>Home</h1>", true),
        ("/how-to-play", 200, "<h1>Guide</h1>", true),
        ("/ludo-2-player", 200, "<h1>Two</h1>", true),
        ("/index.html", 200, "<h1>Trap Ludo</h1>", false),
        ("/r/ABCDE", 200, "<h1>Trap Ludo</h1>", false),
        ("/r/ABCDE?x=1", 200, "<h1>Trap Ludo</h1>", false),
        ("/new/bot", 200, "<h1>Trap Ludo</h1>", false),
        ("/me", 200, "<h1>Trap Ludo</h1>", false),
        ("/nonsense", 404, "<h1>Trap Ludo</h1>", false),
        ("/home", 404, "<h1>Trap Ludo</h1>", false),
        ("/r/", 404, "<h1>Trap Ludo</h1>", false),
    ] {
        let (head, body) = s.get(path, "").await;
        assert!(
            head.starts_with(&format!("http/1.1 {status}")),
            "{path}: {head}"
        );
        assert!(head.contains("cache-control: no-cache"), "{path}: {head}");
        assert!(head.contains("content-type: text/html"), "{path}: {head}");
        assert_eq!(
            head.contains("x-robots-tag: noindex"),
            !listed,
            "{path}: {head}"
        );
        assert_eq!(body, text.as_bytes(), "{path}");
    }
    let (head, _) = s.get("/how-to-play/", "").await;
    assert!(head.starts_with("http/1.1 308"), "{head}");
    assert!(head.contains("location: /how-to-play\r"), "{head}");
    for path in ["//evil.example/", "/home/", "/gone/"] {
        let (head, _) = s.get(path, "").await;
        assert!(!head.contains("location:"), "{path}: {head}");
    }
    let (head, _) = s
        .get("/assets/app-abc123.js", "Accept-Encoding: gzip\r\n")
        .await;
    assert!(head.contains("max-age=31536000, immutable"), "{head}");
    assert!(head.contains("content-encoding: gzip"), "{head}");
    let (head, _) = s.get("/icon.svg", "").await;
    assert!(head.contains("max-age=3600"), "{head}");
    for (path, kind, cache) in [
        ("/sw.js", "text/javascript", "no-cache"),
        (
            "/manifest.webmanifest",
            "application/manifest+json",
            "no-cache",
        ),
        ("/assets/engine-abc.wasm", "application/wasm", "immutable"),
    ] {
        let (head, _) = s.get(path, "").await;
        assert!(head.contains(&format!("content-type: {kind}")), "{head}");
        assert!(head.contains(cache), "{head}");
    }
    for path in [
        "/assets/gone.js",
        "/gone.png",
        "/pages/home.html",
        "/../Cargo.toml",
        "/%2e%2e/%2e%2e/Cargo.toml",
    ] {
        let (head, _) = s.get(path, "").await;
        assert!(head.starts_with("http/1.1 404"), "{path}: {head}");
        assert!(head.contains("no-cache"), "{path}: {head}");
    }
}

#[tokio::test]
async fn api_routes_never_get_the_page() {
    let services = Services {
        api: Router::new().route("/api/hello", get(|| async { "hi" })),
        ..Services::none()
    };
    let cfg = Config {
        web_dir: web_dir(),
        ..fast()
    };
    let s = start_with(cfg, services).await;
    assert_eq!(s.get("/api/hello", "").await.1, b"hi");
    for path in ["/api", "/api/", "/api/nope", "/api/hello/x"] {
        let (head, body) = s.get(path, "").await;
        assert!(head.starts_with("http/1.1 404"), "{path}: {head}");
        assert_eq!(body, br#"{"error":"not_found"}"#);
    }
}

#[tokio::test]
async fn security_headers() {
    let cfg = Config {
        web_dir: web_dir(),
        ..fast()
    };
    let s = start(cfg).await;
    for path in [
        "/",
        "/r/ABCDE",
        "/assets/app-abc123.js",
        "/healthz",
        "/gone.png",
    ] {
        let (head, _) = s.get(path, "").await;
        for line in [
            "content-security-policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/ https://www.googletagmanager.com; style-src",
            "img-src 'self' data: blob: https://*.googleusercontent.com https://*.google-analytics.com https://*.googletagmanager.com; ",
            "connect-src 'self' https://accounts.google.com/gsi/ https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; ",
            "worker-src 'self'; manifest-src 'self'; object-src 'none'",
            "frame-ancestors 'self' https://gamejolt.net https://serve.gamejolt.net\r",
            "x-content-type-options: nosniff",
            "referrer-policy: strict-origin-when-cross-origin",
            "cross-origin-opener-policy: same-origin-allow-popups",
            "strict-transport-security: max-age=31536000",
            "permissions-policy: camera=(), microphone=(), ",
        ] {
            assert!(format!("{head}\r").contains(line), "{path}: {line}\n{head}");
        }
    }
}

#[tokio::test]
async fn origin_is_checked() {
    let s = start(fast()).await;
    let connect = |origin: &str| {
        let mut req = format!("ws://{}/ws", s.addr).into_client_request().unwrap();
        req.headers_mut().insert("origin", origin.parse().unwrap());
        connect_async(req)
    };
    assert!(connect("http://localhost:5173").await.is_ok());
    match connect("https://evil.example").await {
        Err(Error::Http(res)) => assert_eq!(res.status(), 403),
        other => panic!("expected 403, got {other:?}"),
    }
}

#[tokio::test]
async fn shutdown_closes_sockets() {
    let mut s = start(fast()).await;
    let mut c = s.client().await;
    c.create("online", 2, &[]).await;
    let health = s.health().await;
    assert_eq!(
        (&health["rooms"], &health["connections"]),
        (&1.into(), &1.into())
    );
    s.stop.take().unwrap().send(()).unwrap();
    loop {
        if let Message::Close(frame) = c.raw().await.unwrap() {
            assert_eq!(u16::from(frame.unwrap().code), 1001);
            break;
        }
    }
    s.task.await.unwrap().unwrap();
}

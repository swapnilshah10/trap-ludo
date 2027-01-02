//! The built web app.

use std::path::Path;

use axum::{
    Json,
    body::Body,
    extract::{Request, State},
    http::{HeaderName, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
};
use tower::ServiceExt;
use tower_http::services::{ServeDir, ServeFile};

use crate::hub::Hub;

/// Only this site, plus what Google sign-in and Google Analytics (public/ga.js)
/// need. React sets inline styles, Vite
/// puts small images into the bundle as `data:`, the share card is a `blob:`
/// image, and the offline game is WebAssembly (which does not allow `eval`).
///
/// Game Jolt's browser build shows the live site in a frame: a page on
/// gamejolt.net frames serve.gamejolt.net, which holds the build. Every game
/// there shares that host, so any of them can frame us. The session cookie is
/// `SameSite=Lax` and is not sent there: a framed visitor is a guest.
const CSP: &str = "default-src 'self'; \
    script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/ https://www.googletagmanager.com; \
    style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; \
    img-src 'self' data: blob: https://*.googleusercontent.com https://*.google-analytics.com https://*.googletagmanager.com; \
    connect-src 'self' https://accounts.google.com/gsi/ https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; \
    frame-src https://accounts.google.com/gsi/; \
    worker-src 'self'; manifest-src 'self'; \
    object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://gamejolt.net https://serve.gamejolt.net";

/// What the page never uses, so that a script that got in cannot ask for it.
const PERMISSIONS: &str = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), \
    serial=(), bluetooth=(), midi=(), display-capture=()";

pub async fn security_headers(mut res: Response) -> Response {
    let headers = [
        (header::CONTENT_SECURITY_POLICY, CSP),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "strict-origin-when-cross-origin"),
        // Browsers ignore this one without HTTPS, so it does no harm on localhost.
        (header::STRICT_TRANSPORT_SECURITY, "max-age=31536000"),
        (HeaderName::from_static("permissions-policy"), PERMISSIONS),
        // The Google popup talks to the page that opened it.
        (
            HeaderName::from_static("cross-origin-opener-policy"),
            "same-origin-allow-popups",
        ),
    ];
    for (name, value) in headers {
        res.headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    res
}

pub async fn serve(State(hub): State<std::sync::Arc<Hub>>, req: Request) -> Response {
    let path = req.uri().path().to_owned();
    // Unknown API routes end here. They must not get the HTML page.
    if path == "/api" || path.starts_with("/api/") {
        let body = Json(serde_json::json!({"error": "not_found"}));
        return (StatusCode::NOT_FOUND, body).into_response();
    }
    let readable = matches!(*req.method(), Method::GET | Method::HEAD);
    let dir = &hub.cfg.web_dir;
    let pages = Path::new(dir).join("pages");
    // One address for each page: /daily/ goes to /daily.
    if let Some(name) = path.strip_suffix('/').and_then(page_name)
        && path != "/"
        && readable
        && exists(&pages.join(&name)).await
    {
        let to = HeaderValue::from_str(&format!("/{}", name.trim_end_matches(".html")));
        return match to {
            Ok(to) => (StatusCode::PERMANENT_REDIRECT, [(header::LOCATION, to)]).into_response(),
            Err(_) => StatusCode::NOT_FOUND.into_response(),
        };
    }
    let mut page_req = Request::new(Body::empty());
    *page_req.method_mut() = req.method().clone();

    // The build writes a file for every page that search engines may list.
    let listed = match page_name(&path) {
        Some(name) if readable && exists(&pages.join(&name)).await => Some(pages.join(name)),
        _ => None,
    };
    let is_listed = listed.is_some();
    let mut is_page = is_listed || path.ends_with('/') || path.ends_with(".html");
    let mut res = if let Some(page) = listed {
        file(ServeFile::new(page).oneshot(page_req).await)
    } else if path.starts_with("/pages/") {
        StatusCode::NOT_FOUND.into_response() // they have addresses of their own
    } else {
        let mut res = file(ServeDir::new(dir).oneshot(req).await);
        if res.status() == StatusCode::NOT_FOUND && readable && has_no_ending(&path) {
            res = file(
                ServeFile::new(Path::new(dir).join("index.html"))
                    .oneshot(page_req)
                    .await,
            );
            // People still get the app, which shows the start screen.
            if res.status().is_success() && !is_app_route(&path) {
                *res.status_mut() = StatusCode::NOT_FOUND;
            }
            is_page = true;
        }
        res
    };
    if is_page && !is_listed {
        // Rooms, setup pages and my stats: private or empty for a robot.
        res.headers_mut().insert(
            HeaderName::from_static("x-robots-tag"),
            HeaderValue::from_static("noindex"),
        );
    }

    let cache = if !(res.status().is_success() || res.status() == StatusCode::NOT_MODIFIED)
        || is_page
        || controls_updates(&path)
    {
        "no-cache"
    } else if path.starts_with("/assets/") {
        // Vite puts a content hash in these names.
        "public, max-age=31536000, immutable"
    } else {
        "public, max-age=3600"
    };
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    res
}

fn file<B, E>(res: Result<axum::http::Response<B>, E>) -> Response
where
    axum::http::Response<B>: IntoResponse,
{
    match res {
        Ok(res) => res.into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

/// An old copy of these would keep an installed app on an old version.
fn controls_updates(path: &str) -> bool {
    matches!(path, "/sw.js" | "/manifest.json") || path.ends_with(".webmanifest")
}

/// `/daily` is `daily.html` in the folder `pages`, and `/` is `home.html`.
fn page_name(path: &str) -> Option<String> {
    let name = match path.strip_prefix('/')? {
        "" => "home",
        "home" => return None,
        name => name,
    };
    let plain = name
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    plain.then(|| format!("{name}.html"))
}

async fn exists(file: &Path) -> bool {
    tokio::fs::try_exists(file).await.unwrap_or(false)
}

/// The addresses of web/src/ui/router.ts that have no page in `pages`.
fn is_app_route(path: &str) -> bool {
    path == "/me"
        || ["/r/", "/new/"]
            .iter()
            .any(|start| path.len() > start.len() && path.starts_with(start))
}

/// A missing script or image must be a 404, not the HTML page.
fn has_no_ending(path: &str) -> bool {
    let last = path.rsplit('/').next().unwrap_or_default();
    !path.starts_with("/assets/") && !last.contains('.')
}

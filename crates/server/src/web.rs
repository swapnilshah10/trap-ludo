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

/// Only this site, plus what Google sign-in needs. React sets inline styles, Vite
/// puts small images into the bundle as `data:`, the share card is a `blob:`
/// image, and the offline game is WebAssembly (which does not allow `eval`).
const CSP: &str = "default-src 'self'; \
    script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/; \
    style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; \
    img-src 'self' data: blob: https://*.googleusercontent.com; \
    connect-src 'self' https://accounts.google.com/gsi/; \
    frame-src https://accounts.google.com/gsi/; \
    worker-src 'self'; manifest-src 'self'; \
    object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

pub async fn security_headers(mut res: Response) -> Response {
    let headers = [
        (header::CONTENT_SECURITY_POLICY, CSP),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "strict-origin-when-cross-origin"),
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
    let mut index_req = Request::new(Body::empty());
    *index_req.method_mut() = req.method().clone();

    let mut res = file(ServeDir::new(dir).oneshot(req).await);
    let mut is_page = path.ends_with('/') || path.ends_with(".html");
    if res.status() == StatusCode::NOT_FOUND && readable && is_app_route(&path) {
        res = file(
            ServeFile::new(Path::new(dir).join("index.html"))
                .oneshot(index_req)
                .await,
        );
        is_page = true;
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

/// A missing script or image must be a 404, not the HTML page.
fn is_app_route(path: &str) -> bool {
    let last = path.rsplit('/').next().unwrap_or_default();
    !path.starts_with("/assets/") && !last.contains('.')
}

//! Game server of Trap Ludo: WebSocket rooms and the static web app.

pub mod config;
mod history;
mod hub;
mod limit;
pub mod proto;
mod room;
mod runs;
mod services;
mod text;
mod web;
mod ws;

use std::{sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, middleware::map_response, routing::get};
use tokio::{net::TcpListener, sync::watch};
use tower_http::compression::CompressionLayer;

pub use config::{Config, Seed};
pub use hub::CLOSE_REPLACED;
use hub::Hub;
pub use services::Services;

/// How long open requests and sockets get to finish at shutdown.
const SHUTDOWN_TIME: Duration = Duration::from_secs(3);

fn router(hub: Arc<Hub>) -> Router {
    let files = Router::new()
        .fallback(web::serve)
        .layer(CompressionLayer::new());
    let api = hub.services.api.clone();
    Router::new()
        .route("/ws", get(ws::upgrade))
        .route("/healthz", get(healthz))
        .with_state(hub.clone())
        .merge(api)
        .fallback_service(files.with_state(hub))
        .layer(map_response(web::security_headers))
}

async fn healthz(State(hub): State<Arc<Hub>>) -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "ok": true,
        "rooms": hub.room_count(),
        "connections": hub.conn_count(),
    }))
}

/// Serves until `stop` resolves, then closes all sockets. Returns at most
/// about `SHUTDOWN_TIME` after that.
pub async fn serve(
    listener: TcpListener,
    cfg: Config,
    services: Services,
    stop: impl Future<Output = ()> + Send + 'static,
) -> std::io::Result<()> {
    let (stop_tx, stop_rx) = watch::channel(false);
    let hub = Hub::new(cfg, services, stop_rx.clone());
    tokio::spawn(async move {
        stop.await;
        let _ = stop_tx.send(true);
    });

    let stopped = |mut rx: watch::Receiver<bool>| async move {
        let _ = rx.wait_for(|stop| *stop).await;
    };
    let server = axum::serve(listener, router(hub.clone()))
        .with_graceful_shutdown(stopped(stop_rx.clone()))
        .into_future();
    let everything = async {
        server.await?;
        // Upgraded sockets are not part of the HTTP server's graceful shutdown.
        while hub.conn_count() > 0 {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        Ok(())
    };
    let time_up = async {
        stopped(stop_rx).await;
        tokio::time::sleep(SHUTDOWN_TIME).await;
    };
    tokio::select! {
        result = everything => result,
        () = time_up => {
            tracing::warn!("some connections did not finish in time");
            Ok(())
        }
    }
}

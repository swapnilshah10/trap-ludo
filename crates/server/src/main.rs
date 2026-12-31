use std::time::Duration;

use accounts::Accounts;
use anyhow::{Context, Result};
use server::{Config, Services};
use tokio::{
    net::TcpListener,
    signal::unix::{SignalKind, signal},
    time::timeout,
};
use tracing_subscriber::EnvFilter;

/// Longest wait for accounts at startup. The game must come up without them.
const ACCOUNTS_START: Duration = Duration::from_secs(3);
/// Longest wait for unsaved games. Closing the sockets takes up to 3 seconds
/// before this, and the container is killed after 20.
const ACCOUNTS_STOP: Duration = Duration::from_secs(5);

fn main() -> Result<()> {
    let runtime = tokio::runtime::Runtime::new()?;
    let result = runtime.block_on(run());
    // Do not wait for blocking work, such as a slow DNS lookup.
    runtime.shutdown_background();
    result
}

async fn run() -> Result<()> {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info"))
        // At a lower level these crates log whole frames, with chat and keys.
        .add_directive("tungstenite=info".parse()?)
        .add_directive("tokio_tungstenite=info".parse()?);
    tracing_subscriber::fmt().with_env_filter(filter).init();

    let cfg = Config::from_env()?;
    let mut term = signal(SignalKind::terminate())?;
    // Clients that connect from here on wait in the queue of the socket.
    let listener = TcpListener::bind((cfg.bind, cfg.port))
        .await
        .with_context(|| format!("cannot listen on {}:{}", cfg.bind, cfg.port))?;
    let accounts = match timeout(ACCOUNTS_START, Accounts::from_env()).await {
        Ok(Ok(accounts)) => Some(accounts),
        // Only the outer message: the causes could quote the database address.
        Ok(Err(e)) => {
            tracing::error!(error = %e, "accounts are off");
            None
        }
        Err(_) => {
            tracing::error!("accounts are off: they took too long to start");
            None
        }
    };
    tracing::info!(address = %listener.local_addr()?, web_dir = %cfg.web_dir.display(), "listening");

    // Until this is done, Hard bots play like Medium ones.
    std::thread::spawn(|| {
        bot::prepare(&engine::Layout::standard());
        tracing::info!("hard bots are ready");
    });

    let services = accounts
        .as_ref()
        .map_or_else(Services::none, Services::from);
    let result = server::serve(listener, cfg, services, async move {
        tokio::select! {
            _ = term.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
        tracing::info!("shutting down");
    })
    .await;
    if let Some(accounts) = accounts
        && timeout(ACCOUNTS_STOP, accounts.shutdown()).await.is_err()
    {
        tracing::warn!("some games may not be saved");
    }
    Ok(result?)
}

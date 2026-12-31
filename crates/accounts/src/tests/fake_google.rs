//! Google's key server and token signing, with keys made only for these tests.

use std::sync::{
    Arc,
    atomic::{AtomicBool, AtomicUsize, Ordering},
};
use std::time::{SystemTime, UNIX_EPOCH};

use axum::{Router, http::StatusCode, response::IntoResponse, routing::get};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::{
    rand::SystemRandom,
    signature::{RSA_PKCS1_SHA256, RsaKeyPair, RsaPublicKeyComponents},
};
use serde_json::{Value, json};

pub const CLIENT_ID: &str = "test-client.apps.googleusercontent.com";

pub fn key_a() -> RsaKeyPair {
    RsaKeyPair::from_der(include_bytes!("key_a.der")).unwrap()
}

pub fn key_b() -> RsaKeyPair {
    RsaKeyPair::from_der(include_bytes!("key_b.der")).unwrap()
}

pub fn b64(bytes: impl AsRef<[u8]>) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

/// The public modulus and exponent.
pub fn public(pair: &RsaKeyPair) -> RsaPublicKeyComponents<Vec<u8>> {
    pair.public().into()
}

pub fn jwk(id: &str, pair: &RsaKeyPair) -> Value {
    let RsaPublicKeyComponents { n, e } = public(pair);
    json!({"kty": "RSA", "alg": "RS256", "use": "sig", "kid": id, "n": b64(n), "e": b64(e)})
}

pub fn now() -> u64 {
    let time = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    time.as_secs()
}

pub fn claims(sub: &str, name: &str) -> Value {
    json!({
        "iss": "https://accounts.google.com", "aud": CLIENT_ID, "azp": CLIENT_ID,
        "sub": sub, "email": format!("{sub}@mail.example"), "email_verified": true,
        "name": name, "picture": "https://lh3.googleusercontent.com/a/abc=s96-c",
        "iat": now() - 5, "exp": now() + 3600,
    })
}

pub fn sign(header: &Value, claims: &Value, pair: &RsaKeyPair) -> String {
    let text = format!("{}.{}", b64(header.to_string()), b64(claims.to_string()));
    let mut signature = vec![0; pair.public().modulus_len()];
    pair.sign(
        &RSA_PKCS1_SHA256,
        &SystemRandom::new(),
        text.as_bytes(),
        &mut signature,
    )
    .unwrap();
    format!("{text}.{}", b64(signature))
}

pub fn token(claims: &Value) -> String {
    sign(
        &json!({"alg": "RS256", "kid": "a", "typ": "JWT"}),
        claims,
        &key_a(),
    )
}

/// Serves the public part of key "a".
#[derive(Clone)]
pub struct KeyServer {
    pub url: String,
    pub hits: Arc<AtomicUsize>,
    pub broken: Arc<AtomicBool>,
}

impl KeyServer {
    pub async fn start() -> Self {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let server = Self {
            url: format!("http://{}/certs", listener.local_addr().unwrap()),
            hits: Arc::default(),
            broken: Arc::default(),
        };
        let state = server.clone();
        let app = Router::new().route(
            "/certs",
            get(async move || {
                state.hits.fetch_add(1, Ordering::SeqCst);
                if state.broken.load(Ordering::SeqCst) {
                    return StatusCode::INTERNAL_SERVER_ERROR.into_response();
                }
                let body = json!({"keys": [jwk("a", &key_a())]}).to_string();
                ([("cache-control", "public, max-age=20000")], body).into_response()
            }),
        );
        tokio::spawn(async move { axum::serve(listener, app).await });
        server
    }

    pub fn hits(&self) -> usize {
        self.hits.load(Ordering::SeqCst)
    }
}

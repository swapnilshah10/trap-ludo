use std::{sync::atomic::Ordering, time::Duration};

use ring::hmac;
use serde_json::{Value, json};

use super::fake_google::*;
use crate::google::{Key, Keys, Reject, clean_picture, max_age, parse_keys, verify};

fn key(id: &str) -> Key {
    let set = json!({"keys": [jwk(id, &key_a())]}).to_string();
    parse_keys(&set).unwrap().remove(0)
}

fn with(name: &str, value: Value) -> Value {
    let mut c = claims("1", "Asha");
    c[name] = value;
    c
}

#[test]
fn a_good_token_is_accepted() {
    let ok = verify(
        &token(&claims("108", "Asha Rao")),
        &key("a"),
        CLIENT_ID,
        now(),
    )
    .unwrap();
    assert_eq!(ok.sub, "108");
    assert_eq!(ok.email, "108@mail.example");
    assert_eq!(ok.name.as_deref(), Some("Asha Rao"));
    for good in [
        with("iss", json!("accounts.google.com")),
        with("email_verified", json!("true")),
    ] {
        assert!(verify(&token(&good), &key("a"), CLIENT_ID, now()).is_some());
    }
}

#[test]
fn wrong_claims_are_rejected() {
    let mut no_exp = claims("1", "Asha");
    no_exp.as_object_mut().unwrap().remove("exp");
    let mut no_verified = claims("1", "Asha");
    no_verified
        .as_object_mut()
        .unwrap()
        .remove("email_verified");
    for bad in [
        with("aud", json!("other.apps.googleusercontent.com")),
        with("aud", json!([CLIENT_ID, "other"])),
        with("iss", json!("https://accounts.google.com.evil.org")),
        with("exp", json!(now() - 120)),
        with("iat", json!(now() + 600)),
        with("nbf", json!(now() + 600)),
        with("email_verified", json!(false)),
        with("email_verified", json!("false")),
        with("sub", json!("")),
        no_exp,
        no_verified,
    ] {
        let got = verify(&token(&bad), &key("a"), CLIENT_ID, now());
        assert!(got.is_none(), "{bad}");
    }
}

#[test]
fn changed_tokens_and_other_keys_are_rejected() {
    let check = |t: &str| verify(t, &key("a"), CLIENT_ID, now()).is_some();
    let good = token(&claims("1", "Asha"));
    assert!(check(&good));
    let parts: Vec<&str> = good.split('.').collect();
    let other = b64(claims("2", "Mallory").to_string());
    assert!(!check(&format!("{}.{other}.{}", parts[0], parts[2])));
    assert!(!check(&format!("{}.{}.", parts[0], parts[1])));
    let by_b = sign(
        &json!({"alg": "RS256", "kid": "a"}),
        &claims("1", "Asha"),
        &key_b(),
    );
    assert!(!check(&by_b));
    for junk in ["", ".", "..", "a.b.c", "a.b"] {
        assert!(!check(junk));
    }
}

#[tokio::test]
async fn only_rs256_reaches_the_signature_check() {
    let server = KeyServer::start().await;
    let keys = Keys::new(server.url.clone());
    let body = b64(claims("1", "Asha").to_string());

    let none = format!("{}.{body}.", b64(r#"{"alg":"none","kid":"a"}"#));
    // The public key used as an HMAC secret.
    let head = b64(r#"{"alg":"HS256","kid":"a"}"#);
    let secret = public(&key_a()).n;
    let mac = hmac::sign(
        &hmac::Key::new(hmac::HMAC_SHA256, &secret),
        format!("{head}.{body}").as_bytes(),
    );
    let hs256 = format!("{head}.{body}.{}", b64(mac));
    // Signed correctly, but not in the one accepted form.
    let c = claims("1", "Asha");
    let lower = sign(&json!({"alg": "rs256", "kid": "a"}), &c, &key_a());
    let no_id = sign(&json!({"alg": "RS256"}), &c, &key_a());
    let crit = sign(
        &json!({"alg": "RS256", "kid": "a", "crit": ["x"]}),
        &c,
        &key_a(),
    );
    let long = format!("{}{}", token(&c), "A".repeat(5000));
    for bad in [none, hs256, lower, no_id, crit, long, "x".into()] {
        assert_eq!(
            keys.check(&bad, CLIENT_ID).await.unwrap_err(),
            Reject::BadToken
        );
    }
    assert_eq!(
        server.hits(),
        0,
        "bad forms must not cause a request to Google"
    );
    assert!(keys.check(&token(&c), CLIENT_ID).await.is_ok());
}

#[tokio::test]
async fn keys_are_cached_and_unknown_ids_are_limited() {
    let server = KeyServer::start().await;
    let keys = Keys::new(server.url.clone());
    let good = token(&claims("1", "Asha"));
    let (one, two) = tokio::join!(keys.check(&good, CLIENT_ID), keys.check(&good, CLIENT_ID));
    assert!(one.is_ok() && two.is_ok());
    assert_eq!(server.hits(), 1);
    for i in 0..20 {
        let head = json!({"alg": "RS256", "kid": format!("new{i}")});
        let unknown = sign(&head, &claims("1", "Asha"), &key_b());
        assert_eq!(
            keys.check(&unknown, CLIENT_ID).await.unwrap_err(),
            Reject::BadToken
        );
    }
    assert_eq!(server.hits(), 1, "no second request within 30 seconds");
}

#[tokio::test]
async fn a_failed_key_request_is_repeated_soon() {
    let server = KeyServer::start().await;
    server.broken.store(true, Ordering::SeqCst);
    let keys = Keys::new(server.url.clone());
    let good = token(&claims("1", "Asha"));
    for _ in 0..5 {
        assert_eq!(
            keys.check(&good, CLIENT_ID).await.unwrap_err(),
            Reject::Unavailable
        );
    }
    assert_eq!(server.hits(), 1);
    server.broken.store(false, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert!(keys.check(&good, CLIENT_ID).await.is_ok());
}

#[test]
fn key_lists_and_cache_headers() {
    let mut encryption = jwk("x", &key_a());
    encryption["use"] = json!("enc");
    let mut other_alg = jwk("y", &key_a());
    other_alg["alg"] = json!("RS512");
    let ec = json!({"kty": "EC", "kid": "z", "crv": "P-256"});
    let set = json!({"keys": [encryption, other_alg, ec]}).to_string();
    assert!(parse_keys(&set).unwrap().is_empty());
    assert_eq!(
        max_age("public, max-age=20000, no-transform").as_secs(),
        20000
    );
    assert_eq!(max_age("no-cache").as_secs(), 300);
    assert_eq!(max_age("max-age=99999999").as_secs(), 86400);
}

#[test]
fn only_pictures_from_google() {
    let good = "https://lh3.googleusercontent.com/a/abc=s96-c";
    assert_eq!(clean_picture(good).as_deref(), Some(good));
    for bad in [
        "http://lh3.googleusercontent.com/a",
        "https://googleusercontent.com.evil.org/a",
        "https://evilgoogleusercontent.com/a",
        "https://evil.org/lh3.googleusercontent.com/a",
        "https://user@lh3.googleusercontent.com/a",
        "https://evil.org#.googleusercontent.com/a",
        "https://evil.org\\.googleusercontent.com/a",
        "https://lh3.googleusercontent.com/a\"onerror=",
        "https://lh3.googleusercontent.com",
        "javascript:alert(1)",
    ] {
        assert_eq!(clean_picture(bad), None, "{bad}");
    }
}

/// `cargo test -p accounts -- --ignored real_google`: needs the internet.
#[tokio::test]
#[ignore]
async fn real_google_keys_load() {
    let keys = Keys::new(crate::config::Config::default().google_keys_url);
    let unknown = token(&claims("1", "Asha"));
    // BadToken and not Unavailable: the list was loaded, "a" is not in it.
    assert_eq!(
        keys.check(&unknown, CLIENT_ID).await.unwrap_err(),
        Reject::BadToken
    );
}

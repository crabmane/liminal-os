//! An endpoint over TLS, on this computer: one whose certificate this system trusts is asked, and one
//! it does not trust gets no key and no text. The certificates are made here with `openssl`; where that
//! program is missing there is nothing to test with.
#![cfg(all(unix, not(target_os = "macos")))] // the trusted list is given in a file, which only this verifier reads
use liminal_base::{json, Value};
use liminal_harness::providers::{chat, validate, Keys, Request, Stop};
use rustls::pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::process::Command;
use std::sync::Arc;

fn openssl(dir: &Path, args: &[&str]) -> bool { Command::new("openssl").args(args).current_dir(dir).output().is_ok_and(|o| o.status.success()) }
/// A maker of certificates, `{name}-ca`, and one it made for this computer. False when there is no `openssl`.
fn certificate(dir: &Path, name: &str) -> bool {
    let (ca, key) = (format!("{name}-ca"), ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"]);
    let f = |n: &str, end: &str| format!("{n}.{end}");
    std::fs::write(dir.join("for.cnf"), "subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=critical,CA:FALSE\n").is_ok()
        && openssl(dir, &[&["req", "-x509", "-days", "2", "-subj", &format!("/CN={ca}"), "-keyout", &f(&ca, "key"), "-out", &f(&ca, "pem")], &key[..]].concat())
        && openssl(dir, &[&["req", "-subj", &format!("/CN={name}"), "-keyout", &f(name, "key"), "-out", &f(name, "csr")], &key[..]].concat())
        && openssl(dir, &["x509", "-req", "-in", &f(name, "csr"), "-CA", &f(&ca, "pem"), "-CAkey", &f(&ca, "key"), "-set_serial", "7", "-days", "2", "-extfile", "for.cnf", "-out", &f(name, "pem")])
}
/// Answers one connection and gives what it could read of the request.
fn serve(dir: &Path, name: &str) -> (u16, std::thread::JoinHandle<String>) {
    let (cert, key) = (CertificateDer::from_pem_file(dir.join(format!("{name}.pem"))).expect("a certificate"), PrivateKeyDer::from_pem_file(dir.join(format!("{name}.key"))).expect("a key"));
    let config = rustls::ServerConfig::builder_with_provider(Arc::new(rustls::crypto::aws_lc_rs::default_provider())).with_safe_default_protocol_versions().expect("versions").with_no_client_auth().with_single_cert(vec![cert], key).expect("a server");
    let l = TcpListener::bind("127.0.0.1:0").expect("listens");
    let port = l.local_addr().expect("an address").port();
    (port, std::thread::spawn(move || {
        let (s, _) = l.accept().expect("a caller");
        let mut s = rustls::StreamOwned::new(rustls::ServerConnection::new(Arc::new(config)).expect("a server"), s);
        let (mut got, mut part) = (String::new(), [0; 4096]);
        while let Ok(n) = s.read(&mut part) {
            if n == 0 { break; }
            got += &String::from_utf8_lossy(&part[..n]);
            if got.ends_with('}') { break; }
        }
        let body = r#"{"model":"own","choices":[{"message":{"content":"Over TLS."}}],"usage":{"prompt_tokens":1,"completion_tokens":2}}"#;
        let _ = s.write_all(format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}", body.len()).as_bytes());
        s.conn.send_close_notify();
        let _ = s.flush();
        got
    }))
}
#[test]
fn only_a_trusted_certificate_gets_the_key_and_the_text() {
    let dir = std::env::temp_dir().join(format!("liminal-tls-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("a folder");
    if !certificate(&dir, "known") { eprintln!("There is no openssl here, so TLS was not tested."); let _ = std::fs::remove_dir_all(&dir); return; }
    assert!(certificate(&dir, "stranger"));
    std::env::set_var("SSL_CERT_FILE", dir.join("known-ca.pem")); // the only test of this program, so no other thread reads it
    let mut key = liminal_base::Map::new();
    key.insert("MADE_UP_KEY".into(), "made-up-key".into());
    let keys = Keys::Given(Arc::new(key));
    let ask = |host: &str, port: u16| {
        let config = validate(&json!({ "kind": "openai-compatible", "model": "own", "endpoint": format!("https://{host}:{port}/v1"), "keyEnv": "MADE_UP_KEY" })).expect("a setting");
        chat(&Request { config: &config, messages: &[json!({ "role": "user", "content": "Hi" })], tools: &[], stop: &Stop::default(), timeout_ms: 5000, max_output_tokens: None, keys: &keys }).map(|r| r.text)
    };
    for host in ["127.0.0.1", "localhost"] {
        let (port, server) = serve(&dir, "known");
        assert_eq!(ask(host, port).expect("an answer"), "Over TLS.");
        let got = server.join().expect("served");
        assert!(got.starts_with("POST /v1/chat/completions HTTP/1.1\r\n") && got.contains("\r\nauthorization: Bearer made-up-key\r\n") && got.contains(&Value::from("Hi").to_string()), "{got}");
    }
    let (port, server) = serve(&dir, "stranger");
    let no = ask("127.0.0.1", port).expect_err("not trusted");
    assert_eq!((no.text.as_str(), no.unreachable), (format!("Could not reach 127.0.0.1:{port} at https://127.0.0.1:{port}. Is it running?").as_str(), true));
    assert_eq!(server.join().expect("served"), "", "nothing was sent to it");
    let _ = std::fs::remove_dir_all(&dir);
}

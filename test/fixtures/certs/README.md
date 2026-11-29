# Test-only TLS material

`fixture-cert.pem` / `fixture-key.pem` are a self-signed certificate for
`localhost` and `127.0.0.1`, used only by `test/fixtures/server.js` so fixture
scans exercise the real HTTPS transport path. They are not secrets and are
never used outside tests; the scanner only talks to them with
`--insecure-tls` / `insecureTls: true`.

Regenerate with:

```sh
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -keyout fixture-key.pem -out fixture-cert.pem \
  -subj "/CN=dsh-geo test fixture" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```

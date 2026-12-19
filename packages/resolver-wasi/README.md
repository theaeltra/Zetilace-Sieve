# `@zetilace/sieve-resolver-wasi`

Android-only fallback binding used by `@zetilace/sieve-analyzer`.

At publish time the package syncs the MIT-licensed `@oxc-resolver/binding-wasm32-wasi@11.25.0` runtime files (`resolver.wasi.cjs`, `resolver.wasm32-wasi.wasm`, `wasi-worker.mjs`) into `dist/wasi`. This lets Node.js on Android/Termux resolve modules when the native `@oxc-resolver/binding-android-arm64` addon cannot be loaded. Its `os` field limits installation to Android; on other platforms the analyzer uses the native `oxc-resolver` binding and npm skips this optional package.

This package is not intended for direct use.

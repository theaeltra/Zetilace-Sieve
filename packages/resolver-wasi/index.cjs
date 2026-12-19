"use strict";

// Resolve the bundled WASI runtime dependencies explicitly so they are part of
// the installed Android fallback and visible to the usage ledger.
require("@emnapi/core");
require("@emnapi/runtime");
require("@napi-rs/wasm-runtime");

// Re-export the MIT-licensed @oxc-resolver/binding-wasm32-wasi@11.25.0 binding
// synced into dist/wasi for Android/Termux, where the native
// @oxc-resolver/binding-android-arm64 addon cannot be loaded.
module.exports = require("./dist/wasi/resolver.wasi.cjs");

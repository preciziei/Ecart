// Lets tests call `exports.default.fetch(...)` with the Worker's real types.
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("../src/worker/index");
  }
}

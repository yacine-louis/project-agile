import "./utils/env.server"; // loads .env, validates env
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

export default createServerEntry({
  fetch(request, opts) {
    return handler.fetch(request, opts);
  },
});

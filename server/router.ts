/**
 * A tiny router that runs the same route code in two places:
 *
 * - On the server, a Router is plain Express middleware (`app.use("/api", router.handler)`).
 * - In the phone app, there is no server: `client/src/local` builds request and response
 *   objects in memory and passes them to the same handler.
 *
 * It implements only the Express features the routes use. `Req` and `Res` describe that
 * subset, so Express's own request and response objects fit them.
 */

export interface AuthedUser {
  id: number;
  email: string;
  name: string;
}

export interface Req {
  method: string;
  body: any;
  query: Record<string, unknown>;
  params: Record<string, string>;
  ip?: string;
  cookies?: Record<string, string>;
  user?: AuthedUser;
  get(header: string): string | undefined;
}

export interface CookieOptions {
  httpOnly?: boolean;
  sameSite?: "lax" | "strict" | "none";
  secure?: boolean;
  maxAge?: number;
  path?: string;
}

export interface Res {
  status(code: number): Res;
  json(body: unknown): unknown;
  cookie(name: string, value: string, options: CookieOptions): unknown;
  clearCookie(name: string, options: CookieOptions): unknown;
  writeHead(status: number, headers: Record<string, string>): unknown;
  write(chunk: string): unknown;
  end(): unknown;
  on(event: "close", listener: () => void): unknown;
  readonly writableFinished: boolean;
  readonly headersSent: boolean;
}

export type Next = (err?: unknown) => void;
export type Handler = (req: Req, res: Res, next: Next) => unknown;

interface Layer {
  /** Undefined for `use` layers, which match any method. */
  method?: string;
  /** Path segments; `:name` segments capture a parameter. */
  segments: string[];
  /** `use` layers match the path as a prefix. */
  prefix: boolean;
  handlers: (Handler | Router)[];
}

const split = (path: string) => path.split("/").filter(Boolean);

function match(layer: Layer, method: string, parts: string[]): Record<string, string> | null {
  if (layer.method && layer.method !== method) return null;
  if (layer.prefix ? parts.length < layer.segments.length : parts.length !== layer.segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < layer.segments.length; i++) {
    const seg = layer.segments[i];
    if (seg.startsWith(":")) params[seg.slice(1)] = decodeURIComponent(parts[i]);
    else if (seg !== parts[i]) return null;
  }
  return params;
}

export class Router {
  private layers: Layer[] = [];

  private add(method: string | undefined, path: string, prefix: boolean, handlers: (Handler | Router)[]) {
    this.layers.push({ method, segments: split(path), prefix, handlers });
    return this;
  }

  get = (path: string, ...h: Handler[]) => this.add("GET", path, false, h);
  post = (path: string, ...h: Handler[]) => this.add("POST", path, false, h);
  put = (path: string, ...h: Handler[]) => this.add("PUT", path, false, h);
  patch = (path: string, ...h: Handler[]) => this.add("PATCH", path, false, h);
  delete = (path: string, ...h: Handler[]) => this.add("DELETE", path, false, h);

  /** Middleware or a sub-router for every path under `path`. */
  use(path: string, ...h: (Handler | Router)[]) {
    return this.add(undefined, path, true, h);
  }

  /** Handle a request whose path (relative to this router) is `path`. Calls `done` if nothing answers. */
  dispatch(req: Req, res: Res, path: string, done: Next): void {
    const parts = split(path);
    const method = req.method.toUpperCase();
    let li = 0;

    const nextLayer = (err?: unknown): void => {
      if (err !== undefined) return done(err);
      while (li < this.layers.length) {
        const layer = this.layers[li++];
        const params = match(layer, method, parts);
        if (!params) continue;
        if (!layer.prefix) req.params = params;
        const rest = layer.prefix ? "/" + parts.slice(layer.segments.length).join("/") : path;
        return runHandlers(layer.handlers, rest);
      }
      done();
    };

    const runHandlers = (handlers: (Handler | Router)[], rest: string) => {
      let hi = 0;
      const step = (err?: unknown): void => {
        if (err !== undefined) return done(err);
        const h = handlers[hi++];
        if (!h) return nextLayer();
        if (h instanceof Router) return h.dispatch(req, res, rest, step);
        try {
          const out = h(req, res, step);
          if (out instanceof Promise) out.catch((e) => done(e ?? new Error("Handler failed")));
        } catch (e) {
          done(e);
        }
      };
      step();
    };

    nextLayer();
  }

  /** This router as Express-style middleware (`req.path` is relative to where it is mounted). */
  get handler() {
    return (req: Req & { path: string }, res: Res, next: Next) => this.dispatch(req, res, req.path, next);
  }
}

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Model capabilities (context_window, vision, embeddings, decisions) and pi-specific
// metadata (reasoning, maxTokens, thinkingLevelMap) are declared once in home-server's
// llama-swap YAMLs and forwarded over /v1/models via peer catalog discovery.
const DEFAULT_CTX = 32768;
const DEFAULT_MAX_TOKENS = 16384;

type ThinkingLevelMap = Record<string, string | null>;

interface LlamaSwapModel {
  id: string;
  context_window?: number | null;
  context_length?: number | null;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
  capabilities?: {
    vision?: boolean;
    embeddings?: boolean;
    reranker?: boolean;
    decisions?: boolean;
  };
  meta?: {
    n_ctx?: number | null;
    llamaswap?: {
      reasoning?: boolean;
      maxTokens?: number;
      thinkingLevelMap?: ThinkingLevelMap;
    };
  };
}

// Same llama-swap two ways in: Traefik's public route checks a bearer token,
// the tailnet host is reachable only from the trusted network and checks nothing.
const PUBLIC = { baseUrl: "https://api.jasonfagerberg.duckdns.org/openai/v1", apiKey: "$LLM_API_KEY" };
// llm-swap doesn't authenticate, but pi hides providers with no apiKey.
const PRIVATE = { baseUrl: "http://jason-server:11436/v1", apiKey: "noauth" };

async function listModels(baseUrl: string, token: string): Promise<LlamaSwapModel[]> {
  const response = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${token}` },
    // Runs at pi startup, so a host that is down must not stall the launch.
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`GET ${baseUrl}/models -> ${response.status}`);
  return ((await response.json()) as { data: LlamaSwapModel[] }).data;
}

function isChatModel(m: LlamaSwapModel): boolean {
  const caps = m.capabilities;
  if (caps?.embeddings || caps?.reranker || caps?.decisions) return false;
  const out = m.architecture?.output_modalities;
  if (out && out.length > 0 && !out.includes("text")) return false;
  const bareId = m.id.includes("/") ? m.id.slice(m.id.indexOf("/") + 1) : m.id;
  // Defensive fallback if a peer's catalog has not refreshed yet.
  if (bareId === "qwen3-embed") return false;
  return true;
}

export default async function (pi: ExtensionAPI) {
  const key = process.env.LLM_API_KEY;
  let endpoint = key ? PUBLIC : PRIVATE;
  let token = key || "noauth";

  let models: LlamaSwapModel[];
  try {
    models = await listModels(endpoint.baseUrl, token);
  } catch (err) {
    if (endpoint === PRIVATE) throw err;
    // A stale key costs nothing on the tailnet, and off it this retry fails loudly anyway.
    [endpoint, token] = [PRIVATE, "noauth"];
    models = await listModels(endpoint.baseUrl, token);
  }

  pi.registerProvider("llm-swap", {
    ...endpoint,
    api: "openai-completions",
    models: models.filter(isChatModel).map((m) => {
      const ctx = m.context_window || m.context_length || m.meta?.n_ctx || undefined;
      const custom = m.meta?.llamaswap;
      const hasVision = Boolean(m.capabilities?.vision || m.architecture?.input_modalities?.includes("image"));
      return {
        id: m.id,
        // Flag entries missing a declared/discovered window rather than silently guessing 32k.
        name: ctx ? m.id : `${m.id} (unlisted: ctx ${DEFAULT_CTX}?)`,
        reasoning: custom?.reasoning ?? false,
        ...(custom?.thinkingLevelMap ? { thinkingLevelMap: custom.thinkingLevelMap } : {}),
        input: hasVision ? (["text", "image"] as const) : (["text"] as const),
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: ctx ?? DEFAULT_CTX,
        maxTokens: custom?.maxTokens ?? DEFAULT_MAX_TOKENS,
      };
    }),
  });
}

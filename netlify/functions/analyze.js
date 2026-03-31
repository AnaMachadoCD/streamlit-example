// Lupa Cívica — Backend: Pipeline RAG Leve + Análise LLM
import OpenAI from "openai";

const MAX_INPUT_LENGTH = 10000;
const MAX_URL_LENGTH = 2048;

// ============================================================
// 1. EXTRAÇÃO DE CONTEÚDO
// ============================================================

async function extractFromUrl(url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      headers: { "User-Agent": "LupaCivica/1.0 (fact-check bot)" },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();
    // Extrair texto limpo do HTML
    let text = html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<nav[\s\S]*?<\/nav>/gi, "")
      .replace(/<footer[\s\S]*?<\/footer>/gi, "")
      .replace(/<header[\s\S]*?<\/header>/gi, "")
      .replace(/<aside[\s\S]*?<\/aside>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    // Extrair título
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
    // Extrair meta description
    const metaMatch = html.match(
      /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i
    );
    const description = metaMatch ? metaMatch[1].trim() : "";
    // Limitar tamanho
    if (text.length > 5000) text = text.substring(0, 5000);
    return { title, description, text, url };
  } catch {
    return null;
  }
}

function sanitizeInput(str) {
  if (!str) return "";
  return str
    .replace(/<[^>]*>/g, "")
    .replace(/[^\w\s\u00C0-\u024F.,;:!?()[\]{}"'`\-–—/\\@#$%&*+=\n]/g, "")
    .trim();
}

function combineContent(urlContent, userText) {
  const parts = [];
  if (urlContent) {
    if (urlContent.title) parts.push(`TÍTULO: ${urlContent.title}`);
    if (urlContent.description) parts.push(`DESCRIÇÃO: ${urlContent.description}`);
    if (urlContent.text) parts.push(`CONTEÚDO:\n${urlContent.text}`);
    if (urlContent.url) parts.push(`FONTE ORIGINAL: ${urlContent.url}`);
  }
  if (userText) {
    parts.push(`TEXTO DO USUÁRIO:\n${userText}`);
  }
  return parts.join("\n\n");
}

// ============================================================
// 2. GERAÇÃO DE QUERIES
// ============================================================

async function generateQueries(openai, model, content) {
  const res = await openai.chat.completions.create({
    model,
    temperature: 0.3,
    max_tokens: 500,
    messages: [
      {
        role: "system",
        content: `Você é um assistente de fact-checking. Dado um conteúdo, gere de 2 a 4 queries de busca em português para verificar as afirmações principais. Retorne APENAS um JSON array de strings. Exemplo: ["query 1", "query 2"]`,
      },
      {
        role: "user",
        content: content.substring(0, 2000),
      },
    ],
  });
  try {
    const text = res.choices[0].message.content.trim();
    const match = text.match(/\[[\s\S]*\]/);
    return match ? JSON.parse(match[0]) : [];
  } catch {
    return [];
  }
}

// ============================================================
// 3. RETRIEVAL — BUSCA DE EVIDÊNCIAS
// ============================================================

// Fontes confiáveis brasileiras para contextualização
const TRUSTED_SOURCES = {
  checagem: [
    { name: "Agência Lupa", domain: "lupa.uol.com.br", tipo: "checagem" },
    { name: "Aos Fatos", domain: "aosfatos.org", tipo: "checagem" },
    { name: "Estadão Verifica", domain: "estadao.com.br/estadao-verifica", tipo: "checagem" },
    { name: "Fato ou Fake (G1)", domain: "g1.globo.com/fato-ou-fake", tipo: "checagem" },
  ],
  oficiais: [
    { name: "Gov.br", domain: "gov.br", tipo: "oficial" },
    { name: "Câmara dos Deputados", domain: "camara.leg.br", tipo: "oficial" },
    { name: "Senado Federal", domain: "senado.leg.br", tipo: "oficial" },
    { name: "TSE", domain: "tse.jus.br", tipo: "oficial" },
    { name: "STF", domain: "stf.jus.br", tipo: "oficial" },
  ],
  imprensa: [
    { name: "Folha de S.Paulo", domain: "folha.uol.com.br", tipo: "imprensa" },
    { name: "Estadão", domain: "estadao.com.br", tipo: "imprensa" },
    { name: "G1", domain: "g1.globo.com", tipo: "imprensa" },
    { name: "BBC Brasil", domain: "bbc.com/portuguese", tipo: "imprensa" },
    { name: "Reuters Brasil", domain: "reuters.com", tipo: "imprensa" },
  ],
};

// Busca mockável — preparada para integração com API real
async function searchEvidence(queries) {
  // V1: Retorna estrutura mockada com fontes reais sugeridas
  // Preparado para integração com Google Custom Search, Brave Search, etc.
  const evidence = [];

  for (const query of queries.slice(0, 4)) {
    evidence.push({
      query,
      results: [],
      status: "mock",
      message: "Busca externa não configurada — análise baseada apenas no conteúdo fornecido",
      suggested_sources: [
        ...TRUSTED_SOURCES.checagem.map((s) => `https://${s.domain}`),
        ...TRUSTED_SOURCES.oficiais.slice(0, 2).map((s) => `https://${s.domain}`),
      ],
    });
  }

  return evidence;
}

function consolidateEvidence(searchResults) {
  const hasRealResults = searchResults.some(
    (s) => s.results && s.results.length > 0
  );

  return {
    hasExternalEvidence: hasRealResults,
    totalResults: searchResults.reduce(
      (acc, s) => acc + (s.results?.length || 0),
      0
    ),
    queries: searchResults.map((s) => s.query),
    evidence: searchResults.flatMap((s) =>
      (s.results || []).map((r) => ({
        fonte: r.source || "desconhecida",
        tipo: r.type || "indefinido",
        resumo: r.snippet || "",
        relacao: "neutro",
      }))
    ),
    suggestedSources: [
      ...new Set(searchResults.flatMap((s) => s.suggested_sources || [])),
    ],
    fallbackActive: !hasRealResults,
  };
}

// ============================================================
// 4. PROMPT DO AGENTE
// ============================================================

function buildAnalysisPrompt(content, evidenceReport) {
  const fallbackNotice = evidenceReport.fallbackActive
    ? `\n⚠️ ATENÇÃO: Não foi possível buscar evidências externas automaticamente. Sua análise deve se basear APENAS no conteúdo fornecido. Reduza o nível de confiança e declare explicitamente essa limitação.\n`
    : "";

  const evidenceSection =
    evidenceReport.evidence.length > 0
      ? `\nEVIDÊNCIAS ENCONTRADAS:\n${evidenceReport.evidence
          .map(
            (e, i) =>
              `${i + 1}. [${e.tipo}] ${e.fonte}: ${e.resumo} (relação: ${e.relacao})`
          )
          .join("\n")}\n`
      : "\nNenhuma evidência externa disponível.\n";

  return `Você é o Lupa Cívica, uma ferramenta de investigação de conteúdo digital.

REGRAS INVIOLÁVEIS:
- NÃO invente evidências ou fontes
- NÃO afirme nada sem base
- NÃO tenha viés político
- SEMPRE indique nível de confiança
- SEMPRE separe fato, opinião e especulação
- SEMPRE explique suas limitações
- Se não houver evidência suficiente, diga claramente
${fallbackNotice}

CONTEÚDO A ANALISAR:
${content}

QUERIES DE VERIFICAÇÃO GERADAS:
${evidenceReport.queries.join("\n")}
${evidenceSection}
FONTES SUGERIDAS PARA CONSULTA MANUAL:
${evidenceReport.suggestedSources.join("\n")}

CLASSIFICAÇÕES POSSÍVEIS:
- ✅ Verdadeiro com contexto
- ⚠️ Fora de contexto
- ❓ Não comprovado
- 🟡 Enganoso
- 🔴 Sensacionalista
- ⬜ Evidência insuficiente

FORMATO OBRIGATÓRIO DA RESPOSTA (use exatamente estas seções com os marcadores):

[VEREDITO]
(classificação + frase curta)

[CONFIANCA]
(Baixa / Média / Alta + justificativa)

[AFIRMACOES]
(O que o conteúdo afirma — lista objetiva)

[VERIFICACAO]
(O que foi possível verificar e o que não foi)

[EVIDENCIAS]
(Evidências encontradas ou ausência delas)

[ALERTAS]
(Sinais de alerta identificados: linguagem, fontes, inconsistências)

[FONTES]
(Lista de fontes consultadas ou sugeridas)

[CONCLUSAO]
(Síntese final objetiva)

[RECOMENDACAO]
(O que o usuário deve fazer antes de compartilhar)

[RISK_SCORE]
(Número de 0 a 100 baseado em: ausência de fonte, linguagem alarmista, inconsistência com evidência, falta de confirmação)

[BADGES]
(Lista separada por vírgula das badges aplicáveis: fora_de_contexto, nao_comprovado, sensacionalista, risco_alto, confiavel, enganoso)

Responda em português brasileiro. Seja direto, claro e objetivo.`;
}

// ============================================================
// 5. PARSER DA RESPOSTA
// ============================================================

function parseAnalysisResponse(text) {
  const sections = {};
  const markers = [
    "VEREDITO", "CONFIANCA", "AFIRMACOES", "VERIFICACAO",
    "EVIDENCIAS", "ALERTAS", "FONTES", "CONCLUSAO",
    "RECOMENDACAO", "RISK_SCORE", "BADGES",
  ];

  for (const marker of markers) {
    const regex = new RegExp(
      `\\[${marker}\\]\\s*([\\s\\S]*?)(?=\\[(?:${markers.join("|")})\\]|$)`
    );
    const match = text.match(regex);
    sections[marker.toLowerCase()] = match ? match[1].trim() : "";
  }

  // Parse risk_score
  let riskScore = 50;
  const scoreMatch = sections.risk_score?.match(/(\d+)/);
  if (scoreMatch) riskScore = Math.min(100, Math.max(0, parseInt(scoreMatch[1])));

  // Parse badges
  const badges = sections.badges
    ? sections.badges.split(",").map((b) => b.trim()).filter(Boolean)
    : [];

  return {
    veredito: sections.veredito || "Análise inconclusiva",
    confianca: sections.confianca || "Não determinada",
    afirmacoes: sections.afirmacoes || "",
    verificacao: sections.verificacao || "",
    evidencias: sections.evidencias || "",
    alertas: sections.alertas || "",
    fontes: sections.fontes || "",
    conclusao: sections.conclusao || "",
    recomendacao: sections.recomendacao || "",
    risk_score: riskScore,
    badges,
  };
}

// ============================================================
// 6. HANDLER PRINCIPAL
// ============================================================

export default async function handler(req, context) {
  // CORS
  if (req.method === "OPTIONS") {
    return new Response("", {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  if (req.method !== "POST") {
    return Response.json({ error: "Método não permitido" }, { status: 405 });
  }

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json",
  };

  try {
    const body = await req.json();
    const { url, text } = body;

    // Validação
    if (!url && !text) {
      return Response.json(
        { error: "Forneça um link e/ou texto para análise" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (url && url.length > MAX_URL_LENGTH) {
      return Response.json(
        { error: "URL muito longa" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (text && text.length > MAX_INPUT_LENGTH) {
      return Response.json(
        { error: `Texto muito longo (máximo ${MAX_INPUT_LENGTH} caracteres)` },
        { status: 400, headers: corsHeaders }
      );
    }

    // Validar API key
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "API key não configurada no servidor" },
        { status: 500, headers: corsHeaders }
      );
    }

    const openai = new OpenAI({ apiKey });
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

    // Pipeline RAG
    // 1. Extração
    let urlContent = null;
    if (url) {
      urlContent = await extractFromUrl(url);
    }
    const userText = text ? sanitizeInput(text) : "";
    const combinedContent = combineContent(urlContent, userText);

    if (!combinedContent || combinedContent.length < 10) {
      return Response.json(
        {
          error:
            "Não foi possível extrair conteúdo suficiente. Verifique o link ou forneça mais texto.",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    // 2. Geração de queries
    const queries = await generateQueries(openai, model, combinedContent);

    // 3. Busca de evidências
    const searchResults = await searchEvidence(queries);

    // 4. Consolidação
    const evidenceReport = consolidateEvidence(searchResults);

    // 5. Análise LLM
    const prompt = buildAnalysisPrompt(combinedContent, evidenceReport);
    const completion = await openai.chat.completions.create({
      model,
      temperature: 0.4,
      max_tokens: 3000,
      messages: [{ role: "user", content: prompt }],
    });

    const rawResponse = completion.choices[0].message.content;

    // 6. Parse
    const analysis = parseAnalysisResponse(rawResponse);

    return Response.json(
      {
        success: true,
        analysis,
        meta: {
          urlExtracted: !!urlContent,
          urlTitle: urlContent?.title || null,
          queriesGenerated: queries,
          evidenceFound: evidenceReport.hasExternalEvidence,
          fallbackActive: evidenceReport.fallbackActive,
          suggestedSources: evidenceReport.suggestedSources,
          model,
          timestamp: new Date().toISOString(),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("Lupa Cívica error:", err);
    const message =
      err?.status === 401
        ? "API key inválida"
        : err?.status === 429
          ? "Limite de requisições excedido. Tente novamente em alguns minutos."
          : "Erro interno na análise. Tente novamente.";

    return Response.json(
      { error: message },
      { status: err?.status || 500, headers: corsHeaders }
    );
  }
}

export const config = {
  path: "/.netlify/functions/analyze",
};

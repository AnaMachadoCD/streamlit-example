# 🔍 Lupa Cívica

**Verifique antes de compartilhar**

Ferramenta de investigação de conteúdo digital que ajuda a identificar possíveis desinformações, entender matérias e analisar contexto antes de compartilhar.

## Como funciona

1. Usuário insere um link e/ou texto
2. O sistema extrai e limpa o conteúdo
3. Gera queries de verificação via LLM
4. Busca evidências externas (RAG leve)
5. Consolida evidências e analisa com LLM
6. Retorna análise estruturada com veredito, score de risco, badges e fontes

## Instalação local

```bash
# Instalar dependências
cd lupa-civica
npm install

# Configurar API key
cp .env.example .env
# Edite .env e adicione sua OPENAI_API_KEY

# Instalar Netlify CLI (se não tiver)
npm install -g netlify-cli

# Rodar localmente
netlify dev
```

Acesse `http://localhost:8888`

## Configuração da API Key

1. Crie uma conta em [platform.openai.com](https://platform.openai.com)
2. Gere uma API key
3. Adicione no arquivo `.env`:
   ```
   OPENAI_API_KEY=sk-sua-chave-aqui
   ```

## Deploy no Netlify

### Via CLI
```bash
netlify login
netlify init
netlify deploy --prod
```

### Via Dashboard
1. Faça push do código para um repositório Git
2. Acesse [app.netlify.com](https://app.netlify.com)
3. Clique em "Add new site" > "Import an existing project"
4. Conecte o repositório
5. Configure:
   - Build command: (vazio)
   - Publish directory: `public`
   - Functions directory: `netlify/functions`
6. Em **Site settings > Environment variables**, adicione:
   - `OPENAI_API_KEY` = sua chave
   - `OPENAI_MODEL` = `gpt-4o-mini` (opcional)

## Estrutura

```
lupa-civica/
├── netlify.toml          # Config Netlify
├── package.json          # Dependências
├── .env.example          # Template de variáveis
├── README.md
├── netlify/functions/
│   └── analyze.js        # Backend: pipeline RAG + análise LLM
└── public/
    └── index.html        # Frontend completo
```

## Pipeline RAG

```
Entrada → Extração → Queries → Busca → Consolidação → Análise LLM → Resposta
```

- **Extração**: fetch do link + limpeza HTML + texto do usuário
- **Queries**: LLM gera 2-4 queries de verificação
- **Busca**: função mockável (preparada para Google/Brave Search API)
- **Consolidação**: agrupa evidências com tipo e relação
- **Análise**: prompt estruturado com regras de fact-checking
- **Parser**: extrai seções, score e badges da resposta

## Classificações

| Classificação | Descrição |
|---|---|
| ✅ Verdadeiro com contexto | Informação correta com nuances |
| ⚠️ Fora de contexto | Informação real usada fora do contexto original |
| ❓ Não comprovado | Sem evidência suficiente para confirmar |
| 🟡 Enganoso | Mistura fatos com distorções |
| 🔴 Sensacionalista | Linguagem exagerada ou alarmista |
| ⬜ Evidência insuficiente | Não há dados para análise |

## Limitações do MVP

- **Busca externa mockada**: o RAG retorna estrutura preparada mas sem API de busca real integrada. Para ativar, integre Google Custom Search ou Brave Search na função `searchEvidence()`
- **Extração de conteúdo básica**: parsing HTML simples, sem renderização JavaScript
- **Sem upload de imagem**: apenas texto e links
- **Análise depende do modelo**: qualidade varia conforme o modelo OpenAI usado
- **Sem cache**: cada análise faz chamadas novas à API

## Próximos passos

### V1.1
- Integrar API de busca real (Google Custom Search / Brave Search)
- Cache de análises recentes
- Melhorar extração com headless browser

### V2
- Upload de imagem com OCR
- Comparação entre matérias
- Análise eleitoral especializada
- Modo "explicar matéria simples"
- Dashboard de tendências

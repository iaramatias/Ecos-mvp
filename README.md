# ECOs — Ressoando Memórias e Afetos (MVP v3.1)

Ecossistema digital (Silver Economy & HealthTech): **aplicativo do idoso** (`/idoso`), **painel da família/cuidador** (`/familia`) e **orquestrador conversacional** com síntese vocal e conformidade LGPD.

## Executar
```bash
npm start  
npm test      
```
Contas de demonstração: `familia@ecos.com.br` / `123456` · `clinica@ecos.com.br` / `123456` (B2B) · PIN do idoso: `1020`.

## Variáveis de ambiente
| Variável | Função |
|---|---|
| `CRYPTO_SECRET` | Chave de criptografia (AES-256-GCM). **Obrigatória** com `NODE_ENV=production`. |
| `ANTHROPIC_API_KEY` | Ativa o LLM real (prompt dinâmico com contexto familiar). Sem ela, usa o motor local de regras. |
| `LLM_MODEL` | Modelo do LLM (padrão `claude-sonnet-5-5`). |
| `CORS_ORIGIN` | Origem externa permitida. Vazio = somente mesma origem. |
| `PORT`, `DB_PATH` | Porta e arquivo do banco SQLite. |

> Ao ativar o LLM externo, memórias cadastradas são enviadas ao provedor: informe isso no termo de consentimento (LGPD).

## Arquitetura (MVC)
`routes.js` → `router.js` (autenticação/autorização) → `controllers/` → `models.js` (SQL) / `services/` (orquestrador, clonagem) → `providers/` (LLM, TTS).

## Rastreabilidade com a documentação
| Documentação | Implementação |
|---|---|
| 3.2 Autenticação segura | scrypt + salt, sessões com expiração, bloqueio após 5 falhas |
| 3.2 Cadastro do idoso e árvore familiar | `/api/idosos`, `/api/idosos/:id/parentes` |
| 3.2 Memórias e fatos marcantes | `/api/idosos/:id/memorias` (criptografadas) |
| 3.2 Upload de amostras de áudio | `/api/idosos/:id/voz` (conteúdo real, até 6 MB) |
| 3.2 Orquestração do prompt dinâmico | `providers/llm.js → montarPrompt` |
| 4.2 Freemium (5 memórias, 15 min/mês, sem clonagem) | `controllers/memorias.js`, `models.js`, `services/clonagem.js` |
| 4.2 B2B (até 15 residentes) | `controllers/idosos.js` |
| 5.3 LGPD: consentimento, criptografia, finalidade, esquecimento | registro de quem/quando consentiu, AES-256-GCM, `DELETE /esquecimento` atômico |

## Ainda não implementado (previsto na documentação)
- **TTS / Voice Cloning real**: `providers/tts.js` é um simulador; o app usa a voz do navegador.
- **STT no servidor**: a transcrição usa a Web Speech API do navegador.
- **Stack-alvo**: a documentação cita Java/Spring Boot, PostgreSQL/MySQL, React e React Native/Flutter; este MVP usa Node, SQLite e web (PWA).
- Releases 2 e 3 (dashboard, análise de sentimento, B2B multipaciente, IoT, relatórios PDF).

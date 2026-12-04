# ECOs — Ressoando Memórias e Afetos (MVP v3.1)

Ecossistema digital (Silver Economy & HealthTech) com aplicação do idoso (PWA),
painel da família/cuidador e orquestrador conversacional, com foco em LGPD.

## Requisitos

- Node.js **22.5 ou superior** (usa o módulo nativo `node:sqlite`). Não há dependências externas.

## Como executar

```bash
npm start            # sobe em http://localhost:3000
npm test             # roda a bateria de testes (banco temporario, nao toca em data/)
```

Dados de demonstração (criados automaticamente na primeira execução):

- Painel da família: `familia@ecos.com.br` / `123456`
- Idosa de demonstração: PIN `1020`

Estes acessos são apenas para demonstração. Troque-os antes de qualquer uso real.

## Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | Porta HTTP |
| `DB_PATH` | `data/ecos.sqlite` | Caminho do banco SQLite |
| `CRYPTO_SECRET` | gerado em `data/.chave-cripto` | Segredo da cifra AES-256-GCM. **Defina em produção.** |
| `PROVEDOR_VOZ` | `simulado` | Provedor de clonagem/síntese de voz (ainda não implementado) |
| `TENTATIVAS_PIN_MAX` | `5` | Tentativas erradas de PIN por IP antes do bloqueio de 15 min |
| `TENTATIVAS_LOGIN_MAX` | `10` | Tentativas erradas de login por IP antes do bloqueio de 15 min |

## Segurança implementada

- Autorização por recurso: cada rota de idoso confirma que o familiar é o dono. Respostas a terceiros são `404`.
- Token do idoso separado do token da família. O idoso só conversa com o próprio perfil.
- Senhas com scrypt e sal. Hashes antigos (SHA-256) são migrados no próximo login.
- Memórias e amostras de voz cifradas com AES-256-GCM (com verificação de integridade).
- Limite de tentativas em PIN e login. Sessões com validade (12 h familiar, 4 h idoso).
- Autocadastro não cria contas institucionais (B2B). Idade, PIN, plano e tamanhos são validados.
- Amostra de voz exige consentimento explícito e registra versão do termo, data e responsável.
- Direito ao esquecimento apaga perfil, memórias, conversas e amostras em uma única transação.
- Cabeçalhos: Content-Security-Policy restrita, `X-Content-Type-Options`, `X-Frame-Options`.

## Estado real das funcionalidades de IA

Esta versão **não** usa um modelo de linguagem real nem síntese de voz real:

- A resposta da conversa é gerada por regras (`src/providers/llm.js`) e marcada como `modoSimulado`.
- A fala é feita pela voz padrão do navegador (`speechSynthesis`). Nenhuma voz clonada é reproduzida.
- A amostra de voz é armazenada de forma criptografada, mas a clonagem depende de um provedor ainda não integrado. Por isso `vozClonadaAtiva` é sempre `false`.
- A alteração de plano não passa por pagamento; a interface informa isso.

Para ativar esses recursos, implemente os adaptadores em `src/providers/` e defina `PROVEDOR_VOZ`.

## Limitações conhecidas

- Sessões e limites de tentativas ficam em memória: são perdidos ao reiniciar e não funcionam com várias instâncias.
- Não há HTTPS neste servidor. Em produção, coloque-o atrás de um proxy com TLS.
- Dados cifrados com a chave antiga (versão 3.0) continuam legíveis, mas novas gravações usam AES-GCM.
- A arquitetura documentada no projeto (Java/Spring Boot) não corresponde a esta implementação em Node.js.

## Estrutura

```
src/
  server.js            rotas HTTP, autorização e cabeçalhos
  config.js            configuração e variáveis de ambiente
  db.js                banco SQLite e migrações
  cripto.js            AES-256-GCM (com leitura do formato legado)
  senha.js             scrypt e migração de hashes antigos
  auth.js              sessões com validade (familia e idoso)
  seguranca.js         limite de tentativas
  services/            clonagem (amostras de voz), orquestrador (conversa, esquecimento)
  providers/           llm (simulado), tts (simulado)
public/                PWA do idoso, painel da família, portal
test/ecos.test.js      testes automatizados
```

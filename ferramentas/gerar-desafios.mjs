#!/usr/bin/env node
/* =========================================================
   NEXO — gerador do arquivo de desafios diários
   ---------------------------------------------------------
   Gera uma página estática por dia em /desafios/AAAA-MM-DD.html
   com as regras, o diagrama resolvido e a explicação de cada
   palavra. Também gera /desafios/index.html e o sitemap.xml.

   O puzzle é calculado com o PRÓPRIO código do script.js
   (mesmo banco de palavras, mesma semente), então a página
   mostra exatamente o desafio que o jogo gerou naquele dia.

   Uso:
     node ferramentas/gerar-desafios.mjs            # até ontem (horário de Brasília)
     node ferramentas/gerar-desafios.mjs --ate=2026-12-20
     node ferramentas/gerar-desafios.mjs --refazer  # reescreve páginas já existentes

   Por padrão, páginas que já existem NÃO são reescritas: se o
   banco de palavras mudar no futuro, o arquivo continua mostrando
   o desafio que os jogadores realmente viram.

   O desafio de HOJE nunca é publicado (para não entregar a
   resposta); só os dias anteriores.
   ========================================================= */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PASTA = path.join(RAIZ, "desafios");
const INICIO = "2026-10-21"; // primeiro dia do NEXO no ar
const ADSENSE_CLIENT = "ca-pub-8555209678433654";

/* O domínio sai do arquivo CNAME: trocou de domínio, é só editar o CNAME e rodar de novo. */
const DOMINIO = fs.readFileSync(path.join(RAIZ, "CNAME"), "utf8").trim();
const SITE = `https://${DOMINIO}`;

/* Páginas fixas que entram no sitemap */
const PAGINAS_FIXAS = [
  ["", "1.0"],
  ["como-jogar.html", "0.9"],
  ["desafios/", "0.9"],
  ["estrategias.html", "0.8"],
  ["diagrama-de-venn.html", "0.8"],
  ["para-professores.html", "0.7"],
  ["sobre.html", "0.6"],
  ["contato.html", "0.4"],
  ["privacidade.html", "0.3"],
  ["termos.html", "0.3"]
];

/* ---------- 1. Carrega a lógica do jogo a partir do script.js ---------- */
const fonte = fs.readFileSync(path.join(RAIZ, "script.js"), "utf8");

function extrairFuncao(nome) {
  const inicio = fonte.indexOf(`function ${nome}(`);
  if (inicio < 0) throw new Error(`Função ${nome} não encontrada no script.js`);
  let i = fonte.indexOf("{", inicio), prof = 0;
  for (; i < fonte.length; i++) {
    if (fonte[i] === "{") prof++;
    else if (fonte[i] === "}" && --prof === 0) break;
  }
  return fonte.slice(inicio, i + 1);
}

const banco = fonte.match(/const bancoDePalavras = \[[\s\S]*?\n\];/);
if (!banco) throw new Error("bancoDePalavras não encontrado no script.js");

const codigoJogo = [
  banco[0].replace("const bancoDePalavras", "var bancoDePalavras"),
  ...["hashTexto", "geradorComSemente", "embaralhar", "distribuirTotal", "gerarFaseClassica"].map(extrairFuncao)
].join("\n\n");

const mathSemeado = Object.create(Math);
const contexto = vm.createContext({ Math: mathSemeado, nivel: 1 });
vm.runInContext(codigoJogo, contexto);

/* Mesmo cálculo de gerarFaseDiaria() no script.js */
function puzzleDoDia(dataISO) {
  mathSemeado.random = contexto.geradorComSemente(contexto.hashTexto("NEXO-DIARIO-" + dataISO));
  contexto.nivel = 1;
  const fase = contexto.gerarFaseClassica();
  if (!fase) return null;
  const regiao = item => {
    const a = item.tags.includes(fase.regraA), b = item.tags.includes(fase.regraB);
    return a && b ? "AB" : a ? "A" : b ? "B" : "N";
  };
  return {
    regraA: fase.regraA,
    regraB: fase.regraB,
    palavras: fase.palavras.map(p => ({ termo: p.termo, regiao: regiao(p) }))
  };
}

/* ---------- 2. Textos ---------- */
const FRASES = {
  "Vermelho": "tem cor vermelha", "Azul": "tem cor azul", "Verde": "tem cor verde",
  "Amarelo": "tem cor amarela", "Roxo": "tem cor roxa", "Rosa": "tem cor rosa",
  "Branco": "tem cor branca", "Preto": "tem cor preta", "Laranja": "tem cor laranja",
  "Marrom": "tem cor marrom", "Cinza": "tem cor cinza",
  "Comida": "é algo que se come", "Vegetal": "é um vegetal", "Fruta": "é uma fruta",
  "Bebida": "é uma bebida", "Doce": "tem sabor doce", "Azedo": "tem sabor azedo",
  "Salgado": "tem sabor salgado", "Cítrico": "tem sabor cítrico",
  "Redondo": "tem formato redondo", "Forma": "é uma forma geométrica",
  "Corpo": "faz parte do corpo humano", "Líquido": "é um líquido", "Planta": "é uma planta",
  "É macio": "tem textura macia", "É duro": "tem textura dura", "É frágil": "é frágil",
  "Quente": "está associado ao calor", "Frio": "está associado ao frio",
  "Faz barulho": "faz barulho", "É brilhante": "brilha", "Transparente": "é transparente",
  "Vive na água": "está ligado à água", "Animal": "é um animal", "Doméstico": "faz parte da vida doméstica",
  "Selvagem": "é selvagem", "Inseto": "é um inseto", "Voa": "voa", "Tem asas": "tem asas",
  "Tem penas": "tem penas", "Põe ovos": "põe ovos", "Tem escamas": "tem escamas",
  "Tem pelo": "tem pelo", "Tem cauda": "tem cauda", "É noturno": "está associado à noite",
  "Espaço": "está ligado ao espaço sideral", "Estrela": "é uma estrela", "Planeta": "é um planeta",
  "Metal": "é um metal ou feito de metal", "Material": "é um material", "Madeira": "é feito de madeira",
  "Tecido": "é um tecido ou feito de tecido", "Escolar": "faz parte do material escolar",
  "Objeto": "é um objeto do dia a dia", "Tem rodas": "tem rodas", "Veículo": "está ligado a veículos",
  "Usa pilha": "usa pilha ou bateria", "Eletrônico": "é um aparelho eletrônico", "Tem botão": "tem botão",
  "Tem tela": "tem tela", "Tecnologia": "está ligado à tecnologia",
  "Usado para cozinhar": "é usado para cozinhar", "Usado para limpeza": "é usado na limpeza",
  "Instrumento": "é um instrumento musical", "Profissão": "é uma profissão",
  "Esporte": "é um esporte", "Jogo": "é um jogo"
};
const frase = tag => FRASES[tag] || `se encaixa em “${tag}”`;

const DICAS = [
  "Comece pela interseção: as palavras que cumprem as duas regras costumam ser as mais fáceis de reconhecer, e tirá-las do banco deixa o resto mais claro.",
  "Na dúvida entre “só A” e a interseção, pergunte-se diretamente: essa palavra cumpre a regra B? Se a resposta for “às vezes”, pense no sentido mais comum da palavra.",
  "A região “Nenhuma” não é lixeira: ela também precisa de raciocínio. Confirme que a palavra realmente falha nas duas regras antes de soltá-la ali.",
  "Leia as duas regras em voz alta antes de começar. Parece bobo, mas ajuda a fixar o que cada círculo pede e evita erros por distração.",
  "Se travar, classifique primeiro as palavras de que você tem certeza. Com menos opções no banco, as difíceis ficam bem mais evidentes.",
  "Cuidado com palavras que lembram a regra, mas não a cumprem. Ter relação com o tema não é o mesmo que se encaixar na regra.",
  "Use a dica só depois de eliminar o óbvio. Ela custa pontos, então vale mais numa palavra realmente ambígua do que logo no começo.",
  "Pense em cada regra como uma pergunta de sim ou não. Duas perguntas, quatro combinações possíveis: sim-sim, sim-não, não-sim e não-não.",
  "Palavras compostas ou com especificação entre parênteses, como “TÊNIS (ESPORTE)”, dizem exatamente qual sentido vale. Leia o parêntese!",
  "Contar quantas palavras faltam em cada região não ajuda: a distribuição muda a cada dia. Classifique cada palavra pelo que ela é, não pelo espaço livre."
];

const ABERTURAS = [
  (a, b) => `O desafio deste dia cruzou as regras “${a}” e “${b}”. À primeira vista parece simples, mas algumas palavras pedem atenção ao sentido exato de cada regra.`,
  (a, b) => `Neste dia, o NEXO pediu para separar palavras entre “${a}” e “${b}”. Veja abaixo onde cada uma se encaixa e o raciocínio por trás de cada posição.`,
  (a, b) => `“${a}” de um lado, “${b}” do outro. Este foi o par de regras sorteado para o desafio diário, igual para todos os jogadores.`,
  (a, b) => `As regras do dia foram “${a}” e “${b}”. Abaixo está o diagrama resolvido e a explicação, palavra por palavra.`
];

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const dataUTC = iso => new Date(iso + "T12:00:00Z");
const porExtenso = iso => { const d = dataUTC(iso); return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; };
const curta = iso => iso.split("-").reverse().join("/");
const somarDias = (iso, n) => { const d = dataUTC(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function ontemEmBrasilia() {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return somarDias(hoje, -1);
}

/* ---------- 3. Diagrama em SVG ---------- */
function svgDiagrama(pz) {
  const grupo = r => pz.palavras.filter(p => p.regiao === r).map(p => p.termo);
  const colunas = { A: 112, AB: 260, B: 408 };
  const pilha = (lista, x) => lista.map((t, i) => {
    const y = 185 - ((lista.length - 1) * 22) / 2 + i * 22;
    return `<text x="${x}" y="${y}" text-anchor="middle" class="w">${esc(t)}</text>`;
  }).join("");
  const nenhuma = grupo("N");
  const passo = 500 / (nenhuma.length + 1);
  return `<svg class="venn-svg" viewBox="0 0 520 400" role="img" aria-label="Diagrama de Venn resolvido: regra A ${esc(pz.regraA)}, regra B ${esc(pz.regraB)}">
  <circle cx="190" cy="185" r="140" fill="rgba(255,71,87,.55)"/>
  <circle cx="330" cy="185" r="140" fill="rgba(30,144,255,.55)" style="mix-blend-mode:screen"/>
  <text x="120" y="72" text-anchor="middle" class="r">A: ${esc(pz.regraA)}</text>
  <text x="400" y="72" text-anchor="middle" class="r">B: ${esc(pz.regraB)}</text>
  ${pilha(grupo("A"), colunas.A)}${pilha(grupo("AB"), colunas.AB)}${pilha(grupo("B"), colunas.B)}
  <rect x="10" y="338" width="500" height="54" rx="10" fill="rgba(255,255,255,.08)" stroke="#747d8c"/>
  <text x="22" y="356" class="n">Nenhuma das regras</text>
  ${nenhuma.map((t, i) => `<text x="${10 + passo * (i + 1)}" y="379" text-anchor="middle" class="w">${esc(t)}</text>`).join("")}
</svg>`;
}

/* ---------- 4. Layout comum ---------- */
function pagina({ titulo, descricao, canonico, corpo, prefixo = "../" }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#1a1a1a">
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descricao)}">
  <link rel="canonical" href="${SITE}/${canonico}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${esc(titulo)}">
  <meta property="og:description" content="${esc(descricao)}">
  <meta property="og:url" content="${SITE}/${canonico}">
  <meta property="og:locale" content="pt_BR">
  <link rel="icon" href="${prefixo}icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${prefixo}style.css">
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}" crossorigin="anonymous"></script>
</head>
<body>
  <main class="pagina-estatica">
    <nav class="trilha" aria-label="Navegação"><a href="${prefixo}index.html">Jogar NEXO</a> · <a href="${prefixo}desafios/">Desafios anteriores</a> · <a href="${prefixo}como-jogar.html">Como jogar</a></nav>
${corpo}
  </main>
  <footer>
    <p>NEXO · Desafio de raciocínio lógico</p>
    <nav class="rodape-links" aria-label="Links institucionais">
      <a href="${prefixo}como-jogar.html">Como jogar</a>
      <a href="${prefixo}estrategias.html">Estratégias</a>
      <a href="${prefixo}diagrama-de-venn.html">Diagrama de Venn</a>
      <a href="${prefixo}desafios/">Desafios anteriores</a>
      <a href="${prefixo}sobre.html">Sobre</a>
      <a href="${prefixo}contato.html">Contato</a>
      <a href="${prefixo}privacidade.html">Privacidade</a>
      <a href="${prefixo}termos.html">Termos</a>
    </nav>
  </footer>
</body>
</html>
`;
}

/* ---------- 5. Página de um dia ---------- */
function paginaDoDia(iso, pz, anterior, proximo) {
  const h = contexto.hashTexto("TEXTO-" + iso);
  const { regraA: A, regraB: B } = pz;
  const grupo = r => pz.palavras.filter(p => p.regiao === r);
  const d = dataUTC(iso);

  const explicacao = p => {
    if (p.regiao === "AB") return `fica na <strong>interseção</strong>: ${frase(A)} e também ${frase(B)}.`;
    if (p.regiao === "A") return `fica <strong>só no círculo A</strong>: ${frase(A)}, mas não se encaixa em “${esc(B)}”.`;
    if (p.regiao === "B") return `fica <strong>só no círculo B</strong>: ${frase(B)}, mas não se encaixa em “${esc(A)}”.`;
    return `fica <strong>fora dos dois círculos</strong>: não se encaixa em “${esc(A)}” nem em “${esc(B)}”.`;
  };
  const secao = (r, tituloSecao) => {
    const lista = grupo(r);
    if (!lista.length) return "";
    return `    <h3>${tituloSecao} (${lista.length})</h3>\n    <ul>\n${lista.map(p => `      <li><strong>${esc(p.termo)}</strong> ${explicacao(p)}</li>`).join("\n")}\n    </ul>`;
  };

  const inter = grupo("AB").map(p => p.termo);
  const resumo = `Ao todo foram ${pz.palavras.length} palavras: ${grupo("A").length} só em “${esc(A)}”, ${grupo("B").length} só em “${esc(B)}”, ${inter.length} na interseção (${inter.map(esc).join(", ")}) e ${grupo("N").length} fora dos dois círculos.`;

  const corpo = `    <h1>Desafio diário de ${porExtenso(iso)}</h1>
    <p class="atualizado">${SEMANA[d.getUTCDay()]}, ${curta(iso)} · Regras: <strong>${esc(A)}</strong> e <strong>${esc(B)}</strong></p>

    <p>${ABERTURAS[h % ABERTURAS.length](esc(A), esc(B))}</p>
    <p class="aviso-spoiler">⚠️ Esta página traz a <strong>resposta completa</strong> do desafio deste dia. Se você quer jogar o desafio de hoje, <a href="../index.html">abra o jogo</a> e toque em “Desafio diário”.</p>

    <h2>As regras</h2>
    <ul>
      <li><strong>Regra A: ${esc(A)}</strong> — entra aqui tudo o que ${frase(A)}.</li>
      <li><strong>Regra B: ${esc(B)}</strong> — entra aqui tudo o que ${frase(B)}.</li>
    </ul>

    <h2>Diagrama resolvido</h2>
    ${svgDiagrama(pz)}
    <p>${resumo}</p>

    <h2>Onde fica cada palavra, e por quê</h2>
${secao("AB", "Interseção: as duas regras")}
${secao("A", `Só A: ${esc(A)}`)}
${secao("B", `Só B: ${esc(B)}`)}
${secao("N", "Nenhuma das regras")}

    <h2>Dica para os próximos desafios</h2>
    <p>${DICAS[(h >>> 4) % DICAS.length]} Veja mais em <a href="../estrategias.html">estratégias para o NEXO</a>.</p>

    <nav class="nav-dias" aria-label="Outros dias">
      ${anterior ? `<a href="${anterior}.html">← ${curta(anterior)}</a>` : "<span></span>"}
      <a href="./">Todos os desafios</a>
      ${proximo ? `<a href="${proximo}.html">${curta(proximo)} →</a>` : `<a href="../index.html">Jogar o de hoje →</a>`}
    </nav>`;

  return pagina({
    titulo: `Desafio NEXO de ${curta(iso)}: ${A} × ${B} (solução) · NEXO`,
    descricao: `Solução comentada do desafio diário do NEXO de ${porExtenso(iso)}. Regras “${A}” e “${B}”: veja onde fica cada palavra no diagrama de Venn e por quê.`,
    canonico: `desafios/${iso}.html`,
    corpo
  });
}

/* ---------- 6. Índice ---------- */
function paginaIndice(dias) {
  const porMes = new Map();
  for (const { iso, pz } of [...dias].reverse()) {
    const d = dataUTC(iso), chave = `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
    if (!porMes.has(chave)) porMes.set(chave, []);
    porMes.get(chave).push(`      <li><a href="${iso}.html">${curta(iso)}</a> — ${esc(pz.regraA)} × ${esc(pz.regraB)}</li>`);
  }
  const listas = [...porMes].map(([mes, itens]) => `    <h2>${mes[0].toUpperCase() + mes.slice(1)}</h2>\n    <ul class="lista-desafios">\n${itens.join("\n")}\n    </ul>`).join("\n\n");

  const corpo = `    <h1>Desafios anteriores do NEXO</h1>
    <p class="atualizado">${dias.length} desafios publicados · um novo por dia</p>

    <p>Todo dia o NEXO sorteia um par de regras e um conjunto de palavras, e esse puzzle é o mesmo para todos os jogadores. Aqui ficam guardados os desafios dos dias anteriores, cada um com o diagrama de Venn resolvido e a explicação de onde fica cada palavra.</p>
    <p>Use o arquivo para conferir uma resposta que ficou na dúvida, treinar com puzzles que você perdeu ou entender por que uma palavra foi parar numa região inesperada. O desafio de <strong>hoje</strong> não aparece aqui: a solução só é publicada no dia seguinte, para não estragar a brincadeira. Para jogá-lo, <a href="../index.html">abra o jogo</a> e escolha “Desafio diário”.</p>
    <p>Novo no jogo? Comece pelo guia <a href="../como-jogar.html">como jogar o NEXO</a>.</p>

${listas}`;

  return pagina({
    titulo: "Desafios anteriores e soluções · NEXO",
    descricao: "Arquivo com todos os desafios diários do NEXO: regras, diagrama de Venn resolvido e explicação de cada palavra.",
    canonico: "desafios/",
    corpo
  });
}

/* ---------- 7. Sitemap ---------- */
function sitemap(dias) {
  const url = (loc, prioridade, lastmod) =>
    `  <url>\n    <loc>${SITE}/${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}\n    <priority>${prioridade}</priority>\n  </url>`;
  const ultimo = dias.length ? dias[dias.length - 1].iso : undefined;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGINAS_FIXAS.map(([loc, p]) => url(loc, p, loc === "desafios/" ? ultimo : undefined)).join("\n")}
${dias.map(({ iso }) => url(`desafios/${iso}.html`, "0.5", iso)).join("\n")}
</urlset>
`;
}

/* ---------- 8. Execução ---------- */
const args = process.argv.slice(2);
const ate = (args.find(a => a.startsWith("--ate=")) || "").slice(6) || ontemEmBrasilia();
const refazer = args.includes("--refazer");

fs.mkdirSync(PASTA, { recursive: true });
const dias = [];
for (let iso = INICIO; iso <= ate; iso = somarDias(iso, 1)) {
  const pz = puzzleDoDia(iso);
  if (pz) dias.push({ iso, pz });
}

let novas = 0;
dias.forEach(({ iso, pz }, i) => {
  const arquivo = path.join(PASTA, `${iso}.html`);
  const ehUltima = i === dias.length - 1;
  const penultimaDesatualizada = i === dias.length - 2; // ganha o link "próximo"
  if (fs.existsSync(arquivo) && !refazer && !penultimaDesatualizada && !ehUltima) return;
  if (fs.existsSync(arquivo) && !refazer && (penultimaDesatualizada || ehUltima)) {
    // só atualiza a navegação, preservando o conteúdo já publicado
    const atual = fs.readFileSync(arquivo, "utf8");
    const nova = paginaDoDia(iso, pz, dias[i - 1]?.iso, dias[i + 1]?.iso);
    const nav = s => s.match(/<nav class="nav-dias"[\s\S]*?<\/nav>/)[0];
    if (nav(atual) !== nav(nova)) fs.writeFileSync(arquivo, atual.replace(nav(atual), nav(nova)));
    return;
  }
  fs.writeFileSync(arquivo, paginaDoDia(iso, pz, dias[i - 1]?.iso, dias[i + 1]?.iso));
  novas++;
});

fs.writeFileSync(path.join(PASTA, "index.html"), paginaIndice(dias));
fs.writeFileSync(path.join(RAIZ, "sitemap.xml"), sitemap(dias));
console.log(`Domínio: ${SITE}`);
console.log(`${dias.length} desafios no arquivo (${INICIO} a ${ate}); ${novas} página(s) nova(s).`);

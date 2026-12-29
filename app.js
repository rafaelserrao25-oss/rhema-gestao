// Aplicativo da Rhema para o dono (Dannylo) e o criador (Rafael).
// Quem protege os dados é o banco (supabase/app-dono.sql), não esta tela.
(async function () {
  "use strict";
  const CFG = window.APP_CONFIG, $ = (s) => document.querySelector(s);
  const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
  const REAL = !!CFG.ANON_KEY;                 // sem chave: modo de teste, que só abre neste computador
  const LINK_SENHA = /type=(invite|recovery)/.test(location.hash);
  const PRIVADO = "../dados-privados/app/";    // só existe no computador do Rafael
  let sb, eu, D, pedidos = [], aba = "inicio", fase = "todas", cat = "Todos", busca = "", buscaPessoa = "", mes = null;

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const data = (i) => i ? i.slice(0, 10).split("-").reverse().join("/") : "Sem data";
  const quando = (i) => new Date(i).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  const mesBR = (m) => ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+m.slice(5) - 1] + "/" + m.slice(0, 4);
  const dias = (i) => Math.round((new Date(i + "T00:00") - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const falta = (i) => { const d = dias(i); return d < 0 ? `há ${-d} dia${d < -1 ? "s" : ""}` : d === 0 ? "hoje" : d === 1 ? "amanhã" : `em ${d} dias`; };
  const soma = (l, k) => l.reduce((t, x) => t + (x[k] || 0), 0);
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const FASES = { analise: "Em análise", confirmada: "Confirmada", disputada: "Disputada", recurso: "Em recurso" };
  const TOM = { analise: "alerta", confirmada: "", disputada: "ok", recurso: "" };
  const GRUPOS = { ordem: ["Ordem de serviço emitida", "ok"], aguarda_ordem: ["Contrato assinado, falta a ordem de serviço", ""], assinar: ["Ganha, falta assinar o contrato", "alerta"], recurso: ["Em 1º lugar, com recurso", "alerta"] };
  const criador = () => eu.papel === "criador";
  const recado = (t) => { const r = $("#recado"); r.textContent = t; r.hidden = false; clearTimeout(recado.t); recado.t = setTimeout(() => { r.hidden = true; }, 4500); };

  // ---------- dados ----------
  async function carregar() {
    if (!REAL) {
      const r = await fetch(PRIVADO + "dados.json", { cache: "no-store" });
      if (!r.ok) throw new Error("Rode scripts/gerar_app.py primeiro.");
      D = await r.json(); pedidos = JSON.parse(localStorage.getItem("rhema_app_pedidos") || "[]"); return;
    }
    const [a, b] = await Promise.all([sb.from("app_dono").select("dados").eq("id", 1).maybeSingle(), sb.from("pedidos").select("*").order("criado_em", { ascending: false })]);
    if (a.error || b.error) throw a.error || b.error;
    D = a.data?.dados || null; pedidos = b.data;
  }
  async function pedir(texto, tipo = "pedido", licitacao = null) {
    if (REAL) {
      const { data: novo, error } = await sb.from("pedidos").insert({ texto, tipo, licitacao }).select().single();
      if (error) throw error; pedidos.unshift(novo);
    } else {
      pedidos.unshift({ id: String(Date.now()) + pedidos.length, texto, tipo, licitacao, situacao: "Aberto", resposta: null, autor: eu.nome, criado_em: new Date().toISOString() }); gravarTeste();
    }
  }
  async function responder(id, resposta) {
    const m = { situacao: "Atendido", resposta: resposta || null, respondido_em: new Date().toISOString() };
    if (REAL) { const { error } = await sb.from("pedidos").update(m).eq("id", id); if (error) throw error; }
    Object.assign(pedidos.find((p) => String(p.id) === id), m); if (!REAL) gravarTeste();
  }
  const gravarTeste = () => localStorage.setItem("rhema_app_pedidos", JSON.stringify(pedidos));
  async function abrirDoc(arquivo) {
    if (!REAL) { window.open(PRIVADO + "docs/" + encodeURIComponent(arquivo), "_blank", "noopener"); return; }
    recado("Abrindo o documento...");
    const { data: r, error } = await sb.storage.from("documentos").createSignedUrl(arquivo, 300);   // link vale 5 minutos
    if (error) throw error;
    location.href = r.signedUrl;
  }
  const decisao = (id) => pedidos.find((p) => p.tipo === "decisao" && p.licitacao === id);
  const paraDecidir = () => D.licitacoes.filter((l) => l.fase === "analise" && !decisao(l.id) && (!l.data || dias(l.data) >= 0));
  const abertos = () => pedidos.filter((p) => p.situacao === "Aberto");

  // ---------- partes ----------
  const linhaLic = (l) => `<button class="linha" data-lic="${esc(l.id)}"><span class="dia">${l.data ? data(l.data).slice(0, 5) : "—"}<small>${esc(l.hora || (l.data ? falta(l.data).replace("em ", "") : "s/ data"))}</small></span>
    <span><strong>${esc(l.orgao)}</strong><span class="suave">${esc(l.objeto)}</span><br><span class="selo ${TOM[l.fase]}">${esc(l.fase === "disputada" ? l.situacao : FASES[l.fase])}</span>${decisao(l.id) ? ` <span class="selo">${esc(decisao(l.id).texto.split(":")[0])}</span>` : ""}</span></button>`;
  const linhaDoc = (d) => `<button class="linha" data-doc="${esc(d.arquivo)}"><span class="dia">${esc(d.arquivo.split(".").pop().toUpperCase())}<small>${d.tamanho > 1e6 ? (d.tamanho / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.ceil(d.tamanho / 1e3) + " KB"}</small></span><span><strong>${esc(d.titulo)}</strong><span class="suave">${esc(d.categoria)}</span></span></button>`;
  const linhaPed = (p) => `<div class="linha"><span class="cresce"><strong>${esc(p.texto)}</strong><span class="suave">${quando(p.criado_em)}</span>${p.resposta ? `<div class="notas">${esc(p.resposta)}</div>` : ""}<br><span class="selo ${p.situacao === "Aberto" ? "alerta" : "ok"}">${esc(p.situacao)}</span></span>${criador() && p.situacao === "Aberto" ? `<button class="btn" data-responder="${esc(p.id)}">Responder</button>` : ""}</div>`;
  const cartao = (t, c) => `<section class="cartao">${t ? `<h2>${t}</h2>` : ""}${c}</section>`;
  const filtros = (nome, ops, sel) => `<div class="filtros">${ops.map(([v, t]) => `<button data-filtro="${nome}" data-v="${esc(v)}" aria-pressed="${v === sel}">${esc(t)}</button>`).join("")}</div>`;
  const numero = (r, v, d) => `<div class="cartao"><span class="suave">${r}</span><strong>${v}</strong><span class="suave">${d}</span></div>`;
  const lista = () => D.obras.lista;
  const obras = () => lista().filter((o) => !o.ata && o.grupo !== "recurso");   // ganhas de fato: sem ata e sem recurso
  const linhaObra = (o) => `<button class="linha" data-obra="${o.n}"><span class="dia">${o.n}</span><span class="cresce"><strong>${esc(o.nome)}</strong><span class="suave">${esc(o.orgao)} · ${esc(o.edital)}</span><span class="valor">${brl(o.valor)}${o.ata ? " (ata, por demanda)" : ""}</span><span class="proximo">${esc(o.falta)}</span></span></button>`;

  const TELAS = {
    inicio: ["Início", () => {
      const assinar = lista().filter((o) => o.assinatura_rhema), dec = paraDecidir(), ab = abertos(), f = D.folha.meses.at(-1);
      const prox = D.licitacoes.filter((l) => l.data && dias(l.data) >= 0).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
      return (dec.length ? cartao(`Para você decidir (${dec.length})`, dec.map(linhaLic).join("")) : "")
        + (assinar.length ? cartao("Falta a Rhema assinar", assinar.map(linhaObra).join("")) : "")
        + `<div class="numeros">${numero("Obras ganhas", obras().length, brl(soma(obras(), "valor")))}${numero("Licitações em andamento", D.licitacoes.length, D.licitacoes.filter((l) => l.fase === "recurso").length + " em recurso")}
           ${numero("Folha líquida", brl(f.liquido), mesBR(f.mes) + " · " + f.pessoas + " pessoas")}${numero("Pedidos em aberto", ab.length, "aguardando resposta")}</div>`
        + cartao("Próximas datas", prox.slice(0, 5).map(linhaLic).join("") || "<p class='suave'>Nenhuma data marcada.</p>")
        + cartao("Precisa de alguma coisa?", `<p class="suave">Peça aqui e acompanhe a resposta do Rafael.${ab.length ? ` Pedidos abertos: ${ab.length}.` : ""}</p><div class="botoes"><button class="btn forte" data-acao="novo-pedido">Fazer pedido</button><button class="btn" data-ir="pedidos">Ver pedidos</button></div>`);
    }],
    licitacoes: ["Licitações", () => {
      const l = D.licitacoes.filter((x) => fase === "todas" || x.fase === fase).sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999"));
      return filtros("fase", [["todas", "Todas"], ...Object.entries(FASES)], fase) + cartao("", l.map(linhaLic).join("") || "<p class='suave'>Nenhuma licitação nesta fase.</p>");
    }],
    obras: ["Obras e contratos", () => {
      const com = obras().filter((o) => o.cheio), cheio = soma(com, "cheio"), ganho = soma(com, "valor");
      return `<div class="numeros">${numero("Obras ganhas", obras().length, brl(soma(obras(), "valor")))}${numero("Em recurso", lista().filter((o) => o.grupo === "recurso").length, brl(soma(lista().filter((o) => o.grupo === "recurso"), "valor")))}</div>`
        + `<p class="suave">Situação em ${data(D.obras.posicao)}. Toque na obra para ver os detalhes e os arquivos.</p>`
        + Object.entries(GRUPOS).map(([g, [nome]]) => { const l = lista().filter((o) => o.grupo === g); return l.length ? cartao(`${nome} (${l.length})`, l.map(linhaObra).join("")) : ""; }).join("")
        + cartao("Preço cheio e preço ganho", `<div class="par"><span>Preço cheio</span><span>${brl(cheio)}</span></div><div class="par"><span>Preço ganho</span><span>${brl(ganho)}</span></div><div class="par"><span>Desconto médio</span><span>${((1 - ganho / cheio) * 100).toFixed(2).replace(".", ",")}%</span></div><p class="suave">Sem a ata das estradas e sem as obras em recurso.</p><button class="btn cheio" data-acao="compartilhar" style="margin-top:10px">Compartilhar relação</button>`)
        + cartao(`Contratos com órgãos públicos (${D.contratos.length})`, D.contratos.map((c, i) => `<button class="linha" data-contrato="${i}"><span class="cresce"><strong>${esc(c.contrato)} · ${esc(c.orgao)}</strong><span class="suave">${esc(c.objeto)}</span></span><span class="valor">${brl(c.valor)}</span></button>`).join(""));
    }],
    arquivos: ["Arquivos", () => `<input id="busca" type="search" placeholder="Buscar: contrato, Uruana, FGTS..." aria-label="Buscar arquivo" value="${esc(busca)}">`
      + filtros("cat", ["Todos", ...new Set(D.documentos.map((d) => d.categoria))].map((c) => [c, c]), cat) + `<section class="cartao" id="lista-docs">${listaDocs()}</section>`],
    mais: ["Mais", () => cartao("", [["pedidos", "Pedidos", abertos().length + " em aberto"], ["folha", "Folha de pagamento", "Por mês, município e pessoa"]].map(([i, t, s]) => `<button class="linha" data-ir="${i}"><span class="cresce"><strong>${t}</strong><span class="suave">${s}</span></span><span aria-hidden="true">›</span></button>`).join(""))
      + (criador() && LOCAL ? cartao("Só você, Rafael", REAL ? `<p class="suave">Envia os dados e documentos deste computador para o aplicativo. Rode antes o scripts/gerar_app.py.</p><button class="btn forte cheio" data-acao="publicar" style="margin-top:10px">Enviar atualização</button>` : "<p class='suave'>Modo de teste. O botão de enviar atualização aparece quando a chave do Supabase estiver no config.js.</p>") : "")
      + cartao("", `<p><strong>${esc(eu.nome)}</strong></p><p class="suave">${criador() ? "Criador" : "Dono"}</p><div class="botoes">${REAL ? `<button class="btn" data-acao="trocar-senha">Trocar senha</button>` : ""}<button class="btn" data-acao="sair">Sair</button></div>`)],
    pedidos: ["Pedidos", () => `<button class="btn forte cheio" data-acao="novo-pedido">Fazer pedido</button>` + cartao("", pedidos.map(linhaPed).join("") || "<p class='suave'>Nenhum pedido ainda.</p>")],
    folha: ["Folha de pagamento", () => {
      const F = D.folha, m = F.meses.find((x) => x.mes === mes) || F.meses.at(-1), max = Math.max(...m.obras.map((o) => o.custo)), ult = F.meses.at(-1).mes;
      return filtros("mes", F.meses.map((x) => [x.mes, mesBR(x.mes)]).reverse(), m.mes)
        + `<div class="numeros">${numero("Líquido pago", brl(m.liquido), m.pessoas + " pessoas")}${numero("Custo total", brl(m.custo), "INSS patronal estimado")}</div>`
        + cartao("Custo por município", m.obras.map((o) => `<div class="linha"><span class="cresce"><strong>${esc(o.nome)}</strong><span class="suave">${o.pessoas} pessoa${o.pessoas > 1 ? "s" : ""}</span><div class="trilho"><i style="width:${o.custo / max * 100}%"></i></div></span><span class="valor">${brl(o.custo)}</span></div>`).join(""))
        + cartao("Mês a mês", F.meses.map((x) => `<div class="par"><span>${mesBR(x.mes)} · ${x.pessoas} pessoas</span><span>${brl(x.custo)}</span></div>`).join("") + `<div class="par"><span>Total ${ult.slice(0, 4)}</span><span>${brl(soma(F.meses.filter((x) => x.mes.startsWith(ult.slice(0, 4))), "custo"))}</span></div>`)
        + (m.mes === ult ? cartao(`Pessoas em ${mesBR(ult)}`, `<input id="busca-pessoa" type="search" placeholder="Buscar nome, cargo ou município" aria-label="Buscar pessoa" value="${esc(buscaPessoa)}"><div id="lista-pessoas" style="margin-top:12px">${listaPessoas()}</div>`) : "");
    }]
  };
  function listaDocs() { const b = norm(busca); return D.documentos.filter((d) => (cat === "Todos" || d.categoria === cat) && norm(d.titulo + d.categoria).includes(b)).map(linhaDoc).join("") || "<p class='suave'>Nada encontrado. Use “Fazer pedido” no Início para pedir o arquivo.</p>"; }
  function listaPessoas() { const b = norm(buscaPessoa); return D.folha.pessoas.filter((p) => norm(p.nome + p.cargo + p.obra).includes(b)).map((p) => `<div class="linha"><span class="cresce"><strong>${esc(p.nome)}</strong><span class="suave">${esc(p.cargo)} · ${esc(p.obra)}</span></span><span class="valor">${brl(p.liquido)}</span></div>`).join("") || "<p class='suave'>Ninguém encontrado.</p>"; }

  const ICONES = { inicio: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', licitacoes: '<path d="M5 21h9M8 6l6 6M11 3l6 6M6 8l6 6M13 11l7 7"/>', obras: '<path d="M4 21V9l8-5 8 5v12zM9 21v-6h6v6"/>', arquivos: '<path d="M3 6h6l2 3h10v11H3z"/>', mais: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
  function render(topo = true) {
    $("#titulo").textContent = TELAS[aba][0];
    $("#posicao").textContent = `Dados de ${quando(D.gerado_em)}` + (REAL ? "" : " · modo de teste");
    $("#tela").innerHTML = TELAS[aba][1]();
    const principal = ICONES[aba] ? aba : "mais";
    $("#abas").innerHTML = Object.entries(ICONES).map(([i, p]) => `<button data-ir="${i}" ${i === principal ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${i === "obras" ? "Obras" : TELAS[i][0]}${i === "mais" && criador() && abertos().length ? `<b>${abertos().length}</b>` : ""}</button>`).join("");
    if (topo) scrollTo(0, 0);
  }
  const modal = (h) => { $("#modal-corpo").innerHTML = h; $("#folha-modal").hidden = false; document.body.style.overflow = "hidden"; };
  const fechar = () => { $("#folha-modal").hidden = true; document.body.style.overflow = ""; };
  const par = (r, v) => v ? `<div class="par"><span>${r}</span><span>${esc(v)}</span></div>` : "";
  const notas = (t) => t ? `<div class="notas">${t.split(" | ").map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : "";

  function abrirLic(id) {
    const l = D.licitacoes.find((x) => x.id === id), dc = decisao(id);
    modal(`<h2>${esc(l.orgao)}</h2><p class="suave">${esc(l.objeto)}</p><span class="selo ${TOM[l.fase]}">${esc(l.situacao)}</span><div style="margin-top:12px">
      ${par(l.fase === "recurso" ? l.vence || "Próxima data" : "Disputa", l.data ? `${data(l.data)}${l.hora ? ", " + l.hora : ""} (${falta(l.data)})` : "Sem data")}${par("Edital", l.edital)}${par("Plataforma", l.plataforma)}${par("Quem recorreu", l.quem)}${par("Valor estimado", l.estimado && brl(l.estimado))}${par("Nosso lance", l.lance && brl(l.lance))}</div>
      ${l.fase === "analise" ? `<div class="notas"><strong>${dc ? "Sua resposta: " + esc(dc.texto.split(":")[0]) : "Vamos participar?"}</strong><p class="suave">A resposta vai para o Rafael. Nada é enviado à plataforma.</p><div class="botoes"><button class="btn forte" data-decidir="Participar">Participar</button><button class="btn" data-decidir="Não participar">Não participar</button></div></div>` : ""}
      ${notas(l.pontos)}${l.arquivo ? `<button class="btn cheio" style="margin-top:12px" data-doc="${esc(l.arquivo)}">Abrir edital</button>` : ""}`);
    $("#modal-corpo").dataset.lic = id;
  }
  function abrirObra(n) {
    const o = lista().find((x) => x.n === n), docs = D.documentos.filter((d) => o.arquivos.includes(d.arquivo));
    modal(`<h2>${o.n}. ${esc(o.nome)}</h2><p class="suave">${esc(o.objeto)}</p><span class="selo ${GRUPOS[o.grupo][1]}">${GRUPOS[o.grupo][0]}</span>
      <div class="notas"><strong>O que falta</strong><p>${esc(o.falta)}</p></div>
      <div style="margin-top:12px">${par("Município ou órgão", o.orgao)}${par("Edital", o.edital)}${par("Processo", o.processo)}${par(o.ata ? "Valor registrado" : "Preço ganho", brl(o.valor))}${par("Preço cheio", o.cheio && brl(o.cheio))}${par("Desconto", o.cheio && ((1 - o.valor / o.cheio) * 100).toFixed(2).replace(".", ",") + "%")}${par("Contrato", o.contrato)}${par("Ordem de serviço", o.ordem)}</div>
      <h3 class="sub">Arquivos (${docs.length})</h3>${docs.map(linhaDoc).join("") || "<p class='suave'>Nenhum arquivo ainda. Use “Fazer pedido” no Início.</p>"}`);
  }
  const formPedido = () => modal(`<h2>Fazer pedido</h2><form id="form-pedido"><label>O que você precisa?<textarea name="texto" rows="4" maxlength="1000" required placeholder="Ex.: contrato de Ipameri com a planilha vencedora"></textarea></label><button class="btn forte">Enviar ao Rafael</button></form>`);
  const formSenha = () => `<form id="form-senha"><label>Nova senha (pelo menos 6 caracteres)<input name="s1" type="password" autocomplete="new-password" minlength="6" required></label><label>Repita a senha<input name="s2" type="password" autocomplete="new-password" minlength="6" required></label><p class="erro" hidden></p><button class="btn forte">Salvar senha</button></form>`;

  async function compartilhar() {
    const texto = "RELAÇÃO DAS OBRAS GANHAS - RHEMA\n" + Object.entries(GRUPOS).map(([g, [nome]]) => { const l = lista().filter((o) => o.grupo === g); return l.length ? `\n*${nome.toUpperCase()}*\n` + l.map((o) => `${o.n}. ${o.nome}, ${o.orgao} (${o.edital})\n   ${brl(o.valor)}${o.ata ? " (ata, por demanda)" : ""}\n   ${o.falta}`).join("\n") + "\n" : ""; }).join("") + `\nSituação em ${data(D.obras.posicao)}`;
    if (navigator.share) { try { await navigator.share({ title: "Relação das obras ganhas", text: texto }); } catch (e) { if (e.name !== "AbortError") throw e; } }
    else { await navigator.clipboard.writeText(texto); recado("Relação copiada."); }
  }
  // Só no computador do Rafael: manda documentos e dados para o banco, com o login dele.
  async function publicar(b) {
    b.disabled = true;
    try {
      const novo = await (await fetch(PRIVADO + "dados.json", { cache: "no-store" })).json(), st = sb.storage.from("documentos");
      const { data: la, error } = await st.list("", { limit: 1000 }); if (error) throw error;
      const tem = new Map(la.map((o) => [o.name, o]));
      for (const [i, d] of novo.documentos.entries()) {
        b.textContent = `Enviando ${i + 1} de ${novo.documentos.length}`;
        const o = tem.get(d.arquivo); if (o && o.metadata?.size === d.tamanho && o.updated_at.slice(0, 10) > d.data) continue;
        const r = await fetch(PRIVADO + "docs/" + encodeURIComponent(d.arquivo), { cache: "no-store" }); if (!r.ok) throw new Error("Falta o arquivo " + d.titulo);
        const bl = await r.blob(), up = await st.upload(d.arquivo, bl, { upsert: true, contentType: d.arquivo.endsWith(".pdf") ? "application/pdf" : bl.type }); if (up.error) throw up.error;
      }
      const g = await sb.from("app_dono").upsert({ id: 1, dados: novo, atualizado_em: new Date().toISOString() }); if (g.error) throw g.error;
      const usados = new Set(novo.documentos.map((d) => d.arquivo)), sobra = la.map((o) => o.name).filter((n) => !usados.has(n));
      if (sobra.length) { const x = await st.remove(sobra); if (x.error) throw x.error; }
      D = novo; render(); recado("Aplicativo atualizado.");
    } finally { b.disabled = false; b.textContent = "Enviar atualização"; }
  }

  // ---------- entrada ----------
  function entrada(corpo) { $("#app").hidden = true; const e = $("#entrada"); e.hidden = false; e.innerHTML = `<div class="cartao"><img src="icones/logo.png" alt="Construtora Rhema">${corpo}</div>`; }
  function telaLogin() {
    if (!REAL) return entrada(LOCAL ? `<h2>Modo de teste</h2><p class="suave">Só abre neste computador. No ar, esta tela pede e-mail e senha.</p><button class="btn forte" data-teste="dono">Ver como Dannylo</button><button class="btn" data-teste="criador">Ver como Rafael</button>` : `<h2>Em preparação</h2><p class="suave">O aplicativo ainda não foi ligado.</p>`);
    const iphone = /iPhone|iPad/.test(navigator.userAgent), instalado = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    entrada(`<h2>Rhema Gestão</h2><form id="form-login"><label>Usuário ou e-mail<input name="email" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label><label>Senha<input name="senha" type="password" autocomplete="current-password" required></label><p class="erro" hidden></p><button class="btn forte">Entrar</button></form>
      ${instalado ? "" : `<div class="notas"><strong>Colocar na tela do celular</strong>${iphone ? `<ol class="passos"><li>No Safari, toque em Compartilhar.</li><li>Toque em “Adicionar à Tela de Início”.</li><li>Abra pelo ícone da Rhema e entre.</li></ol>` : `<p class="suave">No menu do navegador, escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.</p>`}</div>`}`);
  }
  async function abrir() {
    if (REAL) {
      const { data: { session } } = await sb.auth.getSession(); if (!session) return telaLogin();
      const { data: p, error } = await sb.from("perfis").select("nome,papel,ativo").eq("id", session.user.id).maybeSingle(); if (error) throw error;
      if (!p?.ativo || !["criador", "dono"].includes(p.papel)) { await sb.auth.signOut({ scope: "local" }); telaLogin(); return recado("Este acesso não está liberado."); }
      eu = p;
    }
    await carregar();
    if (!D?.obras) {   // banco vazio ou com dados de uma versão antiga
      if (criador() && LOCAL) { D = await (await fetch(PRIVADO + "dados.json", { cache: "no-store" })).json(); recado("O aplicativo no ar está sem os dados novos. Vá em Mais e toque em Enviar atualização."); }
      else return entrada(`<h2>Quase pronto</h2><p class="suave">As informações ainda não foram enviadas. Fale com o Rafael.</p><button class="btn" data-acao="sair">Sair</button>`);
    }
    $("#entrada").hidden = true; $("#app").hidden = false; aba = "inicio"; render();
  }

  // "dannylo" vira dannylo@func.rhema.local, o mesmo padrão do sistema completo.
  const login = (u) => { u = u.trim().toLowerCase(); return u.includes("@") ? u : u + "@func.rhema.local"; };
  const falhou = (e) => { console.error(e); recado(navigator.onLine ? "Não deu certo. Tente de novo; se continuar, avise o Rafael." : "Sem internet no momento."); };
  document.addEventListener("click", async (ev) => {
    if (ev.target.id === "folha-modal") return fechar();
    const b = ev.target.closest("button"); if (!b || b.type === "submit" && b.form) return; const x = b.dataset;
    try {
      if (x.ir) { aba = x.ir; render(); }
      else if (x.filtro) { if (x.filtro === "fase") fase = x.v; else if (x.filtro === "cat") cat = x.v; else mes = x.v; const p = b.parentElement.scrollLeft; render(false); $(".filtros").scrollLeft = p; }
      else if (x.lic) abrirLic(x.lic);
      else if (x.doc) await abrirDoc(x.doc);
      else if (x.obra) abrirObra(+x.obra);
      else if (x.contrato) { const c = D.contratos[x.contrato]; modal(`<h2>${esc(c.contrato)}</h2><p class="suave">${esc(c.objeto)}</p><div style="margin-top:12px">${par("Órgão", c.orgao)}${par("Valor", brl(c.valor))}${par("Assinatura", c.assinatura)}${par("Vigência", c.vigencia)}${par("Garantia", c.garantia)}${par("Situação", c.status)}</div>${notas(c.obs)}<button class="btn cheio" style="margin-top:12px" data-buscar="${esc((c.contrato.match(/\d+\/\d+/) || [""])[0].replace("/", "-"))}">Ver arquivos deste contrato</button>`); }
      else if (x.buscar) { fechar(); busca = x.buscar; cat = "Todos"; aba = "arquivos"; render(); }
      else if (x.decidir) { b.disabled = true; const id = $("#modal-corpo").dataset.lic, l = D.licitacoes.find((y) => y.id === id); await pedir(`${x.decidir}: ${l.orgao}, ${l.edital}`, "decisao", id); fechar(); render(false); recado("Resposta registrada."); }
      else if (x.responder) modal(`<h2>Responder pedido</h2><form id="form-resposta" data-id="${esc(x.responder)}"><label>Resposta (opcional)<textarea name="r" rows="3" maxlength="1000"></textarea></label><button class="btn forte">Marcar como atendido</button></form>`);
      else if (x.teste) { eu = x.teste === "dono" ? { nome: "Dannylo", papel: "dono" } : { nome: "Rafael", papel: "criador" }; await abrir(); }
      else if (x.acao === "fechar") fechar();
      else if (x.acao === "novo-pedido") formPedido();
      else if (x.acao === "compartilhar") await compartilhar();
      else if (x.acao === "publicar") await publicar(b);
      else if (x.acao === "trocar-senha") modal("<h2>Trocar senha</h2>" + formSenha());
      else if (x.acao === "sair") { if (REAL) await sb.auth.signOut({ scope: "local" }); D = eu = null; pedidos = []; $("#tela").innerHTML = ""; telaLogin(); }
    } catch (e) { b.disabled = false; falhou(e); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "busca") { busca = e.target.value; $("#lista-docs").innerHTML = listaDocs(); }
    if (e.target.id === "busca-pessoa") { buscaPessoa = e.target.value; $("#lista-pessoas").innerHTML = listaPessoas(); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
  document.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const f = ev.target, b = f.querySelector("button"), v = new FormData(f), er = f.querySelector(".erro"); if (er) er.hidden = true; b.disabled = true;
    const erro = (t) => { er.textContent = t; er.hidden = false; };
    try {
      if (f.id === "form-login") { const { error } = await sb.auth.signInWithPassword({ email: login(v.get("email")), password: v.get("senha") }); if (error) erro(error.status === 400 ? "Usuário ou senha incorretos." : "Não foi possível entrar agora. Tente de novo."); else await abrir(); }
      if (f.id === "form-pedido" && v.get("texto").trim()) { await pedir(v.get("texto").trim()); fechar(); render(false); recado("Pedido registrado."); }
      if (f.id === "form-resposta") { await responder(f.dataset.id, v.get("r").trim()); fechar(); render(false); }
      if (f.id === "form-senha") {
        if (v.get("s1") !== v.get("s2")) erro("As duas senhas não são iguais.");
        else { const { error } = await sb.auth.updateUser({ password: v.get("s1") }); if (error) erro(error.code === "same_password" ? "Essa já é a sua senha atual. Escolha outra." : error.code === "weak_password" ? "Senha fraca. Escolha outra." : "Não deu para salvar. Entre de novo e tente outra senha."); else { history.replaceState(null, "", location.pathname); fechar(); recado("Senha salva."); if (!eu) await abrir(); } }
      }
    } catch (e) { falhou(e); } finally { b.disabled = false; }
  });

  // ---------- começo ----------
  if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("sw.js").catch(console.error);
  try {
    if (REAL) {
      await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"; s.onload = ok; s.onerror = no; document.head.append(s); });
      sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.ANON_KEY);
      const { data: { session } } = await sb.auth.getSession();
      if (LINK_SENHA && session) return entrada("<h2>Crie sua senha</h2>" + formSenha());
      if (session) return await abrir();
    }
    telaLogin();
  } catch (e) { telaLogin(); falhou(e); }
})();

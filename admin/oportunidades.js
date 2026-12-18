// =============================================================

    // =========================================================
    // SEGURANÇA DE SAÍDA HTML
    // =========================================================
    function escaparHtml(valor) {
        return String(valor ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

// OPORTUNIDADES — BARBEARIA PRO
// Painel executivo com dados reais do SaaS.
// =============================================================
(function () {
    "use strict";

    const PAGINA = "oportunidades";
    let carregando = false;

    function obterBarbeariaId() {
        return (
            window.contextoSaaS?.obterBarbeariaId?.() ||
            window.adminApp?.obterBarbeariaId?.() ||
            null
        );
    }

    function obterPermissoes() {
        return window.permissoesSaaS?.obterEstado?.() || null;
    }

    function ehPro(e){
        return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.premium===true;
    }

    function moeda(valor) {
        return Number(valor || 0).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });
    }

    function dataBR(valor) {
        if (!valor) return "—";
        const d = new Date(valor);
        if (Number.isNaN(d.getTime())) return "—";
        return d.toLocaleDateString("pt-BR");
    }

    function escapar(texto) {
        return String(texto ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function inicioDia(data = new Date()) {
        const d = new Date(data);
        d.setHours(0, 0, 0, 0);
        return d;
    }

    function fimDia(data = new Date()) {
        const d = new Date(data);
        d.setHours(23, 59, 59, 999);
        return d;
    }

    function inicioMes(data = new Date()) {
        return new Date(data.getFullYear(), data.getMonth(), 1);
    }

    function fimMes(data = new Date()) {
        return new Date(data.getFullYear(), data.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    function diasEntre(a, b) {
        return Math.max(
            0,
            Math.floor((inicioDia(a) - inicioDia(b)) / 86400000)
        );
    }

    function inserirEstilos() {
        if (document.querySelector("#estilos-oportunidades-pro")) return;

        const style = document.createElement("style");
        style.id = "estilos-oportunidades-pro";
        style.textContent = `
            #pagina-oportunidades .oportunidades-resumo {
                display:grid;
                grid-template-columns:repeat(4,minmax(0,1fr));
                gap:14px;
                margin-bottom:18px;
            }
            #pagina-oportunidades .oportunidade-kpi {
                min-height:126px;
                display:flex;
                flex-direction:column;
                justify-content:space-between;
            }
            #pagina-oportunidades .oportunidade-kpi strong {
                font-size:1.65rem;
                line-height:1.1;
            }
            #pagina-oportunidades .oportunidades-grade {
                display:grid;
                grid-template-columns:repeat(2,minmax(0,1fr));
                gap:16px;
            }
            #pagina-oportunidades .oportunidade-card {
                position:relative;
                overflow:hidden;
            }
            #pagina-oportunidades .oportunidade-card-topo {
                display:flex;
                align-items:flex-start;
                justify-content:space-between;
                gap:12px;
                margin-bottom:14px;
            }
            #pagina-oportunidades .oportunidade-selo {
                display:inline-flex;
                align-items:center;
                border:1px solid rgba(220,38,38,.28);
                border-radius:999px;
                padding:5px 9px;
                font-size:.72rem;
                font-weight:800;
                letter-spacing:.04em;
                color:#ef4444;
                background:rgba(220,38,38,.08);
                white-space:nowrap;
            }
            #pagina-oportunidades .oportunidade-lista {
                display:grid;
                gap:9px;
                margin-top:12px;
            }
            #pagina-oportunidades .oportunidade-item {
                display:flex;
                justify-content:space-between;
                gap:14px;
                align-items:center;
                padding:11px 12px;
                border:1px solid rgba(148,163,184,.16);
                border-radius:12px;
                background:rgba(148,163,184,.04);
            }
            #pagina-oportunidades .oportunidade-item div {
                min-width:0;
            }
            #pagina-oportunidades .oportunidade-item strong,
            #pagina-oportunidades .oportunidade-item span {
                display:block;
            }
            #pagina-oportunidades .oportunidade-item span {
                opacity:.72;
                font-size:.84rem;
                margin-top:3px;
            }
            #pagina-oportunidades .oportunidade-numero {
                font-weight:800;
                white-space:nowrap;
            }
            #pagina-oportunidades .oportunidade-vazio {
                opacity:.72;
                padding:10px 0 2px;
            }
            #pagina-oportunidades .oportunidades-bloqueio {
                position:relative;
                min-height:430px;
            }
            #pagina-oportunidades .oportunidades-demo {
                filter:blur(5px);
                pointer-events:none;
                user-select:none;
                opacity:.6;
            }
            #pagina-oportunidades .oportunidades-upgrade {
                position:absolute;
                inset:0;
                z-index:2;
                display:flex;
                align-items:center;
                justify-content:center;
                padding:24px;
                background:rgba(8,10,14,.42);
                backdrop-filter:blur(2px);
            }
            #pagina-oportunidades .oportunidades-upgrade-card {
                width:min(520px,100%);
                text-align:center;
                padding:28px;
            }
            #pagina-oportunidades .oportunidades-upgrade-card h2 {
                margin:8px 0;
            }
            #pagina-oportunidades .oportunidades-upgrade-card button {
                margin-top:14px;
            }

            #pagina-oportunidades .oportunidades-alertas {
                margin-bottom:18px;
            }
            #pagina-oportunidades .oportunidades-alertas-topo {
                display:flex;
                align-items:flex-start;
                justify-content:space-between;
                gap:12px;
                margin-bottom:14px;
            }
            #pagina-oportunidades .oportunidades-alertas-lista {
                display:grid;
                gap:10px;
            }
            #pagina-oportunidades .oportunidade-alerta {
                display:flex;
                align-items:flex-start;
                justify-content:space-between;
                gap:16px;
                padding:14px;
                border:1px solid rgba(148,163,184,.16);
                border-radius:14px;
                background:rgba(148,163,184,.04);
            }
            #pagina-oportunidades .oportunidade-alerta strong {
                display:block;
                margin-bottom:4px;
            }
            #pagina-oportunidades .oportunidade-alerta p {
                margin:0;
                opacity:.76;
                line-height:1.45;
            }
            #pagina-oportunidades .oportunidade-alerta[data-nivel="alto"] {
                border-color:rgba(239,68,68,.34);
                background:rgba(239,68,68,.07);
            }
            #pagina-oportunidades .oportunidade-alerta[data-nivel="medio"] {
                border-color:rgba(245,158,11,.30);
                background:rgba(245,158,11,.06);
            }
            #pagina-oportunidades .oportunidade-alerta[data-nivel="positivo"] {
                border-color:rgba(34,197,94,.24);
                background:rgba(34,197,94,.05);
            }
            #pagina-oportunidades .oportunidade-alerta-acao {
                flex:0 0 auto;
                white-space:nowrap;
            }

            @media (max-width:980px) {
                #pagina-oportunidades .oportunidades-resumo {
                    grid-template-columns:repeat(2,minmax(0,1fr));
                }
                #pagina-oportunidades .oportunidades-grade {
                    grid-template-columns:1fr;
                }
            }
            @media (max-width:560px) {
                #pagina-oportunidades .oportunidades-resumo {
                    grid-template-columns:1fr;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function renderBloqueado(container) {
        container.innerHTML = `
            <div class="oportunidades-bloqueio">
                <div class="oportunidades-demo">
                    <section class="oportunidades-resumo">
                        ${["Ocupação", "Clientes inativos", "Meta do mês", "Receita futura"]
                            .map(t => `<article class="card-admin oportunidade-kpi"><span>${t}</span><strong>R$ 8.450</strong><small>Análise inteligente</small></article>`)
                            .join("")}
                    </section>
                    <section class="oportunidades-grade">
                        <article class="card-admin" style="min-height:220px"><h2>Horários com oportunidade</h2></article>
                        <article class="card-admin" style="min-height:220px"><h2>Clientes para recuperar</h2></article>
                    </section>
                </div>

                <div class="oportunidades-upgrade">
                    <article class="card-admin oportunidades-upgrade-card">
                        <span class="admin-etiqueta">BARBEARIA PRO</span>
                        <h2>Painel de Oportunidades</h2>
                        <p class="texto-secundario-admin">
                            Análises de ocupação, clientes inativos, metas e receita futura
                            fazem parte dos recursos premium do Barbearia Pro.
                        </p>
                        <button type="button" class="botao-principal-admin" id="oportunidades-ver-planos">
                            Ver Barbearia Pro
                        </button>
                    </article>
                </div>
            </div>
        `;

        container.querySelector("#oportunidades-ver-planos")
            ?.addEventListener("click", () => window.permissoesSaaS?.abrirPlanos?.());
    }

    async function paginar(criarConsulta){
        const data=[];
        for(;;){
            const lote=await criarConsulta().order("id").range(data.length,data.length+499);
            if(lote.error)return lote;
            if(!lote.data.length)return {data,error:null};
            data.push(...lote.data);
        }
    }

    async function buscarDados(barbeariaId) {
        const agora = new Date();
        const mesInicio = inicioMes(agora);
        const mesFim = fimMes(agora);
        const hojeInicio = inicioDia(agora);

        const [
            agendamentosMesResp,
            futurosResp,
            clientesResp,
            concluidosHistoricoResp,
            profissionaisResp,
            metaResp
        ] = await Promise.all([
            paginar(()=>supabaseV2
                .from("agendamentos_v2")
                .select("id,inicio,status,valor_total,profissional_id,cliente_id")
                .eq("barbearia_id", barbeariaId)
                .gte("inicio", mesInicio.toISOString())
                .lte("inicio", mesFim.toISOString())),

            supabaseV2
                .from("agendamentos_v2")
                .select("id,inicio,status,valor_total,profissional_id,cliente_id")
                .eq("barbearia_id", barbeariaId)
                .gte("inicio", hojeInicio.toISOString())
                .in("status", ["agendado", "confirmado"])
                .order("inicio", { ascending: true }),

            supabaseV2
                .from("clientes_v2")
                .select("id,nome,whatsapp")
                .eq("barbearia_id", barbeariaId),

            supabaseV2
                .from("agendamentos_v2")
                .select("id,inicio,cliente_id,status")
                .eq("barbearia_id", barbeariaId)
                .eq("status", "concluido")
                .not("cliente_id", "is", null)
                .order("inicio", { ascending: false }),

            paginar(()=>supabaseV2
                .from("profissionais")
                .select("id,nome,ativo")
                .eq("barbearia_id", barbeariaId)
                .eq("ativo", true)),

            supabaseV2
                .from("metas_faturamento")
                .select("valor_meta")
                .eq("barbearia_id", barbeariaId)
                .eq("mes_referencia", mesInicio.toISOString().slice(0, 10))
                .maybeSingle()
        ]);

        const respostas = [
            agendamentosMesResp,
            futurosResp,
            clientesResp,
            concluidosHistoricoResp,
            profissionaisResp
        ];

        const erro = respostas.find(r => r.error)?.error;
        if (erro) throw erro;

        // Meta pode não existir ainda; isso não impede o painel.
        if (metaResp.error && metaResp.error.code !== "PGRST116") {
            console.warn("Não foi possível carregar a meta:", metaResp.error);
        }

        return {
            agendamentosMes: agendamentosMesResp.data || [],
            futuros: futurosResp.data || [],
            clientes: clientesResp.data || [],
            concluidosHistorico: concluidosHistoricoResp.data || [],
            profissionais: profissionaisResp.data || [],
            meta: Number(metaResp.data?.valor_meta || 0)
        };
    }

    function analisar(dados) {
        const agora = new Date();

        const concluidosMes = dados.agendamentosMes.filter(a => a.status === "concluido");
        const faturamentoMes = concluidosMes.reduce((s, a) => s + Number(a.valor_total || 0), 0);

        const receitaFutura = dados.futuros.reduce(
            (s, a) => s + Number(a.valor_total || 0),
            0
        );

        const canceladosDoMes = dados.agendamentosMes.filter(
            a => a.status === "cancelado"
        );
        const canceladosMes = canceladosDoMes.length;

        // Estimativa conservadora: usa o valor_total salvo no próprio
        // agendamento cancelado. Se o cancelamento não tiver valor, ele
        // não é inventado nem projetado.
        const receitaCanceladaConhecida = canceladosDoMes.reduce(
            (s, a) => s + Number(a.valor_total || 0),
            0
        );

        const totalConsiderado = dados.agendamentosMes.filter(
            a => ["concluido", "cancelado", "agendado", "confirmado"].includes(a.status)
        ).length;

        const taxaCancelamento = totalConsiderado
            ? (canceladosMes / totalConsiderado) * 100
            : 0;

        const ultimoPorCliente = new Map();
        for (const ag of dados.concluidosHistorico) {
            if (!ag.cliente_id || ultimoPorCliente.has(ag.cliente_id)) continue;
            ultimoPorCliente.set(ag.cliente_id, new Date(ag.inicio));
        }

        const clientesComFuturo = new Set(
            dados.futuros.map(a => a.cliente_id).filter(Boolean)
        );

        const inativos = dados.clientes
            .map(cliente => {
                const ultima = ultimoPorCliente.get(cliente.id);
                if (!ultima) return null;
                const dias = diasEntre(agora, ultima);
                if (dias < 30 || clientesComFuturo.has(cliente.id)) return null;
                return { ...cliente, ultima, dias };
            })
            .filter(Boolean)
            .sort((a, b) => b.dias - a.dias);

        const porProfissional = new Map(
            dados.profissionais.map(p => [
                p.id,
                { id: p.id, nome: p.nome, concluidos: 0, agendamentos: 0, faturamento: 0 }
            ])
        );

        for (const ag of dados.agendamentosMes) {
            const p = porProfissional.get(ag.profissional_id);
            if (!p) continue;
            if (["concluido", "agendado", "confirmado"].includes(ag.status)) {
                p.agendamentos += 1;
            }
            if (ag.status === "concluido") {
                p.concluidos++;
                p.faturamento += Number(ag.valor_total || 0);
            }
        }

        const ranking = [...porProfissional.values()].sort((a,b)=>
            b.faturamento-a.faturamento || b.concluidos-a.concluidos ||
            String(a.nome).localeCompare(String(b.nome),"pt-BR"));

        const progressoMeta = dados.meta > 0
            ? Math.min(100, (faturamentoMes / dados.meta) * 100)
            : 0;

        const diasMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
        const projecao = agora.getDate() > 0
            ? (faturamentoMes / agora.getDate()) * diasMes
            : 0;

        return {
            faturamentoMes,
            receitaFutura,
            taxaCancelamento,
            canceladosMes,
            receitaCanceladaConhecida,
            totalConsiderado,
            inativos,
            ranking,
            progressoMeta,
            projecao,
            meta: dados.meta,
            futuros: dados.futuros
        };
    }

    function gerarAlertasInteligentes(a) {
        const alertas = [];

        if (a.taxaCancelamento >= 20) {
            const impacto = a.receitaCanceladaConhecida > 0
                ? ` Os cancelamentos somam ${moeda(a.receitaCanceladaConhecida)} em valores registrados.`
                : "";

            alertas.push({
                nivel: "alto",
                titulo: "Taxa de cancelamento alta",
                texto: `${a.canceladosMes} cancelamento(s) representam ${a.taxaCancelamento.toFixed(1)}% dos agendamentos considerados neste mês.${impacto}`,
                acao: "agenda",
                botao: "Revisar agenda"
            });
        } else if (a.taxaCancelamento >= 10) {
            alertas.push({
                nivel: "medio",
                titulo: "Cancelamentos merecem atenção",
                texto: `A taxa está em ${a.taxaCancelamento.toFixed(1)}% neste mês. Vale acompanhar confirmações e horários com maior incidência.`,
                acao: "agenda",
                botao: "Abrir Agenda"
            });
        }

        if (a.meta > 0) {
            const hoje = new Date();
            const diasMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
            const ritmoEsperado = (hoje.getDate() / diasMes) * 100;

            if (a.progressoMeta + 8 < ritmoEsperado) {
                alertas.push({
                    nivel: "alto",
                    titulo: "Meta abaixo do ritmo do mês",
                    texto: `A barbearia atingiu ${a.progressoMeta.toFixed(1)}% da meta, enquanto aproximadamente ${ritmoEsperado.toFixed(1)}% do mês já passou. A projeção atual é ${moeda(a.projecao)}.`,
                    acao: "financeiro",
                    botao: "Ver Financeiro"
                });
            } else if (a.projecao >= a.meta) {
                alertas.push({
                    nivel: "positivo",
                    titulo: "Meta no caminho certo",
                    texto: `Mantendo o ritmo atual, a projeção é ${moeda(a.projecao)} para uma meta de ${moeda(a.meta)}.`,
                    acao: "financeiro",
                    botao: "Ver meta"
                });
            }
        }

        if (a.inativos.length > 0) {
            alertas.push({
                nivel: a.inativos.length >= 10 ? "alto" : "medio",
                titulo: "Clientes prontos para recuperação",
                texto: `${a.inativos.length} cliente(s) estão há 30 dias ou mais sem retornar e não possuem agendamento futuro.`,
                acao: "clientes",
                botao: "Recuperar clientes"
            });
        }

        if (a.receitaFutura <= 0) {
            alertas.push({
                nivel: "alto",
                titulo: "Nenhuma receita futura reservada",
                texto: "Não há agendamentos futuros ativos com valor registrado. A agenda futura precisa de atenção.",
                acao: "agenda",
                botao: "Abrir Agenda"
            });
        } else if (a.meta > 0) {
            const faltaMeta = Math.max(0, a.meta - a.faturamentoMes);
            if (faltaMeta > 0 && a.receitaFutura < faltaMeta * 0.25) {
                alertas.push({
                    nivel: "medio",
                    titulo: "Agenda futura ainda cobre pouco da meta",
                    texto: `Há ${moeda(a.receitaFutura)} em receita futura reservada e ainda faltam ${moeda(faltaMeta)} para a meta mensal.`,
                    acao: "agenda",
                    botao: "Ver Agenda"
                });
            }
        }

        if (!alertas.length) {
            alertas.push({
                nivel: "positivo",
                titulo: "Nenhum alerta crítico agora",
                texto: "Os indicadores analisados não ultrapassaram os limites de atenção definidos para este painel.",
                acao: null,
                botao: null
            });
        }

        return alertas.slice(0, 5);
    }

    function renderAlertasInteligentes(a) {
        const alertas = gerarAlertasInteligentes(a);

        return `
            <section class="card-admin oportunidades-alertas">
                <div class="oportunidades-alertas-topo">
                    <div>
                        <span class="card-admin-etiqueta">ANÁLISE INTELIGENTE</span>
                        <h2>O que precisa da sua atenção</h2>
                        <p class="texto-secundario-admin">
                            Alertas gerados automaticamente a partir dos dados atuais da barbearia.
                        </p>
                    </div>
                    <span class="oportunidade-selo">${alertas.length} insight(s)</span>
                </div>

                <div class="oportunidades-alertas-lista">
                    ${alertas.map(alerta => `
                        <div class="oportunidade-alerta" data-nivel="${alerta.nivel}">
                            <div>
                                <strong>${escapar(alerta.titulo)}</strong>
                                <p>${escapar(alerta.texto)}</p>
                            </div>
                            ${alerta.acao ? `
                                <button
                                    type="button"
                                    class="botao-secundario-admin oportunidade-alerta-acao"
                                    data-ir="${escapar(alerta.acao)}"
                                >
                                    ${escapar(alerta.botao)}
                                </button>
                            ` : ""}
                        </div>
                    `).join("")}
                </div>
            </section>
        `;
    }

    function renderPro(container, a) {
        const metaTexto = a.meta > 0
            ? `${a.progressoMeta.toFixed(1)}% da meta`
            : "Meta ainda não definida";

        const clientesHtml = a.inativos.length
            ? a.inativos.slice(0, 5).map(c => `
                <div class="oportunidade-item">
                    <div>
                        <strong>${escapar(c.nome || "Cliente")}</strong>
                        <span>Última visita: ${dataBR(c.ultima)} · ${c.dias} dias sem retornar</span>
                    </div>
                    <span class="oportunidade-numero">${c.dias} dias</span>
                </div>
            `).join("")
            : `<p class="oportunidade-vazio">Nenhum cliente com 30+ dias de inatividade sem agendamento futuro.</p>`;

        const equipeHtml = a.ranking.length
            ? a.ranking.map((p,i) => `
                <div class="oportunidade-item">
                    <div>
                        <strong>${i+1}º · ${escapar(p.nome || "Profissional")}</strong>
                        <span>${p.concluidos} concluídos de ${p.agendamentos} horários · Ticket médio ${moeda(p.concluidos?p.faturamento/p.concluidos:0)}</span>
                    </div>
                    <span class="oportunidade-numero">${moeda(p.faturamento)}</span>
                </div>
            `).join("")
            : `<p class="oportunidade-vazio">Cadastre profissionais para analisar a distribuição da agenda.</p>`;

        const futurosHtml = a.futuros.length
            ? a.futuros.slice(0, 5).map(item => `
                <div class="oportunidade-item">
                    <div>
                        <strong>${new Date(item.inicio).toLocaleString("pt-BR", {
                            day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
                        })}</strong>
                        <span>${escapar(item.status || "agendado")}</span>
                    </div>
                    <span class="oportunidade-numero">${moeda(item.valor_total)}</span>
                </div>
            `).join("")
            : `<p class="oportunidade-vazio">Não há receita futura agendada neste momento.</p>`;

        container.innerHTML = `
            <section class="oportunidades-resumo">
                <article class="card-admin oportunidade-kpi">
                    <span class="card-admin-etiqueta">RECEITA FUTURA</span>
                    <strong>${moeda(a.receitaFutura)}</strong>
                    <small>Agendamentos futuros ativos</small>
                </article>

                <article class="card-admin oportunidade-kpi">
                    <span class="card-admin-etiqueta">CLIENTES A RECUPERAR</span>
                    <strong>${a.inativos.length}</strong>
                    <small>30+ dias sem retorno e sem agenda futura</small>
                </article>

                <article class="card-admin oportunidade-kpi">
                    <span class="card-admin-etiqueta">META DO MÊS</span>
                    <strong>${a.meta > 0 ? a.progressoMeta.toFixed(1) + "%" : "—"}</strong>
                    <small>${metaTexto}</small>
                </article>

                <article class="card-admin oportunidade-kpi">
                    <span class="card-admin-etiqueta">CANCELAMENTOS</span>
                    <strong>${a.taxaCancelamento.toFixed(1)}%</strong>
                    <small>Taxa sobre os agendamentos do mês</small>
                </article>
            </section>

            ${renderAlertasInteligentes(a)}

            <section class="oportunidades-grade">
                <article class="card-admin oportunidade-card">
                    <div class="oportunidade-card-topo">
                        <div>
                            <span class="card-admin-etiqueta">RECUPERAÇÃO</span>
                            <h2>Clientes para trazer de volta</h2>
                        </div>
                        <span class="oportunidade-selo">${a.inativos.length} oportunidade(s)</span>
                    </div>
                    <p class="texto-secundario-admin">
                        Clientes com histórico concluído, sem visita há pelo menos 30 dias
                        e sem novo horário marcado.
                    </p>
                    <div class="oportunidade-lista">${clientesHtml}</div>
                    <button type="button" class="botao-secundario-admin" data-ir="clientes" style="margin-top:14px">
                        Abrir Clientes
                    </button>
                </article>

                <article class="card-admin oportunidade-card">
                    <div class="oportunidade-card-topo">
                        <div>
                            <span class="card-admin-etiqueta">EQUIPE</span>
                            <h2>Ranking da equipe</h2>
                        </div>
                        <span class="oportunidade-selo">MÊS ATUAL</span>
                    </div>
                    <p class="texto-secundario-admin">
                        Profissionais ativos por valor dos atendimentos concluídos no mês. Os horários incluem também agendados e confirmados.
                    </p>
                    <div class="oportunidade-lista">${equipeHtml}</div>
                    <button type="button" class="botao-secundario-admin" data-ir="agenda" style="margin-top:14px">
                        Abrir Agenda
                    </button>
                </article>

                <article class="card-admin oportunidade-card">
                    <div class="oportunidade-card-topo">
                        <div>
                            <span class="card-admin-etiqueta">FATURAMENTO</span>
                            <h2>Meta e projeção</h2>
                        </div>
                        <span class="oportunidade-selo">${a.meta > 0 ? a.progressoMeta.toFixed(1) + "%" : "SEM META"}</span>
                    </div>
                    <div class="oportunidade-lista">
                        <div class="oportunidade-item">
                            <div><strong>Realizado no mês</strong><span>Atendimentos concluídos</span></div>
                            <span class="oportunidade-numero">${moeda(a.faturamentoMes)}</span>
                        </div>
                        <div class="oportunidade-item">
                            <div><strong>Meta</strong><span>Objetivo mensal cadastrado</span></div>
                            <span class="oportunidade-numero">${a.meta > 0 ? moeda(a.meta) : "Não definida"}</span>
                        </div>
                        <div class="oportunidade-item">
                            <div><strong>Projeção simples</strong><span>Ritmo atual até o fim do mês</span></div>
                            <span class="oportunidade-numero">${moeda(a.projecao)}</span>
                        </div>
                    </div>
                    <button type="button" class="botao-secundario-admin" data-ir="financeiro" style="margin-top:14px">
                        Abrir Financeiro
                    </button>
                </article>

                <article class="card-admin oportunidade-card">
                    <div class="oportunidade-card-topo">
                        <div>
                            <span class="card-admin-etiqueta">AGENDA FUTURA</span>
                            <h2>Receita já reservada</h2>
                        </div>
                        <span class="oportunidade-selo">${moeda(a.receitaFutura)}</span>
                    </div>
                    <p class="texto-secundario-admin">
                        Soma dos agendamentos futuros com status agendado ou confirmado.
                    </p>
                    <div class="oportunidade-lista">${futurosHtml}</div>
                    <button type="button" class="botao-secundario-admin" data-ir="agenda" style="margin-top:14px">
                        Ver Agenda
                    </button>
                </article>
            </section>
        `;

        container.querySelectorAll("[data-ir]").forEach(botao => {
            botao.addEventListener("click", () => {
                window.adminApp?.abrirPagina?.(botao.dataset.ir);
            });
        });
    }

    async function carregar() {
        const pagina = document.querySelector("#pagina-oportunidades");
        const container = document.querySelector("#oportunidades-conteudo");

        if (!pagina || !container || carregando) return;

        inserirEstilos();

        let permissoes = obterPermissoes();

        if (!permissoes && window.permissoesSaaS?.carregar) {
            permissoes = await window.permissoesSaaS.carregar(true);
        }

        if (!ehPro(permissoes)) {
            renderBloqueado(container);
            return;
        }

        const barbeariaId = obterBarbeariaId();
        if (!barbeariaId) {
            container.innerHTML = `<div class="card-admin">Não foi possível identificar a barbearia.</div>`;
            return;
        }

        carregando = true;
        container.innerHTML = `<div class="card-admin">Analisando oportunidades...</div>`;

        try {
            const dados = await buscarDados(barbeariaId);
            if(barbeariaId!==obterBarbeariaId() || !ehPro(obterPermissoes()))return renderBloqueado(container);
            const analise = analisar(dados);
            renderPro(container, analise);
        } catch (erro) {
            console.error("Erro ao carregar oportunidades:", erro);
            container.innerHTML = `
                <div class="card-admin">
                    <h2>Não foi possível carregar as oportunidades</h2>
                    <p class="texto-secundario-admin">
                        ${escapar(erro?.message || "Tente novamente em instantes.")}
                    </p>
                </div>
            `;
        } finally {
            carregando = false;
        }
    }

    document.addEventListener("admin:pagina-aberta", event => {
        if (event.detail?.pagina === PAGINA) carregar();
    });

    window.addEventListener("permissoes:atualizadas", () => {
        const pagina = document.querySelector("#pagina-oportunidades");
        if (pagina?.classList.contains("ativa")) carregar();
    });

    window.addEventListener("contexto:alterado", () => {
        const pagina = document.querySelector("#pagina-oportunidades");
        if (pagina?.classList.contains("ativa")) carregar();
    });

    document.addEventListener("admin:agendamentos-atualizados", () => {
        const pagina = document.querySelector("#pagina-oportunidades");
        if (pagina?.classList.contains("ativa")) carregar();
    });

    window.oportunidadesSaaS = { carregar };
})();

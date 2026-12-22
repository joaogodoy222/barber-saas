// Aceita reais com até duas casas decimais. Não descarta a vírgula digitada.
function eg102ValorEmReais(texto) {
    const valor = String(texto ?? '').trim();
    if (!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(valor)) return NaN;
    return Number(valor.replace(',', '.'));
}

(function () {
    "use strict";

    function obterBarbeariaId() {

        const barbeariaId =
            window.contextoSaaS?.obterBarbeariaId();

        if (!barbeariaId) {

            throw new Error(
                "Barbearia não identificada no contexto SaaS."
            );

        }

        return barbeariaId;

    }


    let agendamentosMes = [];

    const MOVIMENTACOES_POR_PAGINA = 20;
    const COMANDAS_POR_PAGINA = 10;
    let statusComandasAtual = "pendente";
    let paginaComandasAtual = 1;
    let totalComandasAtual = 0;
    let paginaMovimentacoes = 1;
    let totalMovimentacoes = 0;
    let periodoMovimentacoesAtual = null;
    let profissionalMovimentacoesAtual = null;

    function obterTimezoneFinanceiro() {
        return (
            window.contextoSaaS?.obter?.()?.barbearia?.timezone ||
            window.contextoSaaS?.obter?.()?.timezone ||
            "America/Sao_Paulo"
        );
    }

    function dataHojeBarbearia() {
        return window.fusoHorarioSaaS
            .formatarInputsDataHora(
                new Date(),
                obterTimezoneFinanceiro()
            )
            .data;
    }

    function deslocarMesDataISO(dataISO, deslocamentoMeses, dia = 1) {
        const [ano, mes] = String(dataISO).slice(0, 7).split("-").map(Number);
        const referencia = new Date(
            Date.UTC(
                ano,
                (mes || 1) - 1 + Number(deslocamentoMeses || 0),
                Number(dia ?? 1)
            )
        );

        return [
            referencia.getUTCFullYear(),
            String(referencia.getUTCMonth() + 1).padStart(2, "0"),
            String(referencia.getUTCDate()).padStart(2, "0")
        ].join("-");
    }

    function primeiroDiaMesBarbearia(deslocamentoMeses = 0) {
        return deslocarMesDataISO(
            dataHojeBarbearia(),
            deslocamentoMeses,
            1
        );
    }

    function limitesMesBarbearia(deslocamentoInicio = 0) {
        const inicioData = primeiroDiaMesBarbearia(deslocamentoInicio);
        const fimData = primeiroDiaMesBarbearia(deslocamentoInicio + 1);
        const timezone = obterTimezoneFinanceiro();

        return {
            inicio:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(inicioData, timezone)
                    .inicio
                    .toISOString(),
            fim:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(fimData, timezone)
                    .inicio
                    .toISOString()
        };
    }

    function chaveMesBarbearia(valor) {
        if (typeof valor === "string" && /^\d{4}-\d{2}(?:-\d{2})?$/.test(valor.slice(0, 10))) {
            return valor.slice(0, 7);
        }

        return window.fusoHorarioSaaS
            .formatarInputsDataHora(
                valor,
                obterTimezoneFinanceiro()
            )
            .data
            .slice(0, 7);
    }

    function rotuloChaveMes(chave) {
        const [ano, mes] = String(chave).slice(0, 7).split("-").map(Number);

        return new Date(
            Date.UTC(ano, (mes || 1) - 1, 1, 12, 0, 0, 0)
        )
            .toLocaleDateString(
                "pt-BR",
                {
                    month: "short",
                    timeZone: "UTC"
                }
            )
            .replace(".", "");
    }

    function normalizarProfissionalFiltro(valor) {
        return valor && valor !== "__todos__" ? valor : null;
    }

    function periodoDatasParaIso(inicio, fim) {
        // Antes: `new Date(`${inicio}T00:00:00`)` calculava a meia-noite
        // no fuso do navegador de quem está com o painel aberto. Se o
        // admin estiver em outro fuso, o período enviado ao banco fica
        // deslocado e o resumo do mês não bate com os outros gráficos
        // financeiros (que já usam o fuso da barbearia). Agora usamos
        // sempre o fuso cadastrado da barbearia.
        const timezone = obterTimezoneFinanceiro();

        const inicioLimites =
            window.fusoHorarioSaaS.limitesDoDiaEmUtc(inicio, timezone);

        const fimLimites =
            window.fusoHorarioSaaS.limitesDoDiaEmUtc(fim, timezone);

        return {
            inicio: inicioLimites.inicio.toISOString(),
            fim: fimLimites.fimExclusivo.toISOString()
        };
    }

    async function buscarResumoFinanceiroRpc(periodo, profissionalId = null) {
        const { data, error } = await supabaseV2.rpc(
            "obter_resumo_financeiro",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_inicio: periodo.inicio,
                p_fim: periodo.fim,
                p_profissional_id: profissionalId
            }
        );

        if (error) throw error;

        const linha = Array.isArray(data) ? data[0] : data;

        return {
            faturamento: Number(linha?.faturamento || 0),
            aReceber: Number(linha?.a_receber || 0),
            concluidos: Number(linha?.total_atendimentos_concluidos || 0),
            ticket: Number(linha?.ticket_medio || 0),
            cancelados: Number(linha?.total_cancelados || 0),
            total: Number(linha?.total_agendamentos || 0)
        };
    }

    async function buscarMovimentacoesFinanceirasRpc(
        periodo,
        profissionalId = null,
        pagina = 1
    ) {
        const offset = Math.max(0, (pagina - 1) * MOVIMENTACOES_POR_PAGINA);

        const { data, error } = await supabaseV2.rpc(
            "listar_movimentacoes_financeiras",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_inicio: periodo.inicio,
                p_fim: periodo.fim,
                p_profissional_id: profissionalId,
                p_limite: MOVIMENTACOES_POR_PAGINA,
                p_offset: offset
            }
        );

        if (error) throw error;

        const linhas = data || [];
        const total = linhas.length ? Number(linhas[0].total_registros || 0) : 0;

        return { linhas, total };
    }

    async function buscarResumoMensalRpc(periodo, profissionalId = null) {
        const { data, error } = await supabaseV2.rpc(
            "listar_resumo_financeiro_mensal",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_inicio: periodo.inicio,
                p_fim: periodo.fim,
                p_profissional_id: profissionalId,
                p_timezone: obterTimezoneFinanceiro()
            }
        );

        if (error) throw error;
        return data || [];
    }

    async function buscarRankingServicosRpc(periodo, profissionalId = null) {
        const { data, error } = await supabaseV2.rpc(
            "listar_ranking_servicos_financeiro",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_inicio: periodo.inicio,
                p_fim: periodo.fim,
                p_profissional_id: profissionalId
            }
        );

        if (error) throw error;

        return (data || []).map(item => ({
            nome: item.nome_servico || "Serviço",
            quantidade: Number(item.quantidade || 0)
        }));
    }

    async function buscarDiasSemanaRpc(periodo, profissionalId = null) {
        const { data, error } = await supabaseV2.rpc(
            "listar_desempenho_dias_semana",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_inicio: periodo.inicio,
                p_fim: periodo.fim,
                p_profissional_id: profissionalId,
                p_timezone: obterTimezoneFinanceiro()
            }
        );

        if (error) throw error;

        const dias = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(nome => ({
            nome,
            valor: 0,
            atendimentos: 0
        }));

        (data || []).forEach(item => {
            const indice = Number(item.dia_semana);
            if (indice >= 0 && indice <= 6) {
                dias[indice].valor = Number(item.faturamento || 0);
                dias[indice].atendimentos = Number(item.quantidade || 0);
            }
        });

        return dias;
    }

    function obterPeriodoSeisMeses() {
        const inicioData = primeiroDiaMesBarbearia(-5);
        const fimData = primeiroDiaMesBarbearia(1);
        const timezone = obterTimezoneFinanceiro();

        return {
            inicio:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(inicioData, timezone)
                    .inicio
                    .toISOString(),
            fim:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(fimData, timezone)
                    .inicio
                    .toISOString()
        };
    }

    async function destaquesPeriodo(periodo, profissionalId=null) {
        const itens=await listarPeriodo(obterBarbeariaId(),periodo,profissionalId);
        const horas=new Map(), equipe=new Map();
        const comparar=window.permissoesSaaS?.obterEstado?.()?.recursos?.premium===true;
        const fuso=new Intl.DateTimeFormat("pt-BR",{timeZone:obterTimezoneFinanceiro(),hour:"2-digit",hourCycle:"h23"});
        function somar(mapa,chave,nome,centavos) {
            const linha=mapa.get(chave)||{nome,total:0};
            linha.total+=centavos;
            mapa.set(chave,linha);
        }
        for(const item of itens) {
            if(item.status!=="concluido") continue;
            const valor=Math.round(Number(item.valor_total||0)*100);
            const hora=fuso.formatToParts(new Date(item.inicio)).find(p=>p.type==="hour").value;
            somar(horas,hora,hora+":00 a "+hora+":59",valor);
            if((comparar||profissionalId)&&item.profissional_id)
                somar(equipe,item.profissional_id,item.profissional_nome||"Profissional",valor);
        }
        const maior=mapa=>[...mapa.values()].filter(x=>x.total>0)
            .sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,"pt-BR"))[0];
        return {hora:maior(horas),pessoa:maior(equipe),comparar,filtrado:!!profissionalId};
    }

    async function construirAnaliseFinanceiraAtual() {
        const periodoMes = obterPeriodoMesAtual();
        const periodoSeisMeses = obterPeriodoSeisMeses();

        const [resumoAtual, mensal, rankingServicos, dias, destaques] = await Promise.all([
            buscarResumoFinanceiroRpc(periodoMes),
            buscarResumoMensalRpc(periodoSeisMeses),
            buscarRankingServicosRpc(periodoMes),
            buscarDiasSemanaRpc(periodoMes),
            destaquesPeriodo(periodoMes)
        ]);

        const meses = [];
        const mapa = new Map(
            mensal.map(item => [
                String(item.mes).slice(0, 7),
                item
            ])
        );

        for (let i = 5; i >= 0; i--) {
            const chave =
                primeiroDiaMesBarbearia(-i)
                    .slice(0, 7);
            const item = mapa.get(chave);

            meses.push({
                chave,
                rotulo: rotuloChaveMes(chave),
                faturamento: Number(item?.faturamento || 0),
                concluidos: Number(item?.concluidos || 0),
                ticket: Number(item?.ticket_medio || 0)
            });
        }

        const atual = meses[meses.length - 1] || { faturamento: 0, concluidos: 0, ticket: 0 };
        const anterior = meses[meses.length - 2] || { faturamento: 0, concluidos: 0, ticket: 0 };
        const melhorDia = [...dias].sort((a, b) => b.valor - a.valor)[0] || null;
        const taxaCancelamento = resumoAtual.total
            ? (resumoAtual.cancelados / resumoAtual.total) * 100
            : 0;

        return {
            meses,
            atual,
            anterior,
            destaques,
            aReceber: resumoAtual.aReceber,
            rankingServicos,
            dias,
            melhorDia,
            taxaCancelamento
        };
    }

    async function buscarComandasFinanceiroRpc(status = "pendente", pagina = 1) {
        const offset = Math.max(0, (pagina - 1) * COMANDAS_POR_PAGINA);

        const { data, error } = await supabaseV2.rpc(
            "listar_comandas_financeiro",
            {
                p_barbearia_id: obterBarbeariaId(),
                p_status: status,
                p_limite: COMANDAS_POR_PAGINA,
                p_offset: offset
            }
        );

        if (error) throw error;

        const linhas = data || [];
        const total = linhas.length
            ? Number(linhas[0].total_registros || 0)
            : 0;

        return { linhas, total };
    }

    function garantirEstilosFinanceiroEasyGend() {
        if (document.querySelector("#easygend-financeiro-redesign")) return;

        const style = document.createElement("style");
        style.id = "easygend-financeiro-redesign";
        style.textContent = `
            #pagina-financeiro {
                --eg-brand: #5b7cff;
                --eg-brand-2: #8b5cf6;
                --eg-brand-soft: #c7d2fe;
                --eg-green: #35c978;
                --eg-red: #ef5a67;
                --eg-blue: #58a6ff;
                --eg-panel: #15171b;
                --eg-panel-2: #1b1e23;
                --eg-line: rgba(255,255,255,.085);
                --eg-muted: #9499a4;
            }

            #pagina-financeiro > .admin-topo {
                margin-bottom: 22px !important;
            }

            #pagina-financeiro {
                --eg-panel: #0d1424;
                --eg-panel-2: #101a2d;
                --eg-line: rgba(112,140,255,.16);
                --eg-muted: #8995ad;
            }

            #pagina-financeiro .financeiro-grafico-card,
            #pagina-financeiro .financeiro-historico {
                background:
                    radial-gradient(circle at 100% 0%, rgba(91,124,255,.08), transparent 34%),
                    linear-gradient(145deg, #101827, #0b111d) !important;
                border-color: rgba(112,140,255,.17) !important;
            }

            #pagina-financeiro > .admin-topo .admin-etiqueta {
                color: var(--eg-brand) !important;
                letter-spacing: .16em !important;
            }

            #pagina-financeiro > .admin-topo h1 {
                letter-spacing: -1.6px !important;
            }

            #pagina-financeiro .financeiro-grafico-card,
            #pagina-financeiro .financeiro-historico {
                position: relative;
                overflow: hidden;
                border: 1px solid var(--eg-line) !important;
                background: linear-gradient(145deg, #181a1f, #131519) !important;
                box-shadow: 0 18px 55px rgba(0,0,0,.22) !important;
            }

            #pagina-financeiro .financeiro-grafico-card::before,
            #pagina-financeiro .financeiro-historico::before {
                content: "";
                position: absolute;
                left: 0;
                top: 0;
                right: 0;
                height: 2px;
                background: linear-gradient(90deg, var(--eg-brand), rgba(91,124,255,.10), transparent 72%);
                pointer-events: none;
            }

            #pagina-financeiro .card-admin-etiqueta {
                color: var(--eg-brand) !important;
                font-weight: 850 !important;
                letter-spacing: .13em !important;
            }

            #financeiro-comandas-area {
                padding-top: 2px;
            }

            #financeiro-comandas-area .eg-comandas-topo {
                display: flex;
                align-items: flex-end;
                justify-content: space-between;
                gap: 18px;
                flex-wrap: wrap;
                margin-bottom: 18px;
                padding-bottom: 16px;
                border-bottom: 1px solid var(--eg-line);
            }

            #financeiro-comandas-area .eg-comandas-titulo {
                display: flex;
                align-items: center;
                gap: 12px;
            }

            #financeiro-comandas-area .eg-comandas-icone {
                width: 38px;
                height: 38px;
                display: grid;
                place-items: center;
                border: 1px solid rgba(91,124,255,.30);
                border-radius: 11px;
                background: rgba(91,124,255,.10);
                color: var(--eg-brand-soft);
                font-size: 17px;
                box-shadow: inset 0 0 18px rgba(139,92,246,.05);
            }

            #financeiro-comandas-area .eg-comandas-titulo strong {
                display: block;
                color: #f6f7f8;
                font-size: 17px;
                line-height: 1.1;
            }

            #financeiro-comandas-area .eg-comandas-titulo small {
                display: block;
                margin-top: 5px;
                color: var(--eg-muted);
                font-size: 12px;
            }

            #financeiro-comandas-area .eg-comandas-filtros {
                display: inline-flex;
                gap: 5px;
                padding: 4px;
                border: 1px solid var(--eg-line);
                border-radius: 12px;
                background: rgba(255,255,255,.025);
            }

            #financeiro-comandas-area [data-comandas-status] {
                min-height: 36px;
                padding: 0 14px;
                border: 1px solid transparent !important;
                border-radius: 9px !important;
                background: transparent !important;
                color: #9297a1 !important;
                font-size: 12px;
                font-weight: 750 !important;
                box-shadow: none !important;
                opacity: 1 !important;
                transition: .18s ease;
            }

            #financeiro-comandas-area [data-comandas-status]:not(:disabled):hover {
                background: rgba(255,255,255,.05) !important;
                color: #fff !important;
            }

            #financeiro-comandas-area [data-comandas-status="pendente"]:disabled {
                border-color: rgba(239,90,103,.22) !important;
                background: rgba(239,90,103,.10) !important;
                color: #ff7b86 !important;
            }

            #financeiro-comandas-area [data-comandas-status="fechada"]:disabled {
                border-color: rgba(53,201,120,.22) !important;
                background: rgba(53,201,120,.10) !important;
                color: #5cdd94 !important;
            }

            #financeiro-comandas-lista {
                display: grid;
                gap: 9px;
            }

            #financeiro-comandas-lista .financeiro-movimentacao {
                position: relative;
                min-height: 76px !important;
                border: 1px solid var(--eg-line) !important;
                border-radius: 13px !important;
                background: linear-gradient(135deg, #1a1d22, #17191e) !important;
                box-shadow: 0 7px 22px rgba(0,0,0,.10);
                transition: transform .18s ease, border-color .18s ease, background .18s ease;
            }

            #financeiro-comandas-lista .financeiro-movimentacao::before {
                content: "";
                position: absolute;
                left: 0;
                top: 12px;
                bottom: 12px;
                width: 3px;
                border-radius: 0 4px 4px 0;
                background: var(--eg-red);
                opacity: .9;
            }

            #financeiro-comandas-area[data-status="fechada"] #financeiro-comandas-lista .financeiro-movimentacao::before {
                background: var(--eg-green);
            }

            #financeiro-comandas-lista .financeiro-movimentacao:hover {
                transform: translateY(-1px);
                border-color: rgba(91,124,255,.30) !important;
                background: #1d2025 !important;
            }

            #financeiro-comandas-lista .financeiro-movimentacao-data strong,
            #financeiro-comandas-lista .financeiro-movimentacao-cliente strong,
            #financeiro-comandas-lista .financeiro-movimentacao-valor strong {
                color: #f4f5f6 !important;
            }

            #financeiro-comandas-lista .financeiro-movimentacao-cliente span,
            #financeiro-comandas-lista .financeiro-movimentacao-data span,
            #financeiro-comandas-lista .financeiro-movimentacao-valor span {
                color: var(--eg-muted) !important;
                opacity: 1 !important;
            }

            #financeiro-comandas-lista .financeiro-movimentacao-status {
                width: max-content;
                padding: 5px 9px;
                border-radius: 999px;
                border: 1px solid rgba(239,90,103,.20);
                background: rgba(239,90,103,.09);
                color: #ff7b86;
                font-size: 10px;
                font-weight: 850;
                letter-spacing: .04em;
                text-transform: uppercase;
            }

            #financeiro-comandas-area[data-status="fechada"] .financeiro-movimentacao-status {
                border-color: rgba(53,201,120,.20);
                background: rgba(53,201,120,.09);
                color: #5cdd94;
            }

            #financeiro-comandas-lista .financeiro-movimentacao-valor > strong {
                color: var(--eg-brand-soft) !important;
                font-size: 15px;
            }

            #financeiro-comandas-paginacao {
                color: var(--eg-muted);
                font-size: 11px;
            }

            #financeiro-comandas-paginacao button {
                min-height: 34px;
                border-color: var(--eg-line) !important;
                background: rgba(255,255,255,.025) !important;
                color: #d7d9dd !important;
            }

            #financeiro-comandas-paginacao button:not(:disabled):hover {
                border-color: rgba(91,124,255,.30) !important;
                color: var(--eg-brand-soft) !important;
            }

            #financeiro-comandas-paginacao button:disabled {
                opacity: .34;
            }

            #financeiro-comanda-modal {
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
            }

            #financeiro-comanda-modal .eg-comanda-card {
                width: min(590px, 100%);
                max-height: 90vh;
                overflow: auto;
                border: 1px solid rgba(91,124,255,.18);
                border-radius: 20px;
                padding: 24px;
                background: linear-gradient(145deg, #1a1c21, #121418);
                box-shadow: 0 30px 90px rgba(0,0,0,.55);
            }

            #financeiro-comanda-modal .eg-comanda-topo {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 16px;
                padding-bottom: 15px;
                border-bottom: 1px solid var(--eg-line);
            }

            #financeiro-comanda-modal .eg-comanda-topo strong {
                color: var(--eg-brand-soft);
                font-size: 17px;
            }

            #financeiro-comanda-modal .eg-comanda-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0,1fr));
                gap: 10px;
                margin-top: 16px;
            }

            #financeiro-comanda-modal .eg-comanda-metrica {
                padding: 14px;
                border: 1px solid var(--eg-line);
                border-radius: 12px;
                background: rgba(255,255,255,.025);
            }

            #financeiro-comanda-modal .eg-comanda-metrica span {
                display: block;
                color: var(--eg-muted);
                font-size: 9px;
                font-weight: 800;
                letter-spacing: .08em;
            }

            #financeiro-comanda-modal .eg-comanda-metrica strong {
                display: block;
                margin-top: 6px;
                font-size: 16px;
            }

            #financeiro-comanda-modal .eg-total strong { color: var(--eg-blue); }
            #financeiro-comanda-modal .eg-pago strong { color: var(--eg-green); }
            #financeiro-comanda-modal .eg-pendente strong { color: var(--eg-red); }

            #financeiro-comanda-modal #financeiro-receber-comanda,
            #financeiro-comanda-modal #financeiro-confirmar-recebimento {
                min-height: 44px;
                border: 1px solid rgba(91,124,255,.34) !important;
                border-radius: 10px !important;
                background: linear-gradient(135deg, #4f7cff, #7c5cff 52%, #9b5cff) !important;
                color: #ffffff !important;
                font-weight: 900 !important;
                box-shadow: 0 10px 28px rgba(91,124,255,.18);
            }

            #financeiro-comanda-modal select,
            #financeiro-comanda-modal input {
                min-height: 45px;
                border: 1px solid var(--eg-line) !important;
                border-radius: 10px !important;
                background: #1c1f24 !important;
                color: #f4f5f6 !important;
                outline: none;
            }

            #financeiro-comanda-modal select:focus,
            #financeiro-comanda-modal input:focus {
                border-color: rgba(91,124,255,.58) !important;
                box-shadow: 0 0 0 3px rgba(91,124,255,.10);
            }

            @media (max-width: 720px) {
                #financeiro-comandas-area .eg-comandas-topo {
                    align-items: stretch;
                    flex-direction: column;
                }
                #financeiro-comandas-area .eg-comandas-filtros {
                    width: 100%;
                }
                #financeiro-comandas-area [data-comandas-status] {
                    flex: 1;
                }
                #financeiro-comanda-modal .eg-comanda-grid {
                    grid-template-columns: 1fr;
                }
            }
        `;

        document.head.appendChild(style);
    }

    function garantirEstruturaComandasFinanceiro() {
        garantirEstilosFinanceiroEasyGend();

        const container = document.querySelector("#financeiro-movimentacoes");
        if (!container) return null;

        let area = document.querySelector("#financeiro-comandas-area");

        if (!area) {
            container.innerHTML = `
                <section id="financeiro-comandas-area" data-status="${statusComandasAtual}">
                    <div class="eg-comandas-topo">
                        <div class="eg-comandas-titulo">
                            <span class="eg-comandas-icone">▤</span>
                            <div>
                                <strong>Comandas</strong>
                                <small>Acompanhe recebimentos pendentes e comandas já fechadas.</small>
                            </div>
                        </div>

                        <div class="eg-comandas-filtros">
                            <button
                                type="button"
                                class="botao-secundario"
                                data-comandas-status="pendente"
                            >
                                Pendentes
                            </button>

                            <button
                                type="button"
                                class="botao-secundario"
                                data-comandas-status="fechada"
                            >
                                Fechadas
                            </button>
                        </div>
                    </div>

                    <div id="financeiro-comandas-lista"></div>
                    <div id="financeiro-comandas-paginacao"></div>
                </section>
            `;

            area = document.querySelector("#financeiro-comandas-area");

            area?.querySelectorAll("[data-comandas-status]").forEach(botao => {
                botao.addEventListener("click", async () => {
                    const novoStatus = botao.dataset.comandasStatus;
                    if (!novoStatus || novoStatus === statusComandasAtual) return;

                    statusComandasAtual = novoStatus;
                    paginaComandasAtual = 1;

                    try {
                        await carregarComandasFinanceiro(statusComandasAtual, 1);
                    } catch (erro) {
                        console.error("Erro ao trocar tipo de comanda:", erro);
                        alert("Não foi possível carregar as comandas.");
                    }
                });
            });
        }

        return area;
    }

    function atualizarBotoesStatusComandas() {
        const area = document.querySelector("#financeiro-comandas-area");
        if (area) area.dataset.status = statusComandasAtual;

        document.querySelectorAll("[data-comandas-status]").forEach(botao => {
            const ativo = botao.dataset.comandasStatus === statusComandasAtual;
            botao.disabled = ativo;
            botao.style.opacity = ativo ? "1" : ".72";
            botao.style.fontWeight = ativo ? "700" : "500";
        });
    }

    function formatarDataHoraComanda(valor) {
        if (!valor) return { data: "—", hora: "" };

        try {
            const partes = window.fusoHorarioSaaS?.formatarInputsDataHora?.(
                valor,
                obterTimezoneFinanceiro()
            );

            if (partes?.data) {
                const [ano, mes, dia] = partes.data.split("-");
                return {
                    data: `${dia}/${mes}/${ano}`,
                    hora: partes.hora || ""
                };
            }
        } catch (_) {}

        const data = new Date(valor);
        if (Number.isNaN(data.getTime())) return { data: "—", hora: "" };

        return {
            data: data.toLocaleDateString("pt-BR"),
            hora: data.toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit"
            })
        };
    }

    function renderizarComandasFinanceiro(comandas) {
        const lista = document.querySelector("#financeiro-comandas-lista");
        if (!lista) return;

        if (!comandas.length) {
            lista.innerHTML = `
                <div class="financeiro-vazio">
                    Nenhuma comanda ${statusComandasAtual === "pendente" ? "pendente" : "fechada"} encontrada.
                </div>
            `;
            return;
        }

        lista.innerHTML = comandas.map(comanda => {
            const momento = formatarDataHoraComanda(
                comanda.status === "fechada" && comanda.fechada_em
                    ? comanda.fechada_em
                    : comanda.created_at
            );

            const pendente = Number(comanda.valor_pendente || 0);
            const pago = Number(comanda.valor_pago || 0);
            const total = Number(comanda.valor_total || 0);

            return `
                <div
                    class="financeiro-movimentacao"
                    data-comanda-id="${escaparHtml(comanda.id)}"
                    style="cursor:pointer"
                >
                    <div class="financeiro-movimentacao-data">
                        <strong>${escaparHtml(momento.data)}</strong>
                        <span>${escaparHtml(momento.hora)}</span>
                    </div>

                    <div class="financeiro-movimentacao-cliente">
                        <strong>${escaparHtml(comanda.cliente_nome || "Cliente")}</strong>
                        <span>${escaparHtml(comanda.profissional_nome || "—")}</span>
                    </div>

                    <div class="financeiro-movimentacao-status">
                        ${comanda.status === "pendente" ? "Pendente" : "Fechada"}
                    </div>

                    <div class="financeiro-movimentacao-valor" style="text-align:right">
                        <strong>${formatarDinheiro(total)}</strong>
                        <span style="display:block;font-size:12px;opacity:.72;margin-top:3px">
                            Pago (inclui créditos): ${formatarDinheiro(pago)}
                            ${comanda.status === "pendente"
                                ? ` · Falta: ${formatarDinheiro(pendente)}`
                                : ""}
                        </span>
                    </div>
                </div>
            `;
        }).join("");

        lista.querySelectorAll("[data-comanda-id]").forEach(linha => {
            linha.addEventListener("click", () => {
                const comanda = comandas.find(item => item.id === linha.dataset.comandaId);
                if (comanda) abrirDetalhesComandaFinanceiro(comanda);
            });
        });
    }

    function renderizarPaginacaoComandas() {
        const paginacao = document.querySelector("#financeiro-comandas-paginacao");
        if (!paginacao) return;

        const totalPaginas = Math.max(
            1,
            Math.ceil(totalComandasAtual / COMANDAS_POR_PAGINA)
        );

        if (paginaComandasAtual > totalPaginas) {
            paginaComandasAtual = totalPaginas;
        }

        const inicio = totalComandasAtual
            ? (paginaComandasAtual - 1) * COMANDAS_POR_PAGINA + 1
            : 0;

        const fim = Math.min(
            paginaComandasAtual * COMANDAS_POR_PAGINA,
            totalComandasAtual
        );

        paginacao.style.cssText = `
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:12px;
            flex-wrap:wrap;
            margin-top:16px;
        `;

        paginacao.innerHTML = `
            <span>${inicio}–${fim} de ${totalComandasAtual} comanda(s)</span>
            <div style="display:flex;align-items:center;gap:8px">
                <button
                    type="button"
                    class="botao-secundario"
                    data-comanda-pagina="anterior"
                    ${paginaComandasAtual <= 1 ? "disabled" : ""}
                >
                    Anterior
                </button>

                <span>Página ${paginaComandasAtual} de ${totalPaginas}</span>

                <button
                    type="button"
                    class="botao-secundario"
                    data-comanda-pagina="proxima"
                    ${paginaComandasAtual >= totalPaginas ? "disabled" : ""}
                >
                    Próxima
                </button>
            </div>
        `;

        paginacao.querySelector('[data-comanda-pagina="anterior"]')
            ?.addEventListener("click", async () => {
                if (paginaComandasAtual <= 1) return;
                await carregarComandasFinanceiro(
                    statusComandasAtual,
                    paginaComandasAtual - 1
                );
            });

        paginacao.querySelector('[data-comanda-pagina="proxima"]')
            ?.addEventListener("click", async () => {
                if (paginaComandasAtual >= totalPaginas) return;
                await carregarComandasFinanceiro(
                    statusComandasAtual,
                    paginaComandasAtual + 1
                );
            });
    }

    async function carregarComandasFinanceiro(
        status = statusComandasAtual,
        pagina = paginaComandasAtual
    ) {
        statusComandasAtual = status;
        paginaComandasAtual = Math.max(1, Number(pagina || 1));

        garantirEstruturaComandasFinanceiro();
        atualizarBotoesStatusComandas();

        const lista = document.querySelector("#financeiro-comandas-lista");
        if (lista) {
            lista.innerHTML = `
                <div class="financeiro-vazio">
                    Carregando comandas...
                </div>
            `;
        }

        const resultado = await buscarComandasFinanceiroRpc(
            statusComandasAtual,
            paginaComandasAtual
        );

        totalComandasAtual = resultado.total;

        renderizarComandasFinanceiro(resultado.linhas);
        renderizarPaginacaoComandas();
        atualizarBotoesStatusComandas();
    }

    function criarModalComandaFinanceiro() {
        let modal = document.querySelector("#financeiro-comanda-modal");
        if (modal) return modal;

        modal = document.createElement("div");
        modal.id = "financeiro-comanda-modal";
        modal.style.cssText = `
            position:fixed;
            inset:0;
            z-index:99999;
            background:rgba(0,0,0,.68);
            display:none;
            align-items:center;
            justify-content:center;
            padding:20px;
        `;

        modal.innerHTML = `
            <div class="eg-comanda-card">
                <div class="eg-comanda-topo">
                    <strong style="font-size:18px">Comanda</strong>
                    <button
                        type="button"
                        data-fechar-comanda-modal
                        class="botao-secundario"
                    >
                        Fechar
                    </button>
                </div>

                <div id="financeiro-comanda-modal-conteudo" style="margin-top:18px"></div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.addEventListener("click", evento => {
            if (evento.target === modal) modal.style.display = "none";
        });

        modal.querySelector("[data-fechar-comanda-modal]")
            ?.addEventListener("click", () => {
                modal.style.display = "none";
            });

        return modal;
    }

    function abrirDetalhesComandaFinanceiro(comanda) {
        const modal = criarModalComandaFinanceiro();
        const conteudo = modal.querySelector("#financeiro-comanda-modal-conteudo");

        const total = Number(comanda.valor_total || 0);
        const pago = Number(comanda.valor_pago || 0);
        const pendente = Number(comanda.valor_pendente || 0);

        conteudo.innerHTML = `
            <div style="display:grid;gap:12px">
                <div>
                    <span style="opacity:.68;font-size:12px">CLIENTE</span>
                    <strong style="display:block;margin-top:4px">
                        ${escaparHtml(comanda.cliente_nome || "Cliente")}
                    </strong>
                </div>

                <div>
                    <span style="opacity:.68;font-size:12px">PROFISSIONAL</span>
                    <strong style="display:block;margin-top:4px">
                        ${escaparHtml(comanda.profissional_nome || "—")}
                    </strong>
                </div>

                <div class="eg-comanda-grid">
                    <div class="eg-comanda-metrica eg-total">
                        <span style="opacity:.68;font-size:12px">TOTAL</span>
                        <strong style="display:block;margin-top:4px">
                            ${formatarDinheiro(total)}
                        </strong>
                    </div>

                    <div class="eg-comanda-metrica eg-pago">
                        <span style="opacity:.68;font-size:12px">PAGO COM CRÉDITOS INCLUÍDOS</span>
                        <strong style="display:block;margin-top:4px">
                            ${formatarDinheiro(pago)}
                        </strong>
                    </div>

                    <div class="eg-comanda-metrica eg-pendente">
                        <span style="opacity:.68;font-size:12px">PENDENTE</span>
                        <strong style="display:block;margin-top:4px">
                            ${formatarDinheiro(pendente)}
                        </strong>
                    </div>
                </div>

                ${comanda.status === "pendente"
                    ? `
                        <section data-credito-comanda aria-live="polite" style="display:grid;gap:8px;overflow-wrap:anywhere"></section>
                        <button
                            type="button"
                            class="botao-primario"
                            id="financeiro-receber-comanda"
                            style="margin-top:10px"
                        >
                            Receber pagamento
                        </button>
                    `
                    : `
                        <div style="margin-top:10px;opacity:.75">
                            Comanda fechada.
                        </div>
                    `}
            </div>
        `;

        modal.style.display = "flex";

        const credito = conteudo.querySelector("[data-credito-comanda]");
        if (credito) prepararCredito(credito,comanda,modal);

        conteudo.querySelector("#financeiro-receber-comanda")
            ?.addEventListener("click", () => {
                abrirRecebimentoComandaFinanceiro(comanda);
            });
    }

    async function prepararCredito(area,comanda,modal) {
        const loja = obterBarbeariaId();
        const parametros = {p_loja:loja,p_cliente:comanda.cliente_id,p_comanda:comanda.id};
        const vigente = () => area.isConnected && loja===window.contextoSaaS?.obterBarbeariaId?.();
        const receber = modal.querySelector("#financeiro-receber-comanda");
        area.textContent = "Consultando crédito…";
        let dados;
        try {
            const {data,error} = await supabaseV2.rpc("eg108_credito",parametros);
            if (!vigente()) return;
            if (error || !data) throw Error();
            dados = data;
        } catch {
            if (vigente()) area.textContent = "Crédito indisponível. Atualize as comandas para conferir.";
            return;
        }
        const saldo = Number(dados.saldo), pendente = Number(dados.pendente);
        if (pendente !== Number(comanda.valor_pendente)) {
            receber.disabled = true;
            area.textContent = "O saldo em aberto mudou. Atualize a lista de comandas.";
            return;
        }
        if (dados.saldo == null || !(saldo > 0 && pendente > 0)) {
            area.textContent = dados.saldo == null ? "Confira os ajustes antes de usar crédito." : "Sem crédito disponível.";
            return;
        }
        const limite = Math.min(saldo,pendente);
        area.innerHTML = `<strong>Crédito disponível · ${formatarDinheiro(saldo)}</strong>
            <label>Quanto deseja usar? (R$)
                <input style="display:block;width:100%;box-sizing:border-box" inputmode="decimal" type="text" maxlength="13" autocomplete="off">
            </label>
            <button type="button" class="botao-secundario" data-usar-credito>Usar crédito</button>
            <small>Confira a identidade do cliente. O abatimento não gera outra entrada no caixa.</small>`;
        const campo = area.querySelector("input"), aplicar = area.querySelector("button");
        campo.value = limite.toFixed(2).replace(".",",");
        aplicar.onclick = async () => {
            if (!vigente() || aplicar.disabled) return;
            const valor = eg102ValorEmReais(campo.value);
            if (!Number.isFinite(valor) || valor<=0 || valor>limite) {
                alert("Informe um valor entre R$ 0,01 e "+formatarDinheiro(limite)+".");
                return;
            }
            if (!confirm("Usar "+formatarDinheiro(valor)+" do crédito de "+comanda.cliente_nome+"? Restará pagar "+formatarDinheiro(pendente-valor)+".")) return;
            aplicar.disabled = receber.disabled = campo.disabled = true;
            let resposta;
            try {
                const {data,error} = await supabaseV2.rpc("eg108_credito",{
                    ...parametros,p_valor:valor,p_pedido:crypto.randomUUID(),p_saldo:saldo,p_pendente:pendente
                });
                if (error || !data?.aplicado) throw Error();
                resposta = data;
            } catch {
                if (vigente()) area.textContent = "Não foi possível confirmar o resultado. Atualize as comandas e confira o saldo antes de tentar novamente.";
                try { if (vigente()) await carregarComandasFinanceiro(); } catch {}
                return;
            }
            if (!vigente()) return;
            modal.style.display = "none";
            alert("Crédito utilizado. "+(resposta.pendente>0 ? "Faltam "+formatarDinheiro(resposta.pendente)+"." : "Comanda fechada.")+" Saldo disponível de "+formatarDinheiro(resposta.saldo)+".");
            try { await carregarComandasFinanceiro(); }
            catch { alert("Crédito já utilizado. Atualize a página para conferir a lista."); }
        };
    }

    function abrirRecebimentoComandaFinanceiro(comanda) {
        const modal = criarModalComandaFinanceiro();
        const conteudo = modal.querySelector("#financeiro-comanda-modal-conteudo");
        const pendente = Number(comanda.valor_pendente || 0);

        conteudo.innerHTML = `
            <form id="financeiro-form-receber-comanda">
                <div style="margin-bottom:16px">
                    <span style="opacity:.68;font-size:12px">SALDO PENDENTE</span>
                    <strong style="display:block;font-size:22px;margin-top:4px">
                        ${formatarDinheiro(pendente)}
                    </strong>
                </div>

                <label style="display:block;margin-bottom:12px">
                    <span style="display:block;margin-bottom:6px">Forma de pagamento</span>
                    <select
                        id="financeiro-comanda-forma"
                        required
                        style="width:100%;padding:12px;border-radius:10px"
                    >
                        <option value="pix">Pix</option>
                        <option value="dinheiro">Dinheiro</option>
                        <option value="debito">Cartão de débito</option>
                        <option value="credito">Cartão de crédito</option>
                        <option value="outro">Outro</option>
                    </select>
                </label>

                <label style="display:block;margin-bottom:16px">
                    <span style="display:block;margin-bottom:6px">Valor recebido</span>
                    <input
                        id="financeiro-comanda-valor"
                        type="text" inputmode="decimal" autocomplete="off"
                        value="${pendente.toFixed(2)}"
                        required
                        style="width:100%;padding:12px;border-radius:10px"
                    >
                </label>

                <div
                    id="financeiro-comanda-recebimento-resumo"
                    style="font-size:13px;opacity:.78;margin-bottom:16px"
                ></div>

                <div style="display:flex;gap:10px;justify-content:flex-end">
                    <button
                        type="button"
                        class="botao-secundario"
                        id="financeiro-voltar-comanda"
                    >
                        Voltar
                    </button>

                    <button
                        type="submit"
                        class="botao-primario"
                        id="financeiro-confirmar-recebimento"
                    >
                        Confirmar recebimento
                    </button>
                </div>
            </form>
        `;

        const input = conteudo.querySelector("#financeiro-comanda-valor");
        const resumo = conteudo.querySelector("#financeiro-comanda-recebimento-resumo");

        const atualizarResumo = () => {
            const valor = eg102ValorEmReais(input?.value);
            if (!Number.isFinite(valor) || valor <= 0) {
                resumo.textContent = "Digite um valor positivo, como 12,50, sem separador de milhar.";
                return;
            }

            if (valor < pendente) {
                resumo.textContent =
                    `Após este recebimento ainda faltarão ${formatarDinheiro(pendente - valor)}.`;
            } else if (valor === pendente) {
                resumo.textContent = "Este pagamento quitará e fechará a comanda.";
            } else {
                resumo.textContent =
                    `A comanda será fechada e ${formatarDinheiro(valor - pendente)} ficará como crédito do cliente.`;
            }
        };

        input?.addEventListener("input", atualizarResumo);
        atualizarResumo();

        conteudo.querySelector("#financeiro-voltar-comanda")
            ?.addEventListener("click", () => abrirDetalhesComandaFinanceiro(comanda));

        conteudo.querySelector("#financeiro-form-receber-comanda")
            ?.addEventListener("submit", async evento => {
                evento.preventDefault();

                const forma = conteudo.querySelector("#financeiro-comanda-forma")?.value;
                const valor = eg102ValorEmReais(input?.value);
                const botao = conteudo.querySelector("#financeiro-confirmar-recebimento");

                if (!forma || !Number.isFinite(valor) || valor <= 0) {
                    alert("Informe uma forma de pagamento e um valor válido.");
                    return;
                }

                try {
                    if (botao) {
                        botao.disabled = true;
                        botao.textContent = "Registrando...";
                    }

                    const { data, error } = await supabaseV2.rpc(
                        "registrar_pagamento_comanda",
                        {
                            p_barbearia_id: obterBarbeariaId(),
                            p_comanda_id: comanda.id,
                            p_pagamentos: [
                                {
                                    forma_pagamento: forma,
                                    pendente_esperado: pendente,
                                    valor: Number(valor.toFixed(2))
                                }
                            ]
                        }
                    );

                    if (error) throw error;

                    modal.style.display = "none";

                    const status = data?.status_comanda;
                    const credito = Number(data?.credito_cliente_gerado || 0);
                    const falta = Number(data?.valor_pendente || 0);

                    if (status === "fechada" && credito > 0) {
                        alert(
                            `Pagamento registrado. Comanda fechada e ${formatarDinheiro(credito)} de crédito gerado.`
                        );
                    } else if (status === "fechada") {
                        alert("Pagamento registrado. Comanda fechada com sucesso.");
                    } else {
                        alert(
                            `Pagamento registrado. Ainda faltam ${formatarDinheiro(falta)}.`
                        );
                    }

                    await carregarComandasFinanceiro(statusComandasAtual, paginaComandasAtual);
                } catch (erro) {
                    console.error("Erro ao registrar pagamento da comanda:", erro);
                    alert(erro?.message || "Não foi possível registrar o pagamento.");
                } finally {
                    if (botao) {
                        botao.disabled = false;
                        botao.textContent = "Confirmar recebimento";
                    }
                }
            });
    }


    function obterPeriodoMesAtual() {
        return limitesMesBarbearia(0);
    }


    function obterPeriodoHistorico() {
        const inicioData = primeiroDiaMesBarbearia(-23);
        const fimData = primeiroDiaMesBarbearia(1);
        const timezone = obterTimezoneFinanceiro();

        return {
            inicio:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(inicioData, timezone)
                    .inicio
                    .toISOString(),
            fim:
                window.fusoHorarioSaaS
                    .limitesDoDiaEmUtc(fimData, timezone)
                    .inicio
                    .toISOString()
        };
    }


    function chaveMes(data) {
        return chaveMesBarbearia(data);
    }


    function rotuloMes(data) {
        return rotuloChaveMes(
            chaveMesBarbearia(data)
        );
    }


    function porcentagemVariacao(
        atual,
        anterior
    ) {

        atual = Number(atual || 0);
        anterior = Number(anterior || 0);

        if (!anterior) {
            return atual > 0 ? 100 : 0;
        }

        return (
            (atual - anterior) /
            anterior
        ) * 100;
    }


    function textoVariacao(valor) {

        const numero =
            Number(valor || 0);

        const sinal =
            numero > 0 ? "+" : "";

        return `${sinal}${numero
            .toFixed(1)
            .replace(".", ",")}% vs. mês anterior`;
    }


    function formatarDinheiro(valor) {

        return Number(valor || 0)
            .toLocaleString(
                "pt-BR",
                {
                    style: "currency",
                    currency: "BRL"
                }
            );
    }


    function formatarData(data) {

        if (!data) {
            return "—";
        }

        return window.fusoHorarioSaaS.formatarDataFuso(
            data,
            obterTimezoneFinanceiro()
        );
    }


    function formatarHora(data) {

        if (!data) {
            return "--:--";
        }

        return window.fusoHorarioSaaS.formatarHoraFuso(
            data,
            obterTimezoneFinanceiro()
        );
    }


    function formatarStatus(status) {

        const nomes = {
            agendado: "Agendado",
            confirmado: "Confirmado",
            concluido: "Concluído",
            cancelado: "Cancelado"
        };

        return (
            nomes[status] ||
            status ||
            "—"
        );
    }


    function definirTexto(
        seletor,
        valor
    ) {

        const elemento =
            document.querySelector(
                seletor
            );

        if (elemento) {
            elemento.textContent =
                valor;
        }
    }


    async function buscarAgendamentosHistorico() {

        const periodo =
            obterPeriodoHistorico();

        const { data, error } =
            await supabaseV2
                .from(
                    "agendamentos_v2"
                )
                .select(`
                    id,
                    cliente_id,
                    profissional_id,
                    inicio,
                    fim,
                    status,
                    valor_total,
                    observacoes
                `)
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                )
                .gte(
                    "inicio",
                    periodo.inicio
                )
                .lt(
                    "inicio",
                    periodo.fim
                )
                .order(
                    "inicio",
                    {
                        ascending: true
                    }
                );

        if (error) {
            throw error;
        }

        return data || [];
    }


    async function buscarServicosAgendamentos(
        agendamentos
    ) {

        const ids =
            agendamentos
                .map(
                    item => item.id
                )
                .filter(Boolean);

        if (!ids.length) {
            return [];
        }

        const { data, error } =
            await supabaseV2
                .from(
                    "agendamento_servicos"
                )
                .select(`
                    agendamento_id,
                    nome_servico,
                    preco,
                    adicional
                `)
                .in(
                    "agendamento_id",
                    ids
                );

        if (error) {
            throw error;
        }

        return data || [];
    }


    async function buscarAgendamentosMes() {

        const periodo =
            obterPeriodoMesAtual();

        const { data, error } =
            await supabaseV2
                .from(
                    "agendamentos_v2"
                )
                .select(`
                    id,
                    cliente_id,
                    profissional_id,
                    inicio,
                    fim,
                    status,
                    valor_total,
                    observacoes
                `)
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                )
                .gte(
                    "inicio",
                    periodo.inicio
                )
                .lt(
                    "inicio",
                    periodo.fim
                )
                .order(
                    "inicio",
                    {
                        ascending: false
                    }
                );

        if (error) {
            throw error;
        }

        return data || [];
    }


    async function buscarClientes(
        agendamentos
    ) {

        const ids = [
            ...new Set(
                agendamentos
                    .map(
                        agendamento =>
                            agendamento.cliente_id
                    )
                    .filter(Boolean)
            )
        ];

        if (!ids.length) {
            return {};
        }

        const { data, error } =
            await supabaseV2
                .from(
                    "clientes_v2"
                )
                .select(
                    "id, nome, whatsapp"
                )
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                )
                .in(
                    "id",
                    ids
                );

        if (error) {
            throw error;
        }

        const clientes = {};

        (data || []).forEach(
            function (cliente) {

                clientes[
                    cliente.id
                ] = cliente;

            }
        );

        return clientes;
    }


    /*
     * IMPORTANTE:
     *
     * Antes o Financeiro procurava apenas
     * profissionais que apareciam no histórico
     * de agendamentos.
     *
     * Agora buscamos TODOS os profissionais
     * ativos da barbearia.
     */

    async function buscarProfissionais() {

        const { data, error } =
            await supabaseV2
                .from(
                    "profissionais"
                )
                .select(
                    "id, nome, ativo"
                )
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                )
                .eq(
                    "ativo",
                    true
                )
                .order(
                    "nome",
                    {
                        ascending: true
                    }
                );

        if (error) {
            throw error;
        }

        const profissionais = {};

        (data || []).forEach(
            function (profissional) {

                profissionais[
                    profissional.id
                ] = profissional;

            }
        );

        return profissionais;
    }


    function calcularResumo(
        agendamentos
    ) {

        const concluidos =
            agendamentos.filter(
                agendamento =>
                    agendamento.status ===
                    "concluido"
            );

        const previstos =
            agendamentos.filter(
                agendamento =>
                    agendamento.status !==
                    "cancelado" &&
                    agendamento.status !==
                    "concluido"
            );

        const faturamentoRealizado =
            concluidos.reduce(
                function (
                    total,
                    agendamento
                ) {

                    return (
                        total +
                        Number(
                            agendamento
                                .valor_total ||
                            0
                        )
                    );

                },
                0
            );

        const faturamentoPrevisto =
            previstos.reduce(
                function (
                    total,
                    agendamento
                ) {

                    return (
                        total +
                        Number(
                            agendamento
                                .valor_total ||
                            0
                        )
                    );

                },
                0
            );

        const ticketMedio =
            concluidos.length
                ? faturamentoRealizado /
                    concluidos.length
                : 0;

        return {
            faturamentoRealizado,
            faturamentoPrevisto,
            atendimentosConcluidos:
                concluidos.length,
            ticketMedio
        };
    }


    function preencherResumo(
        resumo
    ) {

        definirTexto(
            "#financeiro-realizado",
            formatarDinheiro(
                resumo.faturamentoRealizado
            )
        );

        definirTexto(
            "#financeiro-previsto",
            formatarDinheiro(
                resumo.faturamentoPrevisto
            )
        );

        definirTexto(
            "#financeiro-concluidos",
            String(
                resumo.atendimentosConcluidos
            )
        );

        definirTexto(
            "#financeiro-ticket-medio",
            formatarDinheiro(
                resumo.ticketMedio
            )
        );
    }
        function garantirEstruturaDashboard() {

        const card = document.querySelector(".financeiro-grafico-card");
        if (!card) return null;

        if (card.querySelector(".financeiro-dashboard-v2")) {
            return card.querySelector(".financeiro-dashboard-v2");
        }

        card.innerHTML = `
            <div class="financeiro-dashboard financeiro-dashboard-v2">

                <section class="financeiro-kpis">
                    <article class="financeiro-kpi">
                        <span class="fin-kpi-icone" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"></circle><path d="M15 9.5c-.7-.8-1.7-1.2-3-1.2-1.7 0-2.8.8-2.8 2 0 3 5.8 1.4 5.8 4.5 0 1.2-1.1 2.1-3 2.1-1.5 0-2.7-.5-3.5-1.4M12 6.5v11"></path></svg>
                        </span>
                        <div>
                            <small>Faturamento do período</small>
                            <strong id="fin-kpi-faturamento">R$ 0,00</strong>
                            <span id="fin-kpi-faturamento-delta">—</span>
                        </div>
                    </article>

                    <article class="financeiro-kpi">
                        <span class="fin-kpi-icone" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><path d="M4 7.5V4h3.5L19 15.5 15.5 19 4 7.5Z"></path><circle cx="7.5" cy="7.5" r="1"></circle></svg>
                        </span>
                        <div>
                            <small>Ticket médio</small>
                            <strong id="fin-kpi-ticket">R$ 0,00</strong>
                            <span id="fin-kpi-ticket-delta">—</span>
                        </div>
                    </article>

                    <article class="financeiro-kpi">
                        <span class="fin-kpi-icone" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"></circle><circle cx="17" cy="9" r="2.3"></circle><path d="M3.5 19c.5-3.3 2.3-5 5.5-5s5 1.7 5.5 5M14.5 14.5c2.8-.6 5 .8 5.8 3.5"></path></svg>
                        </span>
                        <div>
                            <small>Atendimentos concluídos</small>
                            <strong id="fin-kpi-atendimentos">0</strong>
                            <span id="fin-kpi-atendimentos-delta">—</span>
                        </div>
                    </article>

                    <article class="financeiro-kpi">
                        <span class="fin-kpi-icone" aria-hidden="true">
                            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"></circle><path d="M12 7.5V12l3 1.8"></path></svg>
                        </span>
                        <div>
                            <small>Previsto em agenda</small>
                            <strong id="fin-kpi-receber">R$ 0,00</strong>
                            <span>Agendamentos ainda não concluídos</span>
                        </div>
                    </article>
                </section>

                <section class="financeiro-grade-principal">
                    <article class="financeiro-painel financeiro-painel-grafico">
                        <header>
                            <strong>Faturamento — últimos 6 meses</strong>
                            <span>Atendimentos concluídos nos últimos 6 meses, conforme o profissional selecionado.</span>
                        </header>
                        <div class="financeiro-canvas-wrap">
                            <canvas id="fin-grafico-meses"></canvas>
                        </div>
                    </article>

                    <article class="financeiro-painel financeiro-painel-ranking">
                        <header>
                            <strong>Serviços mais realizados</strong>
                            <span>Ranking do período selecionado.</span>
                        </header>
                        <div id="fin-servicos-ranking" class="financeiro-servicos-lista"></div>
                        <div id="fin-servicos-insight" class="financeiro-insight"></div>
                    </article>
                </section>

                <section class="financeiro-destaques-v2">
                    <article class="financeiro-destaque-card">
                        <span class="fin-destaque-icone" aria-hidden="true">▣</span>
                        <div>
                            <strong>Melhores dias da semana</strong>
                            <small>Por faturamento</small>
                            <b id="fin-melhor-dia-nome">—</b>
                            <span id="fin-melhor-dia-valor">R$ 0,00</span>
                        </div>
                        <em>Melhor dia</em>
                    </article>

                    <article class="financeiro-destaque-card">
                        <span class="fin-destaque-icone" aria-hidden="true">◷</span>
                        <div>
                            <strong>Horário de maior faturamento</strong>
                            <small>Por faturamento</small>
                            <b id="fin-melhor-horario">—</b>
                            <span id="fin-horario-valor">—</span>
                        </div>
                        <em>Horário de pico</em>
                    </article>

                    <article class="financeiro-destaque-card">
                        <span class="fin-destaque-icone" aria-hidden="true">◎</span>
                        <div>
                            <strong id="fin-titulo-destaque">Faturamento</strong>
                            <small>Por faturamento</small>
                            <b id="fin-profissional-destaque">Empresa inteira</b>
                            <span id="fin-profissional-destaque-valor">R$ 0,00</span>
                        </div>
                        <em id="fin-legenda-destaque">Período</em>
                    </article>
                </section>

                <canvas id="fin-grafico-dias" hidden></canvas>
                <div id="fin-indicadores" hidden></div>
                <div id="fin-periodo-resumo" hidden></div>
            </div>
        `;

        let periodoCard = document.querySelector("#easygend-financeiro-periodo");
        if (!periodoCard) {
            periodoCard = document.createElement("section");
            periodoCard.id = "easygend-financeiro-periodo";
            periodoCard.className = "easygend-financeiro-periodo";
            periodoCard.dataset.easygendFinanceiroPainel = "visao-geral";
            periodoCard.innerHTML = `
                <button type="button" class="fin-periodo-resumo-btn" id="fin-periodo-toggle" aria-expanded="false">
                    <span class="fin-periodo-calendario" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                            <rect x="3.5" y="5.5" width="17" height="15" rx="2.5"></rect>
                            <path d="M7.5 3.5v4M16.5 3.5v4M3.5 9.5h17"></path>
                        </svg>
                    </span>
                    <span class="fin-periodo-textos">
                        <small>Período</small>
                        <span class="fin-periodo-datas">
                            <input id="fin-filtro-inicio" type="date" aria-label="Data inicial">
                            <i>→</i>
                            <input id="fin-filtro-fim" type="date" aria-label="Data final">
                        </span>
                    </span>
                    <span class="fin-periodo-seta">⌄</span>
                </button>

                <div class="fin-periodo-popover" id="fin-periodo-popover" hidden>
                    <label for="fin-filtro-profissional">Profissional</label>
                    <select id="fin-filtro-profissional">
                        <option value="__todos__">Empresa inteira</option>
                    </select>
                    <div class="fin-periodo-acoes">
                        <button id="fin-aplicar-filtro" class="botao-primario" type="button">Aplicar</button>
                        <button id="fin-limpar-filtro" class="botao-secundario" type="button">Mês atual</button>
                    </div>
                </div>
            `;

            const pg = document.querySelector("#pagina-financeiro");
            const topo = pg?.querySelector(":scope > .admin-topo");
            if (topo) topo.insertAdjacentElement("afterend", periodoCard);

            const toggle = periodoCard.querySelector("#fin-periodo-toggle");
            const popover = periodoCard.querySelector("#fin-periodo-popover");
            toggle?.addEventListener("click", function (event) {
                if (event.target.closest("input")) return;
                const abrir = popover.hasAttribute("hidden");
                if (abrir) popover.removeAttribute("hidden");
                else popover.setAttribute("hidden", "");
                toggle.setAttribute("aria-expanded", abrir ? "true" : "false");
            });

            periodoCard.querySelectorAll("input").forEach(input => {
                input.addEventListener("click", event => event.stopPropagation());
            });
        }

        return card.querySelector(".financeiro-dashboard-v2");
    }

    function dataInputLocal(data) {
        if (
            typeof data === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(data)
        ) {
            return data;
        }

        return window.fusoHorarioSaaS
            .formatarInputsDataHora(
                data,
                obterTimezoneFinanceiro()
            )
            .data;
    }


    function inicioDoDia(valor) {
        if (!valor) {
            return null;
        }

        return window.fusoHorarioSaaS
            .limitesDoDiaEmUtc(
                valor,
                obterTimezoneFinanceiro()
            )
            .inicio;
    }


    function fimDoDia(valor) {
        if (!valor) {
            return null;
        }

        const fimExclusivo =
            window.fusoHorarioSaaS
                .limitesDoDiaEmUtc(
                    valor,
                    obterTimezoneFinanceiro()
                )
                .fimExclusivo;

        return new Date(
            fimExclusivo.getTime() - 1
        );
    }


    function formatarDataCurta(valor) {
        if (!valor) {
            return "";
        }

        const [ano, mes, dia] =
            String(valor)
                .slice(0, 10)
                .split("-")
                .map(Number);

        return new Date(
            Date.UTC(ano, (mes || 1) - 1, dia || 1, 12, 0, 0, 0)
        ).toLocaleDateString(
            "pt-BR",
            {
                timeZone: "UTC"
            }
        );
    }


    function filtrarAgendamentosPorConsulta(
        agendamentos
    ) {

        const filtro =
            window.__financeiroFiltroAtual;

        if (
            !filtro ||
            !filtro.inicio ||
            !filtro.fim
        ) {
            return agendamentos;
        }

        const inicio =
            inicioDoDia(
                filtro.inicio
            );

        const fim =
            fimDoDia(
                filtro.fim
            );

        return agendamentos.filter(
            function (item) {

                const data =
                    new Date(
                        item.inicio
                    );

                if (
                    data < inicio ||
                    data > fim
                ) {
                    return false;
                }

                if (
                    filtro.profissionalId &&
                    filtro.profissionalId !==
                        "__todos__" &&
                    item.profissional_id !==
                        filtro.profissionalId
                ) {
                    return false;
                }

                return true;
            }
        );
    }


    function calcularResumoIntervalo(
        agendamentos
    ) {

        const concluidos =
            agendamentos.filter(
                item =>
                    item.status ===
                    "concluido"
            );

        const ativos =
            agendamentos.filter(
                item =>
                    item.status !==
                        "cancelado" &&
                    item.status !==
                        "concluido"
            );

        const cancelados =
            agendamentos.filter(
                item =>
                    item.status ===
                    "cancelado"
            );

        const faturamento =
            concluidos.reduce(
                function (
                    soma,
                    item
                ) {
                    return (
                        soma +
                        Number(
                            item.valor_total ||
                            0
                        )
                    );
                },
                0
            );

        const aReceber =
            ativos.reduce(
                function (
                    soma,
                    item
                ) {
                    return (
                        soma +
                        Number(
                            item.valor_total ||
                            0
                        )
                    );
                },
                0
            );

        return {
            faturamento,
            aReceber,
            concluidos:
                concluidos.length,
            ticket:
                concluidos.length
                    ? faturamento /
                        concluidos.length
                    : 0,
            cancelados:
                cancelados.length,
            total:
                agendamentos.length
        };
    }


    function renderizarConsultaIntervalo(
        historico,
        servicos,
        profissionaisMap
    ) {

        const filtrados =
            filtrarAgendamentosPorConsulta(
                historico
            );

        const filtro =
            window.__financeiroFiltroAtual;

        if (
            !filtro ||
            !filtro.inicio ||
            !filtro.fim
        ) {
            return false;
        }

        const resumo =
            calcularResumoIntervalo(
                filtrados
            );

        definirTexto(
            "#fin-kpi-faturamento",
            formatarDinheiro(
                resumo.faturamento
            )
        );

        definirTexto(
            "#fin-kpi-ticket",
            formatarDinheiro(
                resumo.ticket
            )
        );

        definirTexto(
            "#fin-kpi-atendimentos",
            String(
                resumo.concluidos
            )
        );

        definirTexto(
            "#fin-kpi-receber",
            formatarDinheiro(
                resumo.aReceber
            )
        );

        definirTexto(
            "#fin-kpi-faturamento-delta",
            "Período consultado"
        );

        definirTexto(
            "#fin-kpi-ticket-delta",
            "Período consultado"
        );

        definirTexto(
            "#fin-kpi-atendimentos-delta",
            "Período consultado"
        );


        const nomeProfissional =
            filtro.profissionalId ===
            "__todos__"
                ? "Empresa inteira"
                : (
                    profissionaisMap[
                        filtro.profissionalId
                    ]?.nome ||
                    "Profissional"
                );


        const periodoResumo =
            document.querySelector(
                "#fin-periodo-resumo"
            );

        if (periodoResumo) {

            periodoResumo.innerHTML = `
                <strong>
                    ${escaparHtml(nomeProfissional)}
                </strong>

                <span>
                    ${formatarDataCurta(
                        filtro.inicio
                    )}
                    até
                    ${formatarDataCurta(
                        filtro.fim
                    )}
                    · ${resumo.concluidos}
                    atendimento(s) concluído(s)
                    · ${formatarDinheiro(
                        resumo.faturamento
                    )} faturado
                </span>
            `;
        }


        const idsConcluidos =
            new Set(
                filtrados
                    .filter(
                        a =>
                            a.status ===
                            "concluido"
                    )
                    .map(
                        a => a.id
                    )
            );


        const rankingMap = {};

        servicos
            .filter(
                s =>
                    idsConcluidos.has(
                        s.agendamento_id
                    )
            )
            .forEach(
                function (s) {

                    const nome =
                        s.nome_servico ||
                        "Serviço";

                    rankingMap[nome] =
                        (
                            rankingMap[nome] ||
                            0
                        ) + 1;
                }
            );


        const rankingServicos =
            Object.entries(
                rankingMap
            )
                .map(
                    function (
                        [nome, quantidade]
                    ) {
                        return {
                            nome,
                            quantidade
                        };
                    }
                )
                .sort(
                    (a, b) =>
                        b.quantidade -
                        a.quantidade
                )
                .slice(
                    0,
                    5
                );


        const ranking =
            document.querySelector(
                "#fin-servicos-ranking"
            );

        if (ranking) {

            if (
                !rankingServicos.length
            ) {

                ranking.innerHTML = `
                    <span class="financeiro-vazio">
                        Nenhum serviço concluído
                        neste período.
                    </span>
                `;

            } else {

                const max =
                    rankingServicos[0]
                        .quantidade ||
                    1;

                ranking.innerHTML =
                    rankingServicos
                        .map(
                            function (
                                item,
                                indice
                            ) {

                                return `
                                    <div class="financeiro-servico-item">

                                        <strong>
                                            ${indice + 1}.
                                            ${escaparHtml(item.nome)}
                                        </strong>

                                        <span>
                                            ${item.quantidade}
                                            realização(ões)
                                        </span>

                                        <div class="financeiro-servico-barra">
                                            <i
                                                style="
                                                    width:
                                                    ${Math.max(
                                                        6,
                                                        (
                                                            item.quantidade /
                                                            max
                                                        ) * 100
                                                    )}%
                                                "
                                            ></i>
                                        </div>

                                    </div>
                                `;
                            }
                        )
                        .join("");
            }
        }


        const dias = [
            {
                nome: "Dom",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Seg",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Ter",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Qua",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Qui",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Sex",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Sáb",
                valor: 0,
                atendimentos: 0
            }
        ];


        filtrados
            .filter(
                a =>
                    a.status ===
                    "concluido"
            )
            .forEach(
                function (a) {

                    const indice =
                        new Date(
                            a.inicio
                        ).getDay();

                    dias[indice].valor +=
                        Number(
                            a.valor_total ||
                            0
                        );

                    dias[indice]
                        .atendimentos += 1;
                }
            );


        renderizarGraficoDias(
            dias
        );


        const melhorDia =
            [...dias].sort(
                (a, b) =>
                    b.valor -
                    a.valor
            )[0];


        const taxaCancelamento =
            resumo.total
                ? (
                    resumo.cancelados /
                    resumo.total
                ) * 100
                : 0;


        const indicadores =
            document.querySelector(
                "#fin-indicadores"
            );

        if (indicadores) {

            indicadores.innerHTML = `
                <div class="financeiro-servico-item">

                    <strong>
                        Melhor dia
                    </strong>

                    <span>
                        ${
                            melhorDia &&
                            melhorDia.valor > 0
                                ? melhorDia.nome
                                : "—"
                        }
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${
                                    melhorDia &&
                                    melhorDia.valor > 0
                                        ? 100
                                        : 0
                                }%
                            "
                        ></i>
                    </div>

                </div>


                <div class="financeiro-servico-item">

                    <strong>
                        Receita no melhor dia
                    </strong>

                    <span>
                        ${formatarDinheiro(
                            melhorDia?.valor ||
                            0
                        )}
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${
                                    melhorDia &&
                                    melhorDia.valor > 0
                                        ? 100
                                        : 0
                                }%
                            "
                        ></i>
                    </div>

                </div>


                <div class="financeiro-servico-item">

                    <strong>
                        Taxa de cancelamento
                    </strong>

                    <span>
                        ${taxaCancelamento
                            .toFixed(1)
                            .replace(".", ",")}%
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${Math.min(
                                    100,
                                    taxaCancelamento
                                )}%
                            "
                        ></i>
                    </div>

                </div>
            `;
        }

        return true;
    }


    function preencherFiltroProfissionais(
        profissionaisMap
    ) {

        const select =
            document.querySelector(
                "#fin-filtro-profissional"
            );

        if (!select) {
            return;
        }

        const valorAtual =
            select.value ||
            "__todos__";

        select.innerHTML = `
            <option value="__todos__">
                Empresa inteira
            </option>

            ${Object
                .entries(
                    profissionaisMap
                )
                .sort(
                    (a, b) =>
                        String(
                            a[1]?.nome ||
                            ""
                        ).localeCompare(
                            String(
                                b[1]?.nome ||
                                ""
                            ),
                            "pt-BR"
                        )
                )
                .map(
                    function (
                        [id, profissional]
                    ) {

                        return `
                            <option value="${id}">
                                ${
                                    profissional?.nome ||
                                    "Profissional"
                                }
                            </option>
                        `;
                    }
                )
                .join("")}
        `;

        if (
            [...select.options]
                .some(
                    o =>
                        o.value ===
                        valorAtual
                )
        ) {
            select.value =
                valorAtual;
        }
    }


    function planoExportavel(e,tipo='pdf'){
        return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false &&
            e.teste?.em_teste===false && financeiroAvancadoPermitido(e) &&
            (tipo==='pdf'?e.recursos.exportar_pdf===true:tipo==='xlsx' && e.recursos.exportar_excel===true);
    }

    function montarExportacao(inicio,fim,profissional,aplicar){
        document.getElementById('eg-relatorios')?.remove();
        if(!planoExportavel(window.permissoesSaaS?.obterEstado?.()))return;
        const area=document.createElement('div');
        area.id='eg-relatorios';
        area.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center';
        area.innerHTML='<button type="button" class="botao-secundario" data-tipo="pdf">Baixar PDF</button><button type="button" class="botao-secundario" data-tipo="xlsx">Baixar Excel</button><small role="status"></small>';
        aplicar.parentElement.after(area);
        const msg=area.querySelector('small');
        if(!planoExportavel(window.permissoesSaaS.obterEstado(),'xlsx'))area.querySelector('[data-tipo=xlsx]').remove();
        const botoes=area.querySelectorAll('button');
        for(const botao of botoes)botao.onclick=async()=>{
            const de=inicio.value,ate=fim.value,prof=normalizarProfissionalFiltro(profissional.value);
            if(!de||!ate||de>ate){msg.textContent='Confira as datas selecionadas.';return}
            const nome=profissional.selectedOptions[0]?.textContent.trim()||'Empresa inteira';
            const tipo=botao.dataset.tipo;
            botoes.forEach(b=>b.disabled=true);
            msg.textContent='Preparando relatório…';
            try{
                const loja=obterBarbeariaId();
                const verificar=()=>{
                    if(!area.isConnected||loja!==obterBarbeariaId()||!planoExportavel(window.permissoesSaaS.obterEstado(),tipo))throw Error('Acesso alterado');
                };
                verificar();
                const periodo=periodoDatasParaIso(de,ate);
                const r=await buscarResumoFinanceiroRpc(periodo,prof);
                const linhas=[],ids=new Set();
                let vendas=0, previsto=0, concluidos=0, cancelados=0;
                let total;
                for(let pag=1;;pag++){
                    verificar();
                    const lote=await buscarMovimentacoesFinanceirasRpc(periodo,prof,pag);
                    total??=lote.total;
                    if(!Number.isSafeInteger(total)||total!==lote.total||(!lote.linhas.length&&total))throw Error('Consulta incompleta');
                    for(const m of lote.linhas){
                        if(!m.id||ids.has(m.id)||(prof&&m.profissional_id!==prof))throw Error('Dados inconsistentes');
                        ids.add(m.id);
                        const centavos=Math.round(Number(m.valor_total || 0)*100);
                        if(!Number.isSafeInteger(centavos)) throw Error('Valor inválido');
                        if(m.status==='concluido'){vendas+=centavos;concluidos++}
                        else if(m.status==='cancelado')cancelados++;
                        else previsto+=centavos;
                        linhas.push([formatarData(m.inicio)+' '+formatarHora(m.inicio),String(m.cliente_nome||'Cliente'),String(m.profissional_nome||'Profissional'),formatarStatus(m.status),Number(m.valor_total||0)]);
                    }
                    if(linhas.length===total)break;
                    if(linhas.length>total||lote.linhas.length!==MOVIMENTACOES_POR_PAGINA)throw Error('Consulta parcial');
                }
                if (linhas.length!==r.total || concluidos!==r.concluidos || cancelados!==r.cancelados ||
                    vendas!==Math.round(r.faturamento*100) || previsto!==Math.round(r.aReceber*100)) {
                    msg.textContent='Os valores mudaram durante a consulta. Gere o relatório novamente.';
                    return;
                }
                const resumo=[['Faturamento (R$)',r.faturamento],['Previsto em agenda (R$)',r.aReceber],['Ticket médio (R$)',concluidos?Math.round(vendas/concluidos)/100:0],['Concluídos',r.concluidos],['Cancelados',r.cancelados],['Agendamentos',r.total]];
                const dataBR=d=>d.split('-').reverse().join('/');
                const blob=await FormatosEasy.gerar(tipo,dataBR(de)+' a '+dataBR(ate)+' · '+nome,resumo,linhas);
                verificar();
                const link=document.createElement('a');
                link.href=URL.createObjectURL(blob);link.download='EasyGend-'+de+'-'+ate+'.'+tipo;
                document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
                msg.textContent='Relatório gerado.';
            }catch(err){console.error(err);msg.textContent='Não foi possível gerar o relatório. Reabra o Financeiro e tente novamente.'}
            finally{botoes.forEach(b=>b.disabled=false)}
        };
    }
    document.addEventListener('saas:contexto-carregado',()=>document.getElementById('eg-relatorios')?.remove());
    window.addEventListener('permissoes:atualizadas',e=>{if(!planoExportavel(e.detail))document.getElementById('eg-relatorios')?.remove();
        else if(!planoExportavel(e.detail,'xlsx'))document.querySelector('#eg-relatorios [data-tipo=xlsx]')?.remove()});
var FormatosEasy=(()=>{var gd=Object.create;var Do=Object.defineProperty;var yd=Object.getOwnPropertyDescriptor;var bd=Object.getOwnPropertyNames;var xd=Object.getPrototypeOf,wd=Object.prototype.hasOwnProperty;var ni=(t=>typeof require<"u"?require:typeof Proxy<"u"?new Proxy(t,{get:(r,e)=>(typeof require<"u"?require:r)[e]}):t)(function(t){if(typeof require<"u")return require.apply(this,arguments);throw Error('Dynamic require of "'+t+'" is not supported')});var oe=(t,r)=>()=>{try{return r||t((r={exports:{}}).exports,r),r.exports}catch(e){throw r=0,e}},Fd=(t,r)=>{for(var e in r)Do(t,e,{get:r[e],enumerable:!0})},Of=(t,r,e,n)=>{if(r&&typeof r=="object"||typeof r=="function")for(let i of bd(r))!wd.call(t,i)&&i!==e&&Do(t,i,{get:()=>r[i],enumerable:!(n=yd(r,i))||n.enumerable});return t};var gn=(t,r,e)=>(e=t!=null?gd(xd(t)):{},Of(r||!t||!t.__esModule?Do(e,"default",{value:t,enumerable:!0}):e,t)),Sd=t=>Of(Do({},"__esModule",{value:!0}),t);var Bf=oe((Rf,Sa)=>{/*!

JSZip v3.10.2 - A JavaScript class for generating and reading zip files
<http://stuartk.com/jszip>

(c) 2009-2016 Stuart Knightley <stuart [at] stuartk.com>
Dual licenced under the MIT license or GPLv3. See https://raw.github.com/Stuk/jszip/main/LICENSE.markdown.

JSZip uses the library pako released under the MIT license :
https://github.com/nodeca/pako/blob/main/LICENSE
*/(function(t){typeof Rf=="object"&&typeof Sa<"u"?Sa.exports=t():typeof define=="function"&&define.amd?define([],t):(typeof window<"u"?window:typeof global<"u"?global:typeof self<"u"?self:this).JSZip=t()})(function(){return(function t(r,e,n){function i(s,u){if(!e[s]){if(!r[s]){var f=typeof ni=="function"&&ni;if(!u&&f)return f(s,!0);if(o)return o(s,!0);var l=new Error("Cannot find module '"+s+"'");throw l.code="MODULE_NOT_FOUND",l}var c=e[s]={exports:{}};r[s][0].call(c.exports,function(h){var d=r[s][1][h];return i(d||h)},c,c.exports,t,r,e,n)}return e[s].exports}for(var o=typeof ni=="function"&&ni,a=0;a<n.length;a++)i(n[a]);return i})({1:[function(t,r,e){"use strict";var n=t("./utils"),i=t("./support"),o="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";e.encode=function(a){for(var s,u,f,l,c,h,d,p=[],v=0,m=a.length,g=m,x=n.getTypeOf(a)!=="string";v<a.length;)g=m-v,f=x?(s=a[v++],u=v<m?a[v++]:0,v<m?a[v++]:0):(s=a.charCodeAt(v++),u=v<m?a.charCodeAt(v++):0,v<m?a.charCodeAt(v++):0),l=s>>2,c=(3&s)<<4|u>>4,h=1<g?(15&u)<<2|f>>6:64,d=2<g?63&f:64,p.push(o.charAt(l)+o.charAt(c)+o.charAt(h)+o.charAt(d));return p.join("")},e.decode=function(a){var s,u,f,l,c,h,d=0,p=0,v="data:";if(a.substr(0,v.length)===v)throw new Error("Invalid base64 input, it looks like a data url.");var m,g=3*(a=a.replace(/[^A-Za-z0-9+/=]/g,"")).length/4;if(a.charAt(a.length-1)===o.charAt(64)&&g--,a.charAt(a.length-2)===o.charAt(64)&&g--,g%1!=0)throw new Error("Invalid base64 input, bad content length.");for(m=i.uint8array?new Uint8Array(0|g):new Array(0|g);d<a.length;)s=o.indexOf(a.charAt(d++))<<2|(l=o.indexOf(a.charAt(d++)))>>4,u=(15&l)<<4|(c=o.indexOf(a.charAt(d++)))>>2,f=(3&c)<<6|(h=o.indexOf(a.charAt(d++))),m[p++]=s,c!==64&&(m[p++]=u),h!==64&&(m[p++]=f);return m}},{"./support":30,"./utils":32}],2:[function(t,r,e){"use strict";var n=t("./external"),i=t("./stream/DataWorker"),o=t("./stream/Crc32Probe"),a=t("./stream/DataLengthProbe");function s(u,f,l,c,h){this.compressedSize=u,this.uncompressedSize=f,this.crc32=l,this.compression=c,this.compressedContent=h}s.prototype={getContentWorker:function(){var u=new i(n.Promise.resolve(this.compressedContent)).pipe(this.compression.uncompressWorker()).pipe(new a("data_length")),f=this;return u.on("end",function(){if(this.streamInfo.data_length!==f.uncompressedSize)throw new Error("Bug : uncompressed data size mismatch")}),u},getCompressedWorker:function(){return new i(n.Promise.resolve(this.compressedContent)).withStreamInfo("compressedSize",this.compressedSize).withStreamInfo("uncompressedSize",this.uncompressedSize).withStreamInfo("crc32",this.crc32).withStreamInfo("compression",this.compression)}},s.createWorkerFrom=function(u,f,l){return u.pipe(new o).pipe(new a("uncompressedSize")).pipe(f.compressWorker(l)).pipe(new a("compressedSize")).withStreamInfo("compression",f)},r.exports=s},{"./external":6,"./stream/Crc32Probe":25,"./stream/DataLengthProbe":26,"./stream/DataWorker":27}],3:[function(t,r,e){"use strict";var n=t("./stream/GenericWorker");e.STORE={magic:"\0\0",compressWorker:function(){return new n("STORE compression")},uncompressWorker:function(){return new n("STORE decompression")}},e.DEFLATE=t("./flate")},{"./flate":7,"./stream/GenericWorker":28}],4:[function(t,r,e){"use strict";var n=t("./utils"),i=(function(){for(var o,a=[],s=0;s<256;s++){o=s;for(var u=0;u<8;u++)o=1&o?3988292384^o>>>1:o>>>1;a[s]=o}return a})();r.exports=function(o,a){return o!==void 0&&o.length?n.getTypeOf(o)!=="string"?(function(s,u,f,l){var c=i,h=l+f;s^=-1;for(var d=l;d<h;d++)s=s>>>8^c[255&(s^u[d])];return-1^s})(0|a,o,o.length,0):(function(s,u,f,l){var c=i,h=l+f;s^=-1;for(var d=l;d<h;d++)s=s>>>8^c[255&(s^u.charCodeAt(d))];return-1^s})(0|a,o,o.length,0):0}},{"./utils":32}],5:[function(t,r,e){"use strict";e.base64=!1,e.binary=!1,e.dir=!1,e.createFolders=!0,e.date=null,e.compression=null,e.compressionOptions=null,e.comment=null,e.unixPermissions=null,e.dosPermissions=null},{}],6:[function(t,r,e){"use strict";var n=null;n=typeof Promise<"u"?Promise:t("lie"),r.exports={Promise:n}},{lie:37}],7:[function(t,r,e){"use strict";var n=typeof Uint8Array<"u"&&typeof Uint16Array<"u"&&typeof Uint32Array<"u",i=t("pako"),o=t("./utils"),a=t("./stream/GenericWorker"),s=n?"uint8array":"array";function u(f,l){a.call(this,"FlateWorker/"+f),this._pako=null,this._pakoAction=f,this._pakoOptions=l,this.meta={}}e.magic="\b\0",o.inherits(u,a),u.prototype.processChunk=function(f){this.meta=f.meta,this._pako===null&&this._createPako(),this._pako.push(o.transformTo(s,f.data),!1)},u.prototype.flush=function(){a.prototype.flush.call(this),this._pako===null&&this._createPako(),this._pako.push([],!0)},u.prototype.cleanUp=function(){a.prototype.cleanUp.call(this),this._pako=null},u.prototype._createPako=function(){this._pako=new i[this._pakoAction]({raw:!0,level:this._pakoOptions.level||-1});var f=this;this._pako.onData=function(l){f.push({data:l,meta:f.meta})}},e.compressWorker=function(f){return new u("Deflate",f)},e.uncompressWorker=function(){return new u("Inflate",{})}},{"./stream/GenericWorker":28,"./utils":32,pako:38}],8:[function(t,r,e){"use strict";function n(c,h){var d,p="";for(d=0;d<h;d++)p+=String.fromCharCode(255&c),c>>>=8;return p}function i(c,h,d,p,v,m){var g,x,F=c.file,C=c.compression,D=m!==s.utf8encode,A=o.transformTo("string",m(F.name)),T=o.transformTo("string",s.utf8encode(F.name)),R=F.comment,N=o.transformTo("string",m(R)),k=o.transformTo("string",s.utf8encode(R)),O=T.length!==F.name.length,y=k.length!==R.length,B="",G="",M="",J=F.dir,L=F.date,et={crc32:0,compressedSize:0,uncompressedSize:0};h&&!d||(et.crc32=c.crc32,et.compressedSize=c.compressedSize,et.uncompressedSize=c.uncompressedSize);var j=0;h&&(j|=8),D||!O&&!y||(j|=2048);var U=0,at=0;J&&(U|=16),v==="UNIX"?(at=798,U|=(function(Y,zt){var Nt=Y;return Y||(Nt=zt?16893:33204),(65535&Nt)<<16})(F.unixPermissions,J)):(at=20,U|=(function(Y){return 63&(Y||0)})(F.dosPermissions)),g=L.getUTCHours(),g<<=6,g|=L.getUTCMinutes(),g<<=5,g|=L.getUTCSeconds()/2,x=L.getUTCFullYear()-1980,x<<=4,x|=L.getUTCMonth()+1,x<<=5,x|=L.getUTCDate(),O&&(G=n(1,1)+n(u(A),4)+T,B+="up"+n(G.length,2)+G),y&&(M=n(1,1)+n(u(N),4)+k,B+="uc"+n(M.length,2)+M);var Q="";return Q+=`
\0`,Q+=n(j,2),Q+=C.magic,Q+=n(g,2),Q+=n(x,2),Q+=n(et.crc32,4),Q+=n(et.compressedSize,4),Q+=n(et.uncompressedSize,4),Q+=n(A.length,2),Q+=n(B.length,2),{fileRecord:f.LOCAL_FILE_HEADER+Q+A+B,dirRecord:f.CENTRAL_FILE_HEADER+n(at,2)+Q+n(N.length,2)+"\0\0\0\0"+n(U,4)+n(p,4)+A+B+N}}var o=t("../utils"),a=t("../stream/GenericWorker"),s=t("../utf8"),u=t("../crc32"),f=t("../signature");function l(c,h,d,p){a.call(this,"ZipFileWorker"),this.bytesWritten=0,this.zipComment=h,this.zipPlatform=d,this.encodeFileName=p,this.streamFiles=c,this.accumulate=!1,this.contentBuffer=[],this.dirRecords=[],this.currentSourceOffset=0,this.entriesCount=0,this.currentFile=null,this._sources=[]}o.inherits(l,a),l.prototype.push=function(c){var h=c.meta.percent||0,d=this.entriesCount,p=this._sources.length;this.accumulate?this.contentBuffer.push(c):(this.bytesWritten+=c.data.length,a.prototype.push.call(this,{data:c.data,meta:{currentFile:this.currentFile,percent:d?(h+100*(d-p-1))/d:100}}))},l.prototype.openedSource=function(c){this.currentSourceOffset=this.bytesWritten,this.currentFile=c.file.name;var h=this.streamFiles&&!c.file.dir;if(h){var d=i(c,h,!1,this.currentSourceOffset,this.zipPlatform,this.encodeFileName);this.push({data:d.fileRecord,meta:{percent:0}})}else this.accumulate=!0},l.prototype.closedSource=function(c){this.accumulate=!1;var h=this.streamFiles&&!c.file.dir,d=i(c,h,!0,this.currentSourceOffset,this.zipPlatform,this.encodeFileName);if(this.dirRecords.push(d.dirRecord),h)this.push({data:(function(p){return f.DATA_DESCRIPTOR+n(p.crc32,4)+n(p.compressedSize,4)+n(p.uncompressedSize,4)})(c),meta:{percent:100}});else for(this.push({data:d.fileRecord,meta:{percent:0}});this.contentBuffer.length;)this.push(this.contentBuffer.shift());this.currentFile=null},l.prototype.flush=function(){for(var c=this.bytesWritten,h=0;h<this.dirRecords.length;h++)this.push({data:this.dirRecords[h],meta:{percent:100}});var d=this.bytesWritten-c,p=(function(v,m,g,x,F){var C=o.transformTo("string",F(x));return f.CENTRAL_DIRECTORY_END+"\0\0\0\0"+n(v,2)+n(v,2)+n(m,4)+n(g,4)+n(C.length,2)+C})(this.dirRecords.length,d,c,this.zipComment,this.encodeFileName);this.push({data:p,meta:{percent:100}})},l.prototype.prepareNextSource=function(){this.previous=this._sources.shift(),this.openedSource(this.previous.streamInfo),this.isPaused?this.previous.pause():this.previous.resume()},l.prototype.registerPrevious=function(c){this._sources.push(c);var h=this;return c.on("data",function(d){h.processChunk(d)}),c.on("end",function(){h.closedSource(h.previous.streamInfo),h._sources.length?h.prepareNextSource():h.end()}),c.on("error",function(d){h.error(d)}),this},l.prototype.resume=function(){return!!a.prototype.resume.call(this)&&(!this.previous&&this._sources.length?(this.prepareNextSource(),!0):this.previous||this._sources.length||this.generatedError?void 0:(this.end(),!0))},l.prototype.error=function(c){var h=this._sources;if(!a.prototype.error.call(this,c))return!1;for(var d=0;d<h.length;d++)try{h[d].error(c)}catch{}return!0},l.prototype.lock=function(){a.prototype.lock.call(this);for(var c=this._sources,h=0;h<c.length;h++)c[h].lock()},r.exports=l},{"../crc32":4,"../signature":23,"../stream/GenericWorker":28,"../utf8":31,"../utils":32}],9:[function(t,r,e){"use strict";var n=t("../compressions"),i=t("./ZipFileWorker");e.generateWorker=function(o,a,s){var u=new i(a.streamFiles,s,a.platform,a.encodeFileName),f=0;try{o.forEach(function(l,c){f++;var h=(function(m,g){var x=m||g,F=n[x];if(!F)throw new Error(x+" is not a valid compression method !");return F})(c.options.compression,a.compression),d=c.options.compressionOptions||a.compressionOptions||{},p=c.dir,v=c.date;c._compressWorker(h,d).withStreamInfo("file",{name:l,dir:p,date:v,comment:c.comment||"",unixPermissions:c.unixPermissions,dosPermissions:c.dosPermissions}).pipe(u)}),u.entriesCount=f}catch(l){u.error(l)}return u}},{"../compressions":3,"./ZipFileWorker":8}],10:[function(t,r,e){"use strict";function n(){if(!(this instanceof n))return new n;if(arguments.length)throw new Error("The constructor with parameters has been removed in JSZip 3.0, please check the upgrade guide.");this.files=Object.create(null),this.comment=null,this.root="",this.clone=function(){var i=new n;for(var o in this)typeof this[o]!="function"&&(i[o]=this[o]);return i}}(n.prototype=t("./object")).loadAsync=t("./load"),n.support=t("./support"),n.defaults=t("./defaults"),n.version="3.10.2",n.loadAsync=function(i,o){return new n().loadAsync(i,o)},n.external=t("./external"),r.exports=n},{"./defaults":5,"./external":6,"./load":11,"./object":15,"./support":30}],11:[function(t,r,e){"use strict";var n=t("./utils"),i=t("./external"),o=t("./utf8"),a=t("./zipEntries"),s=t("./stream/Crc32Probe"),u=t("./nodejsUtils");function f(l){return new i.Promise(function(c,h){var d=l.decompressed.getContentWorker().pipe(new s);d.on("error",function(p){h(p)}).on("end",function(){d.streamInfo.crc32!==l.decompressed.crc32?h(new Error("Corrupted zip : CRC32 mismatch")):c()}).resume()})}r.exports=function(l,c){var h=this;return c=n.extend(c||{},{base64:!1,checkCRC32:!1,optimizedBinaryString:!1,createFolders:!1,decodeFileName:o.utf8decode}),u.isNode&&u.isStream(l)?i.Promise.reject(new Error("JSZip can't accept a stream when loading a zip file.")):n.prepareContent("the loaded zip file",l,!0,c.optimizedBinaryString,c.base64).then(function(d){var p=new a(c);return p.load(d),p}).then(function(d){var p=[i.Promise.resolve(d)],v=d.files;if(c.checkCRC32)for(var m=0;m<v.length;m++)p.push(f(v[m]));return i.Promise.all(p)}).then(function(d){for(var p=d.shift(),v=p.files,m=0;m<v.length;m++){var g=v[m],x=g.fileNameStr,F=n.resolve(g.fileNameStr);h.file(F,g.decompressed,{binary:!0,optimizedBinaryString:!0,date:g.date,dir:g.dir,comment:g.fileCommentStr.length?g.fileCommentStr:null,unixPermissions:g.unixPermissions,dosPermissions:g.dosPermissions,createFolders:c.createFolders}),g.dir||(h.file(F).unsafeOriginalName=x)}return p.zipComment.length&&(h.comment=p.zipComment),h})}},{"./external":6,"./nodejsUtils":14,"./stream/Crc32Probe":25,"./utf8":31,"./utils":32,"./zipEntries":33}],12:[function(t,r,e){"use strict";var n=t("../utils"),i=t("../stream/GenericWorker");function o(a,s){i.call(this,"Nodejs stream input adapter for "+a),this._upstreamEnded=!1,this._bindStream(s)}n.inherits(o,i),o.prototype._bindStream=function(a){var s=this;(this._stream=a).pause(),a.on("data",function(u){s.push({data:u,meta:{percent:0}})}).on("error",function(u){s.isPaused?this.generatedError=u:s.error(u)}).on("end",function(){s.isPaused?s._upstreamEnded=!0:s.end()})},o.prototype.pause=function(){return!!i.prototype.pause.call(this)&&(this._stream.pause(),!0)},o.prototype.resume=function(){return!!i.prototype.resume.call(this)&&(this._upstreamEnded?this.end():this._stream.resume(),!0)},r.exports=o},{"../stream/GenericWorker":28,"../utils":32}],13:[function(t,r,e){"use strict";var n=t("readable-stream").Readable;function i(o,a,s){n.call(this,a),this._helper=o;var u=this;o.on("data",function(f,l){u.push(f)||u._helper.pause(),s&&s(l)}).on("error",function(f){u.emit("error",f)}).on("end",function(){u.push(null)})}t("../utils").inherits(i,n),i.prototype._read=function(){this._helper.resume()},r.exports=i},{"../utils":32,"readable-stream":16}],14:[function(t,r,e){"use strict";r.exports={isNode:typeof Buffer<"u",newBufferFrom:function(n,i){if(Buffer.from&&Buffer.from!==Uint8Array.from)return Buffer.from(n,i);if(typeof n=="number")throw new Error('The "data" argument must not be a number');return new Buffer(n,i)},allocBuffer:function(n){if(Buffer.alloc)return Buffer.alloc(n);var i=new Buffer(n);return i.fill(0),i},isBuffer:function(n){return Buffer.isBuffer(n)},isStream:function(n){return n&&typeof n.on=="function"&&typeof n.pause=="function"&&typeof n.resume=="function"}}},{}],15:[function(t,r,e){"use strict";function n(F,C,D){var A,T=o.getTypeOf(C),R=o.extend(D||{},u);R.date=R.date||new Date,R.compression!==null&&(R.compression=R.compression.toUpperCase()),typeof R.unixPermissions=="string"&&(R.unixPermissions=parseInt(R.unixPermissions,8)),R.unixPermissions&&16384&R.unixPermissions&&(R.dir=!0),R.dosPermissions&&16&R.dosPermissions&&(R.dir=!0),R.dir&&(F=v(F)),R.createFolders&&(A=p(F))&&m.call(this,A,!0);var N=T==="string"&&R.binary===!1&&R.base64===!1;D&&D.binary!==void 0||(R.binary=!N),(C instanceof f&&C.uncompressedSize===0||R.dir||!C||C.length===0)&&(R.base64=!1,R.binary=!0,C="",R.compression="STORE",T="string");var k=null;k=C instanceof f||C instanceof a?C:h.isNode&&h.isStream(C)?new d(F,C):o.prepareContent(F,C,R.binary,R.optimizedBinaryString,R.base64);var O=new l(F,k,R);this.files[F]=O}var i=t("./utf8"),o=t("./utils"),a=t("./stream/GenericWorker"),s=t("./stream/StreamHelper"),u=t("./defaults"),f=t("./compressedObject"),l=t("./zipObject"),c=t("./generate"),h=t("./nodejsUtils"),d=t("./nodejs/NodejsStreamInputAdapter"),p=function(F){F.slice(-1)==="/"&&(F=F.substring(0,F.length-1));var C=F.lastIndexOf("/");return 0<C?F.substring(0,C):""},v=function(F){return F.slice(-1)!=="/"&&(F+="/"),F},m=function(F,C){return C=C!==void 0?C:u.createFolders,F=v(F),this.files[F]||n.call(this,F,null,{dir:!0,createFolders:C}),this.files[F]};function g(F){return Object.prototype.toString.call(F)==="[object RegExp]"}var x={load:function(){throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.")},forEach:function(F){var C,D,A;for(C in this.files)A=this.files[C],(D=C.slice(this.root.length,C.length))&&C.slice(0,this.root.length)===this.root&&F(D,A)},filter:function(F){var C=[];return this.forEach(function(D,A){F(D,A)&&C.push(A)}),C},file:function(F,C,D){if(arguments.length!==1)return F=this.root+F,n.call(this,F,C,D),this;if(g(F)){var A=F;return this.filter(function(R,N){return!N.dir&&A.test(R)})}var T=this.files[this.root+F];return T&&!T.dir?T:null},folder:function(F){if(!F)return this;if(g(F))return this.filter(function(T,R){return R.dir&&F.test(T)});var C=this.root+F,D=m.call(this,C),A=this.clone();return A.root=D.name,A},remove:function(F){F=this.root+F;var C=this.files[F];if(C||(F.slice(-1)!=="/"&&(F+="/"),C=this.files[F]),C&&!C.dir)delete this.files[F];else for(var D=this.filter(function(T,R){return R.name.slice(0,F.length)===F}),A=0;A<D.length;A++)delete this.files[D[A].name];return this},generate:function(){throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.")},generateInternalStream:function(F){var C,D={};try{if((D=o.extend(F||{},{streamFiles:!1,compression:"STORE",compressionOptions:null,type:"",platform:"DOS",comment:null,mimeType:"application/zip",encodeFileName:i.utf8encode})).type=D.type.toLowerCase(),D.compression=D.compression.toUpperCase(),D.type==="binarystring"&&(D.type="string"),!D.type)throw new Error("No output type specified.");o.checkSupport(D.type),D.platform!=="darwin"&&D.platform!=="freebsd"&&D.platform!=="linux"&&D.platform!=="sunos"||(D.platform="UNIX"),D.platform==="win32"&&(D.platform="DOS");var A=D.comment||this.comment||"";C=c.generateWorker(this,D,A)}catch(T){(C=new a("error")).error(T)}return new s(C,D.type||"string",D.mimeType)},generateAsync:function(F,C){return this.generateInternalStream(F).accumulate(C)},generateNodeStream:function(F,C){return(F=F||{}).type||(F.type="nodebuffer"),this.generateInternalStream(F).toNodejsStream(C)}};r.exports=x},{"./compressedObject":2,"./defaults":5,"./generate":9,"./nodejs/NodejsStreamInputAdapter":12,"./nodejsUtils":14,"./stream/GenericWorker":28,"./stream/StreamHelper":29,"./utf8":31,"./utils":32,"./zipObject":35}],16:[function(t,r,e){"use strict";r.exports=t("stream")},{stream:void 0}],17:[function(t,r,e){"use strict";var n=t("./DataReader");function i(o){n.call(this,o);for(var a=0;a<this.data.length;a++)o[a]=255&o[a]}t("../utils").inherits(i,n),i.prototype.byteAt=function(o){return this.data[this.zero+o]},i.prototype.lastIndexOfSignature=function(o){for(var a=o.charCodeAt(0),s=o.charCodeAt(1),u=o.charCodeAt(2),f=o.charCodeAt(3),l=this.length-4;0<=l;--l)if(this.data[l]===a&&this.data[l+1]===s&&this.data[l+2]===u&&this.data[l+3]===f)return l-this.zero;return-1},i.prototype.readAndCheckSignature=function(o){var a=o.charCodeAt(0),s=o.charCodeAt(1),u=o.charCodeAt(2),f=o.charCodeAt(3),l=this.readData(4);return a===l[0]&&s===l[1]&&u===l[2]&&f===l[3]},i.prototype.readData=function(o){if(this.checkOffset(o),o===0)return[];var a=this.data.slice(this.zero+this.index,this.zero+this.index+o);return this.index+=o,a},r.exports=i},{"../utils":32,"./DataReader":18}],18:[function(t,r,e){"use strict";var n=t("../utils");function i(o){this.data=o,this.length=o.length,this.index=0,this.zero=0}i.prototype={checkOffset:function(o){this.checkIndex(this.index+o)},checkIndex:function(o){if(this.length<this.zero+o||o<0)throw new Error("End of data reached (data length = "+this.length+", asked index = "+o+"). Corrupted zip ?")},setIndex:function(o){this.checkIndex(o),this.index=o},skip:function(o){this.setIndex(this.index+o)},byteAt:function(){},readInt:function(o){var a,s=0;for(this.checkOffset(o),a=this.index+o-1;a>=this.index;a--)s=(s<<8)+this.byteAt(a);return this.index+=o,s},readString:function(o){return n.transformTo("string",this.readData(o))},readData:function(){},lastIndexOfSignature:function(){},readAndCheckSignature:function(){},readDate:function(){var o=this.readInt(4);return new Date(Date.UTC(1980+(o>>25&127),(o>>21&15)-1,o>>16&31,o>>11&31,o>>5&63,(31&o)<<1))}},r.exports=i},{"../utils":32}],19:[function(t,r,e){"use strict";var n=t("./Uint8ArrayReader");function i(o){n.call(this,o)}t("../utils").inherits(i,n),i.prototype.readData=function(o){this.checkOffset(o);var a=this.data.slice(this.zero+this.index,this.zero+this.index+o);return this.index+=o,a},r.exports=i},{"../utils":32,"./Uint8ArrayReader":21}],20:[function(t,r,e){"use strict";var n=t("./DataReader");function i(o){n.call(this,o)}t("../utils").inherits(i,n),i.prototype.byteAt=function(o){return this.data.charCodeAt(this.zero+o)},i.prototype.lastIndexOfSignature=function(o){return this.data.lastIndexOf(o)-this.zero},i.prototype.readAndCheckSignature=function(o){return o===this.readData(4)},i.prototype.readData=function(o){this.checkOffset(o);var a=this.data.slice(this.zero+this.index,this.zero+this.index+o);return this.index+=o,a},r.exports=i},{"../utils":32,"./DataReader":18}],21:[function(t,r,e){"use strict";var n=t("./ArrayReader");function i(o){n.call(this,o)}t("../utils").inherits(i,n),i.prototype.readData=function(o){if(this.checkOffset(o),o===0)return new Uint8Array(0);var a=this.data.subarray(this.zero+this.index,this.zero+this.index+o);return this.index+=o,a},r.exports=i},{"../utils":32,"./ArrayReader":17}],22:[function(t,r,e){"use strict";var n=t("../utils"),i=t("../support"),o=t("./ArrayReader"),a=t("./StringReader"),s=t("./NodeBufferReader"),u=t("./Uint8ArrayReader");r.exports=function(f){var l=n.getTypeOf(f);return n.checkSupport(l),l!=="string"||i.uint8array?l==="nodebuffer"?new s(f):i.uint8array?new u(n.transformTo("uint8array",f)):new o(n.transformTo("array",f)):new a(f)}},{"../support":30,"../utils":32,"./ArrayReader":17,"./NodeBufferReader":19,"./StringReader":20,"./Uint8ArrayReader":21}],23:[function(t,r,e){"use strict";e.LOCAL_FILE_HEADER="PK",e.CENTRAL_FILE_HEADER="PK",e.CENTRAL_DIRECTORY_END="PK",e.ZIP64_CENTRAL_DIRECTORY_LOCATOR="PK\x07",e.ZIP64_CENTRAL_DIRECTORY_END="PK",e.DATA_DESCRIPTOR="PK\x07\b"},{}],24:[function(t,r,e){"use strict";var n=t("./GenericWorker"),i=t("../utils");function o(a){n.call(this,"ConvertWorker to "+a),this.destType=a}i.inherits(o,n),o.prototype.processChunk=function(a){this.push({data:i.transformTo(this.destType,a.data),meta:a.meta})},r.exports=o},{"../utils":32,"./GenericWorker":28}],25:[function(t,r,e){"use strict";var n=t("./GenericWorker"),i=t("../crc32");function o(){n.call(this,"Crc32Probe"),this.withStreamInfo("crc32",0)}t("../utils").inherits(o,n),o.prototype.processChunk=function(a){this.streamInfo.crc32=i(a.data,this.streamInfo.crc32||0),this.push(a)},r.exports=o},{"../crc32":4,"../utils":32,"./GenericWorker":28}],26:[function(t,r,e){"use strict";var n=t("../utils"),i=t("./GenericWorker");function o(a){i.call(this,"DataLengthProbe for "+a),this.propName=a,this.withStreamInfo(a,0)}n.inherits(o,i),o.prototype.processChunk=function(a){if(a){var s=this.streamInfo[this.propName]||0;this.streamInfo[this.propName]=s+a.data.length}i.prototype.processChunk.call(this,a)},r.exports=o},{"../utils":32,"./GenericWorker":28}],27:[function(t,r,e){"use strict";var n=t("../utils"),i=t("./GenericWorker");function o(a){i.call(this,"DataWorker");var s=this;this.dataIsReady=!1,this.index=0,this.max=0,this.data=null,this.type="",this._tickScheduled=!1,a.then(function(u){s.dataIsReady=!0,s.data=u,s.max=u&&u.length||0,s.type=n.getTypeOf(u),s.isPaused||s._tickAndRepeat()},function(u){s.error(u)})}n.inherits(o,i),o.prototype.cleanUp=function(){i.prototype.cleanUp.call(this),this.data=null},o.prototype.resume=function(){return!!i.prototype.resume.call(this)&&(!this._tickScheduled&&this.dataIsReady&&(this._tickScheduled=!0,n.delay(this._tickAndRepeat,[],this)),!0)},o.prototype._tickAndRepeat=function(){this._tickScheduled=!1,this.isPaused||this.isFinished||(this._tick(),this.isFinished||(n.delay(this._tickAndRepeat,[],this),this._tickScheduled=!0))},o.prototype._tick=function(){if(this.isPaused||this.isFinished)return!1;var a=null,s=Math.min(this.max,this.index+16384);if(this.index>=this.max)return this.end();switch(this.type){case"string":a=this.data.substring(this.index,s);break;case"uint8array":a=this.data.subarray(this.index,s);break;case"array":case"nodebuffer":a=this.data.slice(this.index,s)}return this.index=s,this.push({data:a,meta:{percent:this.max?this.index/this.max*100:0}})},r.exports=o},{"../utils":32,"./GenericWorker":28}],28:[function(t,r,e){"use strict";function n(i){this.name=i||"default",this.streamInfo={},this.generatedError=null,this.extraStreamInfo={},this.isPaused=!0,this.isFinished=!1,this.isLocked=!1,this._listeners={data:[],end:[],error:[]},this.previous=null}n.prototype={push:function(i){this.emit("data",i)},end:function(){if(this.isFinished)return!1;this.flush();try{this.emit("end"),this.cleanUp(),this.isFinished=!0}catch(i){this.emit("error",i)}return!0},error:function(i){return!this.isFinished&&(this.isPaused?this.generatedError=i:(this.isFinished=!0,this.emit("error",i),this.previous&&this.previous.error(i),this.cleanUp()),!0)},on:function(i,o){return this._listeners[i].push(o),this},cleanUp:function(){this.streamInfo=this.generatedError=this.extraStreamInfo=null,this._listeners=[]},emit:function(i,o){if(this._listeners[i])for(var a=0;a<this._listeners[i].length;a++)this._listeners[i][a].call(this,o)},pipe:function(i){return i.registerPrevious(this)},registerPrevious:function(i){if(this.isLocked)throw new Error("The stream '"+this+"' has already been used.");this.streamInfo=i.streamInfo,this.mergeStreamInfo(),this.previous=i;var o=this;return i.on("data",function(a){o.processChunk(a)}),i.on("end",function(){o.end()}),i.on("error",function(a){o.error(a)}),this},pause:function(){return!this.isPaused&&!this.isFinished&&(this.isPaused=!0,this.previous&&this.previous.pause(),!0)},resume:function(){if(!this.isPaused||this.isFinished)return!1;var i=this.isPaused=!1;return this.generatedError&&(this.error(this.generatedError),i=!0),this.previous&&this.previous.resume(),!i},flush:function(){},processChunk:function(i){this.push(i)},withStreamInfo:function(i,o){return this.extraStreamInfo[i]=o,this.mergeStreamInfo(),this},mergeStreamInfo:function(){for(var i in this.extraStreamInfo)Object.prototype.hasOwnProperty.call(this.extraStreamInfo,i)&&(this.streamInfo[i]=this.extraStreamInfo[i])},lock:function(){if(this.isLocked)throw new Error("The stream '"+this+"' has already been used.");this.isLocked=!0,this.previous&&this.previous.lock()},toString:function(){var i="Worker "+this.name;return this.previous?this.previous+" -> "+i:i}},r.exports=n},{}],29:[function(t,r,e){"use strict";var n=t("../utils"),i=t("./ConvertWorker"),o=t("./GenericWorker"),a=t("../base64"),s=t("../support"),u=t("../external"),f=null;if(s.nodestream)try{f=t("../nodejs/NodejsStreamOutputAdapter")}catch{}function l(h,d){return new u.Promise(function(p,v){var m=[],g=h._internalType,x=h._outputType,F=h._mimeType;h.on("data",function(C,D){m.push(C),d&&d(D)}).on("error",function(C){m=[],v(C)}).on("end",function(){try{var C=(function(D,A,T){switch(D){case"blob":return n.newBlob(n.transformTo("arraybuffer",A),T);case"base64":return a.encode(A);default:return n.transformTo(D,A)}})(x,(function(D,A){var T,R=0,N=null,k=0;for(T=0;T<A.length;T++)k+=A[T].length;switch(D){case"string":return A.join("");case"array":return Array.prototype.concat.apply([],A);case"uint8array":for(N=new Uint8Array(k),T=0;T<A.length;T++)N.set(A[T],R),R+=A[T].length;return N;case"nodebuffer":return Buffer.concat(A);default:throw new Error("concat : unsupported type '"+D+"'")}})(g,m),F);p(C)}catch(D){v(D)}m=[]}).resume()})}function c(h,d,p){var v=d;switch(d){case"blob":case"arraybuffer":v="uint8array";break;case"base64":v="string"}try{this._internalType=v,this._outputType=d,this._mimeType=p,n.checkSupport(v),this._worker=h.pipe(new i(v)),h.lock()}catch(m){this._worker=new o("error"),this._worker.error(m)}}c.prototype={accumulate:function(h){return l(this,h)},on:function(h,d){var p=this;return h==="data"?this._worker.on(h,function(v){d.call(p,v.data,v.meta)}):this._worker.on(h,function(){n.delay(d,arguments,p)}),this},resume:function(){return n.delay(this._worker.resume,[],this._worker),this},pause:function(){return this._worker.pause(),this},toNodejsStream:function(h){if(n.checkSupport("nodestream"),this._outputType!=="nodebuffer")throw new Error(this._outputType+" is not supported by this method");return new f(this,{objectMode:this._outputType!=="nodebuffer"},h)}},r.exports=c},{"../base64":1,"../external":6,"../nodejs/NodejsStreamOutputAdapter":13,"../support":30,"../utils":32,"./ConvertWorker":24,"./GenericWorker":28}],30:[function(t,r,e){"use strict";if(e.base64=!0,e.array=!0,e.string=!0,e.arraybuffer=typeof ArrayBuffer<"u"&&typeof Uint8Array<"u",e.nodebuffer=typeof Buffer<"u",e.uint8array=typeof Uint8Array<"u",typeof ArrayBuffer>"u")e.blob=!1;else{var n=new ArrayBuffer(0);try{e.blob=new Blob([n],{type:"application/zip"}).size===0}catch{try{var i=new(self.BlobBuilder||self.WebKitBlobBuilder||self.MozBlobBuilder||self.MSBlobBuilder);i.append(n),e.blob=i.getBlob("application/zip").size===0}catch{e.blob=!1}}}try{e.nodestream=!!t("readable-stream").Readable}catch{e.nodestream=!1}},{"readable-stream":16}],31:[function(t,r,e){"use strict";for(var n=t("./utils"),i=t("./support"),o=t("./nodejsUtils"),a=t("./stream/GenericWorker"),s=new Array(256),u=0;u<256;u++)s[u]=252<=u?6:248<=u?5:240<=u?4:224<=u?3:192<=u?2:1;s[254]=s[254]=1;function f(){a.call(this,"utf-8 decode"),this.leftOver=null}function l(){a.call(this,"utf-8 encode")}e.utf8encode=function(c){return i.nodebuffer?o.newBufferFrom(c,"utf-8"):(function(h){var d,p,v,m,g,x=h.length,F=0;for(m=0;m<x;m++)(64512&(p=h.charCodeAt(m)))==55296&&m+1<x&&(64512&(v=h.charCodeAt(m+1)))==56320&&(p=65536+(p-55296<<10)+(v-56320),m++),F+=p<128?1:p<2048?2:p<65536?3:4;for(d=i.uint8array?new Uint8Array(F):new Array(F),m=g=0;g<F;m++)(64512&(p=h.charCodeAt(m)))==55296&&m+1<x&&(64512&(v=h.charCodeAt(m+1)))==56320&&(p=65536+(p-55296<<10)+(v-56320),m++),p<128?d[g++]=p:(p<2048?d[g++]=192|p>>>6:(p<65536?d[g++]=224|p>>>12:(d[g++]=240|p>>>18,d[g++]=128|p>>>12&63),d[g++]=128|p>>>6&63),d[g++]=128|63&p);return d})(c)},e.utf8decode=function(c){return i.nodebuffer?n.transformTo("nodebuffer",c).toString("utf-8"):(function(h){var d,p,v,m,g=h.length,x=new Array(2*g);for(d=p=0;d<g;)if((v=h[d++])<128)x[p++]=v;else if(4<(m=s[v]))x[p++]=65533,d+=m-1;else{for(v&=m===2?31:m===3?15:7;1<m&&d<g;)v=v<<6|63&h[d++],m--;1<m?x[p++]=65533:v<65536?x[p++]=v:(v-=65536,x[p++]=55296|v>>10&1023,x[p++]=56320|1023&v)}return x.length!==p&&(x.subarray?x=x.subarray(0,p):x.length=p),n.applyFromCharCode(x)})(c=n.transformTo(i.uint8array?"uint8array":"array",c))},n.inherits(f,a),f.prototype.processChunk=function(c){var h=n.transformTo(i.uint8array?"uint8array":"array",c.data);if(this.leftOver&&this.leftOver.length){if(i.uint8array){var d=h;(h=new Uint8Array(d.length+this.leftOver.length)).set(this.leftOver,0),h.set(d,this.leftOver.length)}else h=this.leftOver.concat(h);this.leftOver=null}var p=(function(m,g){var x;for((g=g||m.length)>m.length&&(g=m.length),x=g-1;0<=x&&(192&m[x])==128;)x--;return x<0||x===0?g:x+s[m[x]]>g?x:g})(h),v=h;p!==h.length&&(i.uint8array?(v=h.subarray(0,p),this.leftOver=h.subarray(p,h.length)):(v=h.slice(0,p),this.leftOver=h.slice(p,h.length))),this.push({data:e.utf8decode(v),meta:c.meta})},f.prototype.flush=function(){this.leftOver&&this.leftOver.length&&(this.push({data:e.utf8decode(this.leftOver),meta:{}}),this.leftOver=null)},e.Utf8DecodeWorker=f,n.inherits(l,a),l.prototype.processChunk=function(c){this.push({data:e.utf8encode(c.data),meta:c.meta})},e.Utf8EncodeWorker=l},{"./nodejsUtils":14,"./stream/GenericWorker":28,"./support":30,"./utils":32}],32:[function(t,r,e){"use strict";var n=t("./support"),i=t("./base64"),o=t("./nodejsUtils"),a=t("./external");function s(d){return d}function u(d,p){for(var v=0;v<d.length;++v)p[v]=255&d.charCodeAt(v);return p}t("setimmediate"),e.newBlob=function(d,p){e.checkSupport("blob");try{return new Blob([d],{type:p})}catch{try{var v=new(self.BlobBuilder||self.WebKitBlobBuilder||self.MozBlobBuilder||self.MSBlobBuilder);return v.append(d),v.getBlob(p)}catch{throw new Error("Bug : can't construct the Blob.")}}};var f={stringifyByChunk:function(d,p,v){var m=[],g=0,x=d.length;if(x<=v)return String.fromCharCode.apply(null,d);for(;g<x;)p==="array"||p==="nodebuffer"?m.push(String.fromCharCode.apply(null,d.slice(g,Math.min(g+v,x)))):m.push(String.fromCharCode.apply(null,d.subarray(g,Math.min(g+v,x)))),g+=v;return m.join("")},stringifyByChar:function(d){for(var p="",v=0;v<d.length;v++)p+=String.fromCharCode(d[v]);return p},applyCanBeUsed:{uint8array:(function(){try{return n.uint8array&&String.fromCharCode.apply(null,new Uint8Array(1)).length===1}catch{return!1}})(),nodebuffer:(function(){try{return n.nodebuffer&&String.fromCharCode.apply(null,o.allocBuffer(1)).length===1}catch{return!1}})()}};function l(d){var p=65536,v=e.getTypeOf(d),m=!0;if(v==="uint8array"?m=f.applyCanBeUsed.uint8array:v==="nodebuffer"&&(m=f.applyCanBeUsed.nodebuffer),m)for(;1<p;)try{return f.stringifyByChunk(d,v,p)}catch{p=Math.floor(p/2)}return f.stringifyByChar(d)}function c(d,p){for(var v=0;v<d.length;v++)p[v]=d[v];return p}e.applyFromCharCode=l;var h={};h.string={string:s,array:function(d){return u(d,new Array(d.length))},arraybuffer:function(d){return h.string.uint8array(d).buffer},uint8array:function(d){return u(d,new Uint8Array(d.length))},nodebuffer:function(d){return u(d,o.allocBuffer(d.length))}},h.array={string:l,array:s,arraybuffer:function(d){return new Uint8Array(d).buffer},uint8array:function(d){return new Uint8Array(d)},nodebuffer:function(d){return o.newBufferFrom(d)}},h.arraybuffer={string:function(d){return l(new Uint8Array(d))},array:function(d){return c(new Uint8Array(d),new Array(d.byteLength))},arraybuffer:s,uint8array:function(d){return new Uint8Array(d)},nodebuffer:function(d){return o.newBufferFrom(new Uint8Array(d))}},h.uint8array={string:l,array:function(d){return c(d,new Array(d.length))},arraybuffer:function(d){return d.buffer},uint8array:s,nodebuffer:function(d){return o.newBufferFrom(d)}},h.nodebuffer={string:l,array:function(d){return c(d,new Array(d.length))},arraybuffer:function(d){return h.nodebuffer.uint8array(d).buffer},uint8array:function(d){return c(d,new Uint8Array(d.length))},nodebuffer:s},e.transformTo=function(d,p){if(p=p||"",!d)return p;e.checkSupport(d);var v=e.getTypeOf(p);return h[v][d](p)},e.resolve=function(d){for(var p=d.split("/"),v=[],m=0;m<p.length;m++){var g=p[m];g==="."||g===""&&m!==0&&m!==p.length-1||(g===".."?v.pop():v.push(g))}return v.join("/")},e.getTypeOf=function(d){if(typeof d=="string")return"string";var p=Object.prototype.toString.call(d);return p==="[object Array]"?"array":n.nodebuffer&&o.isBuffer(d)?"nodebuffer":n.uint8array&&p==="[object Uint8Array]"?"uint8array":n.arraybuffer&&p==="[object ArrayBuffer]"?"arraybuffer":void 0},e.checkSupport=function(d){if(!n[d.toLowerCase()])throw new Error(d+" is not supported by this platform")},e.MAX_VALUE_16BITS=65535,e.MAX_VALUE_32BITS=-1,e.pretty=function(d){var p,v,m="";for(v=0;v<(d||"").length;v++)m+="\\x"+((p=d.charCodeAt(v))<16?"0":"")+p.toString(16).toUpperCase();return m},e.delay=function(d,p,v){setImmediate(function(){d.apply(v||null,p||[])})},e.inherits=function(d,p){function v(){}v.prototype=p.prototype,d.prototype=new v},e.extend=function(){var d,p,v={};for(d=0;d<arguments.length;d++)for(p in arguments[d])Object.prototype.hasOwnProperty.call(arguments[d],p)&&v[p]===void 0&&(v[p]=arguments[d][p]);return v},e.prepareContent=function(d,p,v,m,g){return a.Promise.resolve(p).then(function(x){return n.blob&&(x instanceof Blob||["[object File]","[object Blob]"].indexOf(Object.prototype.toString.call(x))!==-1)?Blob.prototype.arrayBuffer!==void 0?x.arrayBuffer():typeof FileReader<"u"?new a.Promise(function(F,C){var D=new FileReader;D.onload=function(A){F(A.target.result)},D.onerror=function(A){C(A.target.error)},D.readAsArrayBuffer(x)}):a.Promise.reject(new Error(d+" is a Blob, but we have no way of reading it.")):x}).then(function(x){var F=e.getTypeOf(x);return F?(F==="arraybuffer"?x=e.transformTo("uint8array",x):F==="string"&&(g?x=i.decode(x):v&&m!==!0&&(x=(function(C){return u(C,n.uint8array?new Uint8Array(C.length):new Array(C.length))})(x))),x):a.Promise.reject(new Error("Can't read the data of '"+d+"'. Is it in a supported JavaScript type (String, Blob, ArrayBuffer, etc) ?"))})}},{"./base64":1,"./external":6,"./nodejsUtils":14,"./support":30,setimmediate:54}],33:[function(t,r,e){"use strict";var n=t("./reader/readerFor"),i=t("./utils"),o=t("./signature"),a=t("./zipEntry"),s=t("./support");function u(f){this.files=[],this.loadOptions=f}u.prototype={checkSignature:function(f){if(!this.reader.readAndCheckSignature(f)){this.reader.index-=4;var l=this.reader.readString(4);throw new Error("Corrupted zip or bug: unexpected signature ("+i.pretty(l)+", expected "+i.pretty(f)+")")}},isSignature:function(f,l){var c=this.reader.index;this.reader.setIndex(f);var h=this.reader.readString(4)===l;return this.reader.setIndex(c),h},readBlockEndOfCentral:function(){this.diskNumber=this.reader.readInt(2),this.diskWithCentralDirStart=this.reader.readInt(2),this.centralDirRecordsOnThisDisk=this.reader.readInt(2),this.centralDirRecords=this.reader.readInt(2),this.centralDirSize=this.reader.readInt(4),this.centralDirOffset=this.reader.readInt(4),this.zipCommentLength=this.reader.readInt(2);var f=this.reader.readData(this.zipCommentLength),l=s.uint8array?"uint8array":"array",c=i.transformTo(l,f);this.zipComment=this.loadOptions.decodeFileName(c)},readBlockZip64EndOfCentral:function(){this.zip64EndOfCentralSize=this.reader.readInt(8),this.reader.skip(4),this.diskNumber=this.reader.readInt(4),this.diskWithCentralDirStart=this.reader.readInt(4),this.centralDirRecordsOnThisDisk=this.reader.readInt(8),this.centralDirRecords=this.reader.readInt(8),this.centralDirSize=this.reader.readInt(8),this.centralDirOffset=this.reader.readInt(8),this.zip64ExtensibleData={};for(var f,l,c,h=this.zip64EndOfCentralSize-44;0<h;)f=this.reader.readInt(2),l=this.reader.readInt(4),c=this.reader.readData(l),this.zip64ExtensibleData[f]={id:f,length:l,value:c}},readBlockZip64EndOfCentralLocator:function(){if(this.diskWithZip64CentralDirStart=this.reader.readInt(4),this.relativeOffsetEndOfZip64CentralDir=this.reader.readInt(8),this.disksCount=this.reader.readInt(4),1<this.disksCount)throw new Error("Multi-volumes zip are not supported")},readLocalFiles:function(){var f,l;for(f=0;f<this.files.length;f++)l=this.files[f],this.reader.setIndex(l.localHeaderOffset),this.checkSignature(o.LOCAL_FILE_HEADER),l.readLocalPart(this.reader),l.handleUTF8(),l.processAttributes()},readCentralDir:function(){var f;for(this.reader.setIndex(this.centralDirOffset);this.reader.readAndCheckSignature(o.CENTRAL_FILE_HEADER);)(f=new a({zip64:this.zip64},this.loadOptions)).readCentralPart(this.reader),this.files.push(f);if(this.centralDirRecords!==this.files.length&&this.centralDirRecords!==0&&this.files.length===0)throw new Error("Corrupted zip or bug: expected "+this.centralDirRecords+" records in central dir, got "+this.files.length)},readEndOfCentral:function(){var f=this.reader.lastIndexOfSignature(o.CENTRAL_DIRECTORY_END);if(f<0)throw this.isSignature(0,o.LOCAL_FILE_HEADER)?new Error("Corrupted zip: can't find end of central directory"):new Error("Can't find end of central directory : is this a zip file ? If it is, see https://stuk.github.io/jszip/documentation/howto/read_zip.html");this.reader.setIndex(f);var l=f;if(this.checkSignature(o.CENTRAL_DIRECTORY_END),this.readBlockEndOfCentral(),this.diskNumber===i.MAX_VALUE_16BITS||this.diskWithCentralDirStart===i.MAX_VALUE_16BITS||this.centralDirRecordsOnThisDisk===i.MAX_VALUE_16BITS||this.centralDirRecords===i.MAX_VALUE_16BITS||this.centralDirSize===i.MAX_VALUE_32BITS||this.centralDirOffset===i.MAX_VALUE_32BITS){if(this.zip64=!0,(f=this.reader.lastIndexOfSignature(o.ZIP64_CENTRAL_DIRECTORY_LOCATOR))<0)throw new Error("Corrupted zip: can't find the ZIP64 end of central directory locator");if(this.reader.setIndex(f),this.checkSignature(o.ZIP64_CENTRAL_DIRECTORY_LOCATOR),this.readBlockZip64EndOfCentralLocator(),!this.isSignature(this.relativeOffsetEndOfZip64CentralDir,o.ZIP64_CENTRAL_DIRECTORY_END)&&(this.relativeOffsetEndOfZip64CentralDir=this.reader.lastIndexOfSignature(o.ZIP64_CENTRAL_DIRECTORY_END),this.relativeOffsetEndOfZip64CentralDir<0))throw new Error("Corrupted zip: can't find the ZIP64 end of central directory");this.reader.setIndex(this.relativeOffsetEndOfZip64CentralDir),this.checkSignature(o.ZIP64_CENTRAL_DIRECTORY_END),this.readBlockZip64EndOfCentral()}var c=this.centralDirOffset+this.centralDirSize;this.zip64&&(c+=20,c+=12+this.zip64EndOfCentralSize);var h=l-c;if(0<h)this.isSignature(l,o.CENTRAL_FILE_HEADER)||(this.reader.zero=h);else if(h<0)throw new Error("Corrupted zip: missing "+Math.abs(h)+" bytes.")},prepareReader:function(f){this.reader=n(f)},load:function(f){this.prepareReader(f),this.readEndOfCentral(),this.readCentralDir(),this.readLocalFiles()}},r.exports=u},{"./reader/readerFor":22,"./signature":23,"./support":30,"./utils":32,"./zipEntry":34}],34:[function(t,r,e){"use strict";var n=t("./reader/readerFor"),i=t("./utils"),o=t("./compressedObject"),a=t("./crc32"),s=t("./utf8"),u=t("./compressions"),f=t("./support");function l(c,h){this.options=c,this.loadOptions=h}l.prototype={isEncrypted:function(){return(1&this.bitFlag)==1},useUTF8:function(){return(2048&this.bitFlag)==2048},readLocalPart:function(c){var h,d;if(c.skip(22),this.fileNameLength=c.readInt(2),d=c.readInt(2),this.fileName=c.readData(this.fileNameLength),c.skip(d),this.compressedSize===-1||this.uncompressedSize===-1)throw new Error("Bug or corrupted zip : didn't get enough information from the central directory (compressedSize === -1 || uncompressedSize === -1)");if((h=(function(p){for(var v in u)if(Object.prototype.hasOwnProperty.call(u,v)&&u[v].magic===p)return u[v];return null})(this.compressionMethod))===null)throw new Error("Corrupted zip : compression "+i.pretty(this.compressionMethod)+" unknown (inner file : "+i.transformTo("string",this.fileName)+")");this.decompressed=new o(this.compressedSize,this.uncompressedSize,this.crc32,h,c.readData(this.compressedSize))},readCentralPart:function(c){this.versionMadeBy=c.readInt(2),c.skip(2),this.bitFlag=c.readInt(2),this.compressionMethod=c.readString(2),this.date=c.readDate(),this.crc32=c.readInt(4),this.compressedSize=c.readInt(4),this.uncompressedSize=c.readInt(4);var h=c.readInt(2);if(this.extraFieldsLength=c.readInt(2),this.fileCommentLength=c.readInt(2),this.diskNumberStart=c.readInt(2),this.internalFileAttributes=c.readInt(2),this.externalFileAttributes=c.readInt(4),this.localHeaderOffset=c.readInt(4),this.isEncrypted())throw new Error("Encrypted zip are not supported");c.skip(h),this.readExtraFields(c),this.parseZIP64ExtraField(c),this.fileComment=c.readData(this.fileCommentLength)},processAttributes:function(){this.unixPermissions=null,this.dosPermissions=null;var c=this.versionMadeBy>>8;this.dir=!!(16&this.externalFileAttributes),c==0&&(this.dosPermissions=63&this.externalFileAttributes),c==3&&(this.unixPermissions=this.externalFileAttributes>>16&65535),this.dir||this.fileNameStr.slice(-1)!=="/"||(this.dir=!0)},parseZIP64ExtraField:function(){if(this.extraFields[1]){var c=n(this.extraFields[1].value);this.uncompressedSize===i.MAX_VALUE_32BITS&&(this.uncompressedSize=c.readInt(8)),this.compressedSize===i.MAX_VALUE_32BITS&&(this.compressedSize=c.readInt(8)),this.localHeaderOffset===i.MAX_VALUE_32BITS&&(this.localHeaderOffset=c.readInt(8)),this.diskNumberStart===i.MAX_VALUE_32BITS&&(this.diskNumberStart=c.readInt(4))}},readExtraFields:function(c){var h,d,p,v=c.index+this.extraFieldsLength;for(this.extraFields||(this.extraFields={});c.index+4<v;)h=c.readInt(2),d=c.readInt(2),p=c.readData(d),this.extraFields[h]={id:h,length:d,value:p};c.setIndex(v)},handleUTF8:function(){var c=f.uint8array?"uint8array":"array";if(this.useUTF8())this.fileNameStr=s.utf8decode(this.fileName),this.fileCommentStr=s.utf8decode(this.fileComment);else{var h=this.findExtraFieldUnicodePath();if(h!==null)this.fileNameStr=h;else{var d=i.transformTo(c,this.fileName);this.fileNameStr=this.loadOptions.decodeFileName(d)}var p=this.findExtraFieldUnicodeComment();if(p!==null)this.fileCommentStr=p;else{var v=i.transformTo(c,this.fileComment);this.fileCommentStr=this.loadOptions.decodeFileName(v)}}},findExtraFieldUnicodePath:function(){var c=this.extraFields[28789];if(c){var h=n(c.value);return h.readInt(1)!==1||a(this.fileName)!==h.readInt(4)?null:s.utf8decode(h.readData(c.length-5))}return null},findExtraFieldUnicodeComment:function(){var c=this.extraFields[25461];if(c){var h=n(c.value);return h.readInt(1)!==1||a(this.fileComment)!==h.readInt(4)?null:s.utf8decode(h.readData(c.length-5))}return null}},r.exports=l},{"./compressedObject":2,"./compressions":3,"./crc32":4,"./reader/readerFor":22,"./support":30,"./utf8":31,"./utils":32}],35:[function(t,r,e){"use strict";function n(h,d,p){this.name=h,this.dir=p.dir,this.date=p.date,this.comment=p.comment,this.unixPermissions=p.unixPermissions,this.dosPermissions=p.dosPermissions,this._data=d,this._dataBinary=p.binary,this.options={compression:p.compression,compressionOptions:p.compressionOptions}}var i=t("./stream/StreamHelper"),o=t("./stream/DataWorker"),a=t("./utf8"),s=t("./compressedObject"),u=t("./stream/GenericWorker");n.prototype={internalStream:function(h){var d=null,p="string";try{if(!h)throw new Error("No output type specified.");var v=(p=h.toLowerCase())==="string"||p==="text";p!=="binarystring"&&p!=="text"||(p="string"),d=this._decompressWorker();var m=!this._dataBinary;m&&!v&&(d=d.pipe(new a.Utf8EncodeWorker)),!m&&v&&(d=d.pipe(new a.Utf8DecodeWorker))}catch(g){(d=new u("error")).error(g)}return new i(d,p,"")},async:function(h,d){return this.internalStream(h).accumulate(d)},nodeStream:function(h,d){return this.internalStream(h||"nodebuffer").toNodejsStream(d)},_compressWorker:function(h,d){if(this._data instanceof s&&this._data.compression.magic===h.magic)return this._data.getCompressedWorker();var p=this._decompressWorker();return this._dataBinary||(p=p.pipe(new a.Utf8EncodeWorker)),s.createWorkerFrom(p,h,d)},_decompressWorker:function(){return this._data instanceof s?this._data.getContentWorker():this._data instanceof u?this._data:new o(this._data)}};for(var f=["asText","asBinary","asNodeBuffer","asUint8Array","asArrayBuffer"],l=function(){throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.")},c=0;c<f.length;c++)n.prototype[f[c]]=l;r.exports=n},{"./compressedObject":2,"./stream/DataWorker":27,"./stream/GenericWorker":28,"./stream/StreamHelper":29,"./utf8":31}],36:[function(t,r,e){(function(n){"use strict";var i,o,a=n.MutationObserver||n.WebKitMutationObserver;if(a){var s=0,u=new a(h),f=n.document.createTextNode("");u.observe(f,{characterData:!0}),i=function(){f.data=s=++s%2}}else if(n.setImmediate||n.MessageChannel===void 0)i="document"in n&&"onreadystatechange"in n.document.createElement("script")?function(){var d=n.document.createElement("script");d.onreadystatechange=function(){h(),d.onreadystatechange=null,d.parentNode.removeChild(d),d=null},n.document.documentElement.appendChild(d)}:function(){setTimeout(h,0)};else{var l=new n.MessageChannel;l.port1.onmessage=h,i=function(){l.port2.postMessage(0)}}var c=[];function h(){var d,p;o=!0;for(var v=c.length;v;){for(p=c,c=[],d=-1;++d<v;)p[d]();v=c.length}o=!1}r.exports=function(d){c.push(d)!==1||o||i()}}).call(this,typeof global<"u"?global:typeof self<"u"?self:typeof window<"u"?window:{})},{}],37:[function(t,r,e){"use strict";var n=t("immediate");function i(){}var o={},a=["REJECTED"],s=["FULFILLED"],u=["PENDING"];function f(v){if(typeof v!="function")throw new TypeError("resolver must be a function");this.state=u,this.queue=[],this.outcome=void 0,v!==i&&d(this,v)}function l(v,m,g){this.promise=v,typeof m=="function"&&(this.onFulfilled=m,this.callFulfilled=this.otherCallFulfilled),typeof g=="function"&&(this.onRejected=g,this.callRejected=this.otherCallRejected)}function c(v,m,g){n(function(){var x;try{x=m(g)}catch(F){return o.reject(v,F)}x===v?o.reject(v,new TypeError("Cannot resolve promise with itself")):o.resolve(v,x)})}function h(v){var m=v&&v.then;if(v&&(typeof v=="object"||typeof v=="function")&&typeof m=="function")return function(){m.apply(v,arguments)}}function d(v,m){var g=!1;function x(D){g||(g=!0,o.reject(v,D))}function F(D){g||(g=!0,o.resolve(v,D))}var C=p(function(){m(F,x)});C.status==="error"&&x(C.value)}function p(v,m){var g={};try{g.value=v(m),g.status="success"}catch(x){g.status="error",g.value=x}return g}(r.exports=f).prototype.finally=function(v){if(typeof v!="function")return this;var m=this.constructor;return this.then(function(g){return m.resolve(v()).then(function(){return g})},function(g){return m.resolve(v()).then(function(){throw g})})},f.prototype.catch=function(v){return this.then(null,v)},f.prototype.then=function(v,m){if(typeof v!="function"&&this.state===s||typeof m!="function"&&this.state===a)return this;var g=new this.constructor(i);return this.state!==u?c(g,this.state===s?v:m,this.outcome):this.queue.push(new l(g,v,m)),g},l.prototype.callFulfilled=function(v){o.resolve(this.promise,v)},l.prototype.otherCallFulfilled=function(v){c(this.promise,this.onFulfilled,v)},l.prototype.callRejected=function(v){o.reject(this.promise,v)},l.prototype.otherCallRejected=function(v){c(this.promise,this.onRejected,v)},o.resolve=function(v,m){var g=p(h,m);if(g.status==="error")return o.reject(v,g.value);var x=g.value;if(x)d(v,x);else{v.state=s,v.outcome=m;for(var F=-1,C=v.queue.length;++F<C;)v.queue[F].callFulfilled(m)}return v},o.reject=function(v,m){v.state=a,v.outcome=m;for(var g=-1,x=v.queue.length;++g<x;)v.queue[g].callRejected(m);return v},f.resolve=function(v){return v instanceof this?v:o.resolve(new this(i),v)},f.reject=function(v){var m=new this(i);return o.reject(m,v)},f.all=function(v){var m=this;if(Object.prototype.toString.call(v)!=="[object Array]")return this.reject(new TypeError("must be an array"));var g=v.length,x=!1;if(!g)return this.resolve([]);for(var F=new Array(g),C=0,D=-1,A=new this(i);++D<g;)T(v[D],D);return A;function T(R,N){m.resolve(R).then(function(k){F[N]=k,++C!==g||x||(x=!0,o.resolve(A,F))},function(k){x||(x=!0,o.reject(A,k))})}},f.race=function(v){var m=this;if(Object.prototype.toString.call(v)!=="[object Array]")return this.reject(new TypeError("must be an array"));var g=v.length,x=!1;if(!g)return this.resolve([]);for(var F=-1,C=new this(i);++F<g;)D=v[F],m.resolve(D).then(function(A){x||(x=!0,o.resolve(C,A))},function(A){x||(x=!0,o.reject(C,A))});var D;return C}},{immediate:36}],38:[function(t,r,e){"use strict";var n={};(0,t("./lib/utils/common").assign)(n,t("./lib/deflate"),t("./lib/inflate"),t("./lib/zlib/constants")),r.exports=n},{"./lib/deflate":39,"./lib/inflate":40,"./lib/utils/common":41,"./lib/zlib/constants":44}],39:[function(t,r,e){"use strict";var n=t("./zlib/deflate"),i=t("./utils/common"),o=t("./utils/strings"),a=t("./zlib/messages"),s=t("./zlib/zstream"),u=Object.prototype.toString,f=0,l=-1,c=0,h=8;function d(v){if(!(this instanceof d))return new d(v);this.options=i.assign({level:l,method:h,chunkSize:16384,windowBits:15,memLevel:8,strategy:c,to:""},v||{});var m=this.options;m.raw&&0<m.windowBits?m.windowBits=-m.windowBits:m.gzip&&0<m.windowBits&&m.windowBits<16&&(m.windowBits+=16),this.err=0,this.msg="",this.ended=!1,this.chunks=[],this.strm=new s,this.strm.avail_out=0;var g=n.deflateInit2(this.strm,m.level,m.method,m.windowBits,m.memLevel,m.strategy);if(g!==f)throw new Error(a[g]);if(m.header&&n.deflateSetHeader(this.strm,m.header),m.dictionary){var x;if(x=typeof m.dictionary=="string"?o.string2buf(m.dictionary):u.call(m.dictionary)==="[object ArrayBuffer]"?new Uint8Array(m.dictionary):m.dictionary,(g=n.deflateSetDictionary(this.strm,x))!==f)throw new Error(a[g]);this._dict_set=!0}}function p(v,m){var g=new d(m);if(g.push(v,!0),g.err)throw g.msg||a[g.err];return g.result}d.prototype.push=function(v,m){var g,x,F=this.strm,C=this.options.chunkSize;if(this.ended)return!1;x=m===~~m?m:m===!0?4:0,typeof v=="string"?F.input=o.string2buf(v):u.call(v)==="[object ArrayBuffer]"?F.input=new Uint8Array(v):F.input=v,F.next_in=0,F.avail_in=F.input.length;do{if(F.avail_out===0&&(F.output=new i.Buf8(C),F.next_out=0,F.avail_out=C),(g=n.deflate(F,x))!==1&&g!==f)return this.onEnd(g),!(this.ended=!0);F.avail_out!==0&&(F.avail_in!==0||x!==4&&x!==2)||(this.options.to==="string"?this.onData(o.buf2binstring(i.shrinkBuf(F.output,F.next_out))):this.onData(i.shrinkBuf(F.output,F.next_out)))}while((0<F.avail_in||F.avail_out===0)&&g!==1);return x===4?(g=n.deflateEnd(this.strm),this.onEnd(g),this.ended=!0,g===f):x!==2||(this.onEnd(f),!(F.avail_out=0))},d.prototype.onData=function(v){this.chunks.push(v)},d.prototype.onEnd=function(v){v===f&&(this.options.to==="string"?this.result=this.chunks.join(""):this.result=i.flattenChunks(this.chunks)),this.chunks=[],this.err=v,this.msg=this.strm.msg},e.Deflate=d,e.deflate=p,e.deflateRaw=function(v,m){return(m=m||{}).raw=!0,p(v,m)},e.gzip=function(v,m){return(m=m||{}).gzip=!0,p(v,m)}},{"./utils/common":41,"./utils/strings":42,"./zlib/deflate":46,"./zlib/messages":51,"./zlib/zstream":53}],40:[function(t,r,e){"use strict";var n=t("./zlib/inflate"),i=t("./utils/common"),o=t("./utils/strings"),a=t("./zlib/constants"),s=t("./zlib/messages"),u=t("./zlib/zstream"),f=t("./zlib/gzheader"),l=Object.prototype.toString;function c(d){if(!(this instanceof c))return new c(d);this.options=i.assign({chunkSize:16384,windowBits:0,to:""},d||{});var p=this.options;p.raw&&0<=p.windowBits&&p.windowBits<16&&(p.windowBits=-p.windowBits,p.windowBits===0&&(p.windowBits=-15)),!(0<=p.windowBits&&p.windowBits<16)||d&&d.windowBits||(p.windowBits+=32),15<p.windowBits&&p.windowBits<48&&(15&p.windowBits)==0&&(p.windowBits|=15),this.err=0,this.msg="",this.ended=!1,this.chunks=[],this.strm=new u,this.strm.avail_out=0;var v=n.inflateInit2(this.strm,p.windowBits);if(v!==a.Z_OK)throw new Error(s[v]);this.header=new f,n.inflateGetHeader(this.strm,this.header)}function h(d,p){var v=new c(p);if(v.push(d,!0),v.err)throw v.msg||s[v.err];return v.result}c.prototype.push=function(d,p){var v,m,g,x,F,C,D=this.strm,A=this.options.chunkSize,T=this.options.dictionary,R=!1;if(this.ended)return!1;m=p===~~p?p:p===!0?a.Z_FINISH:a.Z_NO_FLUSH,typeof d=="string"?D.input=o.binstring2buf(d):l.call(d)==="[object ArrayBuffer]"?D.input=new Uint8Array(d):D.input=d,D.next_in=0,D.avail_in=D.input.length;do{if(D.avail_out===0&&(D.output=new i.Buf8(A),D.next_out=0,D.avail_out=A),(v=n.inflate(D,a.Z_NO_FLUSH))===a.Z_NEED_DICT&&T&&(C=typeof T=="string"?o.string2buf(T):l.call(T)==="[object ArrayBuffer]"?new Uint8Array(T):T,v=n.inflateSetDictionary(this.strm,C)),v===a.Z_BUF_ERROR&&R===!0&&(v=a.Z_OK,R=!1),v!==a.Z_STREAM_END&&v!==a.Z_OK)return this.onEnd(v),!(this.ended=!0);D.next_out&&(D.avail_out!==0&&v!==a.Z_STREAM_END&&(D.avail_in!==0||m!==a.Z_FINISH&&m!==a.Z_SYNC_FLUSH)||(this.options.to==="string"?(g=o.utf8border(D.output,D.next_out),x=D.next_out-g,F=o.buf2string(D.output,g),D.next_out=x,D.avail_out=A-x,x&&i.arraySet(D.output,D.output,g,x,0),this.onData(F)):this.onData(i.shrinkBuf(D.output,D.next_out)))),D.avail_in===0&&D.avail_out===0&&(R=!0)}while((0<D.avail_in||D.avail_out===0)&&v!==a.Z_STREAM_END);return v===a.Z_STREAM_END&&(m=a.Z_FINISH),m===a.Z_FINISH?(v=n.inflateEnd(this.strm),this.onEnd(v),this.ended=!0,v===a.Z_OK):m!==a.Z_SYNC_FLUSH||(this.onEnd(a.Z_OK),!(D.avail_out=0))},c.prototype.onData=function(d){this.chunks.push(d)},c.prototype.onEnd=function(d){d===a.Z_OK&&(this.options.to==="string"?this.result=this.chunks.join(""):this.result=i.flattenChunks(this.chunks)),this.chunks=[],this.err=d,this.msg=this.strm.msg},e.Inflate=c,e.inflate=h,e.inflateRaw=function(d,p){return(p=p||{}).raw=!0,h(d,p)},e.ungzip=h},{"./utils/common":41,"./utils/strings":42,"./zlib/constants":44,"./zlib/gzheader":47,"./zlib/inflate":49,"./zlib/messages":51,"./zlib/zstream":53}],41:[function(t,r,e){"use strict";var n=typeof Uint8Array<"u"&&typeof Uint16Array<"u"&&typeof Int32Array<"u";e.assign=function(a){for(var s=Array.prototype.slice.call(arguments,1);s.length;){var u=s.shift();if(u){if(typeof u!="object")throw new TypeError(u+"must be non-object");for(var f in u)u.hasOwnProperty(f)&&(a[f]=u[f])}}return a},e.shrinkBuf=function(a,s){return a.length===s?a:a.subarray?a.subarray(0,s):(a.length=s,a)};var i={arraySet:function(a,s,u,f,l){if(s.subarray&&a.subarray)a.set(s.subarray(u,u+f),l);else for(var c=0;c<f;c++)a[l+c]=s[u+c]},flattenChunks:function(a){var s,u,f,l,c,h;for(s=f=0,u=a.length;s<u;s++)f+=a[s].length;for(h=new Uint8Array(f),s=l=0,u=a.length;s<u;s++)c=a[s],h.set(c,l),l+=c.length;return h}},o={arraySet:function(a,s,u,f,l){for(var c=0;c<f;c++)a[l+c]=s[u+c]},flattenChunks:function(a){return[].concat.apply([],a)}};e.setTyped=function(a){a?(e.Buf8=Uint8Array,e.Buf16=Uint16Array,e.Buf32=Int32Array,e.assign(e,i)):(e.Buf8=Array,e.Buf16=Array,e.Buf32=Array,e.assign(e,o))},e.setTyped(n)},{}],42:[function(t,r,e){"use strict";var n=t("./common"),i=!0,o=!0;try{String.fromCharCode.apply(null,[0])}catch{i=!1}try{String.fromCharCode.apply(null,new Uint8Array(1))}catch{o=!1}for(var a=new n.Buf8(256),s=0;s<256;s++)a[s]=252<=s?6:248<=s?5:240<=s?4:224<=s?3:192<=s?2:1;function u(f,l){if(l<65537&&(f.subarray&&o||!f.subarray&&i))return String.fromCharCode.apply(null,n.shrinkBuf(f,l));for(var c="",h=0;h<l;h++)c+=String.fromCharCode(f[h]);return c}a[254]=a[254]=1,e.string2buf=function(f){var l,c,h,d,p,v=f.length,m=0;for(d=0;d<v;d++)(64512&(c=f.charCodeAt(d)))==55296&&d+1<v&&(64512&(h=f.charCodeAt(d+1)))==56320&&(c=65536+(c-55296<<10)+(h-56320),d++),m+=c<128?1:c<2048?2:c<65536?3:4;for(l=new n.Buf8(m),d=p=0;p<m;d++)(64512&(c=f.charCodeAt(d)))==55296&&d+1<v&&(64512&(h=f.charCodeAt(d+1)))==56320&&(c=65536+(c-55296<<10)+(h-56320),d++),c<128?l[p++]=c:(c<2048?l[p++]=192|c>>>6:(c<65536?l[p++]=224|c>>>12:(l[p++]=240|c>>>18,l[p++]=128|c>>>12&63),l[p++]=128|c>>>6&63),l[p++]=128|63&c);return l},e.buf2binstring=function(f){return u(f,f.length)},e.binstring2buf=function(f){for(var l=new n.Buf8(f.length),c=0,h=l.length;c<h;c++)l[c]=f.charCodeAt(c);return l},e.buf2string=function(f,l){var c,h,d,p,v=l||f.length,m=new Array(2*v);for(c=h=0;c<v;)if((d=f[c++])<128)m[h++]=d;else if(4<(p=a[d]))m[h++]=65533,c+=p-1;else{for(d&=p===2?31:p===3?15:7;1<p&&c<v;)d=d<<6|63&f[c++],p--;1<p?m[h++]=65533:d<65536?m[h++]=d:(d-=65536,m[h++]=55296|d>>10&1023,m[h++]=56320|1023&d)}return u(m,h)},e.utf8border=function(f,l){var c;for((l=l||f.length)>f.length&&(l=f.length),c=l-1;0<=c&&(192&f[c])==128;)c--;return c<0||c===0?l:c+a[f[c]]>l?c:l}},{"./common":41}],43:[function(t,r,e){"use strict";r.exports=function(n,i,o,a){for(var s=65535&n|0,u=n>>>16&65535|0,f=0;o!==0;){for(o-=f=2e3<o?2e3:o;u=u+(s=s+i[a++]|0)|0,--f;);s%=65521,u%=65521}return s|u<<16|0}},{}],44:[function(t,r,e){"use strict";r.exports={Z_NO_FLUSH:0,Z_PARTIAL_FLUSH:1,Z_SYNC_FLUSH:2,Z_FULL_FLUSH:3,Z_FINISH:4,Z_BLOCK:5,Z_TREES:6,Z_OK:0,Z_STREAM_END:1,Z_NEED_DICT:2,Z_ERRNO:-1,Z_STREAM_ERROR:-2,Z_DATA_ERROR:-3,Z_BUF_ERROR:-5,Z_NO_COMPRESSION:0,Z_BEST_SPEED:1,Z_BEST_COMPRESSION:9,Z_DEFAULT_COMPRESSION:-1,Z_FILTERED:1,Z_HUFFMAN_ONLY:2,Z_RLE:3,Z_FIXED:4,Z_DEFAULT_STRATEGY:0,Z_BINARY:0,Z_TEXT:1,Z_UNKNOWN:2,Z_DEFLATED:8}},{}],45:[function(t,r,e){"use strict";var n=(function(){for(var i,o=[],a=0;a<256;a++){i=a;for(var s=0;s<8;s++)i=1&i?3988292384^i>>>1:i>>>1;o[a]=i}return o})();r.exports=function(i,o,a,s){var u=n,f=s+a;i^=-1;for(var l=s;l<f;l++)i=i>>>8^u[255&(i^o[l])];return-1^i}},{}],46:[function(t,r,e){"use strict";var n,i=t("../utils/common"),o=t("./trees"),a=t("./adler32"),s=t("./crc32"),u=t("./messages"),f=0,l=4,c=0,h=-2,d=-1,p=4,v=2,m=8,g=9,x=286,F=30,C=19,D=2*x+1,A=15,T=3,R=258,N=R+T+1,k=42,O=113,y=1,B=2,G=3,M=4;function J(b,H){return b.msg=u[H],H}function L(b){return(b<<1)-(4<b?9:0)}function et(b){for(var H=b.length;0<=--H;)b[H]=0}function j(b){var H=b.state,q=H.pending;q>b.avail_out&&(q=b.avail_out),q!==0&&(i.arraySet(b.output,H.pending_buf,H.pending_out,q,b.next_out),b.next_out+=q,H.pending_out+=q,b.total_out+=q,b.avail_out-=q,H.pending-=q,H.pending===0&&(H.pending_out=0))}function U(b,H){o._tr_flush_block(b,0<=b.block_start?b.block_start:-1,b.strstart-b.block_start,H),b.block_start=b.strstart,j(b.strm)}function at(b,H){b.pending_buf[b.pending++]=H}function Q(b,H){b.pending_buf[b.pending++]=H>>>8&255,b.pending_buf[b.pending++]=255&H}function Y(b,H){var q,E,P=b.max_chain_length,z=b.strstart,K=b.prev_length,Z=b.nice_match,W=b.strstart>b.w_size-N?b.strstart-(b.w_size-N):0,$=b.window,it=b.w_mask,tt=b.prev,ht=b.strstart+R,Wt=$[z+K-1],Bt=$[z+K];b.prev_length>=b.good_match&&(P>>=2),Z>b.lookahead&&(Z=b.lookahead);do if($[(q=H)+K]===Bt&&$[q+K-1]===Wt&&$[q]===$[z]&&$[++q]===$[z+1]){z+=2,q++;do;while($[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&$[++z]===$[++q]&&z<ht);if(E=R-(ht-z),z=ht-R,K<E){if(b.match_start=H,Z<=(K=E))break;Wt=$[z+K-1],Bt=$[z+K]}}while((H=tt[H&it])>W&&--P!=0);return K<=b.lookahead?K:b.lookahead}function zt(b){var H,q,E,P,z,K,Z,W,$,it,tt=b.w_size;do{if(P=b.window_size-b.lookahead-b.strstart,b.strstart>=tt+(tt-N)){for(i.arraySet(b.window,b.window,tt,tt,0),b.match_start-=tt,b.strstart-=tt,b.block_start-=tt,H=q=b.hash_size;E=b.head[--H],b.head[H]=tt<=E?E-tt:0,--q;);for(H=q=tt;E=b.prev[--H],b.prev[H]=tt<=E?E-tt:0,--q;);P+=tt}if(b.strm.avail_in===0)break;if(K=b.strm,Z=b.window,W=b.strstart+b.lookahead,$=P,it=void 0,it=K.avail_in,$<it&&(it=$),q=it===0?0:(K.avail_in-=it,i.arraySet(Z,K.input,K.next_in,it,W),K.state.wrap===1?K.adler=a(K.adler,Z,it,W):K.state.wrap===2&&(K.adler=s(K.adler,Z,it,W)),K.next_in+=it,K.total_in+=it,it),b.lookahead+=q,b.lookahead+b.insert>=T)for(z=b.strstart-b.insert,b.ins_h=b.window[z],b.ins_h=(b.ins_h<<b.hash_shift^b.window[z+1])&b.hash_mask;b.insert&&(b.ins_h=(b.ins_h<<b.hash_shift^b.window[z+T-1])&b.hash_mask,b.prev[z&b.w_mask]=b.head[b.ins_h],b.head[b.ins_h]=z,z++,b.insert--,!(b.lookahead+b.insert<T)););}while(b.lookahead<N&&b.strm.avail_in!==0)}function Nt(b,H){for(var q,E;;){if(b.lookahead<N){if(zt(b),b.lookahead<N&&H===f)return y;if(b.lookahead===0)break}if(q=0,b.lookahead>=T&&(b.ins_h=(b.ins_h<<b.hash_shift^b.window[b.strstart+T-1])&b.hash_mask,q=b.prev[b.strstart&b.w_mask]=b.head[b.ins_h],b.head[b.ins_h]=b.strstart),q!==0&&b.strstart-q<=b.w_size-N&&(b.match_length=Y(b,q)),b.match_length>=T)if(E=o._tr_tally(b,b.strstart-b.match_start,b.match_length-T),b.lookahead-=b.match_length,b.match_length<=b.max_lazy_match&&b.lookahead>=T){for(b.match_length--;b.strstart++,b.ins_h=(b.ins_h<<b.hash_shift^b.window[b.strstart+T-1])&b.hash_mask,q=b.prev[b.strstart&b.w_mask]=b.head[b.ins_h],b.head[b.ins_h]=b.strstart,--b.match_length!=0;);b.strstart++}else b.strstart+=b.match_length,b.match_length=0,b.ins_h=b.window[b.strstart],b.ins_h=(b.ins_h<<b.hash_shift^b.window[b.strstart+1])&b.hash_mask;else E=o._tr_tally(b,0,b.window[b.strstart]),b.lookahead--,b.strstart++;if(E&&(U(b,!1),b.strm.avail_out===0))return y}return b.insert=b.strstart<T-1?b.strstart:T-1,H===l?(U(b,!0),b.strm.avail_out===0?G:M):b.last_lit&&(U(b,!1),b.strm.avail_out===0)?y:B}function xt(b,H){for(var q,E,P;;){if(b.lookahead<N){if(zt(b),b.lookahead<N&&H===f)return y;if(b.lookahead===0)break}if(q=0,b.lookahead>=T&&(b.ins_h=(b.ins_h<<b.hash_shift^b.window[b.strstart+T-1])&b.hash_mask,q=b.prev[b.strstart&b.w_mask]=b.head[b.ins_h],b.head[b.ins_h]=b.strstart),b.prev_length=b.match_length,b.prev_match=b.match_start,b.match_length=T-1,q!==0&&b.prev_length<b.max_lazy_match&&b.strstart-q<=b.w_size-N&&(b.match_length=Y(b,q),b.match_length<=5&&(b.strategy===1||b.match_length===T&&4096<b.strstart-b.match_start)&&(b.match_length=T-1)),b.prev_length>=T&&b.match_length<=b.prev_length){for(P=b.strstart+b.lookahead-T,E=o._tr_tally(b,b.strstart-1-b.prev_match,b.prev_length-T),b.lookahead-=b.prev_length-1,b.prev_length-=2;++b.strstart<=P&&(b.ins_h=(b.ins_h<<b.hash_shift^b.window[b.strstart+T-1])&b.hash_mask,q=b.prev[b.strstart&b.w_mask]=b.head[b.ins_h],b.head[b.ins_h]=b.strstart),--b.prev_length!=0;);if(b.match_available=0,b.match_length=T-1,b.strstart++,E&&(U(b,!1),b.strm.avail_out===0))return y}else if(b.match_available){if((E=o._tr_tally(b,0,b.window[b.strstart-1]))&&U(b,!1),b.strstart++,b.lookahead--,b.strm.avail_out===0)return y}else b.match_available=1,b.strstart++,b.lookahead--}return b.match_available&&(E=o._tr_tally(b,0,b.window[b.strstart-1]),b.match_available=0),b.insert=b.strstart<T-1?b.strstart:T-1,H===l?(U(b,!0),b.strm.avail_out===0?G:M):b.last_lit&&(U(b,!1),b.strm.avail_out===0)?y:B}function yt(b,H,q,E,P){this.good_length=b,this.max_lazy=H,this.nice_length=q,this.max_chain=E,this.func=P}function Ut(){this.strm=null,this.status=0,this.pending_buf=null,this.pending_buf_size=0,this.pending_out=0,this.pending=0,this.wrap=0,this.gzhead=null,this.gzindex=0,this.method=m,this.last_flush=-1,this.w_size=0,this.w_bits=0,this.w_mask=0,this.window=null,this.window_size=0,this.prev=null,this.head=null,this.ins_h=0,this.hash_size=0,this.hash_bits=0,this.hash_mask=0,this.hash_shift=0,this.block_start=0,this.match_length=0,this.prev_match=0,this.match_available=0,this.strstart=0,this.match_start=0,this.lookahead=0,this.prev_length=0,this.max_chain_length=0,this.max_lazy_match=0,this.level=0,this.strategy=0,this.good_match=0,this.nice_match=0,this.dyn_ltree=new i.Buf16(2*D),this.dyn_dtree=new i.Buf16(2*(2*F+1)),this.bl_tree=new i.Buf16(2*(2*C+1)),et(this.dyn_ltree),et(this.dyn_dtree),et(this.bl_tree),this.l_desc=null,this.d_desc=null,this.bl_desc=null,this.bl_count=new i.Buf16(A+1),this.heap=new i.Buf16(2*x+1),et(this.heap),this.heap_len=0,this.heap_max=0,this.depth=new i.Buf16(2*x+1),et(this.depth),this.l_buf=0,this.lit_bufsize=0,this.last_lit=0,this.d_buf=0,this.opt_len=0,this.static_len=0,this.matches=0,this.insert=0,this.bi_buf=0,this.bi_valid=0}function At(b){var H;return b&&b.state?(b.total_in=b.total_out=0,b.data_type=v,(H=b.state).pending=0,H.pending_out=0,H.wrap<0&&(H.wrap=-H.wrap),H.status=H.wrap?k:O,b.adler=H.wrap===2?0:1,H.last_flush=f,o._tr_init(H),c):J(b,h)}function Vt(b){var H=At(b);return H===c&&(function(q){q.window_size=2*q.w_size,et(q.head),q.max_lazy_match=n[q.level].max_lazy,q.good_match=n[q.level].good_length,q.nice_match=n[q.level].nice_length,q.max_chain_length=n[q.level].max_chain,q.strstart=0,q.block_start=0,q.lookahead=0,q.insert=0,q.match_length=q.prev_length=T-1,q.match_available=0,q.ins_h=0})(b.state),H}function St(b,H,q,E,P,z){if(!b)return h;var K=1;if(H===d&&(H=6),E<0?(K=0,E=-E):15<E&&(K=2,E-=16),P<1||g<P||q!==m||E<8||15<E||H<0||9<H||z<0||p<z)return J(b,h);E===8&&(E=9);var Z=new Ut;return(b.state=Z).strm=b,Z.wrap=K,Z.gzhead=null,Z.w_bits=E,Z.w_size=1<<Z.w_bits,Z.w_mask=Z.w_size-1,Z.hash_bits=P+7,Z.hash_size=1<<Z.hash_bits,Z.hash_mask=Z.hash_size-1,Z.hash_shift=~~((Z.hash_bits+T-1)/T),Z.window=new i.Buf8(2*Z.w_size),Z.head=new i.Buf16(Z.hash_size),Z.prev=new i.Buf16(Z.w_size),Z.lit_bufsize=1<<P+6,Z.pending_buf_size=4*Z.lit_bufsize,Z.pending_buf=new i.Buf8(Z.pending_buf_size),Z.d_buf=1*Z.lit_bufsize,Z.l_buf=3*Z.lit_bufsize,Z.level=H,Z.strategy=z,Z.method=q,Vt(b)}n=[new yt(0,0,0,0,function(b,H){var q=65535;for(q>b.pending_buf_size-5&&(q=b.pending_buf_size-5);;){if(b.lookahead<=1){if(zt(b),b.lookahead===0&&H===f)return y;if(b.lookahead===0)break}b.strstart+=b.lookahead,b.lookahead=0;var E=b.block_start+q;if((b.strstart===0||b.strstart>=E)&&(b.lookahead=b.strstart-E,b.strstart=E,U(b,!1),b.strm.avail_out===0)||b.strstart-b.block_start>=b.w_size-N&&(U(b,!1),b.strm.avail_out===0))return y}return b.insert=0,H===l?(U(b,!0),b.strm.avail_out===0?G:M):(b.strstart>b.block_start&&(U(b,!1),b.strm.avail_out),y)}),new yt(4,4,8,4,Nt),new yt(4,5,16,8,Nt),new yt(4,6,32,32,Nt),new yt(4,4,16,16,xt),new yt(8,16,32,32,xt),new yt(8,16,128,128,xt),new yt(8,32,128,256,xt),new yt(32,128,258,1024,xt),new yt(32,258,258,4096,xt)],e.deflateInit=function(b,H){return St(b,H,m,15,8,0)},e.deflateInit2=St,e.deflateReset=Vt,e.deflateResetKeep=At,e.deflateSetHeader=function(b,H){return b&&b.state?b.state.wrap!==2?h:(b.state.gzhead=H,c):h},e.deflate=function(b,H){var q,E,P,z;if(!b||!b.state||5<H||H<0)return b?J(b,h):h;if(E=b.state,!b.output||!b.input&&b.avail_in!==0||E.status===666&&H!==l)return J(b,b.avail_out===0?-5:h);if(E.strm=b,q=E.last_flush,E.last_flush=H,E.status===k)if(E.wrap===2)b.adler=0,at(E,31),at(E,139),at(E,8),E.gzhead?(at(E,(E.gzhead.text?1:0)+(E.gzhead.hcrc?2:0)+(E.gzhead.extra?4:0)+(E.gzhead.name?8:0)+(E.gzhead.comment?16:0)),at(E,255&E.gzhead.time),at(E,E.gzhead.time>>8&255),at(E,E.gzhead.time>>16&255),at(E,E.gzhead.time>>24&255),at(E,E.level===9?2:2<=E.strategy||E.level<2?4:0),at(E,255&E.gzhead.os),E.gzhead.extra&&E.gzhead.extra.length&&(at(E,255&E.gzhead.extra.length),at(E,E.gzhead.extra.length>>8&255)),E.gzhead.hcrc&&(b.adler=s(b.adler,E.pending_buf,E.pending,0)),E.gzindex=0,E.status=69):(at(E,0),at(E,0),at(E,0),at(E,0),at(E,0),at(E,E.level===9?2:2<=E.strategy||E.level<2?4:0),at(E,3),E.status=O);else{var K=m+(E.w_bits-8<<4)<<8;K|=(2<=E.strategy||E.level<2?0:E.level<6?1:E.level===6?2:3)<<6,E.strstart!==0&&(K|=32),K+=31-K%31,E.status=O,Q(E,K),E.strstart!==0&&(Q(E,b.adler>>>16),Q(E,65535&b.adler)),b.adler=1}if(E.status===69)if(E.gzhead.extra){for(P=E.pending;E.gzindex<(65535&E.gzhead.extra.length)&&(E.pending!==E.pending_buf_size||(E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),j(b),P=E.pending,E.pending!==E.pending_buf_size));)at(E,255&E.gzhead.extra[E.gzindex]),E.gzindex++;E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),E.gzindex===E.gzhead.extra.length&&(E.gzindex=0,E.status=73)}else E.status=73;if(E.status===73)if(E.gzhead.name){P=E.pending;do{if(E.pending===E.pending_buf_size&&(E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),j(b),P=E.pending,E.pending===E.pending_buf_size)){z=1;break}z=E.gzindex<E.gzhead.name.length?255&E.gzhead.name.charCodeAt(E.gzindex++):0,at(E,z)}while(z!==0);E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),z===0&&(E.gzindex=0,E.status=91)}else E.status=91;if(E.status===91)if(E.gzhead.comment){P=E.pending;do{if(E.pending===E.pending_buf_size&&(E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),j(b),P=E.pending,E.pending===E.pending_buf_size)){z=1;break}z=E.gzindex<E.gzhead.comment.length?255&E.gzhead.comment.charCodeAt(E.gzindex++):0,at(E,z)}while(z!==0);E.gzhead.hcrc&&E.pending>P&&(b.adler=s(b.adler,E.pending_buf,E.pending-P,P)),z===0&&(E.status=103)}else E.status=103;if(E.status===103&&(E.gzhead.hcrc?(E.pending+2>E.pending_buf_size&&j(b),E.pending+2<=E.pending_buf_size&&(at(E,255&b.adler),at(E,b.adler>>8&255),b.adler=0,E.status=O)):E.status=O),E.pending!==0){if(j(b),b.avail_out===0)return E.last_flush=-1,c}else if(b.avail_in===0&&L(H)<=L(q)&&H!==l)return J(b,-5);if(E.status===666&&b.avail_in!==0)return J(b,-5);if(b.avail_in!==0||E.lookahead!==0||H!==f&&E.status!==666){var Z=E.strategy===2?(function(W,$){for(var it;;){if(W.lookahead===0&&(zt(W),W.lookahead===0)){if($===f)return y;break}if(W.match_length=0,it=o._tr_tally(W,0,W.window[W.strstart]),W.lookahead--,W.strstart++,it&&(U(W,!1),W.strm.avail_out===0))return y}return W.insert=0,$===l?(U(W,!0),W.strm.avail_out===0?G:M):W.last_lit&&(U(W,!1),W.strm.avail_out===0)?y:B})(E,H):E.strategy===3?(function(W,$){for(var it,tt,ht,Wt,Bt=W.window;;){if(W.lookahead<=R){if(zt(W),W.lookahead<=R&&$===f)return y;if(W.lookahead===0)break}if(W.match_length=0,W.lookahead>=T&&0<W.strstart&&(tt=Bt[ht=W.strstart-1])===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]){Wt=W.strstart+R;do;while(tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&tt===Bt[++ht]&&ht<Wt);W.match_length=R-(Wt-ht),W.match_length>W.lookahead&&(W.match_length=W.lookahead)}if(W.match_length>=T?(it=o._tr_tally(W,1,W.match_length-T),W.lookahead-=W.match_length,W.strstart+=W.match_length,W.match_length=0):(it=o._tr_tally(W,0,W.window[W.strstart]),W.lookahead--,W.strstart++),it&&(U(W,!1),W.strm.avail_out===0))return y}return W.insert=0,$===l?(U(W,!0),W.strm.avail_out===0?G:M):W.last_lit&&(U(W,!1),W.strm.avail_out===0)?y:B})(E,H):n[E.level].func(E,H);if(Z!==G&&Z!==M||(E.status=666),Z===y||Z===G)return b.avail_out===0&&(E.last_flush=-1),c;if(Z===B&&(H===1?o._tr_align(E):H!==5&&(o._tr_stored_block(E,0,0,!1),H===3&&(et(E.head),E.lookahead===0&&(E.strstart=0,E.block_start=0,E.insert=0))),j(b),b.avail_out===0))return E.last_flush=-1,c}return H!==l?c:E.wrap<=0?1:(E.wrap===2?(at(E,255&b.adler),at(E,b.adler>>8&255),at(E,b.adler>>16&255),at(E,b.adler>>24&255),at(E,255&b.total_in),at(E,b.total_in>>8&255),at(E,b.total_in>>16&255),at(E,b.total_in>>24&255)):(Q(E,b.adler>>>16),Q(E,65535&b.adler)),j(b),0<E.wrap&&(E.wrap=-E.wrap),E.pending!==0?c:1)},e.deflateEnd=function(b){var H;return b&&b.state?(H=b.state.status)!==k&&H!==69&&H!==73&&H!==91&&H!==103&&H!==O&&H!==666?J(b,h):(b.state=null,H===O?J(b,-3):c):h},e.deflateSetDictionary=function(b,H){var q,E,P,z,K,Z,W,$,it=H.length;if(!b||!b.state||(z=(q=b.state).wrap)===2||z===1&&q.status!==k||q.lookahead)return h;for(z===1&&(b.adler=a(b.adler,H,it,0)),q.wrap=0,it>=q.w_size&&(z===0&&(et(q.head),q.strstart=0,q.block_start=0,q.insert=0),$=new i.Buf8(q.w_size),i.arraySet($,H,it-q.w_size,q.w_size,0),H=$,it=q.w_size),K=b.avail_in,Z=b.next_in,W=b.input,b.avail_in=it,b.next_in=0,b.input=H,zt(q);q.lookahead>=T;){for(E=q.strstart,P=q.lookahead-(T-1);q.ins_h=(q.ins_h<<q.hash_shift^q.window[E+T-1])&q.hash_mask,q.prev[E&q.w_mask]=q.head[q.ins_h],q.head[q.ins_h]=E,E++,--P;);q.strstart=E,q.lookahead=T-1,zt(q)}return q.strstart+=q.lookahead,q.block_start=q.strstart,q.insert=q.lookahead,q.lookahead=0,q.match_length=q.prev_length=T-1,q.match_available=0,b.next_in=Z,b.input=W,b.avail_in=K,q.wrap=z,c},e.deflateInfo="pako deflate (from Nodeca project)"},{"../utils/common":41,"./adler32":43,"./crc32":45,"./messages":51,"./trees":52}],47:[function(t,r,e){"use strict";r.exports=function(){this.text=0,this.time=0,this.xflags=0,this.os=0,this.extra=null,this.extra_len=0,this.name="",this.comment="",this.hcrc=0,this.done=!1}},{}],48:[function(t,r,e){"use strict";r.exports=function(n,i){var o,a,s,u,f,l,c,h,d,p,v,m,g,x,F,C,D,A,T,R,N,k,O,y,B;o=n.state,a=n.next_in,y=n.input,s=a+(n.avail_in-5),u=n.next_out,B=n.output,f=u-(i-n.avail_out),l=u+(n.avail_out-257),c=o.dmax,h=o.wsize,d=o.whave,p=o.wnext,v=o.window,m=o.hold,g=o.bits,x=o.lencode,F=o.distcode,C=(1<<o.lenbits)-1,D=(1<<o.distbits)-1;t:do{g<15&&(m+=y[a++]<<g,g+=8,m+=y[a++]<<g,g+=8),A=x[m&C];e:for(;;){if(m>>>=T=A>>>24,g-=T,(T=A>>>16&255)===0)B[u++]=65535&A;else{if(!(16&T)){if((64&T)==0){A=x[(65535&A)+(m&(1<<T)-1)];continue e}if(32&T){o.mode=12;break t}n.msg="invalid literal/length code",o.mode=30;break t}R=65535&A,(T&=15)&&(g<T&&(m+=y[a++]<<g,g+=8),R+=m&(1<<T)-1,m>>>=T,g-=T),g<15&&(m+=y[a++]<<g,g+=8,m+=y[a++]<<g,g+=8),A=F[m&D];r:for(;;){if(m>>>=T=A>>>24,g-=T,!(16&(T=A>>>16&255))){if((64&T)==0){A=F[(65535&A)+(m&(1<<T)-1)];continue r}n.msg="invalid distance code",o.mode=30;break t}if(N=65535&A,g<(T&=15)&&(m+=y[a++]<<g,(g+=8)<T&&(m+=y[a++]<<g,g+=8)),c<(N+=m&(1<<T)-1)){n.msg="invalid distance too far back",o.mode=30;break t}if(m>>>=T,g-=T,(T=u-f)<N){if(d<(T=N-T)&&o.sane){n.msg="invalid distance too far back",o.mode=30;break t}if(O=v,(k=0)===p){if(k+=h-T,T<R){for(R-=T;B[u++]=v[k++],--T;);k=u-N,O=B}}else if(p<T){if(k+=h+p-T,(T-=p)<R){for(R-=T;B[u++]=v[k++],--T;);if(k=0,p<R){for(R-=T=p;B[u++]=v[k++],--T;);k=u-N,O=B}}}else if(k+=p-T,T<R){for(R-=T;B[u++]=v[k++],--T;);k=u-N,O=B}for(;2<R;)B[u++]=O[k++],B[u++]=O[k++],B[u++]=O[k++],R-=3;R&&(B[u++]=O[k++],1<R&&(B[u++]=O[k++]))}else{for(k=u-N;B[u++]=B[k++],B[u++]=B[k++],B[u++]=B[k++],2<(R-=3););R&&(B[u++]=B[k++],1<R&&(B[u++]=B[k++]))}break}}break}}while(a<s&&u<l);a-=R=g>>3,m&=(1<<(g-=R<<3))-1,n.next_in=a,n.next_out=u,n.avail_in=a<s?s-a+5:5-(a-s),n.avail_out=u<l?l-u+257:257-(u-l),o.hold=m,o.bits=g}},{}],49:[function(t,r,e){"use strict";var n=t("../utils/common"),i=t("./adler32"),o=t("./crc32"),a=t("./inffast"),s=t("./inftrees"),u=1,f=2,l=0,c=-2,h=1,d=852,p=592;function v(k){return(k>>>24&255)+(k>>>8&65280)+((65280&k)<<8)+((255&k)<<24)}function m(){this.mode=0,this.last=!1,this.wrap=0,this.havedict=!1,this.flags=0,this.dmax=0,this.check=0,this.total=0,this.head=null,this.wbits=0,this.wsize=0,this.whave=0,this.wnext=0,this.window=null,this.hold=0,this.bits=0,this.length=0,this.offset=0,this.extra=0,this.lencode=null,this.distcode=null,this.lenbits=0,this.distbits=0,this.ncode=0,this.nlen=0,this.ndist=0,this.have=0,this.next=null,this.lens=new n.Buf16(320),this.work=new n.Buf16(288),this.lendyn=null,this.distdyn=null,this.sane=0,this.back=0,this.was=0}function g(k){var O;return k&&k.state?(O=k.state,k.total_in=k.total_out=O.total=0,k.msg="",O.wrap&&(k.adler=1&O.wrap),O.mode=h,O.last=0,O.havedict=0,O.dmax=32768,O.head=null,O.hold=0,O.bits=0,O.lencode=O.lendyn=new n.Buf32(d),O.distcode=O.distdyn=new n.Buf32(p),O.sane=1,O.back=-1,l):c}function x(k){var O;return k&&k.state?((O=k.state).wsize=0,O.whave=0,O.wnext=0,g(k)):c}function F(k,O){var y,B;return k&&k.state?(B=k.state,O<0?(y=0,O=-O):(y=1+(O>>4),O<48&&(O&=15)),O&&(O<8||15<O)?c:(B.window!==null&&B.wbits!==O&&(B.window=null),B.wrap=y,B.wbits=O,x(k))):c}function C(k,O){var y,B;return k?(B=new m,(k.state=B).window=null,(y=F(k,O))!==l&&(k.state=null),y):c}var D,A,T=!0;function R(k){if(T){var O;for(D=new n.Buf32(512),A=new n.Buf32(32),O=0;O<144;)k.lens[O++]=8;for(;O<256;)k.lens[O++]=9;for(;O<280;)k.lens[O++]=7;for(;O<288;)k.lens[O++]=8;for(s(u,k.lens,0,288,D,0,k.work,{bits:9}),O=0;O<32;)k.lens[O++]=5;s(f,k.lens,0,32,A,0,k.work,{bits:5}),T=!1}k.lencode=D,k.lenbits=9,k.distcode=A,k.distbits=5}function N(k,O,y,B){var G,M=k.state;return M.window===null&&(M.wsize=1<<M.wbits,M.wnext=0,M.whave=0,M.window=new n.Buf8(M.wsize)),B>=M.wsize?(n.arraySet(M.window,O,y-M.wsize,M.wsize,0),M.wnext=0,M.whave=M.wsize):(B<(G=M.wsize-M.wnext)&&(G=B),n.arraySet(M.window,O,y-B,G,M.wnext),(B-=G)?(n.arraySet(M.window,O,y-B,B,0),M.wnext=B,M.whave=M.wsize):(M.wnext+=G,M.wnext===M.wsize&&(M.wnext=0),M.whave<M.wsize&&(M.whave+=G))),0}e.inflateReset=x,e.inflateReset2=F,e.inflateResetKeep=g,e.inflateInit=function(k){return C(k,15)},e.inflateInit2=C,e.inflate=function(k,O){var y,B,G,M,J,L,et,j,U,at,Q,Y,zt,Nt,xt,yt,Ut,At,Vt,St,b,H,q,E,P=0,z=new n.Buf8(4),K=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];if(!k||!k.state||!k.output||!k.input&&k.avail_in!==0)return c;(y=k.state).mode===12&&(y.mode=13),J=k.next_out,G=k.output,et=k.avail_out,M=k.next_in,B=k.input,L=k.avail_in,j=y.hold,U=y.bits,at=L,Q=et,H=l;t:for(;;)switch(y.mode){case h:if(y.wrap===0){y.mode=13;break}for(;U<16;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(2&y.wrap&&j===35615){z[y.check=0]=255&j,z[1]=j>>>8&255,y.check=o(y.check,z,2,0),U=j=0,y.mode=2;break}if(y.flags=0,y.head&&(y.head.done=!1),!(1&y.wrap)||(((255&j)<<8)+(j>>8))%31){k.msg="incorrect header check",y.mode=30;break}if((15&j)!=8){k.msg="unknown compression method",y.mode=30;break}if(U-=4,b=8+(15&(j>>>=4)),y.wbits===0)y.wbits=b;else if(b>y.wbits){k.msg="invalid window size",y.mode=30;break}y.dmax=1<<b,k.adler=y.check=1,y.mode=512&j?10:12,U=j=0;break;case 2:for(;U<16;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(y.flags=j,(255&y.flags)!=8){k.msg="unknown compression method",y.mode=30;break}if(57344&y.flags){k.msg="unknown header flags set",y.mode=30;break}y.head&&(y.head.text=j>>8&1),512&y.flags&&(z[0]=255&j,z[1]=j>>>8&255,y.check=o(y.check,z,2,0)),U=j=0,y.mode=3;case 3:for(;U<32;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.head&&(y.head.time=j),512&y.flags&&(z[0]=255&j,z[1]=j>>>8&255,z[2]=j>>>16&255,z[3]=j>>>24&255,y.check=o(y.check,z,4,0)),U=j=0,y.mode=4;case 4:for(;U<16;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.head&&(y.head.xflags=255&j,y.head.os=j>>8),512&y.flags&&(z[0]=255&j,z[1]=j>>>8&255,y.check=o(y.check,z,2,0)),U=j=0,y.mode=5;case 5:if(1024&y.flags){for(;U<16;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.length=j,y.head&&(y.head.extra_len=j),512&y.flags&&(z[0]=255&j,z[1]=j>>>8&255,y.check=o(y.check,z,2,0)),U=j=0}else y.head&&(y.head.extra=null);y.mode=6;case 6:if(1024&y.flags&&(L<(Y=y.length)&&(Y=L),Y&&(y.head&&(b=y.head.extra_len-y.length,y.head.extra||(y.head.extra=new Array(y.head.extra_len)),n.arraySet(y.head.extra,B,M,Y,b)),512&y.flags&&(y.check=o(y.check,B,Y,M)),L-=Y,M+=Y,y.length-=Y),y.length))break t;y.length=0,y.mode=7;case 7:if(2048&y.flags){if(L===0)break t;for(Y=0;b=B[M+Y++],y.head&&b&&y.length<65536&&(y.head.name+=String.fromCharCode(b)),b&&Y<L;);if(512&y.flags&&(y.check=o(y.check,B,Y,M)),L-=Y,M+=Y,b)break t}else y.head&&(y.head.name=null);y.length=0,y.mode=8;case 8:if(4096&y.flags){if(L===0)break t;for(Y=0;b=B[M+Y++],y.head&&b&&y.length<65536&&(y.head.comment+=String.fromCharCode(b)),b&&Y<L;);if(512&y.flags&&(y.check=o(y.check,B,Y,M)),L-=Y,M+=Y,b)break t}else y.head&&(y.head.comment=null);y.mode=9;case 9:if(512&y.flags){for(;U<16;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(j!==(65535&y.check)){k.msg="header crc mismatch",y.mode=30;break}U=j=0}y.head&&(y.head.hcrc=y.flags>>9&1,y.head.done=!0),k.adler=y.check=0,y.mode=12;break;case 10:for(;U<32;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}k.adler=y.check=v(j),U=j=0,y.mode=11;case 11:if(y.havedict===0)return k.next_out=J,k.avail_out=et,k.next_in=M,k.avail_in=L,y.hold=j,y.bits=U,2;k.adler=y.check=1,y.mode=12;case 12:if(O===5||O===6)break t;case 13:if(y.last){j>>>=7&U,U-=7&U,y.mode=27;break}for(;U<3;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}switch(y.last=1&j,U-=1,3&(j>>>=1)){case 0:y.mode=14;break;case 1:if(R(y),y.mode=20,O!==6)break;j>>>=2,U-=2;break t;case 2:y.mode=17;break;case 3:k.msg="invalid block type",y.mode=30}j>>>=2,U-=2;break;case 14:for(j>>>=7&U,U-=7&U;U<32;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if((65535&j)!=(j>>>16^65535)){k.msg="invalid stored block lengths",y.mode=30;break}if(y.length=65535&j,U=j=0,y.mode=15,O===6)break t;case 15:y.mode=16;case 16:if(Y=y.length){if(L<Y&&(Y=L),et<Y&&(Y=et),Y===0)break t;n.arraySet(G,B,M,Y,J),L-=Y,M+=Y,et-=Y,J+=Y,y.length-=Y;break}y.mode=12;break;case 17:for(;U<14;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(y.nlen=257+(31&j),j>>>=5,U-=5,y.ndist=1+(31&j),j>>>=5,U-=5,y.ncode=4+(15&j),j>>>=4,U-=4,286<y.nlen||30<y.ndist){k.msg="too many length or distance symbols",y.mode=30;break}y.have=0,y.mode=18;case 18:for(;y.have<y.ncode;){for(;U<3;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.lens[K[y.have++]]=7&j,j>>>=3,U-=3}for(;y.have<19;)y.lens[K[y.have++]]=0;if(y.lencode=y.lendyn,y.lenbits=7,q={bits:y.lenbits},H=s(0,y.lens,0,19,y.lencode,0,y.work,q),y.lenbits=q.bits,H){k.msg="invalid code lengths set",y.mode=30;break}y.have=0,y.mode=19;case 19:for(;y.have<y.nlen+y.ndist;){for(;yt=(P=y.lencode[j&(1<<y.lenbits)-1])>>>16&255,Ut=65535&P,!((xt=P>>>24)<=U);){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(Ut<16)j>>>=xt,U-=xt,y.lens[y.have++]=Ut;else{if(Ut===16){for(E=xt+2;U<E;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(j>>>=xt,U-=xt,y.have===0){k.msg="invalid bit length repeat",y.mode=30;break}b=y.lens[y.have-1],Y=3+(3&j),j>>>=2,U-=2}else if(Ut===17){for(E=xt+3;U<E;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}U-=xt,b=0,Y=3+(7&(j>>>=xt)),j>>>=3,U-=3}else{for(E=xt+7;U<E;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}U-=xt,b=0,Y=11+(127&(j>>>=xt)),j>>>=7,U-=7}if(y.have+Y>y.nlen+y.ndist){k.msg="invalid bit length repeat",y.mode=30;break}for(;Y--;)y.lens[y.have++]=b}}if(y.mode===30)break;if(y.lens[256]===0){k.msg="invalid code -- missing end-of-block",y.mode=30;break}if(y.lenbits=9,q={bits:y.lenbits},H=s(u,y.lens,0,y.nlen,y.lencode,0,y.work,q),y.lenbits=q.bits,H){k.msg="invalid literal/lengths set",y.mode=30;break}if(y.distbits=6,y.distcode=y.distdyn,q={bits:y.distbits},H=s(f,y.lens,y.nlen,y.ndist,y.distcode,0,y.work,q),y.distbits=q.bits,H){k.msg="invalid distances set",y.mode=30;break}if(y.mode=20,O===6)break t;case 20:y.mode=21;case 21:if(6<=L&&258<=et){k.next_out=J,k.avail_out=et,k.next_in=M,k.avail_in=L,y.hold=j,y.bits=U,a(k,Q),J=k.next_out,G=k.output,et=k.avail_out,M=k.next_in,B=k.input,L=k.avail_in,j=y.hold,U=y.bits,y.mode===12&&(y.back=-1);break}for(y.back=0;yt=(P=y.lencode[j&(1<<y.lenbits)-1])>>>16&255,Ut=65535&P,!((xt=P>>>24)<=U);){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(yt&&(240&yt)==0){for(At=xt,Vt=yt,St=Ut;yt=(P=y.lencode[St+((j&(1<<At+Vt)-1)>>At)])>>>16&255,Ut=65535&P,!(At+(xt=P>>>24)<=U);){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}j>>>=At,U-=At,y.back+=At}if(j>>>=xt,U-=xt,y.back+=xt,y.length=Ut,yt===0){y.mode=26;break}if(32&yt){y.back=-1,y.mode=12;break}if(64&yt){k.msg="invalid literal/length code",y.mode=30;break}y.extra=15&yt,y.mode=22;case 22:if(y.extra){for(E=y.extra;U<E;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.length+=j&(1<<y.extra)-1,j>>>=y.extra,U-=y.extra,y.back+=y.extra}y.was=y.length,y.mode=23;case 23:for(;yt=(P=y.distcode[j&(1<<y.distbits)-1])>>>16&255,Ut=65535&P,!((xt=P>>>24)<=U);){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if((240&yt)==0){for(At=xt,Vt=yt,St=Ut;yt=(P=y.distcode[St+((j&(1<<At+Vt)-1)>>At)])>>>16&255,Ut=65535&P,!(At+(xt=P>>>24)<=U);){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}j>>>=At,U-=At,y.back+=At}if(j>>>=xt,U-=xt,y.back+=xt,64&yt){k.msg="invalid distance code",y.mode=30;break}y.offset=Ut,y.extra=15&yt,y.mode=24;case 24:if(y.extra){for(E=y.extra;U<E;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}y.offset+=j&(1<<y.extra)-1,j>>>=y.extra,U-=y.extra,y.back+=y.extra}if(y.offset>y.dmax){k.msg="invalid distance too far back",y.mode=30;break}y.mode=25;case 25:if(et===0)break t;if(Y=Q-et,y.offset>Y){if((Y=y.offset-Y)>y.whave&&y.sane){k.msg="invalid distance too far back",y.mode=30;break}zt=Y>y.wnext?(Y-=y.wnext,y.wsize-Y):y.wnext-Y,Y>y.length&&(Y=y.length),Nt=y.window}else Nt=G,zt=J-y.offset,Y=y.length;for(et<Y&&(Y=et),et-=Y,y.length-=Y;G[J++]=Nt[zt++],--Y;);y.length===0&&(y.mode=21);break;case 26:if(et===0)break t;G[J++]=y.length,et--,y.mode=21;break;case 27:if(y.wrap){for(;U<32;){if(L===0)break t;L--,j|=B[M++]<<U,U+=8}if(Q-=et,k.total_out+=Q,y.total+=Q,Q&&(k.adler=y.check=y.flags?o(y.check,G,Q,J-Q):i(y.check,G,Q,J-Q)),Q=et,(y.flags?j:v(j))!==y.check){k.msg="incorrect data check",y.mode=30;break}U=j=0}y.mode=28;case 28:if(y.wrap&&y.flags){for(;U<32;){if(L===0)break t;L--,j+=B[M++]<<U,U+=8}if(j!==(4294967295&y.total)){k.msg="incorrect length check",y.mode=30;break}U=j=0}y.mode=29;case 29:H=1;break t;case 30:H=-3;break t;case 31:return-4;default:return c}return k.next_out=J,k.avail_out=et,k.next_in=M,k.avail_in=L,y.hold=j,y.bits=U,(y.wsize||Q!==k.avail_out&&y.mode<30&&(y.mode<27||O!==4))&&N(k,k.output,k.next_out,Q-k.avail_out)?(y.mode=31,-4):(at-=k.avail_in,Q-=k.avail_out,k.total_in+=at,k.total_out+=Q,y.total+=Q,y.wrap&&Q&&(k.adler=y.check=y.flags?o(y.check,G,Q,k.next_out-Q):i(y.check,G,Q,k.next_out-Q)),k.data_type=y.bits+(y.last?64:0)+(y.mode===12?128:0)+(y.mode===20||y.mode===15?256:0),(at==0&&Q===0||O===4)&&H===l&&(H=-5),H)},e.inflateEnd=function(k){if(!k||!k.state)return c;var O=k.state;return O.window&&(O.window=null),k.state=null,l},e.inflateGetHeader=function(k,O){var y;return k&&k.state?(2&(y=k.state).wrap)==0?c:((y.head=O).done=!1,l):c},e.inflateSetDictionary=function(k,O){var y,B=O.length;return k&&k.state?(y=k.state).wrap!==0&&y.mode!==11?c:y.mode===11&&i(1,O,B,0)!==y.check?-3:N(k,O,B,B)?(y.mode=31,-4):(y.havedict=1,l):c},e.inflateInfo="pako inflate (from Nodeca project)"},{"../utils/common":41,"./adler32":43,"./crc32":45,"./inffast":48,"./inftrees":50}],50:[function(t,r,e){"use strict";var n=t("../utils/common"),i=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258,0,0],o=[16,16,16,16,16,16,16,16,17,17,17,17,18,18,18,18,19,19,19,19,20,20,20,20,21,21,21,21,16,72,78],a=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577,0,0],s=[16,16,16,16,17,17,18,18,19,19,20,20,21,21,22,22,23,23,24,24,25,25,26,26,27,27,28,28,29,29,64,64];r.exports=function(u,f,l,c,h,d,p,v){var m,g,x,F,C,D,A,T,R,N=v.bits,k=0,O=0,y=0,B=0,G=0,M=0,J=0,L=0,et=0,j=0,U=null,at=0,Q=new n.Buf16(16),Y=new n.Buf16(16),zt=null,Nt=0;for(k=0;k<=15;k++)Q[k]=0;for(O=0;O<c;O++)Q[f[l+O]]++;for(G=N,B=15;1<=B&&Q[B]===0;B--);if(B<G&&(G=B),B===0)return h[d++]=20971520,h[d++]=20971520,v.bits=1,0;for(y=1;y<B&&Q[y]===0;y++);for(G<y&&(G=y),k=L=1;k<=15;k++)if(L<<=1,(L-=Q[k])<0)return-1;if(0<L&&(u===0||B!==1))return-1;for(Y[1]=0,k=1;k<15;k++)Y[k+1]=Y[k]+Q[k];for(O=0;O<c;O++)f[l+O]!==0&&(p[Y[f[l+O]]++]=O);if(D=u===0?(U=zt=p,19):u===1?(U=i,at-=257,zt=o,Nt-=257,256):(U=a,zt=s,-1),k=y,C=d,J=O=j=0,x=-1,F=(et=1<<(M=G))-1,u===1&&852<et||u===2&&592<et)return 1;for(;;){for(A=k-J,R=p[O]<D?(T=0,p[O]):p[O]>D?(T=zt[Nt+p[O]],U[at+p[O]]):(T=96,0),m=1<<k-J,y=g=1<<M;h[C+(j>>J)+(g-=m)]=A<<24|T<<16|R|0,g!==0;);for(m=1<<k-1;j&m;)m>>=1;if(m!==0?(j&=m-1,j+=m):j=0,O++,--Q[k]==0){if(k===B)break;k=f[l+p[O]]}if(G<k&&(j&F)!==x){for(J===0&&(J=G),C+=y,L=1<<(M=k-J);M+J<B&&!((L-=Q[M+J])<=0);)M++,L<<=1;if(et+=1<<M,u===1&&852<et||u===2&&592<et)return 1;h[x=j&F]=G<<24|M<<16|C-d|0}}return j!==0&&(h[C+j]=k-J<<24|64<<16|0),v.bits=G,0}},{"../utils/common":41}],51:[function(t,r,e){"use strict";r.exports={2:"need dictionary",1:"stream end",0:"","-1":"file error","-2":"stream error","-3":"data error","-4":"insufficient memory","-5":"buffer error","-6":"incompatible version"}},{}],52:[function(t,r,e){"use strict";var n=t("../utils/common"),i=0,o=1;function a(P){for(var z=P.length;0<=--z;)P[z]=0}var s=0,u=29,f=256,l=f+1+u,c=30,h=19,d=2*l+1,p=15,v=16,m=7,g=256,x=16,F=17,C=18,D=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],A=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],T=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,3,7],R=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],N=new Array(2*(l+2));a(N);var k=new Array(2*c);a(k);var O=new Array(512);a(O);var y=new Array(256);a(y);var B=new Array(u);a(B);var G,M,J,L=new Array(c);function et(P,z,K,Z,W){this.static_tree=P,this.extra_bits=z,this.extra_base=K,this.elems=Z,this.max_length=W,this.has_stree=P&&P.length}function j(P,z){this.dyn_tree=P,this.max_code=0,this.stat_desc=z}function U(P){return P<256?O[P]:O[256+(P>>>7)]}function at(P,z){P.pending_buf[P.pending++]=255&z,P.pending_buf[P.pending++]=z>>>8&255}function Q(P,z,K){P.bi_valid>v-K?(P.bi_buf|=z<<P.bi_valid&65535,at(P,P.bi_buf),P.bi_buf=z>>v-P.bi_valid,P.bi_valid+=K-v):(P.bi_buf|=z<<P.bi_valid&65535,P.bi_valid+=K)}function Y(P,z,K){Q(P,K[2*z],K[2*z+1])}function zt(P,z){for(var K=0;K|=1&P,P>>>=1,K<<=1,0<--z;);return K>>>1}function Nt(P,z,K){var Z,W,$=new Array(p+1),it=0;for(Z=1;Z<=p;Z++)$[Z]=it=it+K[Z-1]<<1;for(W=0;W<=z;W++){var tt=P[2*W+1];tt!==0&&(P[2*W]=zt($[tt]++,tt))}}function xt(P){var z;for(z=0;z<l;z++)P.dyn_ltree[2*z]=0;for(z=0;z<c;z++)P.dyn_dtree[2*z]=0;for(z=0;z<h;z++)P.bl_tree[2*z]=0;P.dyn_ltree[2*g]=1,P.opt_len=P.static_len=0,P.last_lit=P.matches=0}function yt(P){8<P.bi_valid?at(P,P.bi_buf):0<P.bi_valid&&(P.pending_buf[P.pending++]=P.bi_buf),P.bi_buf=0,P.bi_valid=0}function Ut(P,z,K,Z){var W=2*z,$=2*K;return P[W]<P[$]||P[W]===P[$]&&Z[z]<=Z[K]}function At(P,z,K){for(var Z=P.heap[K],W=K<<1;W<=P.heap_len&&(W<P.heap_len&&Ut(z,P.heap[W+1],P.heap[W],P.depth)&&W++,!Ut(z,Z,P.heap[W],P.depth));)P.heap[K]=P.heap[W],K=W,W<<=1;P.heap[K]=Z}function Vt(P,z,K){var Z,W,$,it,tt=0;if(P.last_lit!==0)for(;Z=P.pending_buf[P.d_buf+2*tt]<<8|P.pending_buf[P.d_buf+2*tt+1],W=P.pending_buf[P.l_buf+tt],tt++,Z===0?Y(P,W,z):(Y(P,($=y[W])+f+1,z),(it=D[$])!==0&&Q(P,W-=B[$],it),Y(P,$=U(--Z),K),(it=A[$])!==0&&Q(P,Z-=L[$],it)),tt<P.last_lit;);Y(P,g,z)}function St(P,z){var K,Z,W,$=z.dyn_tree,it=z.stat_desc.static_tree,tt=z.stat_desc.has_stree,ht=z.stat_desc.elems,Wt=-1;for(P.heap_len=0,P.heap_max=d,K=0;K<ht;K++)$[2*K]!==0?(P.heap[++P.heap_len]=Wt=K,P.depth[K]=0):$[2*K+1]=0;for(;P.heap_len<2;)$[2*(W=P.heap[++P.heap_len]=Wt<2?++Wt:0)]=1,P.depth[W]=0,P.opt_len--,tt&&(P.static_len-=it[2*W+1]);for(z.max_code=Wt,K=P.heap_len>>1;1<=K;K--)At(P,$,K);for(W=ht;K=P.heap[1],P.heap[1]=P.heap[P.heap_len--],At(P,$,1),Z=P.heap[1],P.heap[--P.heap_max]=K,P.heap[--P.heap_max]=Z,$[2*W]=$[2*K]+$[2*Z],P.depth[W]=(P.depth[K]>=P.depth[Z]?P.depth[K]:P.depth[Z])+1,$[2*K+1]=$[2*Z+1]=W,P.heap[1]=W++,At(P,$,1),2<=P.heap_len;);P.heap[--P.heap_max]=P.heap[1],(function(Bt,Te){var ti,Ke,ei,Zt,Fo,Fa,or=Te.dyn_tree,Tf=Te.max_code,pd=Te.stat_desc.static_tree,vd=Te.stat_desc.has_stree,md=Te.stat_desc.extra_bits,Ef=Te.stat_desc.extra_base,ri=Te.stat_desc.max_length,So=0;for(Zt=0;Zt<=p;Zt++)Bt.bl_count[Zt]=0;for(or[2*Bt.heap[Bt.heap_max]+1]=0,ti=Bt.heap_max+1;ti<d;ti++)ri<(Zt=or[2*or[2*(Ke=Bt.heap[ti])+1]+1]+1)&&(Zt=ri,So++),or[2*Ke+1]=Zt,Tf<Ke||(Bt.bl_count[Zt]++,Fo=0,Ef<=Ke&&(Fo=md[Ke-Ef]),Fa=or[2*Ke],Bt.opt_len+=Fa*(Zt+Fo),vd&&(Bt.static_len+=Fa*(pd[2*Ke+1]+Fo)));if(So!==0){do{for(Zt=ri-1;Bt.bl_count[Zt]===0;)Zt--;Bt.bl_count[Zt]--,Bt.bl_count[Zt+1]+=2,Bt.bl_count[ri]--,So-=2}while(0<So);for(Zt=ri;Zt!==0;Zt--)for(Ke=Bt.bl_count[Zt];Ke!==0;)Tf<(ei=Bt.heap[--ti])||(or[2*ei+1]!==Zt&&(Bt.opt_len+=(Zt-or[2*ei+1])*or[2*ei],or[2*ei+1]=Zt),Ke--)}})(P,z),Nt($,Wt,P.bl_count)}function b(P,z,K){var Z,W,$=-1,it=z[1],tt=0,ht=7,Wt=4;for(it===0&&(ht=138,Wt=3),z[2*(K+1)+1]=65535,Z=0;Z<=K;Z++)W=it,it=z[2*(Z+1)+1],++tt<ht&&W===it||(tt<Wt?P.bl_tree[2*W]+=tt:W!==0?(W!==$&&P.bl_tree[2*W]++,P.bl_tree[2*x]++):tt<=10?P.bl_tree[2*F]++:P.bl_tree[2*C]++,$=W,Wt=(tt=0)===it?(ht=138,3):W===it?(ht=6,3):(ht=7,4))}function H(P,z,K){var Z,W,$=-1,it=z[1],tt=0,ht=7,Wt=4;for(it===0&&(ht=138,Wt=3),Z=0;Z<=K;Z++)if(W=it,it=z[2*(Z+1)+1],!(++tt<ht&&W===it)){if(tt<Wt)for(;Y(P,W,P.bl_tree),--tt!=0;);else W!==0?(W!==$&&(Y(P,W,P.bl_tree),tt--),Y(P,x,P.bl_tree),Q(P,tt-3,2)):tt<=10?(Y(P,F,P.bl_tree),Q(P,tt-3,3)):(Y(P,C,P.bl_tree),Q(P,tt-11,7));$=W,Wt=(tt=0)===it?(ht=138,3):W===it?(ht=6,3):(ht=7,4)}}a(L);var q=!1;function E(P,z,K,Z){Q(P,(s<<1)+(Z?1:0),3),(function(W,$,it,tt){yt(W),tt&&(at(W,it),at(W,~it)),n.arraySet(W.pending_buf,W.window,$,it,W.pending),W.pending+=it})(P,z,K,!0)}e._tr_init=function(P){q||((function(){var z,K,Z,W,$,it=new Array(p+1);for(W=Z=0;W<u-1;W++)for(B[W]=Z,z=0;z<1<<D[W];z++)y[Z++]=W;for(y[Z-1]=W,W=$=0;W<16;W++)for(L[W]=$,z=0;z<1<<A[W];z++)O[$++]=W;for($>>=7;W<c;W++)for(L[W]=$<<7,z=0;z<1<<A[W]-7;z++)O[256+$++]=W;for(K=0;K<=p;K++)it[K]=0;for(z=0;z<=143;)N[2*z+1]=8,z++,it[8]++;for(;z<=255;)N[2*z+1]=9,z++,it[9]++;for(;z<=279;)N[2*z+1]=7,z++,it[7]++;for(;z<=287;)N[2*z+1]=8,z++,it[8]++;for(Nt(N,l+1,it),z=0;z<c;z++)k[2*z+1]=5,k[2*z]=zt(z,5);G=new et(N,D,f+1,l,p),M=new et(k,A,0,c,p),J=new et(new Array(0),T,0,h,m)})(),q=!0),P.l_desc=new j(P.dyn_ltree,G),P.d_desc=new j(P.dyn_dtree,M),P.bl_desc=new j(P.bl_tree,J),P.bi_buf=0,P.bi_valid=0,xt(P)},e._tr_stored_block=E,e._tr_flush_block=function(P,z,K,Z){var W,$,it=0;0<P.level?(P.strm.data_type===2&&(P.strm.data_type=(function(tt){var ht,Wt=4093624447;for(ht=0;ht<=31;ht++,Wt>>>=1)if(1&Wt&&tt.dyn_ltree[2*ht]!==0)return i;if(tt.dyn_ltree[18]!==0||tt.dyn_ltree[20]!==0||tt.dyn_ltree[26]!==0)return o;for(ht=32;ht<f;ht++)if(tt.dyn_ltree[2*ht]!==0)return o;return i})(P)),St(P,P.l_desc),St(P,P.d_desc),it=(function(tt){var ht;for(b(tt,tt.dyn_ltree,tt.l_desc.max_code),b(tt,tt.dyn_dtree,tt.d_desc.max_code),St(tt,tt.bl_desc),ht=h-1;3<=ht&&tt.bl_tree[2*R[ht]+1]===0;ht--);return tt.opt_len+=3*(ht+1)+5+5+4,ht})(P),W=P.opt_len+3+7>>>3,($=P.static_len+3+7>>>3)<=W&&(W=$)):W=$=K+5,K+4<=W&&z!==-1?E(P,z,K,Z):P.strategy===4||$===W?(Q(P,2+(Z?1:0),3),Vt(P,N,k)):(Q(P,4+(Z?1:0),3),(function(tt,ht,Wt,Bt){var Te;for(Q(tt,ht-257,5),Q(tt,Wt-1,5),Q(tt,Bt-4,4),Te=0;Te<Bt;Te++)Q(tt,tt.bl_tree[2*R[Te]+1],3);H(tt,tt.dyn_ltree,ht-1),H(tt,tt.dyn_dtree,Wt-1)})(P,P.l_desc.max_code+1,P.d_desc.max_code+1,it+1),Vt(P,P.dyn_ltree,P.dyn_dtree)),xt(P),Z&&yt(P)},e._tr_tally=function(P,z,K){return P.pending_buf[P.d_buf+2*P.last_lit]=z>>>8&255,P.pending_buf[P.d_buf+2*P.last_lit+1]=255&z,P.pending_buf[P.l_buf+P.last_lit]=255&K,P.last_lit++,z===0?P.dyn_ltree[2*K]++:(P.matches++,z--,P.dyn_ltree[2*(y[K]+f+1)]++,P.dyn_dtree[2*U(z)]++),P.last_lit===P.lit_bufsize-1},e._tr_align=function(P){Q(P,2,3),Y(P,g,N),(function(z){z.bi_valid===16?(at(z,z.bi_buf),z.bi_buf=0,z.bi_valid=0):8<=z.bi_valid&&(z.pending_buf[z.pending++]=255&z.bi_buf,z.bi_buf>>=8,z.bi_valid-=8)})(P)}},{"../utils/common":41}],53:[function(t,r,e){"use strict";r.exports=function(){this.input=null,this.next_in=0,this.avail_in=0,this.total_in=0,this.output=null,this.next_out=0,this.avail_out=0,this.total_out=0,this.msg="",this.state=null,this.data_type=2,this.adler=0}},{}],54:[function(t,r,e){(function(n){(function(i,o){"use strict";if(!i.setImmediate){var a,s,u,f,l=1,c={},h=!1,d=i.document,p=Object.getPrototypeOf&&Object.getPrototypeOf(i);p=p&&p.setTimeout?p:i,a={}.toString.call(i.process)==="[object process]"?function(x){process.nextTick(function(){m(x)})}:(function(){if(i.postMessage&&!i.importScripts){var x=!0,F=i.onmessage;return i.onmessage=function(){x=!1},i.postMessage("","*"),i.onmessage=F,x}})()?(f="setImmediate$"+Math.random()+"$",i.addEventListener?i.addEventListener("message",g,!1):i.attachEvent("onmessage",g),function(x){i.postMessage(f+x,"*")}):i.MessageChannel?((u=new MessageChannel).port1.onmessage=function(x){m(x.data)},function(x){u.port2.postMessage(x)}):d&&"onreadystatechange"in d.createElement("script")?(s=d.documentElement,function(x){var F=d.createElement("script");F.onreadystatechange=function(){m(x),F.onreadystatechange=null,s.removeChild(F),F=null},s.appendChild(F)}):function(x){setTimeout(m,0,x)},p.setImmediate=function(x){typeof x!="function"&&(x=new Function(""+x));for(var F=new Array(arguments.length-1),C=0;C<F.length;C++)F[C]=arguments[C+1];var D={callback:x,args:F};return c[l]=D,a(l),l++},p.clearImmediate=v}function v(x){delete c[x]}function m(x){if(h)setTimeout(m,0,x);else{var F=c[x];if(F){h=!0;try{(function(C){var D=C.callback,A=C.args;switch(A.length){case 0:D();break;case 1:D(A[0]);break;case 2:D(A[0],A[1]);break;case 3:D(A[0],A[1],A[2]);break;default:D.apply(o,A)}})(F)}finally{v(x),h=!1}}}}function g(x){x.source===i&&typeof x.data=="string"&&x.data.indexOf(f)===0&&m(+x.data.slice(f.length))}})(typeof self>"u"?n===void 0?this:n:self)}).call(this,typeof global<"u"?global:typeof self<"u"?self:typeof window<"u"?window:{})},{}]},{},[10])(10)})});var If=oe((Da,ka)=>{(function(t,r){typeof define=="function"&&define.amd?define([],r):typeof Da<"u"?r():(r(),t.FileSaver={})})(Da,function(){"use strict";function t(s,u){return typeof u>"u"?u={autoBom:!1}:typeof u!="object"&&(console.warn("Deprecated: Expected third argument to be a object"),u={autoBom:!u}),u.autoBom&&/^\s*(?:text\/\S*|application\/xml|\S*\/\S*\+xml)\s*;.*charset\s*=\s*utf-8/i.test(s.type)?new Blob(["\uFEFF",s],{type:s.type}):s}function r(s,u,f){var l=new XMLHttpRequest;l.open("GET",s),l.responseType="blob",l.onload=function(){a(l.response,u,f)},l.onerror=function(){console.error("could not download file")},l.send()}function e(s){var u=new XMLHttpRequest;u.open("HEAD",s,!1);try{u.send()}catch{}return 200<=u.status&&299>=u.status}function n(s){try{s.dispatchEvent(new MouseEvent("click"))}catch{var u=document.createEvent("MouseEvents");u.initMouseEvent("click",!0,!0,window,0,0,0,80,20,!1,!1,!1,!1,0,null),s.dispatchEvent(u)}}var i=typeof window=="object"&&window.window===window?window:typeof self=="object"&&self.self===self?self:typeof global=="object"&&global.global===global?global:void 0,o=i.navigator&&/Macintosh/.test(navigator.userAgent)&&/AppleWebKit/.test(navigator.userAgent)&&!/Safari/.test(navigator.userAgent),a=i.saveAs||(typeof window!="object"||window!==i?function(){}:"download"in HTMLAnchorElement.prototype&&!o?function(s,u,f){var l=i.URL||i.webkitURL,c=document.createElement("a");u=u||s.name||"download",c.download=u,c.rel="noopener",typeof s=="string"?(c.href=s,c.origin===location.origin?n(c):e(c.href)?r(s,u,f):n(c,c.target="_blank")):(c.href=l.createObjectURL(s),setTimeout(function(){l.revokeObjectURL(c.href)},4e4),setTimeout(function(){n(c)},0))}:"msSaveOrOpenBlob"in navigator?function(s,u,f){if(u=u||s.name||"download",typeof s!="string")navigator.msSaveOrOpenBlob(t(s,f),u);else if(e(s))r(s,u,f);else{var l=document.createElement("a");l.href=s,l.target="_blank",setTimeout(function(){n(l)})}}:function(s,u,f,l){if(l=l||open("","_blank"),l&&(l.document.title=l.document.body.innerText="downloading..."),typeof s=="string")return r(s,u,f);var c=s.type==="application/octet-stream",h=/constructor/i.test(i.HTMLElement)||i.safari,d=/CriOS\/[\d]+/.test(navigator.userAgent);if((d||c&&h||o)&&typeof FileReader<"u"){var p=new FileReader;p.onloadend=function(){var g=p.result;g=d?g:g.replace(/^data:[^;]*;/,"data:attachment/file;"),l?l.location.href=g:location=g,l=null},p.readAsDataURL(s)}else{var v=i.URL||i.webkitURL,m=v.createObjectURL(s);l?l.location=m:location.href=m,l=null,setTimeout(function(){v.revokeObjectURL(m)},4e4)}});i.saveAs=a.saveAs=a,typeof ka<"u"&&(ka.exports=a)})});var fr=oe(ve=>{"use strict";var B0=typeof Uint8Array<"u"&&typeof Uint16Array<"u"&&typeof Int32Array<"u";function I0(t,r){return Object.prototype.hasOwnProperty.call(t,r)}ve.assign=function(t){for(var r=Array.prototype.slice.call(arguments,1);r.length;){var e=r.shift();if(e){if(typeof e!="object")throw new TypeError(e+"must be non-object");for(var n in e)I0(e,n)&&(t[n]=e[n])}}return t};ve.shrinkBuf=function(t,r){return t.length===r?t:t.subarray?t.subarray(0,r):(t.length=r,t)};var z0={arraySet:function(t,r,e,n,i){if(r.subarray&&t.subarray){t.set(r.subarray(e,e+n),i);return}for(var o=0;o<n;o++)t[i+o]=r[e+o]},flattenChunks:function(t){var r,e,n,i,o,a;for(n=0,r=0,e=t.length;r<e;r++)n+=t[r].length;for(a=new Uint8Array(n),i=0,r=0,e=t.length;r<e;r++)o=t[r],a.set(o,i),i+=o.length;return a}},N0={arraySet:function(t,r,e,n,i){for(var o=0;o<n;o++)t[i+o]=r[e+o]},flattenChunks:function(t){return[].concat.apply([],t)}};ve.setTyped=function(t){t?(ve.Buf8=Uint8Array,ve.Buf16=Uint16Array,ve.Buf32=Int32Array,ve.assign(ve,z0)):(ve.Buf8=Array,ve.Buf16=Array,ve.Buf32=Array,ve.assign(ve,N0))};ve.setTyped(B0)});var Xu=oe(Sn=>{"use strict";var j0=fr(),U0=4,ku=0,Cu=1,M0=2;function Fn(t){for(var r=t.length;--r>=0;)t[r]=0}var L0=0,Ru=1,W0=2,V0=3,q0=258,ls=29,wi=256,gi=wi+1+ls,wn=30,cs=19,Bu=2*gi+1,Kr=15,is=16,G0=7,hs=256,Iu=16,zu=17,Nu=18,fs=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],Io=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],H0=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,3,7],ju=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],K0=512,ur=new Array((gi+2)*2);Fn(ur);var mi=new Array(wn*2);Fn(mi);var yi=new Array(K0);Fn(yi);var bi=new Array(q0-V0+1);Fn(bi);var ds=new Array(ls);Fn(ds);var zo=new Array(wn);Fn(zo);function os(t,r,e,n,i){this.static_tree=t,this.extra_bits=r,this.extra_base=e,this.elems=n,this.max_length=i,this.has_stree=t&&t.length}var Uu,Mu,Lu;function as(t,r){this.dyn_tree=t,this.max_code=0,this.stat_desc=r}function Wu(t){return t<256?yi[t]:yi[256+(t>>>7)]}function xi(t,r){t.pending_buf[t.pending++]=r&255,t.pending_buf[t.pending++]=r>>>8&255}function we(t,r,e){t.bi_valid>is-e?(t.bi_buf|=r<<t.bi_valid&65535,xi(t,t.bi_buf),t.bi_buf=r>>is-t.bi_valid,t.bi_valid+=e-is):(t.bi_buf|=r<<t.bi_valid&65535,t.bi_valid+=e)}function _e(t,r,e){we(t,e[r*2],e[r*2+1])}function Vu(t,r){var e=0;do e|=t&1,t>>>=1,e<<=1;while(--r>0);return e>>>1}function X0(t){t.bi_valid===16?(xi(t,t.bi_buf),t.bi_buf=0,t.bi_valid=0):t.bi_valid>=8&&(t.pending_buf[t.pending++]=t.bi_buf&255,t.bi_buf>>=8,t.bi_valid-=8)}function _0(t,r){var e=r.dyn_tree,n=r.max_code,i=r.stat_desc.static_tree,o=r.stat_desc.has_stree,a=r.stat_desc.extra_bits,s=r.stat_desc.extra_base,u=r.stat_desc.max_length,f,l,c,h,d,p,v=0;for(h=0;h<=Kr;h++)t.bl_count[h]=0;for(e[t.heap[t.heap_max]*2+1]=0,f=t.heap_max+1;f<Bu;f++)l=t.heap[f],h=e[e[l*2+1]*2+1]+1,h>u&&(h=u,v++),e[l*2+1]=h,!(l>n)&&(t.bl_count[h]++,d=0,l>=s&&(d=a[l-s]),p=e[l*2],t.opt_len+=p*(h+d),o&&(t.static_len+=p*(i[l*2+1]+d)));if(v!==0){do{for(h=u-1;t.bl_count[h]===0;)h--;t.bl_count[h]--,t.bl_count[h+1]+=2,t.bl_count[u]--,v-=2}while(v>0);for(h=u;h!==0;h--)for(l=t.bl_count[h];l!==0;)c=t.heap[--f],!(c>n)&&(e[c*2+1]!==h&&(t.opt_len+=(h-e[c*2+1])*e[c*2],e[c*2+1]=h),l--)}}function qu(t,r,e){var n=new Array(Kr+1),i=0,o,a;for(o=1;o<=Kr;o++)n[o]=i=i+e[o-1]<<1;for(a=0;a<=r;a++){var s=t[a*2+1];s!==0&&(t[a*2]=Vu(n[s]++,s))}}function Z0(){var t,r,e,n,i,o=new Array(Kr+1);for(e=0,n=0;n<ls-1;n++)for(ds[n]=e,t=0;t<1<<fs[n];t++)bi[e++]=n;for(bi[e-1]=n,i=0,n=0;n<16;n++)for(zo[n]=i,t=0;t<1<<Io[n];t++)yi[i++]=n;for(i>>=7;n<wn;n++)for(zo[n]=i<<7,t=0;t<1<<Io[n]-7;t++)yi[256+i++]=n;for(r=0;r<=Kr;r++)o[r]=0;for(t=0;t<=143;)ur[t*2+1]=8,t++,o[8]++;for(;t<=255;)ur[t*2+1]=9,t++,o[9]++;for(;t<=279;)ur[t*2+1]=7,t++,o[7]++;for(;t<=287;)ur[t*2+1]=8,t++,o[8]++;for(qu(ur,gi+1,o),t=0;t<wn;t++)mi[t*2+1]=5,mi[t*2]=Vu(t,5);Uu=new os(ur,fs,wi+1,gi,Kr),Mu=new os(mi,Io,0,wn,Kr),Lu=new os(new Array(0),H0,0,cs,G0)}function Gu(t){var r;for(r=0;r<gi;r++)t.dyn_ltree[r*2]=0;for(r=0;r<wn;r++)t.dyn_dtree[r*2]=0;for(r=0;r<cs;r++)t.bl_tree[r*2]=0;t.dyn_ltree[hs*2]=1,t.opt_len=t.static_len=0,t.last_lit=t.matches=0}function Hu(t){t.bi_valid>8?xi(t,t.bi_buf):t.bi_valid>0&&(t.pending_buf[t.pending++]=t.bi_buf),t.bi_buf=0,t.bi_valid=0}function Y0(t,r,e,n){Hu(t),n&&(xi(t,e),xi(t,~e)),j0.arraySet(t.pending_buf,t.window,r,e,t.pending),t.pending+=e}function Pu(t,r,e,n){var i=r*2,o=e*2;return t[i]<t[o]||t[i]===t[o]&&n[r]<=n[e]}function ss(t,r,e){for(var n=t.heap[e],i=e<<1;i<=t.heap_len&&(i<t.heap_len&&Pu(r,t.heap[i+1],t.heap[i],t.depth)&&i++,!Pu(r,n,t.heap[i],t.depth));)t.heap[e]=t.heap[i],e=i,i<<=1;t.heap[e]=n}function Au(t,r,e){var n,i,o=0,a,s;if(t.last_lit!==0)do n=t.pending_buf[t.d_buf+o*2]<<8|t.pending_buf[t.d_buf+o*2+1],i=t.pending_buf[t.l_buf+o],o++,n===0?_e(t,i,r):(a=bi[i],_e(t,a+wi+1,r),s=fs[a],s!==0&&(i-=ds[a],we(t,i,s)),n--,a=Wu(n),_e(t,a,e),s=Io[a],s!==0&&(n-=zo[a],we(t,n,s)));while(o<t.last_lit);_e(t,hs,r)}function us(t,r){var e=r.dyn_tree,n=r.stat_desc.static_tree,i=r.stat_desc.has_stree,o=r.stat_desc.elems,a,s,u=-1,f;for(t.heap_len=0,t.heap_max=Bu,a=0;a<o;a++)e[a*2]!==0?(t.heap[++t.heap_len]=u=a,t.depth[a]=0):e[a*2+1]=0;for(;t.heap_len<2;)f=t.heap[++t.heap_len]=u<2?++u:0,e[f*2]=1,t.depth[f]=0,t.opt_len--,i&&(t.static_len-=n[f*2+1]);for(r.max_code=u,a=t.heap_len>>1;a>=1;a--)ss(t,e,a);f=o;do a=t.heap[1],t.heap[1]=t.heap[t.heap_len--],ss(t,e,1),s=t.heap[1],t.heap[--t.heap_max]=a,t.heap[--t.heap_max]=s,e[f*2]=e[a*2]+e[s*2],t.depth[f]=(t.depth[a]>=t.depth[s]?t.depth[a]:t.depth[s])+1,e[a*2+1]=e[s*2+1]=f,t.heap[1]=f++,ss(t,e,1);while(t.heap_len>=2);t.heap[--t.heap_max]=t.heap[1],_0(t,r),qu(e,u,t.bl_count)}function Tu(t,r,e){var n,i=-1,o,a=r[1],s=0,u=7,f=4;for(a===0&&(u=138,f=3),r[(e+1)*2+1]=65535,n=0;n<=e;n++)o=a,a=r[(n+1)*2+1],!(++s<u&&o===a)&&(s<f?t.bl_tree[o*2]+=s:o!==0?(o!==i&&t.bl_tree[o*2]++,t.bl_tree[Iu*2]++):s<=10?t.bl_tree[zu*2]++:t.bl_tree[Nu*2]++,s=0,i=o,a===0?(u=138,f=3):o===a?(u=6,f=3):(u=7,f=4))}function Eu(t,r,e){var n,i=-1,o,a=r[1],s=0,u=7,f=4;for(a===0&&(u=138,f=3),n=0;n<=e;n++)if(o=a,a=r[(n+1)*2+1],!(++s<u&&o===a)){if(s<f)do _e(t,o,t.bl_tree);while(--s!==0);else o!==0?(o!==i&&(_e(t,o,t.bl_tree),s--),_e(t,Iu,t.bl_tree),we(t,s-3,2)):s<=10?(_e(t,zu,t.bl_tree),we(t,s-3,3)):(_e(t,Nu,t.bl_tree),we(t,s-11,7));s=0,i=o,a===0?(u=138,f=3):o===a?(u=6,f=3):(u=7,f=4)}}function J0(t){var r;for(Tu(t,t.dyn_ltree,t.l_desc.max_code),Tu(t,t.dyn_dtree,t.d_desc.max_code),us(t,t.bl_desc),r=cs-1;r>=3&&t.bl_tree[ju[r]*2+1]===0;r--);return t.opt_len+=3*(r+1)+5+5+4,r}function Q0(t,r,e,n){var i;for(we(t,r-257,5),we(t,e-1,5),we(t,n-4,4),i=0;i<n;i++)we(t,t.bl_tree[ju[i]*2+1],3);Eu(t,t.dyn_ltree,r-1),Eu(t,t.dyn_dtree,e-1)}function $0(t){var r=4093624447,e;for(e=0;e<=31;e++,r>>>=1)if(r&1&&t.dyn_ltree[e*2]!==0)return ku;if(t.dyn_ltree[18]!==0||t.dyn_ltree[20]!==0||t.dyn_ltree[26]!==0)return Cu;for(e=32;e<wi;e++)if(t.dyn_ltree[e*2]!==0)return Cu;return ku}var Ou=!1;function tp(t){Ou||(Z0(),Ou=!0),t.l_desc=new as(t.dyn_ltree,Uu),t.d_desc=new as(t.dyn_dtree,Mu),t.bl_desc=new as(t.bl_tree,Lu),t.bi_buf=0,t.bi_valid=0,Gu(t)}function Ku(t,r,e,n){we(t,(L0<<1)+(n?1:0),3),Y0(t,r,e,!0)}function ep(t){we(t,Ru<<1,3),_e(t,hs,ur),X0(t)}function rp(t,r,e,n){var i,o,a=0;t.level>0?(t.strm.data_type===M0&&(t.strm.data_type=$0(t)),us(t,t.l_desc),us(t,t.d_desc),a=J0(t),i=t.opt_len+3+7>>>3,o=t.static_len+3+7>>>3,o<=i&&(i=o)):i=o=e+5,e+4<=i&&r!==-1?Ku(t,r,e,n):t.strategy===U0||o===i?(we(t,(Ru<<1)+(n?1:0),3),Au(t,ur,mi)):(we(t,(W0<<1)+(n?1:0),3),Q0(t,t.l_desc.max_code+1,t.d_desc.max_code+1,a+1),Au(t,t.dyn_ltree,t.dyn_dtree)),Gu(t),n&&Hu(t)}function np(t,r,e){return t.pending_buf[t.d_buf+t.last_lit*2]=r>>>8&255,t.pending_buf[t.d_buf+t.last_lit*2+1]=r&255,t.pending_buf[t.l_buf+t.last_lit]=e&255,t.last_lit++,r===0?t.dyn_ltree[e*2]++:(t.matches++,r--,t.dyn_ltree[(bi[e]+wi+1)*2]++,t.dyn_dtree[Wu(r)*2]++),t.last_lit===t.lit_bufsize-1}Sn._tr_init=tp;Sn._tr_stored_block=Ku;Sn._tr_flush_block=rp;Sn._tr_tally=np;Sn._tr_align=ep});var ps=oe((o1,_u)=>{"use strict";function ip(t,r,e,n){for(var i=t&65535|0,o=t>>>16&65535|0,a=0;e!==0;){a=e>2e3?2e3:e,e-=a;do i=i+r[n++]|0,o=o+i|0;while(--a);i%=65521,o%=65521}return i|o<<16|0}_u.exports=ip});var vs=oe((a1,Zu)=>{"use strict";function op(){for(var t,r=[],e=0;e<256;e++){t=e;for(var n=0;n<8;n++)t=t&1?3988292384^t>>>1:t>>>1;r[e]=t}return r}var ap=op();function sp(t,r,e,n){var i=ap,o=n+e;t^=-1;for(var a=n;a<o;a++)t=t>>>8^i[(t^r[a])&255];return t^-1}Zu.exports=sp});var No=oe((s1,Yu)=>{"use strict";Yu.exports={2:"need dictionary",1:"stream end",0:"","-1":"file error","-2":"stream error","-3":"data error","-4":"insufficient memory","-5":"buffer error","-6":"incompatible version"}});var ol=oe(Je=>{"use strict";var me=fr(),Ee=Xu(),tl=ps(),xr=vs(),fp=No(),Yr=0,up=1,lp=3,kr=4,Ju=5,Ye=0,Qu=1,Oe=-2,cp=-3,ms=-5,hp=-1,dp=1,jo=2,pp=3,vp=4,mp=0,gp=2,Wo=8,yp=9,bp=15,xp=8,wp=29,Fp=256,ys=Fp+1+wp,Sp=30,Dp=19,kp=2*ys+1,Cp=15,Rt=3,Sr=258,Le=Sr+Rt+1,Pp=32,Vo=42,bs=69,Uo=73,Mo=91,Lo=103,Xr=113,Si=666,re=1,Di=2,_r=3,Cn=4,Ap=3;function Dr(t,r){return t.msg=fp[r],r}function $u(t){return(t<<1)-(t>4?9:0)}function Fr(t){for(var r=t.length;--r>=0;)t[r]=0}function wr(t){var r=t.state,e=r.pending;e>t.avail_out&&(e=t.avail_out),e!==0&&(me.arraySet(t.output,r.pending_buf,r.pending_out,e,t.next_out),t.next_out+=e,r.pending_out+=e,t.total_out+=e,t.avail_out-=e,r.pending-=e,r.pending===0&&(r.pending_out=0))}function fe(t,r){Ee._tr_flush_block(t,t.block_start>=0?t.block_start:-1,t.strstart-t.block_start,r),t.block_start=t.strstart,wr(t.strm)}function It(t,r){t.pending_buf[t.pending++]=r}function Fi(t,r){t.pending_buf[t.pending++]=r>>>8&255,t.pending_buf[t.pending++]=r&255}function Tp(t,r,e,n){var i=t.avail_in;return i>n&&(i=n),i===0?0:(t.avail_in-=i,me.arraySet(r,t.input,t.next_in,i,e),t.state.wrap===1?t.adler=tl(t.adler,r,i,e):t.state.wrap===2&&(t.adler=xr(t.adler,r,i,e)),t.next_in+=i,t.total_in+=i,i)}function el(t,r){var e=t.max_chain_length,n=t.strstart,i,o,a=t.prev_length,s=t.nice_match,u=t.strstart>t.w_size-Le?t.strstart-(t.w_size-Le):0,f=t.window,l=t.w_mask,c=t.prev,h=t.strstart+Sr,d=f[n+a-1],p=f[n+a];t.prev_length>=t.good_match&&(e>>=2),s>t.lookahead&&(s=t.lookahead);do if(i=r,!(f[i+a]!==p||f[i+a-1]!==d||f[i]!==f[n]||f[++i]!==f[n+1])){n+=2,i++;do;while(f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&f[++n]===f[++i]&&n<h);if(o=Sr-(h-n),n=h-Sr,o>a){if(t.match_start=r,a=o,o>=s)break;d=f[n+a-1],p=f[n+a]}}while((r=c[r&l])>u&&--e!==0);return a<=t.lookahead?a:t.lookahead}function Zr(t){var r=t.w_size,e,n,i,o,a;do{if(o=t.window_size-t.lookahead-t.strstart,t.strstart>=r+(r-Le)){me.arraySet(t.window,t.window,r,r,0),t.match_start-=r,t.strstart-=r,t.block_start-=r,n=t.hash_size,e=n;do i=t.head[--e],t.head[e]=i>=r?i-r:0;while(--n);n=r,e=n;do i=t.prev[--e],t.prev[e]=i>=r?i-r:0;while(--n);o+=r}if(t.strm.avail_in===0)break;if(n=Tp(t.strm,t.window,t.strstart+t.lookahead,o),t.lookahead+=n,t.lookahead+t.insert>=Rt)for(a=t.strstart-t.insert,t.ins_h=t.window[a],t.ins_h=(t.ins_h<<t.hash_shift^t.window[a+1])&t.hash_mask;t.insert&&(t.ins_h=(t.ins_h<<t.hash_shift^t.window[a+Rt-1])&t.hash_mask,t.prev[a&t.w_mask]=t.head[t.ins_h],t.head[t.ins_h]=a,a++,t.insert--,!(t.lookahead+t.insert<Rt)););}while(t.lookahead<Le&&t.strm.avail_in!==0)}function Ep(t,r){var e=65535;for(e>t.pending_buf_size-5&&(e=t.pending_buf_size-5);;){if(t.lookahead<=1){if(Zr(t),t.lookahead===0&&r===Yr)return re;if(t.lookahead===0)break}t.strstart+=t.lookahead,t.lookahead=0;var n=t.block_start+e;if((t.strstart===0||t.strstart>=n)&&(t.lookahead=t.strstart-n,t.strstart=n,fe(t,!1),t.strm.avail_out===0)||t.strstart-t.block_start>=t.w_size-Le&&(fe(t,!1),t.strm.avail_out===0))return re}return t.insert=0,r===kr?(fe(t,!0),t.strm.avail_out===0?_r:Cn):(t.strstart>t.block_start&&(fe(t,!1),t.strm.avail_out===0),re)}function gs(t,r){for(var e,n;;){if(t.lookahead<Le){if(Zr(t),t.lookahead<Le&&r===Yr)return re;if(t.lookahead===0)break}if(e=0,t.lookahead>=Rt&&(t.ins_h=(t.ins_h<<t.hash_shift^t.window[t.strstart+Rt-1])&t.hash_mask,e=t.prev[t.strstart&t.w_mask]=t.head[t.ins_h],t.head[t.ins_h]=t.strstart),e!==0&&t.strstart-e<=t.w_size-Le&&(t.match_length=el(t,e)),t.match_length>=Rt)if(n=Ee._tr_tally(t,t.strstart-t.match_start,t.match_length-Rt),t.lookahead-=t.match_length,t.match_length<=t.max_lazy_match&&t.lookahead>=Rt){t.match_length--;do t.strstart++,t.ins_h=(t.ins_h<<t.hash_shift^t.window[t.strstart+Rt-1])&t.hash_mask,e=t.prev[t.strstart&t.w_mask]=t.head[t.ins_h],t.head[t.ins_h]=t.strstart;while(--t.match_length!==0);t.strstart++}else t.strstart+=t.match_length,t.match_length=0,t.ins_h=t.window[t.strstart],t.ins_h=(t.ins_h<<t.hash_shift^t.window[t.strstart+1])&t.hash_mask;else n=Ee._tr_tally(t,0,t.window[t.strstart]),t.lookahead--,t.strstart++;if(n&&(fe(t,!1),t.strm.avail_out===0))return re}return t.insert=t.strstart<Rt-1?t.strstart:Rt-1,r===kr?(fe(t,!0),t.strm.avail_out===0?_r:Cn):t.last_lit&&(fe(t,!1),t.strm.avail_out===0)?re:Di}function Dn(t,r){for(var e,n,i;;){if(t.lookahead<Le){if(Zr(t),t.lookahead<Le&&r===Yr)return re;if(t.lookahead===0)break}if(e=0,t.lookahead>=Rt&&(t.ins_h=(t.ins_h<<t.hash_shift^t.window[t.strstart+Rt-1])&t.hash_mask,e=t.prev[t.strstart&t.w_mask]=t.head[t.ins_h],t.head[t.ins_h]=t.strstart),t.prev_length=t.match_length,t.prev_match=t.match_start,t.match_length=Rt-1,e!==0&&t.prev_length<t.max_lazy_match&&t.strstart-e<=t.w_size-Le&&(t.match_length=el(t,e),t.match_length<=5&&(t.strategy===dp||t.match_length===Rt&&t.strstart-t.match_start>4096)&&(t.match_length=Rt-1)),t.prev_length>=Rt&&t.match_length<=t.prev_length){i=t.strstart+t.lookahead-Rt,n=Ee._tr_tally(t,t.strstart-1-t.prev_match,t.prev_length-Rt),t.lookahead-=t.prev_length-1,t.prev_length-=2;do++t.strstart<=i&&(t.ins_h=(t.ins_h<<t.hash_shift^t.window[t.strstart+Rt-1])&t.hash_mask,e=t.prev[t.strstart&t.w_mask]=t.head[t.ins_h],t.head[t.ins_h]=t.strstart);while(--t.prev_length!==0);if(t.match_available=0,t.match_length=Rt-1,t.strstart++,n&&(fe(t,!1),t.strm.avail_out===0))return re}else if(t.match_available){if(n=Ee._tr_tally(t,0,t.window[t.strstart-1]),n&&fe(t,!1),t.strstart++,t.lookahead--,t.strm.avail_out===0)return re}else t.match_available=1,t.strstart++,t.lookahead--}return t.match_available&&(n=Ee._tr_tally(t,0,t.window[t.strstart-1]),t.match_available=0),t.insert=t.strstart<Rt-1?t.strstart:Rt-1,r===kr?(fe(t,!0),t.strm.avail_out===0?_r:Cn):t.last_lit&&(fe(t,!1),t.strm.avail_out===0)?re:Di}function Op(t,r){for(var e,n,i,o,a=t.window;;){if(t.lookahead<=Sr){if(Zr(t),t.lookahead<=Sr&&r===Yr)return re;if(t.lookahead===0)break}if(t.match_length=0,t.lookahead>=Rt&&t.strstart>0&&(i=t.strstart-1,n=a[i],n===a[++i]&&n===a[++i]&&n===a[++i])){o=t.strstart+Sr;do;while(n===a[++i]&&n===a[++i]&&n===a[++i]&&n===a[++i]&&n===a[++i]&&n===a[++i]&&n===a[++i]&&n===a[++i]&&i<o);t.match_length=Sr-(o-i),t.match_length>t.lookahead&&(t.match_length=t.lookahead)}if(t.match_length>=Rt?(e=Ee._tr_tally(t,1,t.match_length-Rt),t.lookahead-=t.match_length,t.strstart+=t.match_length,t.match_length=0):(e=Ee._tr_tally(t,0,t.window[t.strstart]),t.lookahead--,t.strstart++),e&&(fe(t,!1),t.strm.avail_out===0))return re}return t.insert=0,r===kr?(fe(t,!0),t.strm.avail_out===0?_r:Cn):t.last_lit&&(fe(t,!1),t.strm.avail_out===0)?re:Di}function Rp(t,r){for(var e;;){if(t.lookahead===0&&(Zr(t),t.lookahead===0)){if(r===Yr)return re;break}if(t.match_length=0,e=Ee._tr_tally(t,0,t.window[t.strstart]),t.lookahead--,t.strstart++,e&&(fe(t,!1),t.strm.avail_out===0))return re}return t.insert=0,r===kr?(fe(t,!0),t.strm.avail_out===0?_r:Cn):t.last_lit&&(fe(t,!1),t.strm.avail_out===0)?re:Di}function Ze(t,r,e,n,i){this.good_length=t,this.max_lazy=r,this.nice_length=e,this.max_chain=n,this.func=i}var kn;kn=[new Ze(0,0,0,0,Ep),new Ze(4,4,8,4,gs),new Ze(4,5,16,8,gs),new Ze(4,6,32,32,gs),new Ze(4,4,16,16,Dn),new Ze(8,16,32,32,Dn),new Ze(8,16,128,128,Dn),new Ze(8,32,128,256,Dn),new Ze(32,128,258,1024,Dn),new Ze(32,258,258,4096,Dn)];function Bp(t){t.window_size=2*t.w_size,Fr(t.head),t.max_lazy_match=kn[t.level].max_lazy,t.good_match=kn[t.level].good_length,t.nice_match=kn[t.level].nice_length,t.max_chain_length=kn[t.level].max_chain,t.strstart=0,t.block_start=0,t.lookahead=0,t.insert=0,t.match_length=t.prev_length=Rt-1,t.match_available=0,t.ins_h=0}function Ip(){this.strm=null,this.status=0,this.pending_buf=null,this.pending_buf_size=0,this.pending_out=0,this.pending=0,this.wrap=0,this.gzhead=null,this.gzindex=0,this.method=Wo,this.last_flush=-1,this.w_size=0,this.w_bits=0,this.w_mask=0,this.window=null,this.window_size=0,this.prev=null,this.head=null,this.ins_h=0,this.hash_size=0,this.hash_bits=0,this.hash_mask=0,this.hash_shift=0,this.block_start=0,this.match_length=0,this.prev_match=0,this.match_available=0,this.strstart=0,this.match_start=0,this.lookahead=0,this.prev_length=0,this.max_chain_length=0,this.max_lazy_match=0,this.level=0,this.strategy=0,this.good_match=0,this.nice_match=0,this.dyn_ltree=new me.Buf16(kp*2),this.dyn_dtree=new me.Buf16((2*Sp+1)*2),this.bl_tree=new me.Buf16((2*Dp+1)*2),Fr(this.dyn_ltree),Fr(this.dyn_dtree),Fr(this.bl_tree),this.l_desc=null,this.d_desc=null,this.bl_desc=null,this.bl_count=new me.Buf16(Cp+1),this.heap=new me.Buf16(2*ys+1),Fr(this.heap),this.heap_len=0,this.heap_max=0,this.depth=new me.Buf16(2*ys+1),Fr(this.depth),this.l_buf=0,this.lit_bufsize=0,this.last_lit=0,this.d_buf=0,this.opt_len=0,this.static_len=0,this.matches=0,this.insert=0,this.bi_buf=0,this.bi_valid=0}function rl(t){var r;return!t||!t.state?Dr(t,Oe):(t.total_in=t.total_out=0,t.data_type=gp,r=t.state,r.pending=0,r.pending_out=0,r.wrap<0&&(r.wrap=-r.wrap),r.status=r.wrap?Vo:Xr,t.adler=r.wrap===2?0:1,r.last_flush=Yr,Ee._tr_init(r),Ye)}function nl(t){var r=rl(t);return r===Ye&&Bp(t.state),r}function zp(t,r){return!t||!t.state||t.state.wrap!==2?Oe:(t.state.gzhead=r,Ye)}function il(t,r,e,n,i,o){if(!t)return Oe;var a=1;if(r===hp&&(r=6),n<0?(a=0,n=-n):n>15&&(a=2,n-=16),i<1||i>yp||e!==Wo||n<8||n>15||r<0||r>9||o<0||o>vp)return Dr(t,Oe);n===8&&(n=9);var s=new Ip;return t.state=s,s.strm=t,s.wrap=a,s.gzhead=null,s.w_bits=n,s.w_size=1<<s.w_bits,s.w_mask=s.w_size-1,s.hash_bits=i+7,s.hash_size=1<<s.hash_bits,s.hash_mask=s.hash_size-1,s.hash_shift=~~((s.hash_bits+Rt-1)/Rt),s.window=new me.Buf8(s.w_size*2),s.head=new me.Buf16(s.hash_size),s.prev=new me.Buf16(s.w_size),s.lit_bufsize=1<<i+6,s.pending_buf_size=s.lit_bufsize*4,s.pending_buf=new me.Buf8(s.pending_buf_size),s.d_buf=1*s.lit_bufsize,s.l_buf=3*s.lit_bufsize,s.level=r,s.strategy=o,s.method=e,nl(t)}function Np(t,r){return il(t,r,Wo,bp,xp,mp)}function jp(t,r){var e,n,i,o;if(!t||!t.state||r>Ju||r<0)return t?Dr(t,Oe):Oe;if(n=t.state,!t.output||!t.input&&t.avail_in!==0||n.status===Si&&r!==kr)return Dr(t,t.avail_out===0?ms:Oe);if(n.strm=t,e=n.last_flush,n.last_flush=r,n.status===Vo)if(n.wrap===2)t.adler=0,It(n,31),It(n,139),It(n,8),n.gzhead?(It(n,(n.gzhead.text?1:0)+(n.gzhead.hcrc?2:0)+(n.gzhead.extra?4:0)+(n.gzhead.name?8:0)+(n.gzhead.comment?16:0)),It(n,n.gzhead.time&255),It(n,n.gzhead.time>>8&255),It(n,n.gzhead.time>>16&255),It(n,n.gzhead.time>>24&255),It(n,n.level===9?2:n.strategy>=jo||n.level<2?4:0),It(n,n.gzhead.os&255),n.gzhead.extra&&n.gzhead.extra.length&&(It(n,n.gzhead.extra.length&255),It(n,n.gzhead.extra.length>>8&255)),n.gzhead.hcrc&&(t.adler=xr(t.adler,n.pending_buf,n.pending,0)),n.gzindex=0,n.status=bs):(It(n,0),It(n,0),It(n,0),It(n,0),It(n,0),It(n,n.level===9?2:n.strategy>=jo||n.level<2?4:0),It(n,Ap),n.status=Xr);else{var a=Wo+(n.w_bits-8<<4)<<8,s=-1;n.strategy>=jo||n.level<2?s=0:n.level<6?s=1:n.level===6?s=2:s=3,a|=s<<6,n.strstart!==0&&(a|=Pp),a+=31-a%31,n.status=Xr,Fi(n,a),n.strstart!==0&&(Fi(n,t.adler>>>16),Fi(n,t.adler&65535)),t.adler=1}if(n.status===bs)if(n.gzhead.extra){for(i=n.pending;n.gzindex<(n.gzhead.extra.length&65535)&&!(n.pending===n.pending_buf_size&&(n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),wr(t),i=n.pending,n.pending===n.pending_buf_size));)It(n,n.gzhead.extra[n.gzindex]&255),n.gzindex++;n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),n.gzindex===n.gzhead.extra.length&&(n.gzindex=0,n.status=Uo)}else n.status=Uo;if(n.status===Uo)if(n.gzhead.name){i=n.pending;do{if(n.pending===n.pending_buf_size&&(n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),wr(t),i=n.pending,n.pending===n.pending_buf_size)){o=1;break}n.gzindex<n.gzhead.name.length?o=n.gzhead.name.charCodeAt(n.gzindex++)&255:o=0,It(n,o)}while(o!==0);n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),o===0&&(n.gzindex=0,n.status=Mo)}else n.status=Mo;if(n.status===Mo)if(n.gzhead.comment){i=n.pending;do{if(n.pending===n.pending_buf_size&&(n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),wr(t),i=n.pending,n.pending===n.pending_buf_size)){o=1;break}n.gzindex<n.gzhead.comment.length?o=n.gzhead.comment.charCodeAt(n.gzindex++)&255:o=0,It(n,o)}while(o!==0);n.gzhead.hcrc&&n.pending>i&&(t.adler=xr(t.adler,n.pending_buf,n.pending-i,i)),o===0&&(n.status=Lo)}else n.status=Lo;if(n.status===Lo&&(n.gzhead.hcrc?(n.pending+2>n.pending_buf_size&&wr(t),n.pending+2<=n.pending_buf_size&&(It(n,t.adler&255),It(n,t.adler>>8&255),t.adler=0,n.status=Xr)):n.status=Xr),n.pending!==0){if(wr(t),t.avail_out===0)return n.last_flush=-1,Ye}else if(t.avail_in===0&&$u(r)<=$u(e)&&r!==kr)return Dr(t,ms);if(n.status===Si&&t.avail_in!==0)return Dr(t,ms);if(t.avail_in!==0||n.lookahead!==0||r!==Yr&&n.status!==Si){var u=n.strategy===jo?Rp(n,r):n.strategy===pp?Op(n,r):kn[n.level].func(n,r);if((u===_r||u===Cn)&&(n.status=Si),u===re||u===_r)return t.avail_out===0&&(n.last_flush=-1),Ye;if(u===Di&&(r===up?Ee._tr_align(n):r!==Ju&&(Ee._tr_stored_block(n,0,0,!1),r===lp&&(Fr(n.head),n.lookahead===0&&(n.strstart=0,n.block_start=0,n.insert=0))),wr(t),t.avail_out===0))return n.last_flush=-1,Ye}return r!==kr?Ye:n.wrap<=0?Qu:(n.wrap===2?(It(n,t.adler&255),It(n,t.adler>>8&255),It(n,t.adler>>16&255),It(n,t.adler>>24&255),It(n,t.total_in&255),It(n,t.total_in>>8&255),It(n,t.total_in>>16&255),It(n,t.total_in>>24&255)):(Fi(n,t.adler>>>16),Fi(n,t.adler&65535)),wr(t),n.wrap>0&&(n.wrap=-n.wrap),n.pending!==0?Ye:Qu)}function Up(t){var r;return!t||!t.state?Oe:(r=t.state.status,r!==Vo&&r!==bs&&r!==Uo&&r!==Mo&&r!==Lo&&r!==Xr&&r!==Si?Dr(t,Oe):(t.state=null,r===Xr?Dr(t,cp):Ye))}function Mp(t,r){var e=r.length,n,i,o,a,s,u,f,l;if(!t||!t.state||(n=t.state,a=n.wrap,a===2||a===1&&n.status!==Vo||n.lookahead))return Oe;for(a===1&&(t.adler=tl(t.adler,r,e,0)),n.wrap=0,e>=n.w_size&&(a===0&&(Fr(n.head),n.strstart=0,n.block_start=0,n.insert=0),l=new me.Buf8(n.w_size),me.arraySet(l,r,e-n.w_size,n.w_size,0),r=l,e=n.w_size),s=t.avail_in,u=t.next_in,f=t.input,t.avail_in=e,t.next_in=0,t.input=r,Zr(n);n.lookahead>=Rt;){i=n.strstart,o=n.lookahead-(Rt-1);do n.ins_h=(n.ins_h<<n.hash_shift^n.window[i+Rt-1])&n.hash_mask,n.prev[i&n.w_mask]=n.head[n.ins_h],n.head[n.ins_h]=i,i++;while(--o);n.strstart=i,n.lookahead=Rt-1,Zr(n)}return n.strstart+=n.lookahead,n.block_start=n.strstart,n.insert=n.lookahead,n.lookahead=0,n.match_length=n.prev_length=Rt-1,n.match_available=0,t.next_in=u,t.input=f,t.avail_in=s,n.wrap=a,Ye}Je.deflateInit=Np;Je.deflateInit2=il;Je.deflateReset=nl;Je.deflateResetKeep=rl;Je.deflateSetHeader=zp;Je.deflate=jp;Je.deflateEnd=Up;Je.deflateSetDictionary=Mp;Je.deflateInfo="pako deflate (from Nodeca project)"});var xs=oe(Pn=>{"use strict";var qo=fr(),al=!0,sl=!0;try{String.fromCharCode.apply(null,[0])}catch{al=!1}try{String.fromCharCode.apply(null,new Uint8Array(1))}catch{sl=!1}var ki=new qo.Buf8(256);for(lr=0;lr<256;lr++)ki[lr]=lr>=252?6:lr>=248?5:lr>=240?4:lr>=224?3:lr>=192?2:1;var lr;ki[254]=ki[254]=1;Pn.string2buf=function(t){var r,e,n,i,o,a=t.length,s=0;for(i=0;i<a;i++)e=t.charCodeAt(i),(e&64512)===55296&&i+1<a&&(n=t.charCodeAt(i+1),(n&64512)===56320&&(e=65536+(e-55296<<10)+(n-56320),i++)),s+=e<128?1:e<2048?2:e<65536?3:4;for(r=new qo.Buf8(s),o=0,i=0;o<s;i++)e=t.charCodeAt(i),(e&64512)===55296&&i+1<a&&(n=t.charCodeAt(i+1),(n&64512)===56320&&(e=65536+(e-55296<<10)+(n-56320),i++)),e<128?r[o++]=e:e<2048?(r[o++]=192|e>>>6,r[o++]=128|e&63):e<65536?(r[o++]=224|e>>>12,r[o++]=128|e>>>6&63,r[o++]=128|e&63):(r[o++]=240|e>>>18,r[o++]=128|e>>>12&63,r[o++]=128|e>>>6&63,r[o++]=128|e&63);return r};function fl(t,r){if(r<65534&&(t.subarray&&sl||!t.subarray&&al))return String.fromCharCode.apply(null,qo.shrinkBuf(t,r));for(var e="",n=0;n<r;n++)e+=String.fromCharCode(t[n]);return e}Pn.buf2binstring=function(t){return fl(t,t.length)};Pn.binstring2buf=function(t){for(var r=new qo.Buf8(t.length),e=0,n=r.length;e<n;e++)r[e]=t.charCodeAt(e);return r};Pn.buf2string=function(t,r){var e,n,i,o,a=r||t.length,s=new Array(a*2);for(n=0,e=0;e<a;){if(i=t[e++],i<128){s[n++]=i;continue}if(o=ki[i],o>4){s[n++]=65533,e+=o-1;continue}for(i&=o===2?31:o===3?15:7;o>1&&e<a;)i=i<<6|t[e++]&63,o--;if(o>1){s[n++]=65533;continue}i<65536?s[n++]=i:(i-=65536,s[n++]=55296|i>>10&1023,s[n++]=56320|i&1023)}return fl(s,n)};Pn.utf8border=function(t,r){var e;for(r=r||t.length,r>t.length&&(r=t.length),e=r-1;e>=0&&(t[e]&192)===128;)e--;return e<0||e===0?r:e+ki[t[e]]>r?e:r}});var ws=oe((l1,ul)=>{"use strict";function Lp(){this.input=null,this.next_in=0,this.avail_in=0,this.total_in=0,this.output=null,this.next_out=0,this.avail_out=0,this.total_out=0,this.msg="",this.state=null,this.data_type=2,this.adler=0}ul.exports=Lp});var dl=oe(Ai=>{"use strict";var Ci=ol(),Pi=fr(),Ss=xs(),Ds=No(),Wp=ws(),hl=Object.prototype.toString,Vp=0,Fs=4,An=0,ll=1,cl=2,qp=-1,Gp=0,Hp=8;function Jr(t){if(!(this instanceof Jr))return new Jr(t);this.options=Pi.assign({level:qp,method:Hp,chunkSize:16384,windowBits:15,memLevel:8,strategy:Gp,to:""},t||{});var r=this.options;r.raw&&r.windowBits>0?r.windowBits=-r.windowBits:r.gzip&&r.windowBits>0&&r.windowBits<16&&(r.windowBits+=16),this.err=0,this.msg="",this.ended=!1,this.chunks=[],this.strm=new Wp,this.strm.avail_out=0;var e=Ci.deflateInit2(this.strm,r.level,r.method,r.windowBits,r.memLevel,r.strategy);if(e!==An)throw new Error(Ds[e]);if(r.header&&Ci.deflateSetHeader(this.strm,r.header),r.dictionary){var n;if(typeof r.dictionary=="string"?n=Ss.string2buf(r.dictionary):hl.call(r.dictionary)==="[object ArrayBuffer]"?n=new Uint8Array(r.dictionary):n=r.dictionary,e=Ci.deflateSetDictionary(this.strm,n),e!==An)throw new Error(Ds[e]);this._dict_set=!0}}Jr.prototype.push=function(t,r){var e=this.strm,n=this.options.chunkSize,i,o;if(this.ended)return!1;o=r===~~r?r:r===!0?Fs:Vp,typeof t=="string"?e.input=Ss.string2buf(t):hl.call(t)==="[object ArrayBuffer]"?e.input=new Uint8Array(t):e.input=t,e.next_in=0,e.avail_in=e.input.length;do{if(e.avail_out===0&&(e.output=new Pi.Buf8(n),e.next_out=0,e.avail_out=n),i=Ci.deflate(e,o),i!==ll&&i!==An)return this.onEnd(i),this.ended=!0,!1;(e.avail_out===0||e.avail_in===0&&(o===Fs||o===cl))&&(this.options.to==="string"?this.onData(Ss.buf2binstring(Pi.shrinkBuf(e.output,e.next_out))):this.onData(Pi.shrinkBuf(e.output,e.next_out)))}while((e.avail_in>0||e.avail_out===0)&&i!==ll);return o===Fs?(i=Ci.deflateEnd(this.strm),this.onEnd(i),this.ended=!0,i===An):(o===cl&&(this.onEnd(An),e.avail_out=0),!0)};Jr.prototype.onData=function(t){this.chunks.push(t)};Jr.prototype.onEnd=function(t){t===An&&(this.options.to==="string"?this.result=this.chunks.join(""):this.result=Pi.flattenChunks(this.chunks)),this.chunks=[],this.err=t,this.msg=this.strm.msg};function ks(t,r){var e=new Jr(r);if(e.push(t,!0),e.err)throw e.msg||Ds[e.err];return e.result}function Kp(t,r){return r=r||{},r.raw=!0,ks(t,r)}function Xp(t,r){return r=r||{},r.gzip=!0,ks(t,r)}Ai.Deflate=Jr;Ai.deflate=ks;Ai.deflateRaw=Kp;Ai.gzip=Xp});var vl=oe((h1,pl)=>{"use strict";var Go=30,_p=12;pl.exports=function(r,e){var n,i,o,a,s,u,f,l,c,h,d,p,v,m,g,x,F,C,D,A,T,R,N,k,O;n=r.state,i=r.next_in,k=r.input,o=i+(r.avail_in-5),a=r.next_out,O=r.output,s=a-(e-r.avail_out),u=a+(r.avail_out-257),f=n.dmax,l=n.wsize,c=n.whave,h=n.wnext,d=n.window,p=n.hold,v=n.bits,m=n.lencode,g=n.distcode,x=(1<<n.lenbits)-1,F=(1<<n.distbits)-1;t:do{v<15&&(p+=k[i++]<<v,v+=8,p+=k[i++]<<v,v+=8),C=m[p&x];e:for(;;){if(D=C>>>24,p>>>=D,v-=D,D=C>>>16&255,D===0)O[a++]=C&65535;else if(D&16){A=C&65535,D&=15,D&&(v<D&&(p+=k[i++]<<v,v+=8),A+=p&(1<<D)-1,p>>>=D,v-=D),v<15&&(p+=k[i++]<<v,v+=8,p+=k[i++]<<v,v+=8),C=g[p&F];r:for(;;){if(D=C>>>24,p>>>=D,v-=D,D=C>>>16&255,D&16){if(T=C&65535,D&=15,v<D&&(p+=k[i++]<<v,v+=8,v<D&&(p+=k[i++]<<v,v+=8)),T+=p&(1<<D)-1,T>f){r.msg="invalid distance too far back",n.mode=Go;break t}if(p>>>=D,v-=D,D=a-s,T>D){if(D=T-D,D>c&&n.sane){r.msg="invalid distance too far back",n.mode=Go;break t}if(R=0,N=d,h===0){if(R+=l-D,D<A){A-=D;do O[a++]=d[R++];while(--D);R=a-T,N=O}}else if(h<D){if(R+=l+h-D,D-=h,D<A){A-=D;do O[a++]=d[R++];while(--D);if(R=0,h<A){D=h,A-=D;do O[a++]=d[R++];while(--D);R=a-T,N=O}}}else if(R+=h-D,D<A){A-=D;do O[a++]=d[R++];while(--D);R=a-T,N=O}for(;A>2;)O[a++]=N[R++],O[a++]=N[R++],O[a++]=N[R++],A-=3;A&&(O[a++]=N[R++],A>1&&(O[a++]=N[R++]))}else{R=a-T;do O[a++]=O[R++],O[a++]=O[R++],O[a++]=O[R++],A-=3;while(A>2);A&&(O[a++]=O[R++],A>1&&(O[a++]=O[R++]))}}else if((D&64)===0){C=g[(C&65535)+(p&(1<<D)-1)];continue r}else{r.msg="invalid distance code",n.mode=Go;break t}break}}else if((D&64)===0){C=m[(C&65535)+(p&(1<<D)-1)];continue e}else if(D&32){n.mode=_p;break t}else{r.msg="invalid literal/length code",n.mode=Go;break t}break}}while(i<o&&a<u);A=v>>3,i-=A,v-=A<<3,p&=(1<<v)-1,r.next_in=i,r.next_out=a,r.avail_in=i<o?5+(o-i):5-(i-o),r.avail_out=a<u?257+(u-a):257-(a-u),n.hold=p,n.bits=v}});var Fl=oe((d1,wl)=>{"use strict";var ml=fr(),Tn=15,gl=852,yl=592,bl=0,Cs=1,xl=2,Zp=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258,0,0],Yp=[16,16,16,16,16,16,16,16,17,17,17,17,18,18,18,18,19,19,19,19,20,20,20,20,21,21,21,21,16,72,78],Jp=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577,0,0],Qp=[16,16,16,16,17,17,18,18,19,19,20,20,21,21,22,22,23,23,24,24,25,25,26,26,27,27,28,28,29,29,64,64];wl.exports=function(r,e,n,i,o,a,s,u){var f=u.bits,l=0,c=0,h=0,d=0,p=0,v=0,m=0,g=0,x=0,F=0,C,D,A,T,R,N=null,k=0,O,y=new ml.Buf16(Tn+1),B=new ml.Buf16(Tn+1),G=null,M=0,J,L,et;for(l=0;l<=Tn;l++)y[l]=0;for(c=0;c<i;c++)y[e[n+c]]++;for(p=f,d=Tn;d>=1&&y[d]===0;d--);if(p>d&&(p=d),d===0)return o[a++]=1<<24|64<<16|0,o[a++]=1<<24|64<<16|0,u.bits=1,0;for(h=1;h<d&&y[h]===0;h++);for(p<h&&(p=h),g=1,l=1;l<=Tn;l++)if(g<<=1,g-=y[l],g<0)return-1;if(g>0&&(r===bl||d!==1))return-1;for(B[1]=0,l=1;l<Tn;l++)B[l+1]=B[l]+y[l];for(c=0;c<i;c++)e[n+c]!==0&&(s[B[e[n+c]]++]=c);if(r===bl?(N=G=s,O=19):r===Cs?(N=Zp,k-=257,G=Yp,M-=257,O=256):(N=Jp,G=Qp,O=-1),F=0,c=0,l=h,R=a,v=p,m=0,A=-1,x=1<<p,T=x-1,r===Cs&&x>gl||r===xl&&x>yl)return 1;for(;;){J=l-m,s[c]<O?(L=0,et=s[c]):s[c]>O?(L=G[M+s[c]],et=N[k+s[c]]):(L=96,et=0),C=1<<l-m,D=1<<v,h=D;do D-=C,o[R+(F>>m)+D]=J<<24|L<<16|et|0;while(D!==0);for(C=1<<l-1;F&C;)C>>=1;if(C!==0?(F&=C-1,F+=C):F=0,c++,--y[l]===0){if(l===d)break;l=e[n+s[c]]}if(l>p&&(F&T)!==A){for(m===0&&(m=p),R+=h,v=l-m,g=1<<v;v+m<d&&(g-=y[v+m],!(g<=0));)v++,g<<=1;if(x+=1<<v,r===Cs&&x>gl||r===xl&&x>yl)return 1;A=F&T,o[A]=p<<24|v<<16|R-a|0}}return F!==0&&(o[R+F]=l-m<<24|64<<16|0),u.bits=p,0}});var nc=oe(We=>{"use strict";var Ce=fr(),Rs=ps(),Qe=vs(),$p=vl(),Ti=Fl(),tv=0,_l=1,Zl=2,Sl=4,ev=5,Ho=6,Qr=0,rv=1,nv=2,Re=-2,Yl=-3,Bs=-4,iv=-5,Dl=8,Jl=1,kl=2,Cl=3,Pl=4,Al=5,Tl=6,El=7,Ol=8,Rl=9,Bl=10,_o=11,cr=12,Ps=13,Il=14,As=15,zl=16,Nl=17,jl=18,Ul=19,Ko=20,Xo=21,Ml=22,Ll=23,Wl=24,Vl=25,ql=26,Ts=27,Gl=28,Hl=29,Gt=30,Is=31,ov=32,av=852,sv=592,fv=15,uv=fv;function Kl(t){return(t>>>24&255)+(t>>>8&65280)+((t&65280)<<8)+((t&255)<<24)}function lv(){this.mode=0,this.last=!1,this.wrap=0,this.havedict=!1,this.flags=0,this.dmax=0,this.check=0,this.total=0,this.head=null,this.wbits=0,this.wsize=0,this.whave=0,this.wnext=0,this.window=null,this.hold=0,this.bits=0,this.length=0,this.offset=0,this.extra=0,this.lencode=null,this.distcode=null,this.lenbits=0,this.distbits=0,this.ncode=0,this.nlen=0,this.ndist=0,this.have=0,this.next=null,this.lens=new Ce.Buf16(320),this.work=new Ce.Buf16(288),this.lendyn=null,this.distdyn=null,this.sane=0,this.back=0,this.was=0}function Ql(t){var r;return!t||!t.state?Re:(r=t.state,t.total_in=t.total_out=r.total=0,t.msg="",r.wrap&&(t.adler=r.wrap&1),r.mode=Jl,r.last=0,r.havedict=0,r.dmax=32768,r.head=null,r.hold=0,r.bits=0,r.lencode=r.lendyn=new Ce.Buf32(av),r.distcode=r.distdyn=new Ce.Buf32(sv),r.sane=1,r.back=-1,Qr)}function $l(t){var r;return!t||!t.state?Re:(r=t.state,r.wsize=0,r.whave=0,r.wnext=0,Ql(t))}function tc(t,r){var e,n;return!t||!t.state||(n=t.state,r<0?(e=0,r=-r):(e=(r>>4)+1,r<48&&(r&=15)),r&&(r<8||r>15))?Re:(n.window!==null&&n.wbits!==r&&(n.window=null),n.wrap=e,n.wbits=r,$l(t))}function ec(t,r){var e,n;return t?(n=new lv,t.state=n,n.window=null,e=tc(t,r),e!==Qr&&(t.state=null),e):Re}function cv(t){return ec(t,uv)}var Xl=!0,Es,Os;function hv(t){if(Xl){var r;for(Es=new Ce.Buf32(512),Os=new Ce.Buf32(32),r=0;r<144;)t.lens[r++]=8;for(;r<256;)t.lens[r++]=9;for(;r<280;)t.lens[r++]=7;for(;r<288;)t.lens[r++]=8;for(Ti(_l,t.lens,0,288,Es,0,t.work,{bits:9}),r=0;r<32;)t.lens[r++]=5;Ti(Zl,t.lens,0,32,Os,0,t.work,{bits:5}),Xl=!1}t.lencode=Es,t.lenbits=9,t.distcode=Os,t.distbits=5}function rc(t,r,e,n){var i,o=t.state;return o.window===null&&(o.wsize=1<<o.wbits,o.wnext=0,o.whave=0,o.window=new Ce.Buf8(o.wsize)),n>=o.wsize?(Ce.arraySet(o.window,r,e-o.wsize,o.wsize,0),o.wnext=0,o.whave=o.wsize):(i=o.wsize-o.wnext,i>n&&(i=n),Ce.arraySet(o.window,r,e-n,i,o.wnext),n-=i,n?(Ce.arraySet(o.window,r,e-n,n,0),o.wnext=n,o.whave=o.wsize):(o.wnext+=i,o.wnext===o.wsize&&(o.wnext=0),o.whave<o.wsize&&(o.whave+=i))),0}function dv(t,r){var e,n,i,o,a,s,u,f,l,c,h,d,p,v,m=0,g,x,F,C,D,A,T,R,N=new Ce.Buf8(4),k,O,y=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];if(!t||!t.state||!t.output||!t.input&&t.avail_in!==0)return Re;e=t.state,e.mode===cr&&(e.mode=Ps),a=t.next_out,i=t.output,u=t.avail_out,o=t.next_in,n=t.input,s=t.avail_in,f=e.hold,l=e.bits,c=s,h=u,R=Qr;t:for(;;)switch(e.mode){case Jl:if(e.wrap===0){e.mode=Ps;break}for(;l<16;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(e.wrap&2&&f===35615){e.check=0,N[0]=f&255,N[1]=f>>>8&255,e.check=Qe(e.check,N,2,0),f=0,l=0,e.mode=kl;break}if(e.flags=0,e.head&&(e.head.done=!1),!(e.wrap&1)||(((f&255)<<8)+(f>>8))%31){t.msg="incorrect header check",e.mode=Gt;break}if((f&15)!==Dl){t.msg="unknown compression method",e.mode=Gt;break}if(f>>>=4,l-=4,T=(f&15)+8,e.wbits===0)e.wbits=T;else if(T>e.wbits){t.msg="invalid window size",e.mode=Gt;break}e.dmax=1<<T,t.adler=e.check=1,e.mode=f&512?Bl:cr,f=0,l=0;break;case kl:for(;l<16;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(e.flags=f,(e.flags&255)!==Dl){t.msg="unknown compression method",e.mode=Gt;break}if(e.flags&57344){t.msg="unknown header flags set",e.mode=Gt;break}e.head&&(e.head.text=f>>8&1),e.flags&512&&(N[0]=f&255,N[1]=f>>>8&255,e.check=Qe(e.check,N,2,0)),f=0,l=0,e.mode=Cl;case Cl:for(;l<32;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.head&&(e.head.time=f),e.flags&512&&(N[0]=f&255,N[1]=f>>>8&255,N[2]=f>>>16&255,N[3]=f>>>24&255,e.check=Qe(e.check,N,4,0)),f=0,l=0,e.mode=Pl;case Pl:for(;l<16;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.head&&(e.head.xflags=f&255,e.head.os=f>>8),e.flags&512&&(N[0]=f&255,N[1]=f>>>8&255,e.check=Qe(e.check,N,2,0)),f=0,l=0,e.mode=Al;case Al:if(e.flags&1024){for(;l<16;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.length=f,e.head&&(e.head.extra_len=f),e.flags&512&&(N[0]=f&255,N[1]=f>>>8&255,e.check=Qe(e.check,N,2,0)),f=0,l=0}else e.head&&(e.head.extra=null);e.mode=Tl;case Tl:if(e.flags&1024&&(d=e.length,d>s&&(d=s),d&&(e.head&&(T=e.head.extra_len-e.length,e.head.extra||(e.head.extra=new Array(e.head.extra_len)),Ce.arraySet(e.head.extra,n,o,d,T)),e.flags&512&&(e.check=Qe(e.check,n,d,o)),s-=d,o+=d,e.length-=d),e.length))break t;e.length=0,e.mode=El;case El:if(e.flags&2048){if(s===0)break t;d=0;do T=n[o+d++],e.head&&T&&e.length<65536&&(e.head.name+=String.fromCharCode(T));while(T&&d<s);if(e.flags&512&&(e.check=Qe(e.check,n,d,o)),s-=d,o+=d,T)break t}else e.head&&(e.head.name=null);e.length=0,e.mode=Ol;case Ol:if(e.flags&4096){if(s===0)break t;d=0;do T=n[o+d++],e.head&&T&&e.length<65536&&(e.head.comment+=String.fromCharCode(T));while(T&&d<s);if(e.flags&512&&(e.check=Qe(e.check,n,d,o)),s-=d,o+=d,T)break t}else e.head&&(e.head.comment=null);e.mode=Rl;case Rl:if(e.flags&512){for(;l<16;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(f!==(e.check&65535)){t.msg="header crc mismatch",e.mode=Gt;break}f=0,l=0}e.head&&(e.head.hcrc=e.flags>>9&1,e.head.done=!0),t.adler=e.check=0,e.mode=cr;break;case Bl:for(;l<32;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}t.adler=e.check=Kl(f),f=0,l=0,e.mode=_o;case _o:if(e.havedict===0)return t.next_out=a,t.avail_out=u,t.next_in=o,t.avail_in=s,e.hold=f,e.bits=l,nv;t.adler=e.check=1,e.mode=cr;case cr:if(r===ev||r===Ho)break t;case Ps:if(e.last){f>>>=l&7,l-=l&7,e.mode=Ts;break}for(;l<3;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}switch(e.last=f&1,f>>>=1,l-=1,f&3){case 0:e.mode=Il;break;case 1:if(hv(e),e.mode=Ko,r===Ho){f>>>=2,l-=2;break t}break;case 2:e.mode=Nl;break;case 3:t.msg="invalid block type",e.mode=Gt}f>>>=2,l-=2;break;case Il:for(f>>>=l&7,l-=l&7;l<32;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if((f&65535)!==(f>>>16^65535)){t.msg="invalid stored block lengths",e.mode=Gt;break}if(e.length=f&65535,f=0,l=0,e.mode=As,r===Ho)break t;case As:e.mode=zl;case zl:if(d=e.length,d){if(d>s&&(d=s),d>u&&(d=u),d===0)break t;Ce.arraySet(i,n,o,d,a),s-=d,o+=d,u-=d,a+=d,e.length-=d;break}e.mode=cr;break;case Nl:for(;l<14;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(e.nlen=(f&31)+257,f>>>=5,l-=5,e.ndist=(f&31)+1,f>>>=5,l-=5,e.ncode=(f&15)+4,f>>>=4,l-=4,e.nlen>286||e.ndist>30){t.msg="too many length or distance symbols",e.mode=Gt;break}e.have=0,e.mode=jl;case jl:for(;e.have<e.ncode;){for(;l<3;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.lens[y[e.have++]]=f&7,f>>>=3,l-=3}for(;e.have<19;)e.lens[y[e.have++]]=0;if(e.lencode=e.lendyn,e.lenbits=7,k={bits:e.lenbits},R=Ti(tv,e.lens,0,19,e.lencode,0,e.work,k),e.lenbits=k.bits,R){t.msg="invalid code lengths set",e.mode=Gt;break}e.have=0,e.mode=Ul;case Ul:for(;e.have<e.nlen+e.ndist;){for(;m=e.lencode[f&(1<<e.lenbits)-1],g=m>>>24,x=m>>>16&255,F=m&65535,!(g<=l);){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(F<16)f>>>=g,l-=g,e.lens[e.have++]=F;else{if(F===16){for(O=g+2;l<O;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(f>>>=g,l-=g,e.have===0){t.msg="invalid bit length repeat",e.mode=Gt;break}T=e.lens[e.have-1],d=3+(f&3),f>>>=2,l-=2}else if(F===17){for(O=g+3;l<O;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}f>>>=g,l-=g,T=0,d=3+(f&7),f>>>=3,l-=3}else{for(O=g+7;l<O;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}f>>>=g,l-=g,T=0,d=11+(f&127),f>>>=7,l-=7}if(e.have+d>e.nlen+e.ndist){t.msg="invalid bit length repeat",e.mode=Gt;break}for(;d--;)e.lens[e.have++]=T}}if(e.mode===Gt)break;if(e.lens[256]===0){t.msg="invalid code -- missing end-of-block",e.mode=Gt;break}if(e.lenbits=9,k={bits:e.lenbits},R=Ti(_l,e.lens,0,e.nlen,e.lencode,0,e.work,k),e.lenbits=k.bits,R){t.msg="invalid literal/lengths set",e.mode=Gt;break}if(e.distbits=6,e.distcode=e.distdyn,k={bits:e.distbits},R=Ti(Zl,e.lens,e.nlen,e.ndist,e.distcode,0,e.work,k),e.distbits=k.bits,R){t.msg="invalid distances set",e.mode=Gt;break}if(e.mode=Ko,r===Ho)break t;case Ko:e.mode=Xo;case Xo:if(s>=6&&u>=258){t.next_out=a,t.avail_out=u,t.next_in=o,t.avail_in=s,e.hold=f,e.bits=l,$p(t,h),a=t.next_out,i=t.output,u=t.avail_out,o=t.next_in,n=t.input,s=t.avail_in,f=e.hold,l=e.bits,e.mode===cr&&(e.back=-1);break}for(e.back=0;m=e.lencode[f&(1<<e.lenbits)-1],g=m>>>24,x=m>>>16&255,F=m&65535,!(g<=l);){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(x&&(x&240)===0){for(C=g,D=x,A=F;m=e.lencode[A+((f&(1<<C+D)-1)>>C)],g=m>>>24,x=m>>>16&255,F=m&65535,!(C+g<=l);){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}f>>>=C,l-=C,e.back+=C}if(f>>>=g,l-=g,e.back+=g,e.length=F,x===0){e.mode=ql;break}if(x&32){e.back=-1,e.mode=cr;break}if(x&64){t.msg="invalid literal/length code",e.mode=Gt;break}e.extra=x&15,e.mode=Ml;case Ml:if(e.extra){for(O=e.extra;l<O;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.length+=f&(1<<e.extra)-1,f>>>=e.extra,l-=e.extra,e.back+=e.extra}e.was=e.length,e.mode=Ll;case Ll:for(;m=e.distcode[f&(1<<e.distbits)-1],g=m>>>24,x=m>>>16&255,F=m&65535,!(g<=l);){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if((x&240)===0){for(C=g,D=x,A=F;m=e.distcode[A+((f&(1<<C+D)-1)>>C)],g=m>>>24,x=m>>>16&255,F=m&65535,!(C+g<=l);){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}f>>>=C,l-=C,e.back+=C}if(f>>>=g,l-=g,e.back+=g,x&64){t.msg="invalid distance code",e.mode=Gt;break}e.offset=F,e.extra=x&15,e.mode=Wl;case Wl:if(e.extra){for(O=e.extra;l<O;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}e.offset+=f&(1<<e.extra)-1,f>>>=e.extra,l-=e.extra,e.back+=e.extra}if(e.offset>e.dmax){t.msg="invalid distance too far back",e.mode=Gt;break}e.mode=Vl;case Vl:if(u===0)break t;if(d=h-u,e.offset>d){if(d=e.offset-d,d>e.whave&&e.sane){t.msg="invalid distance too far back",e.mode=Gt;break}d>e.wnext?(d-=e.wnext,p=e.wsize-d):p=e.wnext-d,d>e.length&&(d=e.length),v=e.window}else v=i,p=a-e.offset,d=e.length;d>u&&(d=u),u-=d,e.length-=d;do i[a++]=v[p++];while(--d);e.length===0&&(e.mode=Xo);break;case ql:if(u===0)break t;i[a++]=e.length,u--,e.mode=Xo;break;case Ts:if(e.wrap){for(;l<32;){if(s===0)break t;s--,f|=n[o++]<<l,l+=8}if(h-=u,t.total_out+=h,e.total+=h,h&&(t.adler=e.check=e.flags?Qe(e.check,i,h,a-h):Rs(e.check,i,h,a-h)),h=u,(e.flags?f:Kl(f))!==e.check){t.msg="incorrect data check",e.mode=Gt;break}f=0,l=0}e.mode=Gl;case Gl:if(e.wrap&&e.flags){for(;l<32;){if(s===0)break t;s--,f+=n[o++]<<l,l+=8}if(f!==(e.total&4294967295)){t.msg="incorrect length check",e.mode=Gt;break}f=0,l=0}e.mode=Hl;case Hl:R=rv;break t;case Gt:R=Yl;break t;case Is:return Bs;case ov:default:return Re}return t.next_out=a,t.avail_out=u,t.next_in=o,t.avail_in=s,e.hold=f,e.bits=l,(e.wsize||h!==t.avail_out&&e.mode<Gt&&(e.mode<Ts||r!==Sl))&&rc(t,t.output,t.next_out,h-t.avail_out)?(e.mode=Is,Bs):(c-=t.avail_in,h-=t.avail_out,t.total_in+=c,t.total_out+=h,e.total+=h,e.wrap&&h&&(t.adler=e.check=e.flags?Qe(e.check,i,h,t.next_out-h):Rs(e.check,i,h,t.next_out-h)),t.data_type=e.bits+(e.last?64:0)+(e.mode===cr?128:0)+(e.mode===Ko||e.mode===As?256:0),(c===0&&h===0||r===Sl)&&R===Qr&&(R=iv),R)}function pv(t){if(!t||!t.state)return Re;var r=t.state;return r.window&&(r.window=null),t.state=null,Qr}function vv(t,r){var e;return!t||!t.state||(e=t.state,(e.wrap&2)===0)?Re:(e.head=r,r.done=!1,Qr)}function mv(t,r){var e=r.length,n,i,o;return!t||!t.state||(n=t.state,n.wrap!==0&&n.mode!==_o)?Re:n.mode===_o&&(i=1,i=Rs(i,r,e,0),i!==n.check)?Yl:(o=rc(t,r,e,e),o?(n.mode=Is,Bs):(n.havedict=1,Qr))}We.inflateReset=$l;We.inflateReset2=tc;We.inflateResetKeep=Ql;We.inflateInit=cv;We.inflateInit2=ec;We.inflate=dv;We.inflateEnd=pv;We.inflateGetHeader=vv;We.inflateSetDictionary=mv;We.inflateInfo="pako inflate (from Nodeca project)"});var zs=oe((v1,ic)=>{"use strict";ic.exports={Z_NO_FLUSH:0,Z_PARTIAL_FLUSH:1,Z_SYNC_FLUSH:2,Z_FULL_FLUSH:3,Z_FINISH:4,Z_BLOCK:5,Z_TREES:6,Z_OK:0,Z_STREAM_END:1,Z_NEED_DICT:2,Z_ERRNO:-1,Z_STREAM_ERROR:-2,Z_DATA_ERROR:-3,Z_BUF_ERROR:-5,Z_NO_COMPRESSION:0,Z_BEST_SPEED:1,Z_BEST_COMPRESSION:9,Z_DEFAULT_COMPRESSION:-1,Z_FILTERED:1,Z_HUFFMAN_ONLY:2,Z_RLE:3,Z_FIXED:4,Z_DEFAULT_STRATEGY:0,Z_BINARY:0,Z_TEXT:1,Z_UNKNOWN:2,Z_DEFLATED:8}});var ac=oe((m1,oc)=>{"use strict";function gv(){this.text=0,this.time=0,this.xflags=0,this.os=0,this.extra=null,this.extra_len=0,this.name="",this.comment="",this.hcrc=0,this.done=!1}oc.exports=gv});var fc=oe(Oi=>{"use strict";var En=nc(),Ei=fr(),Zo=xs(),Yt=zs(),Ns=No(),yv=ws(),bv=ac(),sc=Object.prototype.toString;function $r(t){if(!(this instanceof $r))return new $r(t);this.options=Ei.assign({chunkSize:16384,windowBits:0,to:""},t||{});var r=this.options;r.raw&&r.windowBits>=0&&r.windowBits<16&&(r.windowBits=-r.windowBits,r.windowBits===0&&(r.windowBits=-15)),r.windowBits>=0&&r.windowBits<16&&!(t&&t.windowBits)&&(r.windowBits+=32),r.windowBits>15&&r.windowBits<48&&(r.windowBits&15)===0&&(r.windowBits|=15),this.err=0,this.msg="",this.ended=!1,this.chunks=[],this.strm=new yv,this.strm.avail_out=0;var e=En.inflateInit2(this.strm,r.windowBits);if(e!==Yt.Z_OK)throw new Error(Ns[e]);if(this.header=new bv,En.inflateGetHeader(this.strm,this.header),r.dictionary&&(typeof r.dictionary=="string"?r.dictionary=Zo.string2buf(r.dictionary):sc.call(r.dictionary)==="[object ArrayBuffer]"&&(r.dictionary=new Uint8Array(r.dictionary)),r.raw&&(e=En.inflateSetDictionary(this.strm,r.dictionary),e!==Yt.Z_OK)))throw new Error(Ns[e])}$r.prototype.push=function(t,r){var e=this.strm,n=this.options.chunkSize,i=this.options.dictionary,o,a,s,u,f,l=!1;if(this.ended)return!1;a=r===~~r?r:r===!0?Yt.Z_FINISH:Yt.Z_NO_FLUSH,typeof t=="string"?e.input=Zo.binstring2buf(t):sc.call(t)==="[object ArrayBuffer]"?e.input=new Uint8Array(t):e.input=t,e.next_in=0,e.avail_in=e.input.length;do{if(e.avail_out===0&&(e.output=new Ei.Buf8(n),e.next_out=0,e.avail_out=n),o=En.inflate(e,Yt.Z_NO_FLUSH),o===Yt.Z_NEED_DICT&&i&&(o=En.inflateSetDictionary(this.strm,i)),o===Yt.Z_BUF_ERROR&&l===!0&&(o=Yt.Z_OK,l=!1),o!==Yt.Z_STREAM_END&&o!==Yt.Z_OK)return this.onEnd(o),this.ended=!0,!1;e.next_out&&(e.avail_out===0||o===Yt.Z_STREAM_END||e.avail_in===0&&(a===Yt.Z_FINISH||a===Yt.Z_SYNC_FLUSH))&&(this.options.to==="string"?(s=Zo.utf8border(e.output,e.next_out),u=e.next_out-s,f=Zo.buf2string(e.output,s),e.next_out=u,e.avail_out=n-u,u&&Ei.arraySet(e.output,e.output,s,u,0),this.onData(f)):this.onData(Ei.shrinkBuf(e.output,e.next_out))),e.avail_in===0&&e.avail_out===0&&(l=!0)}while((e.avail_in>0||e.avail_out===0)&&o!==Yt.Z_STREAM_END);return o===Yt.Z_STREAM_END&&(a=Yt.Z_FINISH),a===Yt.Z_FINISH?(o=En.inflateEnd(this.strm),this.onEnd(o),this.ended=!0,o===Yt.Z_OK):(a===Yt.Z_SYNC_FLUSH&&(this.onEnd(Yt.Z_OK),e.avail_out=0),!0)};$r.prototype.onData=function(t){this.chunks.push(t)};$r.prototype.onEnd=function(t){t===Yt.Z_OK&&(this.options.to==="string"?this.result=this.chunks.join(""):this.result=Ei.flattenChunks(this.chunks)),this.chunks=[],this.err=t,this.msg=this.strm.msg};function js(t,r){var e=new $r(r);if(e.push(t,!0),e.err)throw e.msg||Ns[e.err];return e.result}function xv(t,r){return r=r||{},r.raw=!0,js(t,r)}Oi.Inflate=$r;Oi.inflate=js;Oi.inflateRaw=xv;Oi.ungzip=js});var Ri=oe((y1,lc)=>{"use strict";var wv=fr().assign,Fv=dl(),Sv=fc(),Dv=zs(),uc={};wv(uc,Fv,Sv,Dv);lc.exports=uc});var cy={};Fd(cy,{gerar:()=>ly});var Qf=gn(Bf(),1),$f=gn(If(),1);function ii(t){if(!t)throw new Error("`contentType` is required");var r=t.toLowerCase().replace(/.*\//,"");if(!r)throw new Error("Unsupported `contentType`: "+t);return r}function oi(t,r){var e=r.sheetId,n=r.sheetImages;return"sheet".concat(e,"-image").concat(n.indexOf(t)+1,".").concat(ii(t.contentType))}function ai(t,r){var e=r.attribute;return t=t.replace(Dd,"&amp;").replace(kd,"&gt;").replace(Cd,"&lt;"),e&&(t=t.replace(Pd,"&apos;").replace(Ad,"&quot;")),t}var Dd=/&/g,kd=/>/g,Cd=/</g,Pd=/'/g,Ad=/"/g;var Td=/((?:[\0-\x08\x0B\f\x0E-\x1F\uFFFD\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]))/g,Ed=new RegExp("([\\x7F-\\x84]|[\\x86-\\x9F]|[\\uFDD0-\\uFDEF]|(?:\\uD83F[\\uDFFE\\uDFFF])|(?:\\uD87F[\\uDFFE\\uDFFF])|(?:\\uD8BF[\\uDFFE\\uDFFF])|(?:\\uD8FF[\\uDFFE\\uDFFF])|(?:\\uD93F[\\uDFFE\\uDFFF])|(?:\\uD97F[\\uDFFE\\uDFFF])|(?:\\uD9BF[\\uDFFE\\uDFFF])|(?:\\uD9FF[\\uDFFE\\uDFFF])|(?:\\uDA3F[\\uDFFE\\uDFFF])|(?:\\uDA7F[\\uDFFE\\uDFFF])|(?:\\uDABF[\\uDFFE\\uDFFF])|(?:\\uDAFF[\\uDFFE\\uDFFF])|(?:\\uDB3F[\\uDFFE\\uDFFF])|(?:\\uDB7F[\\uDFFE\\uDFFF])|(?:\\uDBBF[\\uDFFE\\uDFFF])|(?:\\uDBFF[\\uDFFE\\uDFFF])(?:[\\0-\\t\\x0B\\f\\x0E-\\u2027\\u202A-\\uD7FF\\uE000-\\uFFFF]|[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]|[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?:[^\\uD800-\\uDBFF]|^)[\\uDC00-\\uDFFF]))","g");function si(t){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},e=r.removeDiscouragedCharacters,n=e===void 0?!0:e;return t=t.replace(Td,""),n&&(t=t.replace(Ed,"")),t}function Qt(t){return ai(si(t),{attribute:!0})}function Ca(t){var r=t.sheets,e=t.stickyRowsCount,n=t.stickyColumnsCount;return'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mx="http://schemas.microsoft.com/office/mac/excel/2008/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><workbookPr/>'+(e||n?"<bookViews><workbookView/></bookViews>":"")+"<sheets>"+r.map(function(i){var o=i.id,a=i.name;return'<sheet name="'.concat(Qt(a),'" sheetId="').concat(o,'" r:id="rId').concat(o,'"/>')}).join("")+"</sheets><definedNames/><calcPr/></workbook>"}function Pa(t){var r=t.sheets;return'<?xml version="1.0" ?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+r.map(function(e){var n=e.id;return'<Relationship Id="rId'.concat(n,'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet').concat(n,'.xml"/>')}).join("")+'<Relationship Id="rId'.concat(r.length+1,'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>')+'<Relationship Id="rId'.concat(r.length+2,'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>')+"</Relationships>"}var zf='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';function Aa(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=Od(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Od(t,r){if(t){if(typeof t=="string")return Nf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Nf(t,r):void 0}}function Nf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function Ta(t){var r=t.sheets,e=t.images;return'<?xml version="1.0" ?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default ContentType="application/xml" Extension="xml"/><Default ContentType="application/vnd.openxmlformats-package.relationships+xml" Extension="rels"/>'+r.map(function(n){var i=n.id;return'<Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" PartName="/xl/worksheets/sheet'.concat(i,'.xml"/>')}).join("")+r.map(function(n){var i=n.id,o=n.images;return o?'<Override ContentType="application/vnd.openxmlformats-officedocument.drawing+xml" PartName="/xl/drawings/drawing'.concat(i,'.xml"/>'):""}).join("")+'<Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" PartName="/xl/workbook.xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml" PartName="/xl/sharedStrings.xml"/><Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml" PartName="/xl/styles.xml"/>'+Rd(e).map(function(n){var i=n.fileExtension,o=n.contentType;return'<Default Extension="'.concat(i,'" ContentType="').concat(o,'"/>')}).join("")+"</Types>"}function Rd(t){if(!t)return[];var r=[],e=function(d){var p=ii(d.contentType),v=r.find(function(m){return m.fileExtension===p});v||r.push({fileExtension:p,contentType:d.contentType})};if(Array.isArray(t[0]))for(var n=Aa(t),i;!(i=n()).done;)for(var o=i.value,a=Aa(o),s;!(s=a()).done;){var u=s.value;e(u)}else for(var f=Aa(t),l;!(l=f()).done;){var c=l.value;e(c)}return r}function Bd(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=Id(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Id(t,r){if(t){if(typeof t=="string")return jf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?jf(t,r):void 0}}function jf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function Ea(t){for(var r=t.images,e='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">',n=0,i=function(){var u=a.value,f=n+1,l=function(h){return Nd(h,u.dpi)};e+="<xdr:oneCellAnchor>",e+="<xdr:from>",e+="<xdr:col>".concat(u.anchor.column-1,"</xdr:col>"),e+="<xdr:colOff>".concat(typeof u.offsetX=="number"?l(u.offsetX):0,"</xdr:colOff>"),e+="<xdr:row>".concat(u.anchor.row-1,"</xdr:row>"),e+="<xdr:rowOff>".concat(typeof u.offsetY=="number"?l(u.offsetY):0,"</xdr:rowOff>"),e+="</xdr:from>",e+='<xdr:ext cx="'.concat(l(u.width),'" cy="').concat(l(u.height),'"/>'),e+="<xdr:pic>",e+="<xdr:nvPicPr>",e+='<xdr:cNvPr id="'.concat(f,'" name="').concat(u.title?Qt(u.title):"Picture "+f,'" descr="').concat(u.description?Qt(u.description):"",'"/>'),e+="<xdr:cNvPicPr>",e+='<a:picLocks noChangeAspect="1"/>',e+="</xdr:cNvPicPr>",e+="</xdr:nvPicPr>",e+="<xdr:blipFill>",e+='<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId'.concat(f,'" cstate="print"/>'),e+="<a:stretch>",e+="<a:fillRect/>",e+="</a:stretch>",e+="</xdr:blipFill>",e+="<xdr:spPr>",e+='<a:prstGeom prst="rect">',e+="<a:avLst/>",e+="</a:prstGeom>",e+="</xdr:spPr>",e+="</xdr:pic>",e+="<xdr:clientData/>",e+="</xdr:oneCellAnchor>",n++},o=Bd(r),a;!(a=o()).done;)i();return e+="</xdr:wsDr>",e}var Uf=96,zd=96;function Nd(t,r){var e=Uf;return Math.round(t*9525*(Uf/e)*(zd/r))}function Oa(){var t=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{},r=t.images,e=r===void 0?[]:r,n=t.sheetId;return'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+e.map(function(i,o){return'<Relationship Id="rId'.concat(o+1,'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/').concat(oi(i,{sheetId:n,sheetImages:e}),'"/>')}).join("")+"</Relationships>"}function Ra(t){var r=t.id,e=t.images;return'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+(e?'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing'.concat(r,'.xml"/>'):"")+"</Relationships>"}function fi(t){return ai(si(t),{attribute:!1})}function jd(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=Ud(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Ud(t,r){if(t){if(typeof t=="string")return Mf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Mf(t,r):void 0}}function Mf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function Ba(t){var r='<?xml version="1.0"?>';r+='<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';for(var e=jd(t),n;!(n=e()).done;){var i=n.value,o=i.trim().length===i.length?"":' xml:space="preserve"';r+="<si><t".concat(o,">"),r+=fi(i),r+="</t></si>"}return r+="</sst>",r}var Ia=100;function za(t){var r=t.fontFamily,e=t.fontSize,n=!!(r||e);r===void 0&&(r="Calibri"),e===void 0&&(e=12);var i=[],o={},a=[],s={},u=[],f={},l=[],c={},h=[],d={};u.push({size:e,family:r,custom:n}),f["-:-"]=0,l.push({}),c["-"]=0,h.push({left:{},right:{},top:{},bottom:{}}),d["-:-/-:-/-:-/-:-"]=0,l.push({gray125:!0});function p(v,m){var g=v.align,x=v.alignVertical,F=v.textRotation,C=v.indent,D=v.wrap,A=v.fontFamily,T=v.fontSize,R=v.fontWeight,N=v.fontStyle,k=v.color,O=v.backgroundColor,y=v.borderColor,B=v.borderStyle,G=v.leftBorderColor,M=v.leftBorderStyle,J=v.rightBorderColor,L=v.rightBorderStyle,et=v.topBorderColor,j=v.topBorderStyle,U=v.bottomBorderColor,at=v.bottomBorderStyle,Q=m.format,Y=void 0,zt="".concat(A||"-",":").concat(T||"-",":").concat(R||"-",":").concat(N||"-",":").concat(k||"-"),Nt=O||"-",xt="".concat(et||y||"-",":").concat(j||B||"-")+"/"+"".concat(J||y||"-",":").concat(L||B||"-")+"/"+"".concat(U||y||"-",":").concat(at||B||"-")+"/"+"".concat(G||y||"-",":").concat(M||B||"-"),yt="".concat(g||"-","/").concat(x||"-","/").concat(F||"-","/").concat(C||"-","/").concat(D||"-","/").concat(Q||"-","/").concat(zt,"/").concat(Nt,"/").concat(xt),Ut=s[yt];if(Ut!==void 0)return Ut;var At;Q&&(At=o[Q],At===void 0&&(At=o[Q]=String(Ia+i.length),i.push(Q)));var Vt=n?0:void 0;(A||T||R||N||k)&&(Vt=f[zt],Vt===void 0&&(Vt=f[zt]=String(u.length),u.push({custom:!0,size:T||e,family:A||r,weight:R,style:N,color:k})));var St;O&&(St=c[Nt],St===void 0&&(St=c[Nt]=String(l.length),l.push({color:O})));var b;return(y||B||G||M||J||L||et||j||U||at)&&(b=d[xt],b===void 0&&(b=d[xt]=String(h.length),h.push({left:{style:M||B,color:G||y},right:{style:L||B,color:J||y},top:{style:j||B,color:et||y},bottom:{style:at||B,color:U||y}}))),a.push({fontId:Vt,fillId:St,borderId:b,align:g,alignVertical:x,textRotation:F,indent:C,wrap:D,formatId:At}),s[yt]=String(a.length-1)}return p({},{}),{getStyles:function(){return{formats:i,styles:a,fonts:u,fills:l,borders:h}},getStyle:p}}function ko(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=Md(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Md(t,r){if(t){if(typeof t=="string")return Lf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Lf(t,r):void 0}}function Lf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function ja(t){var r=t.formats,e=t.styles,n=t.fonts,i=t.fills,o=t.borders,a='<?xml version="1.0" ?>';if(a+='<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',r.length>0){a+='<numFmts count="'.concat(r.length,'">');for(var s=0;s<r.length;s++)a+='<numFmt numFmtId="'.concat(Ia+s,'" formatCode="').concat(Qt(r[s]),'"/>');a+="</numFmts>"}a+='<fonts count="'.concat(n.length,'">');for(var u=ko(n),f;!(f=u()).done;){var l=f.value,c=l.size,h=l.family,d=l.color,p=l.weight,v=l.style,m=l.custom;a+="<font>",a+='<sz val="'.concat(c,'"/>'),a+="<color ".concat(d?'rgb="'+Qt(Na(d))+'"':'theme="1"',"/>"),a+='<name val="'.concat(Qt(h),'"/>'),a+='<family val="2"/>',m||(a+='<scheme val="minor"/>'),p==="bold"&&(a+="<b/>"),v==="italic"&&(a+="<i/>"),a+="</font>"}a+="</fonts>",a+='<fills count="'.concat(i.length,'">');for(var g=ko(i),x;!(x=g()).done;){var F=x.value,C=F.color,D=F.gray125;a+="<fill>",C?(a+='<patternFill patternType="solid">',a+='<fgColor rgb="'.concat(Qt(Na(C)),'"/>'),a+='<bgColor indexed="64"/>',a+="</patternFill>"):D?a+='<patternFill patternType="gray125"/>':a+='<patternFill patternType="none"/>',a+="</fill>"}a+="</fills>",a+='<borders count="'.concat(o.length,'">');for(var A=ko(o),T;!(T=A()).done;){var R=T.value,N=R.left,k=R.right,O=R.top,y=R.bottom,B=function(yt,Ut){var At=Ut.style,Vt=Ut.color;Vt&&!At&&(At="thin");var St=!!Vt;return"<".concat(yt)+(At?' style="'.concat(Qt(At),'"'):"")+(St?">":"/>")+(Vt?'<color rgb="'.concat(Qt(Na(Vt)),'"/>'):"")+(St?"</".concat(yt,">"):"")};a+="<border>",a+=B("left",N),a+=B("right",k),a+=B("top",O),a+=B("bottom",y),a+="<diagonal/>",a+="</border>"}a+="</borders>",a+='<cellXfs count="'.concat(e.length,'">');for(var G=ko(e),M;!(M=G()).done;){var J=M.value,L=J.fontId,et=J.fillId,j=J.borderId,U=J.align,at=J.alignVertical,Q=J.textRotation,Y=J.indent,zt=J.wrap,Nt=J.formatId;a+="<xf "+[Nt!==void 0?'numFmtId="'.concat(Nt,'"'):void 0,Nt!==void 0?'applyNumberFormat="1"':void 0,L!==void 0?'fontId="'.concat(L,'"'):void 0,L!==void 0?'applyFont="1"':void 0,et!==void 0?'fillId="'.concat(et,'"'):void 0,et!==void 0?'applyFill="1"':void 0,j!==void 0?'borderId="'.concat(j,'"'):void 0,j!==void 0?'applyBorder="1"':void 0,U||at||Q||Y||zt?'applyAlignment="1"':void 0].filter(function(xt){return xt}).join(" ")+">"+(U||at||Q||Y||zt?"<alignment"+(U?' horizontal="'.concat(Qt(U),'"'):"")+(at?' vertical="'.concat(Qt(at),'"'):"")+(Q?' textRotation="'.concat(Wd(Ld(Q)),'"'):"")+(Y?' indent="'.concat(Qt(String(Y)),'"'):"")+(zt?' wrapText="1"':"")+"/>":"")+"</xf>"}return a+="</cellXfs>",a+="</styleSheet>",a}function Na(t){if(t[0]!=="#")throw new Error('Color "'.concat(t,'" must start with a "#"'));return"FF".concat(t.slice(1).toUpperCase())}function Ld(t){if(!(t>=-90&&t<=90))throw new Error("Unsupported text rotation angle: ".concat(t,". Values from -90 to 90 are supported."));return t}function Wd(t){return t<0?90-t:t}function ar(t){return Object.keys(t).map(function(r){return"".concat(r,'="').concat(Qt(String(t[r])),'"')}).reduce(function(r,e){return r+" "+e},"")}function gr(t,r){return"".concat(Vf(t)).concat(r)}var Wf=26;function Vf(t){if(typeof t!="number")return"";var r=Math.floor(t/Wf),e=String.fromCharCode(97+t%Wf).toUpperCase();return r===0?e:Vf(r-1)+e}var Vd=25569,qd=3600*1e3,Gd=24*qd;function Ua(t){return t.getTime()/Gd+Vd}function Hd(t,r){return Zd(t)||_d(t,r)||Xd(t,r)||Kd()}function Kd(){throw new TypeError(`Invalid attempt to destructure non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Xd(t,r){if(t){if(typeof t=="string")return qf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?qf(t,r):void 0}}function qf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function _d(t,r){var e=t==null?null:typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e!=null){var n,i,o,a,s=[],u=!0,f=!1;try{if(o=(e=e.call(t)).next,r===0){if(Object(e)!==e)return;u=!1}else for(;!(u=(n=o.call(e)).done)&&(s.push(n.value),s.length!==r);u=!0);}catch(l){f=!0,i=l}finally{try{if(!u&&e.return!=null&&(a=e.return(),Object(a)!==a))return}finally{if(f)throw i}}return s}}function Zd(t){if(Array.isArray(t))return t}function Ma(t,r,e,n,i,o){if(e===null&&!i)return"";var a={r:gr(r,t)};if(i&&(a.s=i),e===null)return"<c".concat(ar(a),"/>");if(n===Date&&!i)throw new Error('No "format" has been specified for a Date cell');var s=Jd(n,e,o),u=Yd(n);u&&(a.t=u);var f=$d(n),l=Hd(f,2),c=l[0],h=l[1];return"<c".concat(ar(a),">")+c+s+h+"</c>"}function Yd(t){switch(t){case String:return"s";case Number:return;case Date:return;case Boolean:return"b";case"Formula":return;default:throw new Error("Unknown schema type: ".concat(t&&t.name||t))}}function Jd(t,r,e){switch(t){case String:if(typeof r!="string")throw new Error("Invalid cell value: ".concat(r,". Expected a string"));return e(r);case Number:if(typeof r!="number")throw new Error("Invalid cell value: ".concat(r,". Expected a number"));return String(r);case Date:if(!(r instanceof Date))throw new Error("Invalid cell value: ".concat(r,". Expected a Date"));return String(Ua(r));case Boolean:if(typeof r!="boolean")throw new Error("Invalid cell value: ".concat(r,". Expected a boolean"));return r?"1":"0";case"Formula":if(typeof r!="string")throw new Error("Invalid cell value: ".concat(r,". Expected a string"));return fi(r);default:throw new Error("Unknown schema type: ".concat(t&&t.name||t))}}var Qd=/</g;function $d(t){var r=t0(t),e=r.replace(Qd,"</");return[r,e]}function t0(t){return t==="Formula"?"<f>":"<v>"}function ui(t){var r=t.align,e=t.alignVertical,n=t.textRotation,i=t.indent,o=t.wrap,a=t.fontFamily,s=t.fontSize,u=t.fontWeight,f=t.fontStyle,l=t.color,c=t.backgroundColor,h=t.borderColor,d=t.borderStyle,p=t.leftBorderColor,v=t.leftBorderStyle,m=t.rightBorderColor,g=t.rightBorderStyle,x=t.topBorderColor,F=t.topBorderStyle,C=t.bottomBorderColor,D=t.bottomBorderStyle;if(r||e||n||i||o||a||s||u||f||l||c||h||d||p||v||m||g||x||F||C||D)return e0({align:r,alignVertical:e,textRotation:n,indent:i,wrap:o,fontFamily:a,fontSize:s,fontWeight:u,fontStyle:f,color:l,backgroundColor:c,borderColor:h,borderStyle:d,leftBorderColor:p,leftBorderStyle:v,rightBorderColor:m,rightBorderStyle:g,topBorderColor:x,topBorderStyle:F,bottomBorderColor:C,bottomBorderStyle:D})}function e0(t){var r={};for(var e in t)t[e]!==void 0&&(r[e]=t[e]);return r}function La(t){"@babel/helpers - typeof";return La=typeof Symbol=="function"&&typeof Symbol.iterator=="symbol"?function(r){return typeof r}:function(r){return r&&typeof Symbol=="function"&&r.constructor===Symbol&&r!==Symbol.prototype?"symbol":typeof r},La(t)}function Wa(t,r,e){var n=e.getStyle,i=e.getSharedString,o=e.customFont,a=e.dateFormat,s=e.usesSchema,u=r+1,f,l=t.map(function(h,d){if(h==null)return"";var p=h.height,v=ui(h),m=h.type,g=h.value,x=h.format;if(r0(g)?g=null:m===void 0&&(s||(m=n0(g)),m===void 0&&(m=String,g=String(g))),x){if(m!==Date&&m!==Number&&m!==String&&m!=="Formula")throw new Error('`format` can only be used on `Date`, `Number`, `String` or `"Formula"` cells');if(m===String&&x!=="@")throw new Error('`String` cells only support "@" `format`')}else m===Date&&(x=a);var F;return(x||o||v)&&(F=n(v||{},{format:x})),p&&(f===void 0||f<p)&&(f=p),Ma(u,d,g,m,F,i)}).join(""),c={r:u};return f&&(c.ht=f,c.customHeight=1),"<row".concat(ar(c),">")+l+"</row>"}function r0(t){return t==null||t===""}function n0(t){switch(La(t)){case"string":return String;case"number":return Number;case"boolean":return Boolean;default:if(t instanceof Date)return Date}}function li(t){"@babel/helpers - typeof";return li=typeof Symbol=="function"&&typeof Symbol.iterator=="symbol"?function(r){return typeof r}:function(r){return r&&typeof Symbol=="function"&&r.constructor===Symbol&&r!==Symbol.prototype?"symbol":typeof r},li(t)}function Gf(t,r){var e=Object.keys(t);if(Object.getOwnPropertySymbols){var n=Object.getOwnPropertySymbols(t);r&&(n=n.filter(function(i){return Object.getOwnPropertyDescriptor(t,i).enumerable})),e.push.apply(e,n)}return e}function Co(t){for(var r=1;r<arguments.length;r++){var e=arguments[r]!=null?arguments[r]:{};r%2?Gf(Object(e),!0).forEach(function(n){i0(t,n,e[n])}):Object.getOwnPropertyDescriptors?Object.defineProperties(t,Object.getOwnPropertyDescriptors(e)):Gf(Object(e)).forEach(function(n){Object.defineProperty(t,n,Object.getOwnPropertyDescriptor(e,n))})}return t}function i0(t,r,e){return(r=o0(r))in t?Object.defineProperty(t,r,{value:e,enumerable:!0,configurable:!0,writable:!0}):t[r]=e,t}function o0(t){var r=a0(t,"string");return li(r)=="symbol"?r:r+""}function a0(t,r){if(li(t)!="object"||!t)return t;var e=t[Symbol.toPrimitive];if(e!==void 0){var n=e.call(t,r||"default");if(li(n)!="object")return n;throw new TypeError("@@toPrimitive must return a primitive value.")}return(r==="string"?String:Number)(t)}function s0(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=f0(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function f0(t,r){if(t){if(typeof t=="string")return Hf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Hf(t,r):void 0}}function Hf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function Va(t,r){var e=r.schema,n=r.getHeaderStyle,i=r.getStyle,o=r.getSharedString,a=r.customFont,s=r.dateFormat;if(e){for(var u=[],f=s0(e),l;!(l=f()).done;){var c=l.value;if(c.column){u=[e.map(function(h){return Co({type:String,value:h.column,align:h.align},n?n(h):u0)})];break}}t=u.concat(t.map(function(h){return e.map(function(d){return Co(Co(Co({},d),d.getCellStyle?d.getCellStyle(h):void 0),{},{value:d.value(h)})})}))}return t.map(function(h,d){return Wa(h,d,{getStyle:i,getSharedString:o,customFont:a,dateFormat:s,usesSchema:e!==void 0})}).join("")}var u0={fontWeight:"bold"};var l0=14;function qa(t,r){if(!t||(t.type===Date&&!t.width&&(t.width=l0),!t.width))return"";var e=r+1;return'<col min="'.concat(e,'" max="').concat(e,'" width="').concat(t.width,'" customWidth="1"/>')}function Ga(t){var r=t.schema,e=t.columns;if(r||e){var n=(r||e).map(qa).join("");if(n)return"<cols>".concat(n,"</cols>")}return""}function Ha(t,r){var e=r.schema,n=[];if(e)return{data:t,mergedCells:n};for(var i=function(){t=t.slice();for(var p=0;p<t.length;)t[p]=t[p].slice(),p++;return i=function(){return t},t},o=0;o<t.length;){for(var a=t[o],s=0;s<a.length;){var u=a[s];if(u){var f=u.span,l=f===void 0?1:f,c=u.rowSpan,h=c===void 0?1:c;(l>1||h>1)&&(c0({data:t,rowIndex:o,columnIndex:s,span:l,rowSpan:h,cloneData:i}),n.push([[o,s],[o+(h?h-1:0),s+(l?l-1:0)]]))}s++}o++}return{data:t,mergedCells:n}}function c0(t){var r=t.data,e=t.rowIndex,n=t.columnIndex,i=t.span,o=t.rowSpan,a=t.cloneData,s=ui(r[e][n]);s&&(r=a());for(var u=e;u<=e+(o-1);){for(var f=n;f<=n+(i-1);){var l=r[u][f];if(u>e||f>n){if(l!=null)throw new Error("[write-excel-file] When using `span` or `rowSpan` parameters, all hidden overlapped cells should be represented by `null`s or `undefined`s. Cell at row ".concat(e+1," and column ").concat(n+1," is configured with `span` ").concat(i," and `rowSpan` ").concat(o,". Cell at row ").concat(u+1," and column ").concat(f+1," is neither `null` nor `undefined`: ").concat(JSON.stringify(l)));s&&(r[u][f]=s)}f++}u++}}function h0(t,r){return m0(t)||v0(t,r)||p0(t,r)||d0()}function d0(){throw new TypeError(`Invalid attempt to destructure non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function p0(t,r){if(t){if(typeof t=="string")return Kf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Kf(t,r):void 0}}function Kf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function v0(t,r){var e=t==null?null:typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e!=null){var n,i,o,a,s=[],u=!0,f=!1;try{if(o=(e=e.call(t)).next,r===0){if(Object(e)!==e)return;u=!1}else for(;!(u=(n=o.call(e)).done)&&(s.push(n.value),s.length!==r);u=!0);}catch(l){f=!0,i=l}finally{try{if(!u&&e.return!=null&&(a=e.return(),Object(a)!==a))return}finally{if(f)throw i}}return s}}function m0(t){if(Array.isArray(t))return t}function Ka(t){return t.length===0?"":'<mergeCells count="'.concat(t.length,'">')+t.map(function(r){var e=h0(r,2),n=e[0],i=e[1],o=gr(n[1],n[0]+1)+":"+gr(i[1],i[0]+1);return'<mergeCell ref="'.concat(o,'"/>')}).join("")+"</mergeCells>"}function Xa(t){var r=t.sheetId,e=t.orientation,n="";if(e){var i=.7,o=.7,a=.75,s=.75,u=.3,f=.3;n+="<pageMargins",n+=' left="'.concat(i,'"'),n+=' right="'.concat(o,'"'),n+=' top="'.concat(a,'"'),n+=' bottom="'.concat(s,'"'),n+=' header="'.concat(u,'"'),n+=' footer="'.concat(f,'"'),n+="/>"}if(e){var l=9;n+="<pageSetup",n+=' paperSize="'.concat(l,'"'),n+=' orientation="'.concat(Qt(e),'"'),n+=' r:id="rId'.concat(r,'"'),n+="/>"}return n}function _a(t){var r=t.stickyRowsCount,e=t.stickyColumnsCount,n=t.showGridLines,i=t.rightToLeft;if(!r&&!e&&n!==!1&&!i)return"";var o="",a={tabSelected:1,workbookViewId:0};n===!1&&(a.showGridLines=!1),i&&(a.rightToLeft=1);var s={ySplit:r||0,xSplit:e||0,topLeftCell:gr(e||0,(r||0)+1),activePane:"bottomRight",state:"frozen"};return o+="<sheetViews>",o+="<sheetView".concat(ar(a),">"),o+="<pane".concat(ar(s),"/>"),o+="</sheetView>",o+="</sheetViews>",o}function Za(t){var r=t.images;return r?'<drawing r:id="rId1"/>':""}var g0=`<?xml version="1.0" ?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:mx="http://schemas.microsoft.com/office/mac/excel/2008/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">{views}{columnsDescription}<sheetData>{data}</sheetData>{mergedCellsDescription}{layout}{drawing}</worksheet>`;function Ya(t,r){var e=r.schema,n=r.columns,i=r.images,o=r.getHeaderStyle,a=r.getStyle,s=r.getSharedString,u=r.customFont,f=r.dateFormat,l=r.orientation,c=r.stickyRowsCount,h=r.stickyColumnsCount,d=r.showGridLines,p=r.rightToLeft,v=r.sheetId;y0(t,{schema:e});var m=Ha(t,{schema:e}),g=m.data,x=m.mergedCells;return g0.replace("{data}",Va(g,{schema:e,getHeaderStyle:o,getStyle:a,getSharedString:s,customFont:u,dateFormat:f})).replace("{views}",_a({stickyRowsCount:c,stickyColumnsCount:h,showGridLines:d,rightToLeft:p})).replace("{columnsDescription}",Ga({schema:e,columns:n})).replace("{mergedCellsDescription}",Ka(x)).replace("{layout}",Xa({sheetId:v,orientation:l})).replace("{drawing}",Za({images:i}))}function y0(t,r){var e=r.schema;if(e){if(!Array.isArray(t))throw new TypeError("Expected an array of objects")}else{if(!Array.isArray(t))throw new TypeError("Expected an array of arrays");if(t.length>0&&!Array.isArray(t[0]))throw new TypeError("Expected an array of arrays")}}function Ja(){var t=[],r={};return{getSharedStrings:function(){return t},getSharedString:function(n){var i=r[n];return i===void 0&&(i=String(t.length),r[n]=i,t.push(n)),i}}}var b0=/[\[\]\/\\:*?]+/;function Qa(t){if(!t)throw new Error("Sheet name can't be empty");if(t.length>31)throw new Error('Sheet name "'.concat(t,`" can't be longer than 31 characters`));if(b0.test(t))throw new Error('Sheet name "'.concat(t,'" contains illegal characters: []/\\:*?'))}function Xf(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=x0(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function x0(t,r){if(t){if(typeof t=="string")return _f(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?_f(t,r):void 0}}function _f(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function Zf(t){var r=t.data,e=t.sheetName,n=t.sheetNames,i=t.schema,o=t.columns,a=t.images,s=t.headerStyle,u=t.getHeaderStyle,f=t.fontFamily,l=t.fontSize,c=t.orientation,h=t.stickyRowsCount,d=t.stickyColumnsCount,p=t.showGridLines,v=t.rightToLeft,m=t.dateFormat,g=Ja(),x=g.getSharedStrings,F=g.getSharedString,C=za({fontFamily:f,fontSize:l}),D=C.getStyles,A=C.getStyle;if(n&&o&&!Array.isArray(o[0]))throw new Error('In a "write multiple sheets" scenario, `columns` parameter must be an array of `columns` for each sheet.');n||(n=[e||"Sheet1"],r=[r],o&&(o=[o]),i&&(i=[i]),a&&(a=[a])),s&&!u&&(u=function(){return s});for(var T=Xf(n),R;!(R=T()).done;){var N=R.value;Qa(N)}for(var k=[],O=0,y=Xf(n),B;!(B=y()).done;){var G=B.value;k.push(Ya(r[O],{schema:i&&i[O],columns:o&&o[O],images:a&&a[O],getHeaderStyle:u,getStyle:A,getSharedString:F,customFont:f||l,dateFormat:m,orientation:c,stickyRowsCount:h,stickyColumnsCount:d,showGridLines:p,rightToLeft:v,sheetId:O+1})),O++}return{sheets:n.map(function(M,J){return{id:J+1,name:M,data:k[J],images:a&&a[J]}}),getSharedStrings:x,getStyles:D}}var w0=["fileName"];function Yf(t,r){var e=typeof Symbol<"u"&&t[Symbol.iterator]||t["@@iterator"];if(e)return(e=e.call(t)).next.bind(e);if(Array.isArray(t)||(e=F0(t))||r&&t&&typeof t.length=="number"){e&&(t=e);var n=0;return function(){return n>=t.length?{done:!0}:{done:!1,value:t[n++]}}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function F0(t,r){if(t){if(typeof t=="string")return Jf(t,r);var e={}.toString.call(t).slice(8,-1);return e==="Object"&&t.constructor&&(e=t.constructor.name),e==="Map"||e==="Set"?Array.from(t):e==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(e)?Jf(t,r):void 0}}function Jf(t,r){(r==null||r>t.length)&&(r=t.length);for(var e=0,n=Array(r);e<r;e++)n[e]=t[e];return n}function S0(t,r){if(t==null)return{};var e,n,i=D0(t,r);if(Object.getOwnPropertySymbols){var o=Object.getOwnPropertySymbols(t);for(n=0;n<o.length;n++)e=o[n],r.indexOf(e)===-1&&{}.propertyIsEnumerable.call(t,e)&&(i[e]=t[e])}return i}function D0(t,r){if(t==null)return{};var e={};for(var n in t)if({}.hasOwnProperty.call(t,n)){if(r.indexOf(n)!==-1)continue;e[n]=t[n]}return e}function Po(t){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},e=r.fileName,n=S0(r,w0);return k0(t,n).then(function(i){return e?$f.default.saveAs(i,e):i})}function k0(t,r){var e=r.sheet,n=r.sheets,i=r.schema,o=r.columns,a=r.images,s=r.headerStyle,u=r.getHeaderStyle,f=r.fontFamily,l=r.fontSize,c=r.orientation,h=r.stickyRowsCount,d=r.stickyColumnsCount,p=r.showGridLines,v=r.rightToLeft,m=r.dateFormat,g=new Qf.default,x=Zf({data:t,sheetName:e,sheetNames:n,schema:i,columns:o,images:a,headerStyle:s,getHeaderStyle:u,fontFamily:f,fontSize:l,orientation:c,stickyRowsCount:h,stickyColumnsCount:d,showGridLines:p,rightToLeft:v,dateFormat:m}),F=x.sheets,C=x.getSharedStrings,D=x.getStyles;g.file("_rels/.rels",zf),g.file("[Content_Types].xml",Ta({sheets:F,images:a}));var A=g.folder("xl");A.file("_rels/workbook.xml.rels",Pa({sheets:F})),A.file("workbook.xml",Ca({sheets:F,stickyRowsCount:h,stickyColumnsCount:d})),A.file("styles.xml",ja(D())),A.file("sharedStrings.xml",Ba(C()));for(var T=Yf(F),R;!(R=T()).done;){var N=R.value,k=N.id,O=N.data,y=N.images;if(A.file("worksheets/sheet".concat(k,".xml"),O),A.file("worksheets/_rels/sheet".concat(k,".xml.rels"),Ra({id:k,images:y})),y){A.file("drawings/drawing".concat(k,".xml"),Ea({images:y})),A.file("drawings/_rels/drawing".concat(k,".xml.rels"),Oa({images:y,sheetId:k}));for(var B=Yf(y),G;!(G=B()).done;){var M=G.value;A.file("media/".concat(oi(M,{sheetId:k,sheetImages:y})),M.content)}}}return g.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",compression:"deflate"})}/*! *****************************************************************************
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
***************************************************************************** */var $a=function(t,r){return $a=Object.setPrototypeOf||{__proto__:[]}instanceof Array&&function(e,n){e.__proto__=n}||function(e,n){for(var i in n)n.hasOwnProperty(i)&&(e[i]=n[i])},$a(t,r)};function V(t,r){$a(t,r);function e(){this.constructor=t}t.prototype=r===null?Object.create(r):(e.prototype=r.prototype,new e)}var pt=function(){return pt=Object.assign||function(r){for(var e,n=1,i=arguments.length;n<i;n++){e=arguments[n];for(var o in e)Object.prototype.hasOwnProperty.call(e,o)&&(r[o]=e[o])}return r},pt.apply(this,arguments)};function tu(t,r){var e={};for(var n in t)Object.prototype.hasOwnProperty.call(t,n)&&r.indexOf(n)<0&&(e[n]=t[n]);if(t!=null&&typeof Object.getOwnPropertySymbols=="function")for(var i=0,n=Object.getOwnPropertySymbols(t);i<n.length;i++)r.indexOf(n[i])<0&&Object.prototype.propertyIsEnumerable.call(t,n[i])&&(e[n[i]]=t[n[i]]);return e}function st(t,r,e,n){function i(o){return o instanceof e?o:new e(function(a){a(o)})}return new(e||(e=Promise))(function(o,a){function s(l){try{f(n.next(l))}catch(c){a(c)}}function u(l){try{f(n.throw(l))}catch(c){a(c)}}function f(l){l.done?o(l.value):i(l.value).then(s,u)}f((n=n.apply(t,r||[])).next())})}function ft(t,r){var e={label:0,sent:function(){if(o[0]&1)throw o[1];return o[1]},trys:[],ops:[]},n,i,o,a;return a={next:s(0),throw:s(1),return:s(2)},typeof Symbol=="function"&&(a[Symbol.iterator]=function(){return this}),a;function s(f){return function(l){return u([f,l])}}function u(f){if(n)throw new TypeError("Generator is already executing.");for(;e;)try{if(n=1,i&&(o=f[0]&2?i.return:f[0]?i.throw||((o=i.return)&&o.call(i),0):i.next)&&!(o=o.call(i,f[1])).done)return o;switch(i=0,o&&(f=[f[0]&2,o.value]),f[0]){case 0:case 1:o=f;break;case 4:return e.label++,{value:f[1],done:!1};case 5:e.label++,i=f[1],f=[0];continue;case 7:f=e.ops.pop(),e.trys.pop();continue;default:if(o=e.trys,!(o=o.length>0&&o[o.length-1])&&(f[0]===6||f[0]===2)){e=0;continue}if(f[0]===3&&(!o||f[1]>o[0]&&f[1]<o[3])){e.label=f[1];break}if(f[0]===6&&e.label<o[1]){e.label=o[1],o=f;break}if(o&&e.label<o[2]){e.label=o[2],e.ops.push(f);break}o[2]&&e.ops.pop(),e.trys.pop();continue}f=r.call(t,e)}catch(l){f=[6,l],i=0}finally{n=o=0}if(f[0]&5)throw f[1];return{value:f[0]?f[1]:void 0,done:!0}}}function Dt(){for(var t=0,r=0,e=arguments.length;r<e;r++)t+=arguments[r].length;for(var n=Array(t),i=0,r=0;r<e;r++)for(var o=arguments[r],a=0,s=o.length;a<s;a++,i++)n[i]=o[a];return n}var yn="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",hi=new Uint8Array(256);for(ci=0;ci<yn.length;ci++)hi[yn.charCodeAt(ci)]=ci;var ci,ru=function(t){for(var r="",e=t.length,n=0;n<e;n+=3)r+=yn[t[n]>>2],r+=yn[(t[n]&3)<<4|t[n+1]>>4],r+=yn[(t[n+1]&15)<<2|t[n+2]>>6],r+=yn[t[n+2]&63];return e%3===2?r=r.substring(0,r.length-1)+"=":e%3===1&&(r=r.substring(0,r.length-2)+"=="),r},eu=function(t){var r=t.length*.75,e=t.length,n,i=0,o,a,s,u;t[t.length-1]==="="&&(r--,t[t.length-2]==="="&&r--);var f=new Uint8Array(r);for(n=0;n<e;n+=4)o=hi[t.charCodeAt(n)],a=hi[t.charCodeAt(n+1)],s=hi[t.charCodeAt(n+2)],u=hi[t.charCodeAt(n+3)],f[i++]=o<<2|a>>4,f[i++]=(a&15)<<4|s>>2,f[i++]=(s&3)<<6|u&63;return f},C0=/^(data)?:?([\w\/\+]+)?;?(charset=[\w-]+|base64)?.*,/i,nu=function(t){var r=t.trim(),e=r.substring(0,100),n=e.match(C0);if(!n)return eu(r);var i=n[0],o=r.substring(i.length);return eu(o)};var mt=function(t){return t.charCodeAt(0)},iu=function(t){return t.codePointAt(0)},sr=function(t,r){return ke(t.toString(16),r,"0").toUpperCase()},yr=function(t){return sr(t,2)},De=function(t){return String.fromCharCode(t)},ou=function(t){return De(parseInt(t,16))},ke=function(t,r,e){for(var n="",i=0,o=r-t.length;i<o;i++)n+=e;return n+t},Lt=function(t,r,e){for(var n=t.length,i=0;i<n;i++)r[e++]=t.charCodeAt(i);return n};var P0=function(t){return t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")},Vr=function(t){return t.replace(/\t|\u0085|\u2028|\u2029/g,"    ").replace(/[\b\v]/g,"")},A0=["\\n","\\f","\\r","\\u000B"];var au=function(t){return/^[\n\f\r\u000B]$/.test(t)},Ao=function(t){return t.split(/[\n\f\r\u000B]/)},ts=function(t){return t.replace(/[\n\f\r\u000B]/g," ")},es=function(t,r){var e=t.charCodeAt(r),n,i=r+1,o=1;return e>=55296&&e<=56319&&t.length>i&&(n=t.charCodeAt(i),n>=56320&&n<=57343&&(o=2)),[t.slice(r,r+o),o]},su=function(t){for(var r=[],e=0,n=t.length;e<n;){var i=es(t,e),o=i[0],a=i[1];r.push(o),e+=a}return r},T0=function(t){for(var r=A0.join("|"),e=["$"],n=0,i=t.length;n<i;n++){var o=t[n];if(au(o))throw new TypeError("`wordBreak` must not include "+r);e.push(o===""?".":P0(o))}var a=e.join("|");return new RegExp("("+r+")|((.*?)("+a+"))","gm")},fu=function(t,r,e,n){for(var i=T0(r),o=Vr(t).match(i),a="",s=0,u=[],f=function(){a!==""&&u.push(a),a="",s=0},l=0,c=o.length;l<c;l++){var h=o[l];if(au(h))f();else{var d=n(h);s+d>e&&f(),a+=h,s+=d}}return f(),u},E0=/^D:(\d\d\d\d)(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?([+\-Z])?(\d\d)?'?(\d\d)?'?$/,To=function(t){var r=t.match(E0);if(r){var e=r[1],n=r[2],i=n===void 0?"01":n,o=r[3],a=o===void 0?"01":o,s=r[4],u=s===void 0?"00":s,f=r[5],l=f===void 0?"00":f,c=r[6],h=c===void 0?"00":c,d=r[7],p=d===void 0?"Z":d,v=r[8],m=v===void 0?"00":v,g=r[9],x=g===void 0?"00":g,F=p==="Z"?"Z":""+p+m+":"+x,C=new Date(e+"-"+i+"-"+a+"T"+u+":"+l+":"+h+F);return C}},di=function(t,r){for(var e,n=0,i;n<t.length;){var o=t.substring(n).match(r);if(!o)return{match:i,pos:n};i=o,n+=((e=o.index)!==null&&e!==void 0?e:0)+o[0].length}return{match:i,pos:n}};var bn=function(t){return t[t.length-1]},Eo=function(t){if(t instanceof Uint8Array)return t;for(var r=t.length,e=new Uint8Array(r),n=0;n<r;n++)e[n]=t.charCodeAt(n);return e},uu=function(){for(var t=[],r=0;r<arguments.length;r++)t[r]=arguments[r];for(var e=t.length,n=[],i=0;i<e;i++){var o=t[i];n[i]=o instanceof Uint8Array?o:Eo(o)}for(var a=0,i=0;i<e;i++)a+=t[i].length;for(var s=new Uint8Array(a),u=0,f=0;f<e;f++)for(var l=n[f],c=0,h=l.length;c<h;c++)s[u++]=l[c];return s},lu=function(t){for(var r=0,e=0,n=t.length;e<n;e++)r+=t[e].length;for(var i=new Uint8Array(r),o=0,e=0,n=t.length;e<n;e++){var a=t[e];i.set(a,o),o+=a.length}return i},Oo=function(t){for(var r="",e=0,n=t.length;e<n;e++)r+=De(t[e]);return r},cu=function(t,r){return t.id-r.id},hu=function(t,r){for(var e=[],n=0,i=t.length;n<i;n++){var o=t[n],a=t[n-1];(n===0||r(o)!==r(a))&&e.push(o)}return e},qr=function(t){for(var r=t.length,e=0,n=Math.floor(r/2);e<n;e++){var i=e,o=r-e-1,a=t[e];t[i]=t[o],t[o]=a}return t},du=function(t){for(var r=0,e=0,n=t.length;e<n;e++)r+=t[e];return r},pu=function(t,r){for(var e=new Array(r-t),n=0,i=e.length;n<i;n++)e[n]=t+n;return e},vu=function(t,r){for(var e=new Array(r.length),n=0,i=r.length;n<i;n++)e[n]=t[r[n]];return e},mu=function(t){return t instanceof Uint8Array||t instanceof ArrayBuffer||typeof t=="string"},xn=function(t){if(typeof t=="string")return nu(t);if(t instanceof ArrayBuffer)return new Uint8Array(t);if(t instanceof Uint8Array)return t;throw new TypeError("`input` must be one of `string | ArrayBuffer | Uint8Array`")};var Xe=function(){return new Promise(function(t){setTimeout(function(){return t()},0)})};var bu=function(t,r){r===void 0&&(r=!0);var e=[];r&&e.push(65279);for(var n=0,i=t.length;n<i;){var o=t.codePointAt(n);if(o<65536)e.push(o),n+=1;else if(o<1114112)e.push(rs(o),ns(o)),n+=2;else throw new Error("Invalid code point: 0x"+yr(o))}return new Uint16Array(e)},xu=function(t){return t>=0&&t<=65535},wu=function(t){return t>=65536&&t<=1114111},rs=function(t){return Math.floor((t-65536)/1024)+55296},ns=function(t){return(t-65536)%1024+56320},br;(function(t){t.BigEndian="BigEndian",t.LittleEndian="LittleEndian"})(br||(br={}));var pi="\uFFFD".codePointAt(0),Ro=function(t,r){if(r===void 0&&(r=!0),t.length<=1)return String.fromCodePoint(pi);for(var e=r?R0(t):br.BigEndian,n=r?2:0,i=[];t.length-n>=2;){var o=yu(t[n++],t[n++],e);if(O0(o))if(t.length-n<2)i.push(pi);else{var a=yu(t[n++],t[n++],e);gu(a)?i.push(o,a):i.push(pi)}else gu(o)?(n+=2,i.push(pi)):i.push(o)}return n<t.length&&i.push(pi),String.fromCodePoint.apply(String,i)},O0=function(t){return t>=55296&&t<=56319},gu=function(t){return t>=56320&&t<=57343},yu=function(t,r,e){if(e===br.LittleEndian)return r<<8|t;if(e===br.BigEndian)return t<<8|r;throw new Error("Invalid byteOrder: "+e)},R0=function(t){return Fu(t)?br.BigEndian:Su(t)?br.LittleEndian:br.BigEndian},Fu=function(t){return t[0]===254&&t[1]===255},Su=function(t){return t[0]===255&&t[1]===254},Bo=function(t){return Fu(t)||Su(t)};var Du=function(t){var r=String(t);if(Math.abs(t)<1){var e=parseInt(t.toString().split("e-")[1]);if(e){var n=t<0;n&&(t*=-1),t*=Math.pow(10,e-1),r="0."+new Array(e).join("0")+t.toString().substring(2),n&&(r="-"+r)}}else{var e=parseInt(t.toString().split("+")[1]);e>20&&(e-=20,t/=Math.pow(10,e),r=t.toString()+new Array(e+1).join("0"))}return r},vi=function(t){return Math.ceil(t.toString(2).length/8)},Gr=function(t){for(var r=new Uint8Array(vi(t)),e=1;e<=r.length;e++)r[e-1]=t>>(r.length-e)*8;return r};var Hr=function(t){throw new Error(t)};var hc=gn(Ri()),cc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",Ii=new Uint8Array(256);for(Bi=0;Bi<cc.length;Bi++)Ii[cc.charCodeAt(Bi)]=Bi;var Bi,kv=function(t){var r=t.length*.75,e=t.length,n,i=0,o,a,s,u;t[t.length-1]==="="&&(r--,t[t.length-2]==="="&&r--);var f=new Uint8Array(r);for(n=0;n<e;n+=4)o=Ii[t.charCodeAt(n)],a=Ii[t.charCodeAt(n+1)],s=Ii[t.charCodeAt(n+2)],u=Ii[t.charCodeAt(n+3)],f[i++]=o<<2|a>>4,f[i++]=(a&15)<<4|s>>2,f[i++]=(s&3)<<6|u&63;return f},Cv=function(t){for(var r="",e=0;e<t.length;e++)r+=String.fromCharCode(t[e]);return r},Yo=function(t){return Cv(hc.default.inflate(kv(t)))},dc=function(t,r,e){for(var n="",i=0,o=r-t.length;i<o;i++)n+=e;return n+t};var pc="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";var vc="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";var mc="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";var gc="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";var yc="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";var bc="eJyNnVtzG0eyrf8KA0/7RMhzRIq6+U2+zMX2mJYsEuJMzANEtihsgYQMEITaO/Z/P41CV+bKlaug86JQf6uArsrKXNVX8H8m3y9vb7u7+8m3k4t/btazm+7o+PT0xcnRsxdPXzybPJr8dXl3/+vsthsa/L1bPHT386vZN98tF9dn7xfzPzbdrslmseAmR7smR9Bmdjtf9NxqEKbd/Objbve7Dwzb/7ifLeZXr+5uFkPLb45PBrL+6/xLd/3b/P7q4+Tb+9WmezT5/uNsNbu671a/d7vP/vjlvru77q7fLG9nd2Onv/tu+WXy7b+/OX5++uibk5MXj46Pj08fvXx28p9Hk/Oh8Woxv+t+W67n9/Pl3W5Xjx+D8Pbj/OrTXbdeT759OvCLbrUuzSaPH5/85fHjx8NOfl0OQ9gN5/vl5361G8XRf139n6Pjly+ePtr9+7z8+3L378vH5d/nR6+ul++7o9/79X13uz76x93VcvV5uZrdd9d/OTp6tVgcvdl9z/roTbfuVg8D9YDO10ezo/vV7Lq7na0+HS0/HP0yv1ve95+7b4ZGi6NXfzua3V3/3+XqaD58wXrzfj2/ns9W8279l6GzPw67up7f3fx+9bErc1B68vv98JHZ6rqqQ8PvZ5//Pk7J8+MXjybv6tbTJ8NcvFpf7QK9GsUfOtv+5uTx80eT3++v/z6dfHu8E4f/X+z+f/p4P1//7O5X86shoP/+n8n03eTbk+dDo1+Hrqw/z4Y4/u+jPX7y5Mked1+uFrNb46fDPBb+x2Y5xOv9wpSnT5/tlbvN7fvdRN3cZe16uVjMVsZfDBNT+OdudbXL/yo8PznZC7PbQVoP8THJOlx6UGY89/rzbNXdLboPLYk+VrsxW+++cf3JO/5iHO7nxWadu3A1lO0s7+Jj//ljd5ebD0OZL8VI1ovZ+mMO1p/dapnp8q7L8H4rWt5/XHWi7YflZiXo/EG0Xc+/CNg9dGJuuxBTT4f5nUirq+VieZfxurudR8lmYLGzgUS7PzazRcY3q24oZx/ms+PjmjTdulhNVV4+fzrOvci+Vxl9l9H3Gf3ge372fI9+zJ35q3+wpsLf8nf9PSfMP3KYf8of/Dnv8RcvvRryf+YP/pr7dZYH9Ftu9Tp/15v8wd9zv97mD57nD174rJ2OEz3Nrd5ldJn3+K+cfO+HxexTdx9sw0L+ftBinfLnoqdYKs7WV/P51Xx1tbnNs7bZ2fZ6WH+6vMfib6Ez9rFZHs/73Ooqt7rOrURxfsgfvMnoY+7yPKP/znv8lFt5CduScJv3eJfRMqPPouqz1QsLXOdI3Ofv2uQPPuRK2OZWwkl7R7vjnmL6uau7/IqJcPLicc3KVaP9oWy8ny+um0v99XIrzD2szh6x+3Kc5slxXCvuw+7AEH3Wx6zWjg+L5Wou+LprfMvVZjUs41cewJMnWDbreTl0TdGtRy26rG4280G5Xd7rI4edXL74K3IMvSXOh7lg4vhpOJSThwPXs5ubTqTtnuOhGB1w7OauW3Wi9odjodnNavYZTO1pzazhdKITPujhfT9bH4jwYXWljxVsAqI+nBSMnx8Oseef1/O1kIax3n9cbsKxYlr2Q3L7zK1mD6IeZlebe3XoUrz8w6L7krVGZd3OrlbqcOf9qlM7vl7ez65Cxbk0H2YSA2DKCuvQO9tdDyFVx6ibu5vZanO7mG3EbpY3w2HmJ/F1MxwHzMttyFkXXvlhz5PnI1uurj8Mx3nhwNCPUOIi6wcgkfsezmAPz57aHm4Hp9sscBe2sszEYnu9K/r1Wixgi7hjX3kityOSpRjUUJ/DKfGQ9+Ic4h9pSt0JYgb68h/zxpcmOan+dXH2/Ogo96AuF9fzhzkktH8k9swPmEVxeLcbHzo/9KG+EYN1OfeiMoGh5q/0/YVScdyeiBnVg38m9s5ngj7gZwFpJ37OMHgEnIScVCdWA33+5HkVx6seYlfkOr52xjzwUeq4/Ko64OXRytFoqn6kL4djp1Ktb4vGCuFMVgkZooe5Zk/0w9e499OX9dRz+Wd3dyMy903chZ/FqUF6chwskkOZ+4oXEjuabYz1isfq5z85chbVtx+XKzGqM9q7h4GqwE70qOBP6yJGYbNqoh14xPTiVi5wrDflKGcl+htT0KPY4tFWzQRvN4v7+edFL/rVKP+3cYCWSMPx1v18trief/iQ56pvW8OvcT+esCJZvDYOptmBVactXTXGe9eywVbG/BoD5Ish1T9efhuOGPAanJ0CrZafujs8ETJzXHU383U89PUSjZMNy3Gui3qosd4MVR3ORzzYdAxphdmIzLKV6v9qfOBfVOGnL+uxa7nSFa+DWZx/vP+Y4fdNA1wo37Kx3DdMpmuuji3hVevw4UBWxgD7+XKrNHjf5gqtGWktPa1ldN3ac65j2/fBwxJeMetxQbe4FwZ+H0zaPXG7POCIqWv2dbcbMZLGGr6Ux5leC3zwY1ef4hHOiyen4ONDAq+GRF7n7/ud8/W0Tv6isZD8fHD9/SVOnJ9K2H0dZYrJFtwyYpict2r8l9hti8MQtY+zBSwNtch3pyaxwn0u1BJgvhwPmzzVvjKBjVLoWgO6iWaKAxqnVc2qPhv5XR4gWgbLnltCXA820amMbSz531MnbOEitzk1O7+eXymj/SF+ERyYHTrc/ZUOa627jXl7czivD+7rVeM7XzVNOp4O2AzE73EjPnBA+WNruad9+yVieXZnB2TxSMC+7WAp0ASZXx7c02J5s5vvu6UI97Jtppu8jtUMGr6qUck3Bye3g5XcY95I3zu5jtvFnbt80Oye31ruftzs7kb+59Hk525199tsvtrdQ/735NXubvXk0Tenj//zaNzau0dA+35GNJo6wr8NW099a+8qAeHAUDgL33OWu4BLb+A2VYHu6z+g4DxBGUMW2P7qUED7wkH0Omy9HbZe+laNGaIwehfOQyzO6+gBhdEDh9EDraMHRKMHxUYPbKzrwIqdILkYtl7Y1nTYemZbl8PW8bFv1iEhg74D3gybT3yrfhBQiAVw+D6gNRaAKBagWCyAWSyAjbFw8hAyYRu0Pm7lEfW552MjLE1DVBzGqUidc6VWBcrVENWscVm4VT3L380lbFzVsYm5mE2iijauy9pkrm0TqMCNU5VX/jojqHdDVPTOVeVX9TxHlD3AuDICE7MbmESWYFz7gslsDiawQ5gQbaJi8IqKwDAqQtcwxtZhgvCPqoGJGKK6M67sxMR2ZbKxGNfuYjJbjAnsMyZEs6n4ISfkNrfqBWoEQrjQaAboQoaovo2TCzlnF6oKuJAhciHj0oWqepa/m13IuHIhE7MLmUQuZFy7kMnsQiaQCxknF6r8dUbgQobIhZwrF6rqeY4ou5Bx5UImZhcyiVzIuHYhk9mFTGAXMiG6UMXgQhWBC1WELmSMXcgE4UJVAxcyRMVnXLmQie3KZBcyrl3IZHYhE9iFTIguVPFDTshtbtUL1AiEcCEMDVpR5FTpUSRTIpGdKchgT5GTR0VRGlVoctbYH1tWFJVvxRbZvKJODhZFbWOxDXtZVMnQokiuFsTXDQ7+FjmZHInK6UKT88a8sOdFURlfbJHdL+pkgVHUPhjbsBlGlR0xqtEWgwbeGDgYZODoklFgq4yq8MvQAEwzcjKMKCr7jC2+4itspFHUbhrbsKVGlX01qtFcg/bQqItto33f4ofiJ1zXCXouUjIqlMhvg8RuCyJ4LVJyWpSkz0KDM7kf9liUlMOinv0VVXJXlLS3Ygt2VtTIV1EiVwXptaTgqEjJT4Ok3BQanMvYs5OipHwU9eyiqJKHoqQdFFuwf6LG7ola9E5QwDmBgm8CRddEzJ6JmnBMkMEvkVK1o6S8EvWDXsA+iZJ2SWzBHokaOyRq0R9BeZAZvpVte03bkRKuOI4eLdEQmYpxMkPn7IRVARs0RB5oXBpgVc/yd7P1GVe+Z2I2PZPI8YxruzOZvc4EMjrj5HKVv84I/M0QmZtz5WxVPc8RZU8zrgzNxOxmJpGVGdc+ZjKbmAnsYCZE+6oYvKsiMK6K0LWMsWWZIPyqamBWhqj+jCubMrFdmWxQxrU7mczWZAL7kgnRlCp+yAm5za16gRqBEC5U+4o25Iwq3AUyIhDYiUwCK3JGXuSCNCOTz8T3sx25oPzI1WxIrpEjuaAtyXX2JFfIlFwgVzLhtWDgS87ImEBQzmTyuYgve5MLypxcze7kGtmTC9qfXGeDcoUdypVoUcbBo4yBSRlDl3LINuWK8CkTwaicUYG6oKzK1QP1y2blgnYr19muXGG/ciUalvEHkatb0a5XrBUT4Vq1Y+hazsgIXCDXAoFdyyRwLWfkWi5I1zL5THw/u5YLyrVcza7lGrmWC9q1XGfXcoVcywVyLRNeCwau5YxcCwTlWiafi/iya7mgXMvV7FqukWu5oF3LdXYtV9i1XImuZRxcyxi4ljF0LYfsWq4I1zIRXMsZVagLyrVcPVC/7FouaNdynV3LFXYtV6JrGX8QuboV7XrFWjERrrUaf9HDd1cJmUDF5FeG2a1GAbyqEnKqiqVPjeJZ+l72qIqVQ1Ut+1NVyJ0q1t5UVXamysmXKiZXGvHrRMCRKiE/MqzcaBTPUwzZiSpWPlS17EJVIQ+qWDtQVdl/Kmf3qTx6z0jBeUYCvjMSdJ2K2HMqF44zSuA3lVBlVay8pmrNmmOfqVi7TFXZYypnh6k8+stIH1LWbVObPhM9euEqY66jrRiiwjVOxuKcnaUqYC2GyFuMS3Op6ln+brYX48pfTMwGYxI5jHFtMSazx5hAJmOcXKby1xmBzxgio3GunKaq5zmi7DXGldmYmN3GJLIb49pvTGbDMYEdx4RoORWD51QEplMRuo4xth0ThO9UDYzHENWecWU9JrYrk83HuHYfk9l+TGD/MSEaUMUPOSG3uVUvUCMQ2YW+G+iruBU/W1B1DEAipIXrPcRAFkRBKoziU1gITSG1fB3tquvYtyydHIXuAscEc1q7C4imHBQbCDAbCLBxIHvywxj3U9+KbvoDxh2Q8NYfKO5Ao6P+EOIOzLoLbOwukGibP4wl71vTsLUr9Oe+VUcHCLrsdP97bHVyd2T8yTVDo/9i+AxRDI1TII2raJqYQ2oSxdU4B9cEjrAJMcyGKdaVX2Q0zQhCb4jibzxPQpVoJipO01FeCIzTURFPR+U8HZXL6aiimI4q8XRUnqajCmk6qkDTUTFPx8gvMppmhNNREU9H5WI6RomnY8Q0HX8dZ+KFb9VdAarxBxRCDxw6BLQGHJDFGpiFGdgYYSA1uI524zzxrToCQHUEgMIIgMMIgNYRALIRALMRABtHAKSOwFGdrePHhmymRvbTOFUnvhUH+hNOFSAx0J9oqoDGgf4UpgoYDfQnmCogcaA/wUCd2DgdbeJWHuamMaaNHNMmj4kPyUARo92I0W7CaH+e7E95nvhWPC4qSBwEFZ4OggqNB0EFyQPJotDhUWH1fAZQPBbaoXLc8tS27FjIUT2BQRQOj5zj4RFQe000YDtqcuTHRs782MjYcjcC37JIO4qRdo6RdmqRdsSRdsUj7cwi7cgibWgT4r7J+aHOO36eqFOOnyfpbONnkdWgiPzg04ufJ3xmsSO9LVBlKy7RBaWFNryLH+qCBAoBqSoa1CQHhhpQjEjV4aJGHDmSqchIpXqLKiQ/CVSFpFJBsipqk5rkMuUGuWKpBRUvqVzHJHNJRxmqmwQqdFJVzVOTXP7UgJyAVG0K1Ij9gWSyClLJNaK6aSUSewmpXy8k4TDU4GAhNXyHGh0upORGJEdjiiJ4FAlkV6Qm5/plgtfwyla8fLdH4srdTtgd3o+XnXabUztG3W2VC1knvmklDgzr0nH8Bc1BOo2S4H6N55dJurzzy0Rd2fklv6PqiIJw8B1VUzEc+Abni4gwMPkNThZEiKrWilPQW2KfA8Fha7/1+EvMK4ggCRRHVlU0YxuMaVQgslHA+JLCUSZZxDq2aEVctDrcpG+FkuegXcBjg9FecQ4MUfSdq7hXFSNeGcS6IoyyMY6vCSKyVWvFNOgtsc+B4AgaT7EbjtPKCeZT34q3HAqKd4MKEjcgCk/3HgqNtx0KolsKhdHdhMLCjYRC6nrp6K2Z+RnOOaIw3S5chO+Zhq13Ycuv0JxN0sWZs4m6LrOj9dzXd2nnviOqFgPTYIjmwjhNiHE1KybmqTGJ5sc4T5IJPFMmxOkyTHOG6w6FgWevse6QepG/e5rRu4xgWtNCxDxPcJVolivmqQ4vU8F8R06THkWa+Siq6Y8tcg5EnRIhipwNUeWUiGrMi6hRcqT3OlX0OE0Ovdepmlw09jdt8HcNDvmjX2+UYs6koFM6BY1zCl5EgYxCSvmEEmUTSiqXUM+ZhCrlEUqcRahxDqEWMwgVyh96hy3HiXOn/Q5bbnAh9zOV9J2kkDHq1S4h5WwBlXIFFM6U+qYApIkhyhHjlCDGVXaYmFPDJMoL45wUJnBGmBDTwTDlAr7sQ2HgLGi87EPqRf7uaUbvMoJpT+/GMM8TXiWa7Yp5quO5Oc44KzTxLNP8s6zSgNvkbOAWlBQsc26wzinCeswUVilhSH7bjCmnT5JVFlGji+Z+p03lXVOBDGOFEo3lnG/UgtKOVM4+e7of8s4ZZZwLlGsuqCxzNeeXa5RZLnBOucLZ5ErMI+eUQeFFHo4IZ03rRR6WL8T3TwV7JxjkRX7fJQk5F0yjLDDO819PN2H6DdHsG6fJN67m3sQ89SbRzBvniTeB592EOO2GadbxGgSFgee8cQ2C1Iv83dOM3mUE050uSjDPk10lmuuKearrU2Mw1YZoqo3TVBtXU21inmqTaKqN81SbwFNtQpxqwzTV+OAnhYGnuvHgJ6kX+bunGb3LCKY6PSfJPE91lWiqK6ap/m2c5fHJhN9whpHV2UVGT9a5EB6tc+zP1jmDR+gcwjN0Du0hOkd1BoH5czJlK14xKyg+0ViQuKtSeLquVmi8f1IQ3Q8pjG6CFBbufBQS7yr+BvM2Xk3codigy4Oy+4iI9KA6OahwmxBwHmsnxtqJsS5Ditn9PkDika/C062cQuODXgXJh8OLQk9/FRYfCS8oPtv1G1bHGP3XE3zEtGzFR0wLEo+YFp4eMS00PmJakHzEtCj0iGlh9IhpYeER09eeRj6MOrQ9eTPZ382HrfhsTkHi2ZzC07M5hcZncwqSz+YUhZ7NKaxOEaD42NGb0Z9hq2Y+ouDKLpzHrTze88Z4z+V4z/N4eSJBEeM9p2eR3sBEOvFl5M0EHzJ8M64Url3GpfkNrQ8jrVcxYfYNUUiMq7iYmINjEkXIuA6TyRwrEyhBjFOW4HVoRpQvjevQpJ4L1IiVzCET27HibDJ+OFYpr0zg5DIhZli+1G4Icg2vq1Mrzjp1XX2U6oPEkHqGKJzGVThNzOE0icJpXIfTZA6nCZR6xin1Kn8rEKWec5V6VT0XqBErmXomtmPFqWf8cKxS6pnAqWdCTD18tJ0yBFIPH22nVpx66tH2KqXn2E6kwKE98BybbiLCrJ9j02oj5I3n2LTMqaqfY5Pq26bAyXvoeQfZ5rwpHIy5TurY5GsxTwke1f+fmOdkj3JK+ShT4qcHQWSWYhGk50DkJ1JBNJ8C2TcYpruc/b30rfoNgOoZE6AwKcBhD0Br+AFZOIFZDIGNgQNS89eRv6D6FksYkDjVeEvFCjSearwVZQkKnWq8xQIEFE81dmh3jvfCt+K7GgXFdzUKEu9qFJ7e1Sg0vqtREL2rURi9q1FYeFejkPiuxg5dLRc08nru6m12n3jmW3WUgKqxIMJRAodRIoVTV8B18IBs8MBs8M4+9p8/duWc68TYMoxqmWdr2ZiapZyaZZ4aPp0FRUyanc4CyjNkp7OOVnErD2QVvdyFdXc7z1O+CaW4yfaxaXjFRnrFJnsFP5IKinCRjXCRTXKRbZjwPm7lJO1z5uG7iC8JURDSu4jMVYTUu4gsUazyu4gscGz4XUTG5LV4/H5KiFxXH7+zmP03Hb8z106cj99ZIE9Ox+/EwcUMUa0YJ582rhzBxGwLJpE3GGcbMIEN3ITo4obJKPy1z4UKHZl6xV2uBbZ34+TxzoXRm9iuOWX5ppHvG2fzN4FXgCqkZaAKyxwMXhCMH8oBsTSY1MiBxiJhcitFeLkw3kgFXjgqXwnUGLpeR6oqFpMqwYpiqOGocm0xse2cvMoY10uNyS1jTYuOCdpYtznbeoEa5aRWo3Cgj2tSFDiOUeX1Kaoy1rGJiHhswHGPagpvlFOQo0yhjiKvZOlywKkUeFU7cDlANxErnL4coNXGate4HKBlXvn05QCpou1HgYs+qrwiRlV6YmwinDE2YH+MarLBKKf1Msq0akaRDTOo7GgkxnU0vkjXquW0pkaVV1ZS1foam3zNS+RaG1vwihvVtO5GOa2+Qc5rcHzJrhXOtB5H9esZqNbm2OBgBrbW6djocJqmNTuqBxMxrd9BXTWFg2FrrOihjVrXQwNc3aNwcG3SK31s8rXVJ636UW2s/bHR4SUqHwdE+dAStW3VQN8UDlpDPko4n+ATPed4PAAoPsdznlZ+4Ol64jmu8YDomZ3zsJoDC0/qnOO67aja6BMj9EMo9XoyjrXx6o1zGvWhV29czONvvHrjnCPRevXGhRiTxqs3xik66ZWVkTdeWSFOwTr0ygqJKmxfeWWFdArgwVdWSOVQHnhlhTQKqnx7Q0WQwyvf3giUQtt+eyNIKqwH394IKoX0wNsbQeNwNt/eCAqFUrzakGPFYcyvNjiiADZebXCuQtd+tcElClrr1QYXOFz61QbHFCh+JYBCwSFqvhKQFArY4VcCkqzC99VXAlILCuZXXglIOof24CsBSaVAN56F13HlsItn4YFRqFvPwoOgwnvgWXjQKKTNZ+FB4TA2noUHTqFLj45zVDhc9hPbEC5nFC4XKFwuqHC5msPlGoXLBQ6XKxwuV2K4nFO4TKBwGedwjb8cDMGqhEJVMQWqYhWmquUgVYVCVDEHqHIOT+UxOJVSaEZMgRkpheViDMkL34qnKxcYCkDibO+CQgA0ntddhKEDo2sIFzBkIPEkbYf8Z5nLVpy5guJZlgtncSumQkFivgtPc11onOeC5O8FF4Vmv7B6fgooTu8O7ab1mW/FU5aCaggAiesWhadTmkLj9YeC6KJDYXSlobBxxoDUETiKp7MXk/SI9g7FQXd5cuxKDSI9X52cr3AhBnCexk5MVkdlumN2ccWzc3dB5aVvxVPygsR5eOHp5LvQeMZdkDzNLgqdWxdWcwxQvJR7MclPbe9YvhCxo5sws5ucjZtG6m1k6m1y6vFlBFBEUm5EUm5CUk5H14Ot2Ospuh4gMZApuR7QOJBpcD1g1N0puB6QWEPTCT5wN0XvAiQe85qSdwGND3RNhXeBQo9uTdG7AMUH46ajd536VrwZMEXvAiRuCkzJu4DGy//T4F3A6Fdrp+BdQOK1/Cl41zEQvAo9Ha1r/yNlU7QuQPZ2CaD8C21Tsi6k+HaJ4/gTbdNgXcD87RJjZl0+1GVIuGUukmWjIpayIpa5Iti6QBG1YtYFKBcGXaidknP5vO2c69TGb84FKCaec0w8p5Z4jvhmkyueks48JZ3VlDTSh3rqc933qb4vR8Mbf6npEh0Pmb2RBiy+iAMCvokD2F7FAeZv3AD0V24A1nduANkbac521vfct+KLfJfJ+oCnd/su0foA0cSBYoMBVvMSUO22o5ktsJdofYDizeLLZH3A07HBJVofIDoCuAzWByxcR79E63NUS+gpkFv8ZebL0fte+FY8n7hE70OUzycuyfuQgvcBjqcZl8H7gNFpxuVodDAEczpk6tXMS/I6xPRq5qVwO5T4rc1L9Dtk9Ibm5ST/GPYlWZ7P1yY22oiBbloD3eiBbsRA2fdQUgN150MYX0+9tOv0YAbpJkQS2NP0bYikCndLNyKSkHwu34pICjleuhnBAnhfeseMuXJB9Y4ZS+SHrXfMWGZnTO+YMSePrByM0hC5pXGyTOPKN03M5mkSOahxtlET2EtNiIZqmFzVbzKFUuV7T1wDYHOGyGmNk906F55rYjZel7L7mkYWbJx92AQ24yosxaCTLZsgLctU4VumsXmZ0HAw05ONmcKmbQI7d7qTyILw8CptRPPk5iYcjI/yddNa8Wk5vOnN+GSvN4UMn275VSdU9/yUxs7fvOunGgj/V/f9lJZWAXnnT4m0Fqh7f0KDFQEpLQooqXUB9bw0oEqrA0p6gcAWvEagRssESrRSgASLBVJaL1CiJQMltWqgnhcOVGntQImXD9R4BUEtLiKo0DoSbgYHxxC3iUWBgWkjpTUFJVpWgiRWFtTz4hLUvL6gTEsMSrzKoMYLDWhLHZK03KAmHRUbCFNFmX0VtYa1YpPkrijyAoQar0HqUQGhiZUI1I3+UFqPUPtaANWqhPKBALbWJmxyKIB5hUIxLlJDOU38V0LKlv+uj6F4/8mF3d8k3P+Vh93WNmz5dZ6yFa/zFJSu81TXwx4Zom4Zl32rKnSwom1Gfe4B99d47vTYMey0Ieq0cdnpqkKnK9pm1OcecKeN506HZ5Wg55FT96MoxxCawEAC3zZ43+gfjyuKeXCQ7jA0pDQwlOSwoAEMCuhW0l72iYeDUh5MfcwHRmKIhmFcjqGqMICKthn1uQfcb+O50/bYB/TaGXXbBdlvk6HjxraC9aIf3HcXcuftIQzovDPqvAuy8+HP048dDX+enlkv+sGdl3+eftTGByWg65VQxyuW3Ya/ej12EP7qdSR92jd3V/zV61Gpv0AHvTVE3TUu+4t/JHfsHv6RXEJ97gH3Wf2R3L30fqAL23PZ8uMEQ6qXRfCDm4o24avp7+G9T8cawGXf6O/hvRcHFKDQjdD34fABWPi1ivdjpH2rj1t5DDmOVwP1QOy2PgXtk/oBkasx+LAV93WVgw9CvMV7NXbce9DHmbyijo+0Hgt8zAiGYEj2pqoLgWhExg9/EY0Nj22okzxKdWwzSvbia0YwVEOyh1VdCERDNX74i2io+L4kdZKHqt6XrNJwWrdYzGiwBnG4DnU/TV9IyIN25WtfxwM3pVddToN3JQ9/f3I0WX+eXe0+cjrScsKd/2zNSZYbWvzC4fRscm07LVtX+79dC8hN/Dr493UdqG/ZCB3h0PZ03APu2BDtvfKH/OltRr1A1CPjqVu7ihuDtN85Xko9MfIQPrANW1/CVh+3YkdSfe8pXacfO8IXdk8ifsif32b0JaNeIOqm9KK9RD8+MPaVX08/ifghf36b0ZeMeoGor9JMRkm8JlI7rN4SORHaQ+Prtg3+pcH7FufhtM6qRj1fiBtHJK7BnCTlQX7RVtIvkvaa0igaJ1NV9WtzPAhQeBQgPejv2mr8ReO+gXkoqOWx0Gsh4zj4rZCTiB/y57cZfcmoF4j6q84HR4lfDxg7m94OOCH+IL5iK9gXwXrFqMvyNHDU+Bn9sc/pEf0T4g/iK7aCfRGsV4z6LM/+9tqHCV4kr6SLW/GooKB6LRxR/gHjwtORw57in5R1HH/XuCD69eLC6NeLd2xpRzllKx4yFSROigpPJxqFxpOiguRJUVHopKiweOhVUHw69MMkXIKuiA6dnkQh0Jv9XB37xjhsIONMIYE4APYwIPRpAjrGBkgNAKA6R478pF1cXmheWqjtYKRG4nANxzE7zgM3LY3elRQCk2IcDFMwjFNE8mXgm8Zl4JuDl4EjhDDpH4HQYgzZgZ+A0C1S+No/AKEbxFA2fv5BqxTWqN60wsQhJlUFuv5JzRPfijbDf0hzTz+N7rR33E/oToCifTpPlv0J3QkQ3wNyxR3UmV1VcmR3yvYo/0qGFmgsh34lQzfJI2z8SoZW9bhbv5KhZYpG41cy9uoirM6LsAYv8uq7kOvuIp8HLfJJz6Jx0rNon/TEKwL49fkHIbRAu2r/IMTYoP79l21GvUD09ervz+6l2wle6SxbsdoKEot64akKC42LekFyUS8KLeqF0ZXOwsKVztsJ/tndWxwxIOjdnt5N6k1l24pHXXdpsMDTIdbdJNwwNiT/RsTdJN4eNkZHWXcTvBlcye7g9dS23B7FPRR99+QuPuEVEQWh9XxXFHM4xNNdkevAqGe7osAhyk92BQzByreS71K1M8+xw9+7OyZEsdO/d8dijl36vTvmOnb59+5Y4Njx790RhtjhJRcKBMdOXXKpUvpNoWMpcBwP/KaQbiJiqn9TSKuN+DZ+U0jLKdbyN4WkiHFPS4gMZZqD5hIyNqj3zmAODFH0jau4m5gjbhLF2riOsskcXxM4sibEmOL9xtOI+hwIjmD75uJygnfWlmEd3m35H25ahl0t816WegfoXYRgV3gR90ls1ecP8p7bDrdMVzgVh46kK5xPRPu+8T3cr688NwKHrtg1ebkSKXRLPvsRKHXp4LMfS7xqRwi6glftnsRWff4g96D9FAcdi2MvSIHOkAJ9IqVvfhv3kOXc0XC9kBl0LlwvfELtevFZ7sqBx0bqWQf2IR9MG4Ie4PE1fZD3r46vRwktiRDsviLYfTauZcO4lm3j+jzB84PP+FlA6aygXjBr3WGMekuM9xjpq0x94eqi+3Bfv3T//29On5laP3gdP2S43jMUmt/wjTjGMWrqpm9sEa89Bi3ERYxhFcNiuHZIafVqsNRCZ0WL3dw+E7juUGnxF0tJqzettRq6o1rkya+SF8oQpN2zHrgVJ6yg2ktE1jmA4/X3Z0aug27p4+jG6qFs2aUsR3T9ygR76d2/bBm38kDUlfPCU1EXGk+yC5In2UWhk+zCYvYWFK+c75BdOfew/REarMO419FcVphFiGx+EDZieV9v5ZSN0Mr5Q70wudobHmyEC7KraHcjtNvtPjRDNFHGKe2cc+7RvfwayYqvc0tORXum2uNiiJLSuIymPSFF6Vn5UqDG+GW2mphT1iTKW+M6eU3mDDaB0tg45TI/O8HT8Eduus6B4/w2TknunDPdlUMT5LltRCU+nDRQJveZxDoQ5wKjYs9zeEQMUTIYp2JwzsXAf6niWcTXuSUXQ+VQDIaoGIzLWKc/HkE7WArUGL8sBvW3I1iiYmj97QiWuRjS345gTsWQ/nYETcMfuek6B46LwTgVg3MuBlcOTZDnuxFVDHAFizK5zyQWg7h8VZVwUQVLIgqcGFHl8iA1FUnUqVSCeN36VCqbfL/uqRK4hA7er1NtUjmlG1xaOBhBXWDNG1y6ARfbwRtculEqPH2DS6tchEFNpRjUP1ofW7emIRVnVLlESU2FSvrX0wDqMnJZunwpVFZf3+JUzK3roHs9Xi+qYUKUH0j0gATYuAcILzXSKfC4Vf525/iinyF/1oc43SIP6oWdQlUyTWT3JyjHM3NDlhzE8UJAlOrZ+3ha/iKLo7LP32EOJ+5oZSsWeEHVbACJQi88VXehsaQLohItjO4nFhbuJxYS6/MBrPeFkZ1/PfGteNPxITkV8HQz8gE9CRAZESj+i2vOquUAquNwRD9dtoWhnRpxa95mP942THgrnXeb7Xbb9NitMNZtdtNtttAtDm0/kN0VZL/vULbirY2C4nN1e5RvdBSe7nHsaXquruB416MguqNRGN3M6MdaeeJbMa96rBVAItV6qhWgMdX6UCvA/Cf8nI21AiTmWJ9qpQ/z0Od56PM89I156OU89Hoe+jwPvZiHvjEPpQie2pYVgaNYBM6xCJxaETjiInDFi8CZFYEjKwJDVN91QcSsMkSpZZzyy7hKMhNzpplE6Wacc84ETjwTYvYZphTkyywUCkgHQ5SRxiktnYvcNDEnqEs5S02jVDXO+WoCJ224dvM0IkrfxrUbEnMi52s3xHVKi2s3JFBy52s3kXOaw006yHSklOwoUb6jpFIe9Zz1qFLio8S5jxqnP2qxAlChIsjvgohYQbohpWpAiQoiSKImUM9lEdRcGShTcaDE9YEalwhoUCVIqVBQUrWCei4XVKliUNJFgy24blCj0kGJqke8BjQmxZ8TeI75T8gBIOGJ5T95xgHzedafNL9Aw1PIf+JsAorPG/8JPs4kdppdPOHcfeHhSUkDYQdnTENK/j3yerLZZRLHZTiOy3Eel2lpXK6kcZkUx2WYxmWcxoUvSXWaxvEFKY4xSnmcQU9jjWoab5DjmINE4w4ajP0///v/AGoZ428=";var xc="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";var wc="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";var Fc="eJyFnVtzG0eShf8KA0+7EfKseJXkN9nj0Vj0yNaNEHZiHkCySWEJsmmAIA1PzH/fRqMr8+TJU9CLQv2dYqMrK/NU9Q349+jH9va2uXsYfT86+8dqOb1u9o72Tw5P9o4PTk72R89Gf2vvHt5Nb5uuwafZbbP87od2frnhq/kc+V7h09vZfI1KB8fN7Prr5jOGRj8/TOezi9d31/Ou1fNue/m32R/N5W+zh4uvo+8fFqvm2ejHr9PF9OKhWXxsNn/50x8Pzd1lc/mhvZ3eDcf1ww/tH6Pv//nd/snLZ98d7L98tv/8+fNnrw6P//Vs9LlrvJjP7prf2uXsYdbejb7/rpNB+PR1dnFz1yyXo++PO37WLJZ9s9Hz5wd/6XbUfci79mF2senIj+39erHpw95/Xfz33v6rl8fPNv++6P99tfn31fP+38P+3xd7ry/b82bv43r50Nwu936+u2gX9+1i+tBc/mVv7/V8vvdhs7fl3odm2SweO7oN4my5N917WEwvm9vp4mavvdr7ZXbXPqzvm+/+3nR/9frN3vTu8n/axd6s++Pl6nw5u5xNF7Nm+ZfucH/qPuZydnf98eJr08e/P4qPD92fTBeXRe0a/ji9//swJCcvTp6NvpSto5P9Z6PXy4tNqBed+PLw2eivjW13QX7xbPTx4fLv467tUf/fs+6/+4evtgP2j+ZhMbvoIvrPf4/GX0bfH2wi+647kuX9tAvkf55t8eHh4RY3f1zMp7fGj4+Pt/z3VduF6nzuyvNhR3er2/PNSF3fZe2ync+nC+N9NvTCfbO42CR5UV6Wz5/edtKyi08+tP4Q+jHP2v100dzNm6uaFP/Mjm+63OxxeePKi3KA89XSqAXtoqvNaf6Ir+v7r81dbt51ZdZ6Tw5evBxiP58uv+aj+bNZtJm2d02GD0+i5cPXRSPaXrWrhaCzR9F2OftDwOaxEYPb6Jjeze5EXl208/Yu42VzO4uSjcB8YwSJNr+vpvOMrxdNV8qim7+vmmVvNkV5dVjG3o/9xcHBlr02dHLyYot+yK1+zOiv+Q9/crS/v0V/8z8sqfAmo797mDon69HPuWNv8x+e5oP4xfu9cYcN+kc++nd5X7/mo/8tt3qf9/UBvONkiz7m4/qU//BzRmfCOca52ZeMJvkj/zdn33k3n900D8E3rEjPOy0WKv8dmcrL/WIqF7PZxWxxsbrNw7ba+Paym3xEjfQGFw7GjSpH9dzQURnai9zqMrcSn3yVP/E67+trDtIs7+v/8h/e5D/0Gjbrv81/KFynza3uM/o9d9vNwcpqmY/+Ie9rlQ/iMWfcU24lrHSdj+tPP4hXR55fMREODp6XrFxU2lM2HjyHbHyYzS+rk/1l+yTiHKZnnwoe+qWaJ8d+Ka+rzdoQjdb7rCaPq3m7mAm+bCp7uVgtunn8Yp1TqS+b5axfuwr/365bdFldr2adcts+6KXDRu53/A2ZQl8S52ommFhBdWs5uR64nF5fqzlty3ExRiuOzdg1i8Zr//io6N0S/noxvQdTK3963p0/NKKXHt7z6XJHhHerlQWYDUDU3e67NfbsfjlbCqnr68PXdhUWi2neD8ntI7eYPop6mF6sHtTapffyq3nzR9YqlXU7vVio9c75olEffNk+TC9Cxbk060YSA2DKAuvQD7a57EKqFqmru+vpYnU7n67Ex7TX3TrzRuxuiv2AcbkNOevCa1/3HJpnLy6vuoVeWBn6EiVOsr4Cidw/4Vf4hEP/hNvO6VZz/Ajz5qkzc43LTdEvl7OszCvL85YOtOy9hbQvZd7VZ3dW3OU9jJst5tKQ+tQcM9Cn/5g3PjXJQfXdxdHz1VE6AltIX84eZ5cihJN4ZL5iFsXhh135o8+7/mhNVWiTdX/yRWUCXc279M8LpeI4h8GOnOrB/4ZGyEaC/sBPA9KH+ElD5xFwFhLPMqmjL45eFHG48CE+ilzH14UxD7yXOi7v1AF4edRyNJqqL/Vld+xcqra3aKwQzmyVniGhm8DJE335Gj/9qCyo5u2fzd21yNwPVFF2Gqc66cmxs0h2Ze7r2pAu4oHAUFNf/fwnR85O7T59bReiV7/Sp3sYKlXwMfKTF0P7y4oRfaYP8IjFyS1c4Viu+lXOQhxvTEGPYo2TrRYTvF3NH2b387U4LuqgJ3kcjpJI3XrrYTadX86uxCnWum4N7+LneMKKZPHa2JlmO2adunRRGei7mg3WMuZdpTZ/ph3h9bduxYAX4ewUaNHeNHd4ImTmuGiuZ8u49PUSpbWXT8e5LuxsZNVVdTgf8WDHnPLCrBhaS5Hxuqyk1P+SaR+9KmvX/lJXvBBmcf7pQaxQfqwa4FxOqvvDaD5UTKapzo414XVt+bAjKysB/rNWGvzZ5gq1EalNPbx4t3mk9sm5ju2zdy5LaMbcL+uCZv4gLvg8BJN2T3xqdzhiXuKU3d2uRE/iEXmo5DrTa4FC71ef4grnxTH6eJfAiy6RxaF9TCcxNjFX5t9Tlcd+ihEHzk8l7MaOMsX6QuNnOn80XqvxX+iwSxy6qH2dzmFqKEW+OTWhS902FsrlzZfjsslT7RsDSOsgCwLPz3beHs0UOzQMqxrVqZzrP8oFomWwPsWxayGdTaibHm1lyv+xchAryvwyEF2CzC6U0f614o2Lncvdd3F8/HAr4/Zhd17v/KzXlX2+rpp0PB2wEYj7cSMWE6cvRSrTfc0pbuQC2hZkYSXge9tZCnQIdsVm5yfN2+vNeN+14mJVWzfTVZZKBnW7qlTytTwSu8ICM7nHvJK+d2pXfv3lLi+a3fNrNf7TanM78l/PRqfN4u636WyxuYv8z9Hrze3q0bPvjo//9WzY2rpHQNvjjGgwdYRv4tbWVQLCjqHwa7d15FvlEABBcgRuQxXotv4DCs4TlCFkgW2vDgW0LRxE78PWp27rlW+VmCEKvXfh8yYWz23LBsBR6D1w6D3Q0ntA1HtQrPfAhroOrLcTJGfd1r53f7zZPDR1stl87pulU8jg6AHfd5sHtlt4TuDZdy+OCl6FQ1nlkK0qIVvJkK1yyFbVkK1EyFYiZKsUssfY06dNFtjWOnRwXboECA59oEMjLGFDVMfGqZidc0UX5Y1AVNvGZYEXFarcEJW6cVXvJuaiN4kq37guf5PZA0wgIzBOblD4+4zAFwyROThXDlFUsAlDlPjGVfabmEvAJKoD47oYTOaKMIHLwoRYGwWjpxSGxlIYuosxthgThM8UDcymIOU4RVvlQ2bvMb5rCIQLmVQZgoofmVwbguRMJugheBRRAqMqaJ2Dw5ZlPPvWYB/oW4bIt4yTbzln3yrKG4HIt4xL3yoq+JYh8i3jyrdMzL5lEvmWce1bJrNvmUC+ZZx8q/D3GYFvGSLfcq58q6jgW4aoaIyrojExF41JVDTGddGYzEVjAheNCbFoCkbfKgx9qzD0LWPsWyYI3yoa+FZByreKtsqHzL5lfNcQCN8yqTIEFd8yuTYEybdM0EPwKKIEvlXQOgeHfct49i2MDZpX5ORgUSQbI5G9LMhvapxcLYrS2kIT8LfIyeSiqJwutsh2F3XyvChq44tt2P2iShYYRfLBIL6vcHDEyMkWSVTeGJqAQUZOJRpFVaexRS7WqFPFRlGXbWzDtRtVLuCoxioOGrppENBSg4C+GgU216gKhw0NwGYDV14bGqwqXWPXjeI3h1T4b9R3DWnFiWObnUOaPDmqO4b0sRZhsOjA15XAsllHMTu2E/RrpOTWKJFXB4mdGsQ3mpJLoyQ9GhqAQyMlf0ZJuTPq2ZtRJWdGSfsytmBXRo08GSVyZJDeSwpujJS8OEjKiaEB+DBSKlmUVMGinssVVSpWlHSpYgsuVNS4TFGLRQoKui5g9FzA6LiI2W9RE24LMngtUOW0IK9kV9hlUfrGkAmHRbU+ZBV3xRY7hiw5K2rVIXvUkQRPBbqWAWQ/RSm76dB9tFJD5KPGyUSds4MW5Y1A5J3GpXEWFVzTEFmmceWXJmazNImc0ri2SZPZI00ggzRO7lj4+4zAFw2RKTpXjlhUsENDVFjGVVWZmEvKJKon47qYTOZKMoHLyIRYQwWj5xWGhlcYup0xtjoThM8VDUyuIOVwRVvlQ2ZvM75rCISrmVQZgoqfmVwbguRkJugheBRRAgMraJ2Dw9ZlPPtWOVg0LmfkXC6QdYHA3mXSG8XIvVyQ9mUy+JczMjAXlIO5mi3MNfIwF7SJuc4u5grZmAvkYya8FwyczBlZGQjKy0wGM3NGpeSCqiVXczG5RtXkgi4n17meXOGCciVWlHF0NYNoawbR1xyysbkinM1EsDZjyttMXIlDZ3dzYeeQCH9zrTYkFYdzvTokyeNcqQzJo4oY2JyxtQgUG50L2enKkaHTOSOnc4GcDgR2OpPeKEZO54J0OpPB6ZyR07mgnM7V7HSukdO5oJ3OdXY6V8jpXCCnM+G9YOB0zsjpQFBOZzI4nTMqKxdUWbmay8o1KisXdFm5zmXlCpeVK7GsjKPTGUSnM4hO55CdzhXhdCaC0xlTTmfiShw6O50LO4dEOJ1rtSGpOJ3r1SFJTudKZUgeVcTA6YxtnO6QAmVOlwTo9qAthi9bcTsphFyuYPI4w+xwg/AmE3K3gqW3DSI4WyHkawUrVyta9rSikKMVrP2sqOxmhZOXFUxONuD3iYCLFUIeZlg52CCCfxVCpVKwKpSi5TIpChVJwbpEisoFUjiXR+GxOAaKbjUg9KoBoVMVxD5VuHCpQQKPGohyqEFapUNldyp4R8iFMxVFh7ziSkWthDw5UuEy5I85MuBFA1mngPCKq+C83hpqA23IEPmQcTIi5+xERXkjEHmRcWlGRQU3MkR2ZFz5kYnZkEwiRzKuLclk9iQTyJSMkysV/j4j8CVDZEzOlTMVFazJEBWKcVUpJuZSMYlqxbguFpO5WkzgcjEh1kvB6FGFoUkVhi5ljG3KBOFTRQOjKkg5VdFW+ZDZq4zvGgLhViZVhqDiVybXhiA5lgl6CB5FlMC0Clrn4LBtGU++9UNHX2/WUs9ty5ZejorHAAoxBY7rM6clkoAsSsAsQMCG2AApBe/ocx8p2/L0MxQOF3hISKPlcAHRmINiHQFmHQE2dGRL/lrifmxbFndHFndHMe7OMe5OLe6OPO7OPO7OStydWNwNbUziyPozDluTuGWziyOcO4wO367XecEWDf6MwTJEETNOYTOuYmdiDqBJFEXjHEoTOJ4mxKAapsgWDuEtaJzRRCCKtvEc8iKluPfveMa4F8RxL5zjXriMexFF3IvEcS88xb0IKe5FoLgXzHEfOMZ9QOOMJgJx3AsXcR8kivvfhpC/8q2yT0Al0IBCjIHDJwMtkQVkQQVm8QQ2hBJIiaKjqc3l/VbpAaDSA0ChB8ChB0BLDwBZD4BZD4ANPQBSeuBo+52gXZ8OCol6k/vUlKUkIt2nRvYJXk4OOHe1EV1tRFfbuJWPua0cYCsPsM1H0tK8CIo4xras4QHl2FtJ7G/nyrdhjfI2r1He5jXK28oa5a1co7zNa5S3Yo3yVqxR3qY1ytu8Rnk71MT+sW3ZGsVR6QGguGxxjssWp7ZsceSLE2e+OHFWFidOSg8c0VbugVUAIt2DRvYgVADg3LFGdKwRHWvjVj7mtnKArTzANh8JVwAo4hitAgDlSNOksEGr0GCVO7KqdGQlO7LKHeHTGlBER1Yi2KuQRaej7XWGbQn0W7FseyRqtOepRnsaa7RHdNSgUPX2rIQfUCzV02D1p9nqT7PVn1as/lRa/am2+tNs9afC6k+F1Z8Gqz/NVn9asfpTafWn2epPq1Z/Kqz+NFv9abb605DVpzmrTytZfSqz+jRn9Wk1q09FVp+KrD6VWb054z7yrXjhrEfpslj4KpNQFyRQiZCqqoWa5MKhBlRDpOpyokZcWSRTkZFK9RZVSA8SKKNJpYJkVaQ+NclVwA1yxVILKhlSuUZI5pKOclsVdoZF1jw1+VbH2QlI1aZAjXb3na2CVHKNqIKBkEBeQqqyFWqSHYYakNmQqn2HGrEFkcxuRHI0piiCR5FAdkVqcq5fRsOF8wPbsmvmgOLlchPOwtY4bE3ilp3nOsKTV6Pxy4fLGsmUgoeTh1+GWBxbZywAgPAi8JaGt/YPIqL+197aj+pZRuOMJgJRYNTr7CRVQiTfbC9xwhe6KQYcMfVC9yDFbILgkUAhZFUFMrY5qwnjmjCpChRgUnOYY4NKsEUjDnmuWBlFDn+9YocGg59i+A1R4J2rkBf1LKNxRhOBKLTGc1CLVAlnkDmQRVznGHDwjKewvRttLzNsP7DfssnVkV24chQnWec4szq16dSRT4/OfD3grFy4cmJz4xaVwnwtEPXFOHXIuOqViblrJlH/jHMnTeCemhC7a5j6jDcIGFGf0w0C5qrP6gYBS9TnfIOABe4z3yBgzH0ODvC6KnD/o8pRiKqMRWwiIhIbcFyimqIT5RSjKFOkokjxKvc/XwtEMTJO0TGu4mJijohJFAvjHAUTuP8mxJ4bjn3+dejukW/FmxO/YicBxcc9nKdbGL9irwD5AxzOrC/Ahm4AsSc5DH2KW2XyQhTmLRc2U9axbY3D1pfQchI0m7EApUcEfkWjPSJEYU5Gy1wFXBktSxT6bLQs8CCw0TKm4cAVMSMamMqKmNSzHM9xRl/yH05yKx42tUgepPCmOAxg5DSKUaShjKIaz9giD2rUaWSjyMMbVR7jqMaBjhqNdvrCC8lp3Hd94YVqclYZlXGFf6nsZ1Jpz1lR/dKHQYeXXiExkFJaoERJgZJKCdRzQqBK6YASJwNqnAqoxURAhdKA3rMXlFKg/p59bnAmIz+W9Ivcw0S25WGvvHs+qOV1QRhxQzTcxmmsjauBNjGPskk0xMZ5fE3gwTUhjqxhGlZ8R5gRDWjlHWFSz3I8xxl9yX84ya14+NT7tIMUL7LhELJCI8kyDSjLaly5TR5ebkGjzDIPNus85qzHoWeVMoDkT3WF8iHJKi2o0Vl1xMZV5Ut1b5Pq33DmsJwTyF6hg9RxRknjAqWLCypRXM0p4holhwucFq5wQrgSU8E5JUF4wzYxGvjaG7Ysn4nojgX7Iv52ItrxoMq3UAetXN2B0TREg2mcxtK4GkoT80iaRANpnMfRBB5GE+IoGqZBxKt9jGgIK1f7SD3L8Rxn9CX/4SS34sFTFwAHCU/SjwjR2KWTdOZq7NRJOks0dvkknQUeOz5JZ0xjh28mMKKxq7yZQOpZjuc4oy/5Dye5FY+deop/K/02DNv2mfLfcMQAlcECFMYJeHpO/TccHUA2MMBsTIANwwGkjISj/gkt648/oeXIntByJB4s73l6sLyn8cHyHtHj4z2jx8d7Fh4f74k9N2QoPrW4IX5BqN+KF7t6ZHfOAeVLXD1PV7e2FG+MO47Xu3pEl7p6Rle5NqyNW/mY28oBtvIA23wk6a61K+IY/f60o3ixbYP4qcX3I3wvod+KGdUjkT49T+nT05g+PZLvJfQKJVbPKLF6FhLr/Sg9ffZhhM+r9FvxIZUeiSdTep4eR+lpfAalR/LBk16hp016Fh8x6VF8ruRDcNUP2VA/1Lz0wzBwvp/Pub+fK/39LPv7OfeXBw4U0d/P9NTpBxg4J735H5etje8f2tYkbsVH+D+Qqw+0XESD0TdEITGu4mJiDo5JFCHjOkwmc6xMoAQxTlmSL2o6onzZeVHT1M9535w+xnfFSiSSSZVYVVLK5FqsUnKZEDMsXLeNGTLOSTMRiLJOXaQdpHLnC1LPEIXTuAqniTmcJlE4jetwmszhNIFSzzilXuGQeoYo9Zyr1Cvq57xvTj3ju2IlUs+kSqwqqWdyLVYp9UyIqYdvRB3HDBnnpJkIRKmn3ogqUuVJTRY4tN98UpObiDDvelKT1UrIdz6pyTKn6q4nNUnFtNXP9lRUmcKhzefaZ6Z0juq3Y65SOzbYGfNamsdGu2OeUz7KlPjpoadjlaXjWvpOqgIXRPWhp22DbrjhxbR+y57tcRRfTOuReDGt5+nFtJ7GF9N6RC+m9YxeTOtZeDGtJ/HFtE9DNe+/tC1bkDuKC3LnuCB3agtyR7wgd8UX5M7sdRBHdlpnyE/p+q34TFWP7EsgHMWX3p3jybtTe9Xdkb/G7szj7qzE3Unpgf/hRTuHs/Qt2Z6qOoldanIv7VQVUcgu57KX4VQVGufON6Lzjej81/X91yYe0iwM3Syn2MxPwoy1YRdt7ntb6Sie8gK1MnJEeQmKF5izkpeArJoM2YmiF9giDOkiXgXqURlERGFKcGHZ3M5y5qzCMaxyrFaVWK1krFY5VvzsNigiViuRF6tUFE+hD/6dV/2WebGj9D1XZVpFF04PujEnP9YPurGYnTk96MacPTo/6MZCdOv0oBtx8O10GsBcObg6DWCJvLx2GsAyu3o6DWBO/l44mLwhym3jZPfGleebmC3RJDJA4+yCJnDKmxDz3jDNCIVTcTsOc0PBIhI8SxinqcK5sAYT6xFSM4dpleilOcSEWvR4Nil8lrOF5xXjPLkUoc275WnG+K4giQnHJHJS49pOTWZPNYEmIeM0ExXO01Hhi5xKPDEZp9nJuZqiiirmqSKt8mHyjGV8V9jF3GVSJeyVWczkWtjTfGaCLu6n3GuY3gzRHGdcTHTp6eYyoPrpZq3y1Lfj6WbdREyD+ulmraYpsfJ0s5ZpetRPN0sVp0p9wUKrctqsXrDQDXgK3XnBQjdK06m+YKFVnlqDihNsFLggo8qTbVTllBubiGklNuAJJKppGolyqtYoU81GkafloLKjkRin6Pgya+0D03QdVZ60SVX2GJt8K9JyGo8tdo5FntKjvHss0vQe1Fktb9NUH9U04Qe5rX1cmvyj+u1gq4VAbMDzUlQrs1NslOaoKPMCIaq8TAhqWiwEdVFL7bRwiCovH0iVi4jQRi0lQoNVrUNpWRHVbw+oWmLEBjsHtLbciI12D2heekR5l5k91SKGi5Eo8JIkqmlh8nlYjZw8t62yB0BlugAUYg8cPgFoiTIgixowCxWwIT5ASg04Ks59bMRKYUD4cssJIepwermFueq6ermFJQpCfrmFBQ4Hv9zCmAJTOEWnYA5ReofkRHEKln6HRIoqbNV3SKROAay8QyJVDqV8h0RqFNQgUmSDxuGl9zBOMqXQqvcwhKTCWnkPQ6gUUvkehtA4nOI9DKFQKEGiQILCYcQ3G04IUQDTmw3MVejUmw0sUdDymw0scLj4zQbGFKjCKUoFc4jECwQnWqGA1V4gqMgqfDteIKi0oGBWXyCo6BzaygsEFZUCTTLFm1QOe3js/oQZhTo/dp8EFV752H3SKKTisfukcBjTY/eJU+hMoKAZ53DZz19AuJxRuFygcLmgwuVqDpdrFC4XOFyucLhcieFyTuEygcLlv8NC4Rq+pR+CVQiFqmAKVMEqTEXLQSoKhahgDlDhHJ7CY3AKpdAMmAJTfvohhuVsCMn+9ob+GcYDmT3kDCxeHAIBLwkBtgtBwPzKDkA/ewVYnkgFZFd2nG1+DOHQema/gwAonm+54L9+0G/ZywWOxG8e9Dx9O1JP4y8d9Ej+yEGv0O8b9Cz+tEGP4q8abJBfv+q34ulej+ySpyNx2tfzdK7X03iC1yM6YesZnaX1LJya9SSefp+N/IoSkm3i7h+8Kqgf5ec2Vv41o8DKaXZg8UlqF8Kj1IDxq0aB+zPWzuBRaofwLLVBu8SzPRPdoM11ncMXtmXnnI7iY0vO8QTUqT2g5MgfOHLmTxkZa+OxtiKybS2KrY5iK6KVvhAVJBVI/0pUYP5ugzF/wN5rAi+XeFat4lauFHU1pOeyLFa5LPTFjl4RBcOXNXoWCmZcvHn7yP04eDMw82ZgcchAwCEDbEMGzMcFoCc4wOLNgGysnPU3IXwrvvgwTg4LPL34MEaHBSRffBgHhwXmOWYovj4zHhz25Ni2bLHgyBYKjuIiwTkuEJza4sCRLwyc+aLAWVkQOLHFgKFSC8dA8JWg8WCw/hdN7qXZKyLdy0b2Mngr4Nz5RnS+EZ03X9262XiE18vHo3SRfDzKV8bHgwW+sL2aAwKKb6Q5xzfSnNobaY4oL0Hxd9WclbwEZC+mGfJr1TaIaHw+2P6jOGM0PkDip3DGZHxA4w/gjIXxgUI/ezMOxgcs/NjNhmwu0J74Vlyj9ygttifFL/d90zIAmPklsOg8IKD1ADbvAeYWA9DzDWDxS0BmPM76p8yPbSs+mztJfgk8Pag7Qb8ExI8uu0I/pzFBvwQUfyxjMvjlS98qRw2oxB9Q6Ahw6AjQ0hFAdrjALPTAhsgDKT1wFNcOk+SXk8Ev9/f3bdPzzJktSJHFPHMBrQQorkehtVmMIzcSZ5B8BumG42SEq9HJKK1GJ6O8cJwMrgm7bUUE2lpvw8IRsFeVM57SQYKCc2iTOjAvLmNkn5ORWjdORrhunIzSunGS7BN4WjdORmndOBH2CQqtGyejvG6cjHjdOLH7GeAn6WZNEtgW9e2apAqDTDdskpCsMt+ySQqZZrppwwLYZ35BkbgyUvmCIklkqdUXFElmc80vKBInmy0cvNYQGa5xcl3jynpNzP5rEpmwcXZiE9iOTYiebJiM2W/GhQrle3SEseqNsVWZwI7tgjIyU7N3uyQM3ERyceNs5SYkPy8Km3rh4OyGyN6Ns8cXoRWfl9zehJ2RUr5vGpu/CZUZwPQ0DZjCc4EJPCGkW7oURzE1FGklEE0SxtVMYWKeLkyiOcO4njhM5tnDBJ5CTIjzCN1xLQarbrkqjSeU6k1X1UBMK+q2q9LS5CJvvCqRphh161VoMNEgpbkGJTXdoJ5nHFRp0kFJzzvYgqce1Gj2QYkmIJBgDkJK0xBKNBOhpCYj1PN8hCpNSSjxrIQaT0yoxbkJFZqewr34YBTiLn1W0IwQs8+ixrNV0JQNY4M8ZwVVTFuo08yFEk9eqKX5C0SewkCCWQwpTWQo8VwGWqs/Ps1oqH0rmmpeQ5mnNtQqsxs2SRMcijzHocbTnHosJIdbTHagrjSlKQ8lNeuhnic+VGnuQ0lPf9iCZ0DUeBJELcyDXcX2P7u8/a2Z4myIBkdDFB5lAg6fArQ8iQLI7vsDs5vbwOC37AeCPxW9Refd1vmoXNU+x+E/MrQZ2APfKgMKSHzD0jkNIND4DUvnYsBAoW9YOg8DBCx8zfn50Mntb90M5pp+K+Ioq0XaXiTtwtA/KLrdzeXF8COsjprwOQ0mwIDKiyuIOAEGTglQqBsuYsyLAYW8GFjIiy27gunGSfcx82a5nNlMfjXY64FttXHL0sCR+P2oKzJBoPGXoq6E5YFCvwl1hQYHKP760xXms/eV8mB7afmKUmCbAdd5D9elpplXnhjfquX3RmDL5hVHOFv0dFaGrj/GWUiwLcrZtOWcTVsa0maLYtpsWUybnt2UtYhvxft0N2HlASjfuruhdQbScJ/dcLyjdxOWE8DoC8tuyqx+bFsx6Dd5DneeBuMmzNiO5G933cT52Vn8Sc+bMBsbWsetfNQ5VW7yWzVDFCpv1WiVRnDXWzW6SR7XHW/V6BY02rW3arTMOZDfcJHx4szY9YaLbvKtEeHU2f2Gi27ECVV5w0WrlGb5vQct7AxMzsNiJdv1wx1a1oBwTiwo7BQEXLJsURtsqS3z8XYrG6QhaFXxzMihvfRSpNA2O6whaEUPvD5WFfgbYdTOoF350tzHjKAVBpaQtyqTWFo6bWfHKEet/MW8uSqPSm/3yUK0I1bjd6iyKuyImyQ74gbRbFgls2GZzIbl8GWZLMYnSnpVB2tHpHaE6Vsx2h2gHdHZFZpdcakH5dsRgf9/d3Jo6pByI//60YiHFbvSQsqKXS70ny3i2U/UytwptfB0qWjhD+5FHC9mRK18oNS6mXg+n9bU+LCraHE/vegv5Bwl6dE60AVpdLEZsJe2FZ+s6ZEtKQDZwQEM18AWZQ1jepN33eRd0xLFOeY5UFyMOI6vpi/issMZPTO0YZ7a/VYszB7F0LtATy1tkM/0/VaciXtkAQAU9+9CnP8XZTVkh97mALeVaLYymm0OW1rWuCIC2sYX9hdh1WLoPoTNT7SeG/s9tPcprlQvJq0h6r1xyjHnnMP6jqNhsW9O6Xy/kbkYDnW3MUk5zdPNRuY8PuJmYxSuc5w5/43LIkg3LYdKKBwS3RDVhHEqDOeqOkylEgl3OmNnuVgq9zlJrA8R1071JifJtVHiUsp3OCO/z8OQKqsIv+c/hxqz72XyVoYoaMYp351zjfGXPg01hl/6RC25xtKXPiUuBlB96VOSco2lL31izqOXv/SJhOscZ64x47LG0rdHDTVWONSMIaox41RjzlWNmUo1hl85RZ3lGtNfOcVifYi4xmpfOcVybZS4xtJXThG/z8OQaqwIv+c/xxqLX68CbaPAAYwqVwCpqfbkd7qUCsxXn9RfpWqsXH3Sqhr2+tUn3UBUaeXqk1RTLtSuPin5ujaCqYajqitZf11MqeegYpVGgWs7qlzhpMo6j2242vPVOBWoVPm7rsbJJt9KhOQFu6/GyUa7cyG5Q+VqnFLva8Oc/SLIv9d26N4xnNj1Fxm2l2qMlKATtq+0iji+HBA1fEEgKvaSQMT+OkDk/kpA5OW1gEjtG6oC/jQqr3MasRNnwuIV0CJuvk37KOx3nNpM0mdPdEwnKUDdAMFPCvVb8XpPj6JN9Ehc3+l5uq7T03g9p0d0HadndP2mZ+G6TU/i9ZpHmBS8T1Fvcp/ojsNjNnrnsk/ihsJj8HFHoqt8v+Cx2JJv5WPmFx+NywNs85Hktx5NEcfYxvfRHoN9GDJreNGjpzQcT6FrT7lrT5WuPcmuPeWuPVW79iS69pS79pS79pS7tk5dW4dMW+dMW+dMW1cybS0zba0zbZ0zbS0ybS0ybT3Ce+prHA5A4p76moYDaLynvhbDAQrdU1/jcACK99TXYjj4wscwJuHCR2zJo5MvfDAX4yQvfLCURyxf+CDOYycufEQBRjFdHmCuxlNdHmCJRrZ2eYBlHuN0eYA5jXa6FjAMuXh2cRh1fnYxteexl08uCklkQOW5RaXmPFCPLQqJs0E/tpg0yAn1MKGQVGZUHiUUKuXHjgcJRQvOEvUYoZAoV9RDhF26/Os//w8s8zdF";var Sc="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";var Dc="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";var kc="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";var Cc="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";var Pc="eJxtmNtu20YQhl+F4FULyMGeD7pz3AY1ChtG7NpFA18w1NomIlECSRcxgrx7SVk7+wOdG8H5OJydf2Z2d5gf9cV+t0v9VK/r+6vXsXlOlbHe28paq229qj/t++m62aXZ4J/m8PRb1z9/baZxefK63Z6eXN5dVMvTCh83u277xr/6kLrnl2XNq7TpXnczuZyabdee98/b2VzM/x4/dd/T5qab2pd6PQ2vaVVfvDRD005puE3Lu7eH1HbN9hTjx4/77/X6y5lcnUmjVzHIVVDicVX/1W/SsO36dLMfu6nb9/X6TAoBD+5euvZbn8axXtuZ36dhPJrVQqgPQoh5hev91LWLkIv94W1Ygq9+aX+tZAx2tfz64284/sblN/rqfLP/mqrbt3FKu7G67Nv9cNgPzZQ2H6rz7bb6vLgZq89pTMO/M/xfEqturJpqSM/d7GJIm2oamk3aNcO3av80O5xh3yyKmm1193ZIT02bqovTKjP+MAf++7zsZvZ3276kYyWWXB0z99S18/PbafPHQ71W4fjn/fxnFO+ZvkrT0LVzTr78qB/+nk38bHM9exgP8zr1z9U7jt6840YW5uSJKcZOCaBBnKgm5mU8MVNYyMwWFvO7Ukagkmgg6sDWQ5yFFqjzUrLEaQ3BEmiwNsMSaZS0vgWfOkPHWQowNeTUc0kumnxZvsgPxlGai6VTGUqAVCTQ6QkWnc77DKEiLktSUBJKqHIQZ86d8gCpHYoiEzMsb1ubYy8vW50DChB5ZhGqrijD0EqUIeiaEHIfCg5Kpuu0ApiToaGPSY0uaQsyr65L2oKi1yFt1PLaQ3lzfXTgXodGoJYzglndSLDMPg1sTPJpQJHJigw0QrGERqD9YhyTOgONQDUyuF1zaxuokc/BW2ztXCMrGZ9WMW1oQZHIXWNBkSCfRZEL5BMUiZw6CzVSFCfUSGZFNjIldoKDkonTKQiJIGzWmFd3BizJJ9SINoLDriOfUCOZS+zg+KGD1qGiLNMLxtJD1/ns00ON6EzyUCM6vbxhoBKaqbG3DFQCNiL1iHccBPV0DHhQH/JW8EW90dkyFKGywCJU0WkVSvSGeiSUODWFFD0HYdPQVoiRgfPMA+/nnRgiAyNYSjpWNQcNSMrtFCUH4ZIRpSCWocFCSuhCEY6hoUClc0WC52BJlCYYLQdhN+hygRRRlo5BKRRLS6oihSqh+ZzzRGG1Mo4Iz1LoP0qsxDGFzk0JE42ji0jCPejomJKCuwil4m5CiRMEUMVSzVLDUstSx1Juc0oVWMpqY295qVltmtWmWW2a1aZZbZrVplltmtWmWW2G1WZYbYbVZlhthtVmWG2G1WZYbYbVZlhtltVmWW2W1WZZbZbVZlltltVmWW2W1QYjQCh7E2aAQHeGhCFgPoNoy8KNb2wxBhmGKBxoUZXlLGsLI6AsftEDHV0wIURVbANLcTKlGGBIKPOAxCmhePCKUwFzAmpDFRQvjA9R06Hq8TONvshgKDCuRAZTXigUxjxNFfKRo3CLhnIJBMFRvMZpqpNBMlQJzGT5WFQMVQI/AikPMIhEU1aDjqJvQwmjSHB05cC9jbYwc5UtAHNLhDw41ha+lEqF4JaH3gmB61SYcqInxTDmQK8v08vjqv4zDf1N0w3Lf4A8/vwPpfK11w==";var Wv={Courier:gc,"Courier-Bold":pc,"Courier-Oblique":mc,"Courier-BoldOblique":vc,Helvetica:wc,"Helvetica-Bold":yc,"Helvetica-Oblique":xc,"Helvetica-BoldOblique":bc,"Times-Roman":kc,"Times-Bold":Fc,"Times-Italic":Dc,"Times-BoldItalic":Sc,Symbol:Cc,ZapfDingbats:Pc},tn;(function(t){t.Courier="Courier",t.CourierBold="Courier-Bold",t.CourierOblique="Courier-Oblique",t.CourierBoldOblique="Courier-BoldOblique",t.Helvetica="Helvetica",t.HelveticaBold="Helvetica-Bold",t.HelveticaOblique="Helvetica-Oblique",t.HelveticaBoldOblique="Helvetica-BoldOblique",t.TimesRoman="Times-Roman",t.TimesRomanBold="Times-Bold",t.TimesRomanItalic="Times-Italic",t.TimesRomanBoldItalic="Times-BoldItalic",t.Symbol="Symbol",t.ZapfDingbats="ZapfDingbats"})(tn||(tn={}));var Ac={},Tc=(function(){function t(){var r=this;this.getWidthOfGlyph=function(e){return r.CharWidths[e]},this.getXAxisKerningForPair=function(e,n){return(r.KernPairXAmounts[e]||{})[n]}}return t.load=function(r){var e=Ac[r];if(e)return e;var n=Yo(Wv[r]),i=Object.assign(new t,JSON.parse(n));return i.CharWidths=i.CharMetrics.reduce(function(o,a){return o[a.N]=a.WX,o},{}),i.KernPairXAmounts=i.KernPairs.reduce(function(o,a){var s=a[0],u=a[1],f=a[2];return o[s]||(o[s]={}),o[s][u]=f,o},{}),Ac[r]=i,i},t})();var Ec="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";var qv=Yo(Ec),Us=JSON.parse(qv),Ms=(function(){function t(r,e){var n=this;this.canEncodeUnicodeCodePoint=function(i){return i in n.unicodeMappings},this.encodeUnicodeCodePoint=function(i){var o=n.unicodeMappings[i];if(!o){var a=String.fromCharCode(i),s="0x"+dc(i.toString(16),4,"0"),u=n.name+' cannot encode "'+a+'" ('+s+")";throw new Error(u)}return{code:o[0],name:o[1]}},this.name=r,this.supportedCodePoints=Object.keys(e).map(Number).sort(function(i,o){return i-o}),this.unicodeMappings=e}return t})(),zi={Symbol:new Ms("Symbol",Us.symbol),ZapfDingbats:new Ms("ZapfDingbats",Us.zapfdingbats),WinAnsi:new Ms("WinAnsi",Us.win1252)};var Ni=function(t){return Object.keys(t).map(function(r){return t[r]})},Gv=Ni(tn),Ls=function(t){return Gv.includes(t)},ji=function(t,r){return t.x===r.x&&t.y===r.y&&t.width===r.width&&t.height===r.height};var ne=function(t){return"`"+t+"`"},Hv=function(t){return"'"+t+"'"},Oc=function(t){var r=typeof t;return r==="string"?Hv(t):r==="undefined"?ne(t):t},Kv=function(t,r,e){for(var n=new Array(e.length),i=0,o=e.length;i<o;i++){var a=e[i];n[i]=Oc(a)}var s=n.join(" or ");return ne(r)+" must be one of "+s+", but was actually "+Oc(t)},Ve=function(t,r,e){Array.isArray(e)||(e=Ni(e));for(var n=0,i=e.length;n<i;n++)if(t===e[n])return;throw new TypeError(Kv(t,r,e))},Fe=function(t,r,e){Array.isArray(e)||(e=Ni(e)),Ve(t,r,e.concat(void 0))},Rc=function(t,r,e){Array.isArray(e)||(e=Ni(e));for(var n=0,i=t.length;n<i;n++)Ve(t[n],r,e)},Xv=function(t){return t===null?"null":t===void 0?"undefined":typeof t=="string"?"string":isNaN(t)?"NaN":typeof t=="number"?"number":typeof t=="boolean"?"boolean":typeof t=="symbol"?"symbol":typeof t=="bigint"?"bigint":t.constructor&&t.constructor.name?t.constructor.name:t.name?t.name:t.constructor?String(t.constructor):String(t)},_v=function(t,r){return r==="null"?t===null:r==="undefined"?t===void 0:r==="string"?typeof t=="string":r==="number"?typeof t=="number"&&!isNaN(t):r==="boolean"?typeof t=="boolean":r==="symbol"?typeof t=="symbol":r==="bigint"?typeof t=="bigint":r===Date?t instanceof Date:r===Array?t instanceof Array:r===Uint8Array?t instanceof Uint8Array:r===ArrayBuffer?t instanceof ArrayBuffer:r===Function?t instanceof Function:t instanceof r[0]},Zv=function(t,r,e){for(var n=new Array(e.length),i=0,o=e.length;i<o;i++){var a=e[i];a==="null"&&(n[i]=ne("null")),a==="undefined"&&(n[i]=ne("undefined")),a==="string"?n[i]=ne("string"):a==="number"?n[i]=ne("number"):a==="boolean"?n[i]=ne("boolean"):a==="symbol"?n[i]=ne("symbol"):a==="bigint"?n[i]=ne("bigint"):a===Array?n[i]=ne("Array"):a===Uint8Array?n[i]=ne("Uint8Array"):a===ArrayBuffer?n[i]=ne("ArrayBuffer"):n[i]=ne(a[1])}var s=n.join(" or ");return ne(r)+" must be of type "+s+", but was actually of type "+ne(Xv(t))},I=function(t,r,e){for(var n=0,i=e.length;n<i;n++)if(_v(t,e[n]))return;throw new TypeError(Zv(t,r,e))},X=function(t,r,e){I(t,r,e.concat("undefined"))},Jo=function(t,r,e){for(var n=0,i=t.length;n<i;n++)I(t[n],r,e)},le=function(t,r,e,n){if(I(t,r,["number"]),I(e,"min",["number"]),I(n,"max",["number"]),n=Math.max(e,n),t<e||t>n)throw new Error(ne(r)+" must be at least "+e+" and at most "+n+", but was actually "+t)},Pe=function(t,r,e,n){I(t,r,["number","undefined"]),typeof t=="number"&&le(t,r,e,n)},Qo=function(t,r,e){if(I(t,r,["number"]),t%e!==0)throw new Error(ne(r)+" must be a multiple of "+e+", but was actually "+t)},Bc=function(t,r){if(!Number.isInteger(t))throw new Error(ne(r)+" must be an integer, but was actually "+t)},Cr=function(t,r){if(![1,0].includes(Math.sign(t)))throw new Error(ne(r)+" must be a positive number or 0, but was actually "+t)};var bt=new Uint16Array(256);for(Ui=0;Ui<256;Ui++)bt[Ui]=Ui;var Ui;bt[22]=mt("");bt[24]=mt("\u02D8");bt[25]=mt("\u02C7");bt[26]=mt("\u02C6");bt[27]=mt("\u02D9");bt[28]=mt("\u02DD");bt[29]=mt("\u02DB");bt[30]=mt("\u02DA");bt[31]=mt("\u02DC");bt[127]=mt("\uFFFD");bt[128]=mt("\u2022");bt[129]=mt("\u2020");bt[130]=mt("\u2021");bt[131]=mt("\u2026");bt[132]=mt("\u2014");bt[133]=mt("\u2013");bt[134]=mt("\u0192");bt[135]=mt("\u2044");bt[136]=mt("\u2039");bt[137]=mt("\u203A");bt[138]=mt("\u2212");bt[139]=mt("\u2030");bt[140]=mt("\u201E");bt[141]=mt("\u201C");bt[142]=mt("\u201D");bt[143]=mt("\u2018");bt[144]=mt("\u2019");bt[145]=mt("\u201A");bt[146]=mt("\u2122");bt[147]=mt("\uFB01");bt[148]=mt("\uFB02");bt[149]=mt("\u0141");bt[150]=mt("\u0152");bt[151]=mt("\u0160");bt[152]=mt("\u0178");bt[153]=mt("\u017D");bt[154]=mt("\u0131");bt[155]=mt("\u0142");bt[156]=mt("\u0153");bt[157]=mt("\u0161");bt[158]=mt("\u017E");bt[159]=mt("\uFFFD");bt[160]=mt("\u20AC");bt[173]=mt("\uFFFD");var $o=function(t){for(var r=new Array(t.length),e=0,n=t.length;e<n;e++)r[e]=bt[t[e]];return String.fromCodePoint.apply(String,r)};var Yv=(function(){function t(r){this.populate=r,this.value=void 0}return t.prototype.getValue=function(){return this.value},t.prototype.access=function(){return this.value||(this.value=this.populate()),this.value},t.prototype.invalidate=function(){this.value=void 0},t.populatedBy=function(r){return new t(r)},t})(),ce=Yv;var ue=(function(t){V(r,t);function r(e,n){var i=this,o="Method "+e+"."+n+"() not implemented";return i=t.call(this,o)||this,i}return r})(Error);var On=(function(t){V(r,t);function r(e){var n=this,i="Cannot construct "+e+" - it has a private constructor";return n=t.call(this,i)||this,n}return r})(Error);var en=(function(t){V(r,t);function r(e,n){var i=this,o=function(u){var f,l;return(f=u?.name)!==null&&f!==void 0?f:(l=u?.constructor)===null||l===void 0?void 0:l.name},a=Array.isArray(e)?e.map(o):[o(e)],s="Expected instance of "+a.join(" or ")+", "+("but got instance of "+(n&&o(n)));return i=t.call(this,s)||this,i}return r})(Error);var Ic=(function(t){V(r,t);function r(e){var n=this,i=e+" stream encoding not supported";return n=t.call(this,i)||this,n}return r})(Error);var Rn=(function(t){V(r,t);function r(e,n){var i=this,o="Cannot call "+e+"."+n+"() more than once";return i=t.call(this,o)||this,i}return r})(Error);var Dx=(function(t){V(r,t);function r(e){var n=this,i="Missing catalog (ref="+e+")";return n=t.call(this,i)||this,n}return r})(Error);var zc=(function(t){V(r,t);function r(){var e=this,n="Can't embed page with missing Contents";return e=t.call(this,n)||this,e}return r})(Error);var Nc=(function(t){V(r,t);function r(e){var n,i,o,a=this,s=(o=(i=(n=e?.contructor)===null||n===void 0?void 0:n.name)!==null&&i!==void 0?i:e?.name)!==null&&o!==void 0?o:e,u="Unrecognized stream type: "+s;return a=t.call(this,u)||this,a}return r})(Error);var jc=(function(t){V(r,t);function r(){var e=this,n="Found mismatched contexts while embedding pages. All pages in the array passed to `PDFDocument.embedPages()` must be from the same document.";return e=t.call(this,n)||this,e}return r})(Error);var Uc=(function(t){V(r,t);function r(e){var n=this,i="Attempted to convert PDFArray with "+e+" elements to rectangle, but must have exactly 4 elements.";return n=t.call(this,i)||this,n}return r})(Error);var ta=(function(t){V(r,t);function r(e){var n=this,i='Attempted to convert "'+e+'" to a date, but it does not match the PDF date string format.';return n=t.call(this,i)||this,n}return r})(Error);var Ws=(function(t){V(r,t);function r(e,n){var i=this,o="Invalid targetIndex specified: targetIndex="+e+" must be less than Count="+n;return i=t.call(this,o)||this,i}return r})(Error);var Vs=(function(t){V(r,t);function r(e,n){var i=this,o="Failed to "+n+" at targetIndex="+e+" due to corrupt page tree: It is likely that one or more 'Count' entries are invalid";return i=t.call(this,o)||this,i}return r})(Error);var Bn=(function(t){V(r,t);function r(e,n,i){var o=this,a="index should be at least "+n+" and at most "+i+", but was actually "+e;return o=t.call(this,a)||this,o}return r})(Error);var In=(function(t){V(r,t);function r(){var e=this,n="Attempted to set invalid field value";return e=t.call(this,n)||this,e}return r})(Error);var Mc=(function(t){V(r,t);function r(){var e=this,n="Attempted to select multiple values for single-select field";return e=t.call(this,n)||this,e}return r})(Error);var Lc=(function(t){V(r,t);function r(e){var n=this,i="No /DA (default appearance) entry found for field: "+e;return n=t.call(this,i)||this,n}return r})(Error);var Wc=(function(t){V(r,t);function r(e){var n=this,i="No Tf operator found for DA of field: "+e;return n=t.call(this,i)||this,n}return r})(Error);var qs=(function(t){V(r,t);function r(e,n){var i=this,o="Failed to parse number "+("(line:"+e.line+" col:"+e.column+" offset="+e.offset+'): "'+n+'"');return i=t.call(this,o)||this,i}return r})(Error);var Pr=(function(t){V(r,t);function r(e,n){var i=this,o="Failed to parse PDF document "+("(line:"+e.line+" col:"+e.column+" offset="+e.offset+"): "+n);return i=t.call(this,o)||this,i}return r})(Error);var Vc=(function(t){V(r,t);function r(e,n,i){var o=this,a="Expected next byte to be "+n+" but it was actually "+i;return o=t.call(this,e,a)||this,o}return r})(Pr);var qc=(function(t){V(r,t);function r(e,n){var i=this,o="Failed to parse PDF object starting with the following byte: "+n;return i=t.call(this,e,o)||this,i}return r})(Pr);var Gc=(function(t){V(r,t);function r(e){var n=this,i="Failed to parse invalid PDF object";return n=t.call(this,e,i)||this,n}return r})(Pr);var Hc=(function(t){V(r,t);function r(e){var n=this,i="Failed to parse PDF stream";return n=t.call(this,e,i)||this,n}return r})(Pr);var Kc=(function(t){V(r,t);function r(e){var n=this,i="Failed to parse PDF literal string due to unbalanced parenthesis";return n=t.call(this,e,i)||this,n}return r})(Pr);var Xc=(function(t){V(r,t);function r(e){var n=this,i="Parser stalled";return n=t.call(this,e,i)||this,n}return r})(Pr);var _c=(function(t){V(r,t);function r(e){var n=this,i="No PDF header found";return n=t.call(this,e,i)||this,n}return r})(Pr);var Zc=(function(t){V(r,t);function r(e,n){var i=this,o="Did not find expected keyword '"+Oo(n)+"'";return i=t.call(this,e,o)||this,i}return r})(Pr);var Gs;(function(t){t[t.Null=0]="Null",t[t.Backspace=8]="Backspace",t[t.Tab=9]="Tab",t[t.Newline=10]="Newline",t[t.FormFeed=12]="FormFeed",t[t.CarriageReturn=13]="CarriageReturn",t[t.Space=32]="Space",t[t.ExclamationPoint=33]="ExclamationPoint",t[t.Hash=35]="Hash",t[t.Percent=37]="Percent",t[t.LeftParen=40]="LeftParen",t[t.RightParen=41]="RightParen",t[t.Plus=43]="Plus",t[t.Minus=45]="Minus",t[t.Dash=45]="Dash",t[t.Period=46]="Period",t[t.ForwardSlash=47]="ForwardSlash",t[t.Zero=48]="Zero",t[t.One=49]="One",t[t.Two=50]="Two",t[t.Three=51]="Three",t[t.Four=52]="Four",t[t.Five=53]="Five",t[t.Six=54]="Six",t[t.Seven=55]="Seven",t[t.Eight=56]="Eight",t[t.Nine=57]="Nine",t[t.LessThan=60]="LessThan",t[t.GreaterThan=62]="GreaterThan",t[t.A=65]="A",t[t.D=68]="D",t[t.E=69]="E",t[t.F=70]="F",t[t.O=79]="O",t[t.P=80]="P",t[t.R=82]="R",t[t.LeftSquareBracket=91]="LeftSquareBracket",t[t.BackSlash=92]="BackSlash",t[t.RightSquareBracket=93]="RightSquareBracket",t[t.a=97]="a",t[t.b=98]="b",t[t.d=100]="d",t[t.e=101]="e",t[t.f=102]="f",t[t.i=105]="i",t[t.j=106]="j",t[t.l=108]="l",t[t.m=109]="m",t[t.n=110]="n",t[t.o=111]="o",t[t.r=114]="r",t[t.s=115]="s",t[t.t=116]="t",t[t.u=117]="u",t[t.x=120]="x",t[t.LeftCurly=123]="LeftCurly",t[t.RightCurly=125]="RightCurly",t[t.Tilde=126]="Tilde"})(Gs||(Gs={}));var S=Gs;var nh=gn(Ri());var Jv=(function(){function t(r,e){this.major=String(r),this.minor=String(e)}return t.prototype.toString=function(){var r=De(129);return"%PDF-"+this.major+"."+this.minor+`
%`+r+r+r+r},t.prototype.sizeInBytes=function(){return 12+this.major.length+this.minor.length},t.prototype.copyBytesInto=function(r,e){var n=e;return r[e++]=S.Percent,r[e++]=S.P,r[e++]=S.D,r[e++]=S.F,r[e++]=S.Dash,e+=Lt(this.major,r,e),r[e++]=S.Period,e+=Lt(this.minor,r,e),r[e++]=S.Newline,r[e++]=S.Percent,r[e++]=129,r[e++]=129,r[e++]=129,r[e++]=129,e-n},t.forVersion=function(r,e){return new t(r,e)},t})(),hr=Jv;var Qv=(function(){function t(){}return t.prototype.clone=function(r){throw new ue(this.constructor.name,"clone")},t.prototype.toString=function(){throw new ue(this.constructor.name,"toString")},t.prototype.sizeInBytes=function(){throw new ue(this.constructor.name,"sizeInBytes")},t.prototype.copyBytesInto=function(r,e){throw new ue(this.constructor.name,"copyBytesInto")},t})(),Mt=Qv;var $v=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.numberValue=e,n.stringValue=Du(e),n}return r.prototype.asNumber=function(){return this.numberValue},r.prototype.value=function(){return this.numberValue},r.prototype.clone=function(){return r.of(this.numberValue)},r.prototype.toString=function(){return this.stringValue},r.prototype.sizeInBytes=function(){return this.stringValue.length},r.prototype.copyBytesInto=function(e,n){return n+=Lt(this.stringValue,e,n),this.stringValue.length},r.of=function(e){return new r(e)},r})(Mt),nt=$v;var tm=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.array=[],n.context=e,n}return r.prototype.size=function(){return this.array.length},r.prototype.push=function(e){this.array.push(e)},r.prototype.insert=function(e,n){this.array.splice(e,0,n)},r.prototype.indexOf=function(e){var n=this.array.indexOf(e);return n===-1?void 0:n},r.prototype.remove=function(e){this.array.splice(e,1)},r.prototype.set=function(e,n){this.array[e]=n},r.prototype.get=function(e){return this.array[e]},r.prototype.lookupMaybe=function(e){for(var n,i=[],o=1;o<arguments.length;o++)i[o-1]=arguments[o];return(n=this.context).lookupMaybe.apply(n,Dt([this.get(e)],i))},r.prototype.lookup=function(e){for(var n,i=[],o=1;o<arguments.length;o++)i[o-1]=arguments[o];return(n=this.context).lookup.apply(n,Dt([this.get(e)],i))},r.prototype.asRectangle=function(){if(this.size()!==4)throw new Uc(this.size());var e=this.lookup(0,nt).asNumber(),n=this.lookup(1,nt).asNumber(),i=this.lookup(2,nt).asNumber(),o=this.lookup(3,nt).asNumber(),a=e,s=n,u=i-e,f=o-n;return{x:a,y:s,width:u,height:f}},r.prototype.asArray=function(){return this.array.slice()},r.prototype.clone=function(e){for(var n=r.withContext(e||this.context),i=0,o=this.size();i<o;i++)n.push(this.array[i]);return n},r.prototype.toString=function(){for(var e="[ ",n=0,i=this.size();n<i;n++)e+=this.get(n).toString(),e+=" ";return e+="]",e},r.prototype.sizeInBytes=function(){for(var e=3,n=0,i=this.size();n<i;n++)e+=this.get(n).sizeInBytes()+1;return e},r.prototype.copyBytesInto=function(e,n){var i=n;e[n++]=S.LeftSquareBracket,e[n++]=S.Space;for(var o=0,a=this.size();o<a;o++)n+=this.get(o).copyBytesInto(e,n),e[n++]=S.Space;return e[n++]=S.RightSquareBracket,n-i},r.prototype.scalePDFNumbers=function(e,n){for(var i=0,o=this.size();i<o;i++){var a=this.lookup(i);if(a instanceof nt){var s=i%2===0?e:n;this.set(i,nt.of(a.asNumber()*s))}}},r.withContext=function(e){return new r(e)},r})(Mt),dt=tm;var Hs={},em=(function(t){V(r,t);function r(e,n){var i=this;if(e!==Hs)throw new On("PDFBool");return i=t.call(this)||this,i.value=n,i}return r.prototype.asBoolean=function(){return this.value},r.prototype.clone=function(){return this},r.prototype.toString=function(){return String(this.value)},r.prototype.sizeInBytes=function(){return this.value?4:5},r.prototype.copyBytesInto=function(e,n){return this.value?(e[n++]=S.t,e[n++]=S.r,e[n++]=S.u,e[n++]=S.e,4):(e[n++]=S.f,e[n++]=S.a,e[n++]=S.l,e[n++]=S.s,e[n++]=S.e,5)},r.True=new r(Hs,!0),r.False=new r(Hs,!1),r})(Mt),dr=em;var Se=new Uint8Array(256);Se[S.LeftParen]=1;Se[S.RightParen]=1;Se[S.LessThan]=1;Se[S.GreaterThan]=1;Se[S.LeftSquareBracket]=1;Se[S.RightSquareBracket]=1;Se[S.LeftCurly]=1;Se[S.RightCurly]=1;Se[S.ForwardSlash]=1;Se[S.Percent]=1;var Be=new Uint8Array(256);Be[S.Null]=1;Be[S.Tab]=1;Be[S.Newline]=1;Be[S.FormFeed]=1;Be[S.CarriageReturn]=1;Be[S.Space]=1;var ea=new Uint8Array(256);for(zn=0,Yc=256;zn<Yc;zn++)ea[zn]=Be[zn]||Se[zn]?1:0;var zn,Yc;ea[S.Hash]=1;var rm=function(t){return t.replace(/#([\dABCDEF]{2})/g,function(r,e){return ou(e)})},nm=function(t){return t>=S.ExclamationPoint&&t<=S.Tilde&&!ea[t]},Jc={},Qc=new Map,im=(function(t){V(r,t);function r(e,n){var i=this;if(e!==Jc)throw new On("PDFName");i=t.call(this)||this;for(var o="/",a=0,s=n.length;a<s;a++){var u=n[a],f=mt(u);o+=nm(f)?u:"#"+yr(f)}return i.encodedName=o,i}return r.prototype.asBytes=function(){for(var e=[],n="",i=!1,o=function(c){c!==void 0&&e.push(c),i=!1},a=1,s=this.encodedName.length;a<s;a++){var u=this.encodedName[a],f=mt(u),l=this.encodedName[a+1];i?f>=S.Zero&&f<=S.Nine||f>=S.a&&f<=S.f||f>=S.A&&f<=S.F?(n+=u,(n.length===2||!(l>="0"&&l<="9"||l>="a"&&l<="f"||l>="A"&&l<="F"))&&(o(parseInt(n,16)),n="")):o(f):f===S.Hash?i=!0:o(f)}return new Uint8Array(e)},r.prototype.decodeText=function(){var e=this.asBytes();return String.fromCharCode.apply(String,Array.from(e))},r.prototype.asString=function(){return this.encodedName},r.prototype.value=function(){return this.encodedName},r.prototype.clone=function(){return this},r.prototype.toString=function(){return this.encodedName},r.prototype.sizeInBytes=function(){return this.encodedName.length},r.prototype.copyBytesInto=function(e,n){return n+=Lt(this.encodedName,e,n),this.encodedName.length},r.of=function(e){var n=rm(e),i=Qc.get(n);return i||(i=new r(Jc,n),Qc.set(n,i)),i},r.Length=r.of("Length"),r.FlateDecode=r.of("FlateDecode"),r.Resources=r.of("Resources"),r.Font=r.of("Font"),r.XObject=r.of("XObject"),r.ExtGState=r.of("ExtGState"),r.Contents=r.of("Contents"),r.Type=r.of("Type"),r.Parent=r.of("Parent"),r.MediaBox=r.of("MediaBox"),r.Page=r.of("Page"),r.Annots=r.of("Annots"),r.TrimBox=r.of("TrimBox"),r.ArtBox=r.of("ArtBox"),r.BleedBox=r.of("BleedBox"),r.CropBox=r.of("CropBox"),r.Rotate=r.of("Rotate"),r.Title=r.of("Title"),r.Author=r.of("Author"),r.Subject=r.of("Subject"),r.Creator=r.of("Creator"),r.Keywords=r.of("Keywords"),r.Producer=r.of("Producer"),r.CreationDate=r.of("CreationDate"),r.ModDate=r.of("ModDate"),r})(Mt),w=im;var om=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.asNull=function(){return null},r.prototype.clone=function(){return this},r.prototype.toString=function(){return"null"},r.prototype.sizeInBytes=function(){return 4},r.prototype.copyBytesInto=function(e,n){return e[n++]=S.n,e[n++]=S.u,e[n++]=S.l,e[n++]=S.l,4},r})(Mt),ae=new om;var am=(function(t){V(r,t);function r(e,n){var i=t.call(this)||this;return i.dict=e,i.context=n,i}return r.prototype.keys=function(){return Array.from(this.dict.keys())},r.prototype.values=function(){return Array.from(this.dict.values())},r.prototype.entries=function(){return Array.from(this.dict.entries())},r.prototype.set=function(e,n){this.dict.set(e,n)},r.prototype.get=function(e,n){n===void 0&&(n=!1);var i=this.dict.get(e);if(!(i===ae&&!n))return i},r.prototype.has=function(e){var n=this.dict.get(e);return n!==void 0&&n!==ae},r.prototype.lookupMaybe=function(e){for(var n,i=[],o=1;o<arguments.length;o++)i[o-1]=arguments[o];var a=i.includes(ae),s=(n=this.context).lookupMaybe.apply(n,Dt([this.get(e,a)],i));if(!(s===ae&&!a))return s},r.prototype.lookup=function(e){for(var n,i=[],o=1;o<arguments.length;o++)i[o-1]=arguments[o];var a=i.includes(ae),s=(n=this.context).lookup.apply(n,Dt([this.get(e,a)],i));if(!(s===ae&&!a))return s},r.prototype.delete=function(e){return this.dict.delete(e)},r.prototype.asMap=function(){return new Map(this.dict)},r.prototype.uniqueKey=function(e){e===void 0&&(e="");for(var n=this.keys(),i=w.of(this.context.addRandomSuffix(e,10));n.includes(i);)i=w.of(this.context.addRandomSuffix(e,10));return i},r.prototype.clone=function(e){for(var n=r.withContext(e||this.context),i=this.entries(),o=0,a=i.length;o<a;o++){var s=i[o],u=s[0],f=s[1];n.set(u,f)}return n},r.prototype.toString=function(){for(var e=`<<
`,n=this.entries(),i=0,o=n.length;i<o;i++){var a=n[i],s=a[0],u=a[1];e+=s.toString()+" "+u.toString()+`
`}return e+=">>",e},r.prototype.sizeInBytes=function(){for(var e=5,n=this.entries(),i=0,o=n.length;i<o;i++){var a=n[i],s=a[0],u=a[1];e+=s.sizeInBytes()+u.sizeInBytes()+2}return e},r.prototype.copyBytesInto=function(e,n){var i=n;e[n++]=S.LessThan,e[n++]=S.LessThan,e[n++]=S.Newline;for(var o=this.entries(),a=0,s=o.length;a<s;a++){var u=o[a],f=u[0],l=u[1];n+=f.copyBytesInto(e,n),e[n++]=S.Space,n+=l.copyBytesInto(e,n),e[n++]=S.Newline}return e[n++]=S.GreaterThan,e[n++]=S.GreaterThan,n-i},r.withContext=function(e){return new r(new Map,e)},r.fromMapWithContext=function(e,n){return new r(e,n)},r})(Mt),ot=am;var sm=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.dict=e,n}return r.prototype.clone=function(e){throw new ue(this.constructor.name,"clone")},r.prototype.getContentsString=function(){throw new ue(this.constructor.name,"getContentsString")},r.prototype.getContents=function(){throw new ue(this.constructor.name,"getContents")},r.prototype.getContentsSize=function(){throw new ue(this.constructor.name,"getContentsSize")},r.prototype.updateDict=function(){var e=this.getContentsSize();this.dict.set(w.Length,nt.of(e))},r.prototype.sizeInBytes=function(){return this.updateDict(),this.dict.sizeInBytes()+this.getContentsSize()+18},r.prototype.toString=function(){this.updateDict();var e=this.dict.toString();return e+=`
stream
`,e+=this.getContentsString(),e+=`
endstream`,e},r.prototype.copyBytesInto=function(e,n){this.updateDict();var i=n;n+=this.dict.copyBytesInto(e,n),e[n++]=S.Newline,e[n++]=S.s,e[n++]=S.t,e[n++]=S.r,e[n++]=S.e,e[n++]=S.a,e[n++]=S.m,e[n++]=S.Newline;for(var o=this.getContents(),a=0,s=o.length;a<s;a++)e[n++]=o[a];return e[n++]=S.Newline,e[n++]=S.e,e[n++]=S.n,e[n++]=S.d,e[n++]=S.s,e[n++]=S.t,e[n++]=S.r,e[n++]=S.e,e[n++]=S.a,e[n++]=S.m,n-i},r})(Mt),qt=sm;var fm=(function(t){V(r,t);function r(e,n){var i=t.call(this,e)||this;return i.contents=n,i}return r.prototype.asUint8Array=function(){return this.contents.slice()},r.prototype.clone=function(e){return r.of(this.dict.clone(e),this.contents.slice())},r.prototype.getContentsString=function(){return Oo(this.contents)},r.prototype.getContents=function(){return this.contents},r.prototype.getContentsSize=function(){return this.contents.length},r.of=function(e,n){return new r(e,n)},r})(qt),$e=fm;var $c={},th=new Map,um=(function(t){V(r,t);function r(e,n,i){var o=this;if(e!==$c)throw new On("PDFRef");return o=t.call(this)||this,o.objectNumber=n,o.generationNumber=i,o.tag=n+" "+i+" R",o}return r.prototype.clone=function(){return this},r.prototype.toString=function(){return this.tag},r.prototype.sizeInBytes=function(){return this.tag.length},r.prototype.copyBytesInto=function(e,n){return n+=Lt(this.tag,e,n),this.tag.length},r.of=function(e,n){n===void 0&&(n=0);var i=e+" "+n+" R",o=th.get(i);return o||(o=new r($c,e,n),th.set(i,o)),o},r})(Mt),vt=um;var lm=(function(){function t(r,e){this.name=r,this.args=e||[]}return t.prototype.clone=function(r){for(var e=new Array(this.args.length),n=0,i=e.length;n<i;n++){var o=this.args[n];e[n]=o instanceof Mt?o.clone(r):o}return t.of(this.name,e)},t.prototype.toString=function(){for(var r="",e=0,n=this.args.length;e<n;e++)r+=String(this.args[e])+" ";return r+=this.name,r},t.prototype.sizeInBytes=function(){for(var r=0,e=0,n=this.args.length;e<n;e++){var i=this.args[e];r+=(i instanceof Mt?i.sizeInBytes():i.length)+1}return r+=this.name.length,r},t.prototype.copyBytesInto=function(r,e){for(var n=e,i=0,o=this.args.length;i<o;i++){var a=this.args[i];a instanceof Mt?e+=a.copyBytesInto(r,e):e+=Lt(a,r,e),r[e++]=S.Space}return e+=Lt(this.name,r,e),e-n},t.of=function(r,e){return new t(r,e)},t})(),Ct=lm;var Ks;(function(t){t.NonStrokingColor="sc",t.NonStrokingColorN="scn",t.NonStrokingColorRgb="rg",t.NonStrokingColorGray="g",t.NonStrokingColorCmyk="k",t.NonStrokingColorspace="cs",t.StrokingColor="SC",t.StrokingColorN="SCN",t.StrokingColorRgb="RG",t.StrokingColorGray="G",t.StrokingColorCmyk="K",t.StrokingColorspace="CS",t.BeginMarkedContentSequence="BDC",t.BeginMarkedContent="BMC",t.EndMarkedContent="EMC",t.MarkedContentPointWithProps="DP",t.MarkedContentPoint="MP",t.DrawObject="Do",t.ConcatTransformationMatrix="cm",t.PopGraphicsState="Q",t.PushGraphicsState="q",t.SetFlatness="i",t.SetGraphicsStateParams="gs",t.SetLineCapStyle="J",t.SetLineDashPattern="d",t.SetLineJoinStyle="j",t.SetLineMiterLimit="M",t.SetLineWidth="w",t.SetTextMatrix="Tm",t.SetRenderingIntent="ri",t.AppendRectangle="re",t.BeginInlineImage="BI",t.BeginInlineImageData="ID",t.EndInlineImage="EI",t.ClipEvenOdd="W*",t.ClipNonZero="W",t.CloseAndStroke="s",t.CloseFillEvenOddAndStroke="b*",t.CloseFillNonZeroAndStroke="b",t.ClosePath="h",t.AppendBezierCurve="c",t.CurveToReplicateFinalPoint="y",t.CurveToReplicateInitialPoint="v",t.EndPath="n",t.FillEvenOddAndStroke="B*",t.FillEvenOdd="f*",t.FillNonZeroAndStroke="B",t.FillNonZero="f",t.LegacyFillNonZero="F",t.LineTo="l",t.MoveTo="m",t.ShadingFill="sh",t.StrokePath="S",t.BeginText="BT",t.EndText="ET",t.MoveText="Td",t.MoveTextSetLeading="TD",t.NextLine="T*",t.SetCharacterSpacing="Tc",t.SetFontAndSize="Tf",t.SetTextHorizontalScaling="Tz",t.SetTextLineHeight="TL",t.SetTextRenderingMode="Tr",t.SetTextRise="Ts",t.SetWordSpacing="Tw",t.ShowText="Tj",t.ShowTextAdjusted="TJ",t.ShowTextLine="'",t.ShowTextLineAndSpace='"',t.Type3D0="d0",t.Type3D1="d1",t.BeginCompatibilitySection="BX",t.EndCompatibilitySection="EX"})(Ks||(Ks={}));var Pt=Ks;var eh=gn(Ri());var cm=(function(t){V(r,t);function r(e,n){var i=t.call(this,e)||this;return i.computeContents=function(){var o=i.getUnencodedContents();return i.encode?eh.default.deflate(o):o},i.encode=n,n&&e.set(w.of("Filter"),w.of("FlateDecode")),i.contentsCache=ce.populatedBy(i.computeContents),i}return r.prototype.getContents=function(){return this.contentsCache.access()},r.prototype.getContentsSize=function(){return this.contentsCache.access().length},r.prototype.getUnencodedContents=function(){throw new ue(this.constructor.name,"getUnencodedContents")},r})(qt),rn=cm;var hm=(function(t){V(r,t);function r(e,n,i){i===void 0&&(i=!0);var o=t.call(this,e,i)||this;return o.operators=n,o}return r.prototype.push=function(){for(var e,n=[],i=0;i<arguments.length;i++)n[i]=arguments[i];(e=this.operators).push.apply(e,n)},r.prototype.clone=function(e){for(var n=new Array(this.operators.length),i=0,o=this.operators.length;i<o;i++)n[i]=this.operators[i].clone(e);var a=this,s=a.dict,u=a.encode;return r.of(s.clone(e),n,u)},r.prototype.getContentsString=function(){for(var e="",n=0,i=this.operators.length;n<i;n++)e+=this.operators[n]+`
`;return e},r.prototype.getUnencodedContents=function(){for(var e=new Uint8Array(this.getUnencodedContentsSize()),n=0,i=0,o=this.operators.length;i<o;i++)n+=this.operators[i].copyBytesInto(e,n),e[n++]=S.Newline;return e},r.prototype.getUnencodedContentsSize=function(){for(var e=0,n=0,i=this.operators.length;n<i;n++)e+=this.operators[n].sizeInBytes()+1;return e},r.of=function(e,n,i){return i===void 0&&(i=!0),new r(e,n,i)},r})(rn),pr=hm;var rh=(function(){function t(r){this.seed=r}return t.prototype.nextInt=function(){var r=Math.sin(this.seed++)*1e4;return r-Math.floor(r)},t.withSeed=function(r){return new t(r)},t})();var dm=function(t,r){var e=t[0],n=r[0];return e.objectNumber-n.objectNumber},pm=(function(){function t(){this.largestObjectNumber=0,this.header=hr.forVersion(1,7),this.trailerInfo={},this.indirectObjects=new Map,this.rng=rh.withSeed(1)}return t.prototype.assign=function(r,e){this.indirectObjects.set(r,e),r.objectNumber>this.largestObjectNumber&&(this.largestObjectNumber=r.objectNumber)},t.prototype.nextRef=function(){return this.largestObjectNumber+=1,vt.of(this.largestObjectNumber)},t.prototype.register=function(r){var e=this.nextRef();return this.assign(e,r),e},t.prototype.delete=function(r){return this.indirectObjects.delete(r)},t.prototype.lookupMaybe=function(r){for(var e=[],n=1;n<arguments.length;n++)e[n-1]=arguments[n];var i=e.includes(ae),o=r instanceof vt?this.indirectObjects.get(r):r;if(!(!o||o===ae&&!i)){for(var a=0,s=e.length;a<s;a++){var u=e[a];if(u===ae){if(o===ae)return o}else if(o instanceof u)return o}throw new en(e,o)}},t.prototype.lookup=function(r){for(var e=[],n=1;n<arguments.length;n++)e[n-1]=arguments[n];var i=r instanceof vt?this.indirectObjects.get(r):r;if(e.length===0)return i;for(var o=0,a=e.length;o<a;o++){var s=e[o];if(s===ae){if(i===ae)return i}else if(i instanceof s)return i}throw new en(e,i)},t.prototype.getObjectRef=function(r){for(var e=Array.from(this.indirectObjects.entries()),n=0,i=e.length;n<i;n++){var o=e[n],a=o[0],s=o[1];if(s===r)return a}},t.prototype.enumerateIndirectObjects=function(){return Array.from(this.indirectObjects.entries()).sort(dm)},t.prototype.obj=function(r){if(r instanceof Mt)return r;if(r==null)return ae;if(typeof r=="string")return w.of(r);if(typeof r=="number")return nt.of(r);if(typeof r=="boolean")return r?dr.True:dr.False;if(Array.isArray(r)){for(var e=dt.withContext(this),n=0,i=r.length;n<i;n++)e.push(this.obj(r[n]));return e}else{for(var o=ot.withContext(this),a=Object.keys(r),n=0,i=a.length;n<i;n++){var s=a[n],u=r[s];u!==void 0&&o.set(w.of(s),this.obj(u))}return o}},t.prototype.stream=function(r,e){return e===void 0&&(e={}),$e.of(this.obj(e),Eo(r))},t.prototype.flateStream=function(r,e){return e===void 0&&(e={}),this.stream(nh.default.deflate(Eo(r)),pt(pt({},e),{Filter:"FlateDecode"}))},t.prototype.contentStream=function(r,e){return e===void 0&&(e={}),pr.of(this.obj(e),r)},t.prototype.formXObject=function(r,e){return e===void 0&&(e={}),this.contentStream(r,pt(pt({BBox:this.obj([0,0,0,0]),Matrix:this.obj([1,0,0,1,0,0])},e),{Type:"XObject",Subtype:"Form"}))},t.prototype.getPushGraphicsStateContentStream=function(){if(this.pushGraphicsStateContentStreamRef)return this.pushGraphicsStateContentStreamRef;var r=this.obj({}),e=Ct.of(Pt.PushGraphicsState),n=pr.of(r,[e]);return this.pushGraphicsStateContentStreamRef=this.register(n),this.pushGraphicsStateContentStreamRef},t.prototype.getPopGraphicsStateContentStream=function(){if(this.popGraphicsStateContentStreamRef)return this.popGraphicsStateContentStreamRef;var r=this.obj({}),e=Ct.of(Pt.PopGraphicsState),n=pr.of(r,[e]);return this.popGraphicsStateContentStreamRef=this.register(n),this.popGraphicsStateContentStreamRef},t.prototype.addRandomSuffix=function(r,e){return e===void 0&&(e=4),r+"-"+Math.floor(this.rng.nextInt()*Math.pow(10,e))},t.create=function(){return new t},t})(),Nn=pm;var vm=(function(t){V(r,t);function r(e,n,i){i===void 0&&(i=!0);var o=t.call(this,e,n)||this;return o.normalized=!1,o.autoNormalizeCTM=i,o}return r.prototype.clone=function(e){for(var n=r.fromMapWithContext(new Map,e||this.context,this.autoNormalizeCTM),i=this.entries(),o=0,a=i.length;o<a;o++){var s=i[o],u=s[0],f=s[1];n.set(u,f)}return n},r.prototype.Parent=function(){return this.lookupMaybe(w.Parent,ot)},r.prototype.Contents=function(){return this.lookup(w.of("Contents"))},r.prototype.Annots=function(){return this.lookupMaybe(w.Annots,dt)},r.prototype.BleedBox=function(){return this.lookupMaybe(w.BleedBox,dt)},r.prototype.TrimBox=function(){return this.lookupMaybe(w.TrimBox,dt)},r.prototype.ArtBox=function(){return this.lookupMaybe(w.ArtBox,dt)},r.prototype.Resources=function(){var e=this.getInheritableAttribute(w.Resources);return this.context.lookupMaybe(e,ot)},r.prototype.MediaBox=function(){var e=this.getInheritableAttribute(w.MediaBox);return this.context.lookup(e,dt)},r.prototype.CropBox=function(){var e=this.getInheritableAttribute(w.CropBox);return this.context.lookupMaybe(e,dt)},r.prototype.Rotate=function(){var e=this.getInheritableAttribute(w.Rotate);return this.context.lookupMaybe(e,nt)},r.prototype.getInheritableAttribute=function(e){var n;return this.ascend(function(i){n||(n=i.get(e))}),n},r.prototype.setParent=function(e){this.set(w.Parent,e)},r.prototype.addContentStream=function(e){var n=this.normalizedEntries().Contents||this.context.obj([]);this.set(w.Contents,n),n.push(e)},r.prototype.wrapContentStreams=function(e,n){var i=this.Contents();return i instanceof dt?(i.insert(0,e),i.push(n),!0):!1},r.prototype.addAnnot=function(e){var n=this.normalizedEntries().Annots;n.push(e)},r.prototype.removeAnnot=function(e){var n=this.normalizedEntries().Annots,i=n.indexOf(e);i!==void 0&&n.remove(i)},r.prototype.setFontDictionary=function(e,n){var i=this.normalizedEntries().Font;i.set(e,n)},r.prototype.newFontDictionaryKey=function(e){var n=this.normalizedEntries().Font;return n.uniqueKey(e)},r.prototype.newFontDictionary=function(e,n){var i=this.newFontDictionaryKey(e);return this.setFontDictionary(i,n),i},r.prototype.setXObject=function(e,n){var i=this.normalizedEntries().XObject;i.set(e,n)},r.prototype.newXObjectKey=function(e){var n=this.normalizedEntries().XObject;return n.uniqueKey(e)},r.prototype.newXObject=function(e,n){var i=this.newXObjectKey(e);return this.setXObject(i,n),i},r.prototype.setExtGState=function(e,n){var i=this.normalizedEntries().ExtGState;i.set(e,n)},r.prototype.newExtGStateKey=function(e){var n=this.normalizedEntries().ExtGState;return n.uniqueKey(e)},r.prototype.newExtGState=function(e,n){var i=this.newExtGStateKey(e);return this.setExtGState(i,n),i},r.prototype.ascend=function(e){e(this);var n=this.Parent();n&&n.ascend(e)},r.prototype.normalize=function(){if(!this.normalized){var e=this.context,n=this.get(w.Contents),i=this.context.lookup(n);i instanceof qt&&this.set(w.Contents,e.obj([n])),this.autoNormalizeCTM&&this.wrapContentStreams(this.context.getPushGraphicsStateContentStream(),this.context.getPopGraphicsStateContentStream());var o=this.getInheritableAttribute(w.Resources),a=e.lookupMaybe(o,ot)||e.obj({});this.set(w.Resources,a);var s=a.lookupMaybe(w.Font,ot)||e.obj({});a.set(w.Font,s);var u=a.lookupMaybe(w.XObject,ot)||e.obj({});a.set(w.XObject,u);var f=a.lookupMaybe(w.ExtGState,ot)||e.obj({});a.set(w.ExtGState,f);var l=this.Annots()||e.obj([]);this.set(w.Annots,l),this.normalized=!0}},r.prototype.normalizedEntries=function(){this.normalize();var e=this.Annots(),n=this.Resources(),i=this.Contents();return{Annots:e,Resources:n,Contents:i,Font:n.lookup(w.Font,ot),XObject:n.lookup(w.XObject,ot),ExtGState:n.lookup(w.ExtGState,ot)}},r.InheritableEntries=["Resources","MediaBox","CropBox","Rotate"],r.withContextAndParent=function(e,n){var i=new Map;return i.set(w.Type,w.Page),i.set(w.Parent,n),i.set(w.Resources,e.obj({})),i.set(w.MediaBox,e.obj([0,0,612,792])),new r(i,e,!1)},r.fromMapWithContext=function(e,n,i){return i===void 0&&(i=!0),new r(e,n,i)},r})(ot),ge=vm;var mm=(function(){function t(r,e){var n=this;this.traversedObjects=new Map,this.copy=function(i){return i instanceof ge?n.copyPDFPage(i):i instanceof ot?n.copyPDFDict(i):i instanceof dt?n.copyPDFArray(i):i instanceof qt?n.copyPDFStream(i):i instanceof vt?n.copyPDFIndirectObject(i):i.clone()},this.copyPDFPage=function(i){for(var o=i.clone(),a=ge.InheritableEntries,s=0,u=a.length;s<u;s++){var f=w.of(a[s]),l=o.getInheritableAttribute(f);!o.get(f)&&l&&o.set(f,l)}return o.delete(w.of("Parent")),n.copyPDFDict(o)},this.copyPDFDict=function(i){if(n.traversedObjects.has(i))return n.traversedObjects.get(i);var o=i.clone(n.dest);n.traversedObjects.set(i,o);for(var a=i.entries(),s=0,u=a.length;s<u;s++){var f=a[s],l=f[0],c=f[1];o.set(l,n.copy(c))}return o},this.copyPDFArray=function(i){if(n.traversedObjects.has(i))return n.traversedObjects.get(i);var o=i.clone(n.dest);n.traversedObjects.set(i,o);for(var a=0,s=i.size();a<s;a++){var u=i.get(a);o.set(a,n.copy(u))}return o},this.copyPDFStream=function(i){if(n.traversedObjects.has(i))return n.traversedObjects.get(i);var o=i.clone(n.dest);n.traversedObjects.set(i,o);for(var a=i.dict.entries(),s=0,u=a.length;s<u;s++){var f=a[s],l=f[0],c=f[1];o.dict.set(l,n.copy(c))}return o},this.copyPDFIndirectObject=function(i){var o=n.traversedObjects.has(i);if(!o){var a=n.dest.nextRef();n.traversedObjects.set(i,a);var s=n.src.lookup(i);if(s){var u=n.copy(s);n.dest.assign(a,u)}}return n.traversedObjects.get(i)},this.src=r,this.dest=e}return t.for=function(r,e){return new t(r,e)},t})(),ra=mm;var gm=(function(){function t(r){this.subsections=r?[[r]]:[],this.chunkIdx=0,this.chunkLength=r?1:0}return t.prototype.addEntry=function(r,e){this.append({ref:r,offset:e,deleted:!1})},t.prototype.addDeletedEntry=function(r,e){this.append({ref:r,offset:e,deleted:!0})},t.prototype.toString=function(){for(var r=`xref
`,e=0,n=this.subsections.length;e<n;e++){var i=this.subsections[e];r+=i[0].ref.objectNumber+" "+i.length+`
`;for(var o=0,a=i.length;o<a;o++){var s=i[o];r+=ke(String(s.offset),10,"0"),r+=" ",r+=ke(String(s.ref.generationNumber),5,"0"),r+=" ",r+=s.deleted?"f":"n",r+=` 
`}}return r},t.prototype.sizeInBytes=function(){for(var r=5,e=0,n=this.subsections.length;e<n;e++){var i=this.subsections[e],o=i.length,a=i[0];r+=2,r+=String(a.ref.objectNumber).length,r+=String(o).length,r+=20*o}return r},t.prototype.copyBytesInto=function(r,e){var n=e;return r[e++]=S.x,r[e++]=S.r,r[e++]=S.e,r[e++]=S.f,r[e++]=S.Newline,e+=this.copySubsectionsIntoBuffer(this.subsections,r,e),e-n},t.prototype.copySubsectionsIntoBuffer=function(r,e,n){for(var i=n,o=r.length,a=0;a<o;a++){var s=this.subsections[a],u=String(s[0].ref.objectNumber);n+=Lt(u,e,n),e[n++]=S.Space;var f=String(s.length);n+=Lt(f,e,n),e[n++]=S.Newline,n+=this.copyEntriesIntoBuffer(s,e,n)}return n-i},t.prototype.copyEntriesIntoBuffer=function(r,e,n){for(var i=r.length,o=0;o<i;o++){var a=r[o],s=ke(String(a.offset),10,"0");n+=Lt(s,e,n),e[n++]=S.Space;var u=ke(String(a.ref.generationNumber),5,"0");n+=Lt(u,e,n),e[n++]=S.Space,e[n++]=a.deleted?S.f:S.n,e[n++]=S.Space,e[n++]=S.Newline}return 20*i},t.prototype.append=function(r){if(this.chunkLength===0){this.subsections.push([r]),this.chunkIdx=0,this.chunkLength=1;return}var e=this.subsections[this.chunkIdx],n=e[this.chunkLength-1];r.ref.objectNumber-n.ref.objectNumber>1?(this.subsections.push([r]),this.chunkIdx+=1,this.chunkLength=1):(e.push(r),this.chunkLength+=1)},t.create=function(){return new t({ref:vt.of(0,65535),offset:0,deleted:!0})},t.createEmpty=function(){return new t},t})(),Mi=gm;var ym=(function(){function t(r){this.lastXRefOffset=String(r)}return t.prototype.toString=function(){return`startxref
`+this.lastXRefOffset+`
%%EOF`},t.prototype.sizeInBytes=function(){return 16+this.lastXRefOffset.length},t.prototype.copyBytesInto=function(r,e){var n=e;return r[e++]=S.s,r[e++]=S.t,r[e++]=S.a,r[e++]=S.r,r[e++]=S.t,r[e++]=S.x,r[e++]=S.r,r[e++]=S.e,r[e++]=S.f,r[e++]=S.Newline,e+=Lt(this.lastXRefOffset,r,e),r[e++]=S.Newline,r[e++]=S.Percent,r[e++]=S.Percent,r[e++]=S.E,r[e++]=S.O,r[e++]=S.F,e-n},t.forLastCrossRefSectionOffset=function(r){return new t(r)},t})(),nn=ym;var bm=(function(){function t(r){this.dict=r}return t.prototype.toString=function(){return`trailer
`+this.dict.toString()},t.prototype.sizeInBytes=function(){return 8+this.dict.sizeInBytes()},t.prototype.copyBytesInto=function(r,e){var n=e;return r[e++]=S.t,r[e++]=S.r,r[e++]=S.a,r[e++]=S.i,r[e++]=S.l,r[e++]=S.e,r[e++]=S.r,r[e++]=S.Newline,e+=this.dict.copyBytesInto(r,e),e-n},t.of=function(r){return new t(r)},t})(),Xs=bm;var xm=(function(t){V(r,t);function r(e,n,i){i===void 0&&(i=!0);var o=t.call(this,e.obj({}),i)||this;return o.objects=n,o.offsets=o.computeObjectOffsets(),o.offsetsString=o.computeOffsetsString(),o.dict.set(w.of("Type"),w.of("ObjStm")),o.dict.set(w.of("N"),nt.of(o.objects.length)),o.dict.set(w.of("First"),nt.of(o.offsetsString.length)),o}return r.prototype.getObjectsCount=function(){return this.objects.length},r.prototype.clone=function(e){return r.withContextAndObjects(e||this.dict.context,this.objects.slice(),this.encode)},r.prototype.getContentsString=function(){for(var e=this.offsetsString,n=0,i=this.objects.length;n<i;n++){var o=this.objects[n],a=o[1];e+=a+`
`}return e},r.prototype.getUnencodedContents=function(){for(var e=new Uint8Array(this.getUnencodedContentsSize()),n=Lt(this.offsetsString,e,0),i=0,o=this.objects.length;i<o;i++){var a=this.objects[i],s=a[1];n+=s.copyBytesInto(e,n),e[n++]=S.Newline}return e},r.prototype.getUnencodedContentsSize=function(){return this.offsetsString.length+bn(this.offsets)[1]+bn(this.objects)[1].sizeInBytes()+1},r.prototype.computeOffsetsString=function(){for(var e="",n=0,i=this.offsets.length;n<i;n++){var o=this.offsets[n],a=o[0],s=o[1];e+=a+" "+s+" "}return e},r.prototype.computeObjectOffsets=function(){for(var e=0,n=new Array(this.objects.length),i=0,o=this.objects.length;i<o;i++){var a=this.objects[i],s=a[0],u=a[1];n[i]=[s.objectNumber,e],e+=u.sizeInBytes()+1}return n},r.withContextAndObjects=function(e,n,i){return i===void 0&&(i=!0),new r(e,n,i)},r})(rn),Li=xm;var wm=(function(){function t(r,e){var n=this;this.parsedObjects=0,this.shouldWaitForTick=function(i){return n.parsedObjects+=i,n.parsedObjects%n.objectsPerTick===0},this.context=r,this.objectsPerTick=e}return t.prototype.serializeToBuffer=function(){return st(this,void 0,void 0,function(){var r,e,n,i,o,a,s,u,f,l,c,h,d,p,v,m,g;return ft(this,function(x){switch(x.label){case 0:return[4,this.computeBufferSize()];case 1:r=x.sent(),e=r.size,n=r.header,i=r.indirectObjects,o=r.xref,a=r.trailerDict,s=r.trailer,u=0,f=new Uint8Array(e),u+=n.copyBytesInto(f,u),f[u++]=S.Newline,f[u++]=S.Newline,l=0,c=i.length,x.label=2;case 2:return l<c?(h=i[l],d=h[0],p=h[1],v=String(d.objectNumber),u+=Lt(v,f,u),f[u++]=S.Space,m=String(d.generationNumber),u+=Lt(m,f,u),f[u++]=S.Space,f[u++]=S.o,f[u++]=S.b,f[u++]=S.j,f[u++]=S.Newline,u+=p.copyBytesInto(f,u),f[u++]=S.Newline,f[u++]=S.e,f[u++]=S.n,f[u++]=S.d,f[u++]=S.o,f[u++]=S.b,f[u++]=S.j,f[u++]=S.Newline,f[u++]=S.Newline,g=p instanceof Li?p.getObjectsCount():1,this.shouldWaitForTick(g)?[4,Xe()]:[3,4]):[3,5];case 3:x.sent(),x.label=4;case 4:return l++,[3,2];case 5:return o&&(u+=o.copyBytesInto(f,u),f[u++]=S.Newline),a&&(u+=a.copyBytesInto(f,u),f[u++]=S.Newline,f[u++]=S.Newline),u+=s.copyBytesInto(f,u),[2,f]}})})},t.prototype.computeIndirectObjectSize=function(r){var e=r[0],n=r[1],i=e.sizeInBytes()+3,o=n.sizeInBytes()+9;return i+o},t.prototype.createTrailerDict=function(){return this.context.obj({Size:this.context.largestObjectNumber+1,Root:this.context.trailerInfo.Root,Encrypt:this.context.trailerInfo.Encrypt,Info:this.context.trailerInfo.Info,ID:this.context.trailerInfo.ID})},t.prototype.computeBufferSize=function(){return st(this,void 0,void 0,function(){var r,e,n,i,o,a,s,u,f,l,c;return ft(this,function(h){switch(h.label){case 0:r=hr.forVersion(1,7),e=r.sizeInBytes()+2,n=Mi.create(),i=this.context.enumerateIndirectObjects(),o=0,a=i.length,h.label=1;case 1:return o<a?(s=i[o],u=s[0],n.addEntry(u,e),e+=this.computeIndirectObjectSize(s),this.shouldWaitForTick(1)?[4,Xe()]:[3,3]):[3,4];case 2:h.sent(),h.label=3;case 3:return o++,[3,1];case 4:return f=e,e+=n.sizeInBytes()+1,l=Xs.of(this.createTrailerDict()),e+=l.sizeInBytes()+2,c=nn.forLastCrossRefSectionOffset(f),e+=c.sizeInBytes(),[2,{size:e,header:r,indirectObjects:i,xref:n,trailerDict:l,trailer:c}]}})})},t.forContext=function(r,e){return new t(r,e)},t})(),Wi=wm;var Fm=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.data=e,n}return r.prototype.clone=function(){return r.of(this.data.slice())},r.prototype.toString=function(){return"PDFInvalidObject("+this.data.length+" bytes)"},r.prototype.sizeInBytes=function(){return this.data.length},r.prototype.copyBytesInto=function(e,n){for(var i=this.data.length,o=0;o<i;o++)e[n++]=this.data[o];return i},r.of=function(e){return new r(e)},r})(Mt),Vi=Fm;var Ar;(function(t){t[t.Deleted=0]="Deleted",t[t.Uncompressed=1]="Uncompressed",t[t.Compressed=2]="Compressed"})(Ar||(Ar={}));var Sm=(function(t){V(r,t);function r(e,n,i){i===void 0&&(i=!0);var o=t.call(this,e,i)||this;return o.computeIndex=function(){for(var a=[],s=0,u=0,f=o.entries.length;u<f;u++){var l=o.entries[u],c=o.entries[u-1];u===0?a.push(l.ref.objectNumber):l.ref.objectNumber-c.ref.objectNumber>1&&(a.push(s),a.push(l.ref.objectNumber),s=0),s+=1}return a.push(s),a},o.computeEntryTuples=function(){for(var a=new Array(o.entries.length),s=0,u=o.entries.length;s<u;s++){var f=o.entries[s];if(f.type===Ar.Deleted){var l=f.type,c=f.nextFreeObjectNumber,h=f.ref;a[s]=[l,c,h.generationNumber]}if(f.type===Ar.Uncompressed){var l=f.type,d=f.offset,h=f.ref;a[s]=[l,d,h.generationNumber]}if(f.type===Ar.Compressed){var l=f.type,p=f.objectStreamRef,v=f.index;a[s]=[l,p.objectNumber,v]}}return a},o.computeMaxEntryByteWidths=function(){for(var a=o.entryTuplesCache.access(),s=[0,0,0],u=0,f=a.length;u<f;u++){var l=a[u],c=l[0],h=l[1],d=l[2],p=vi(c),v=vi(h),m=vi(d);p>s[0]&&(s[0]=p),v>s[1]&&(s[1]=v),m>s[2]&&(s[2]=m)}return s},o.entries=n||[],o.entryTuplesCache=ce.populatedBy(o.computeEntryTuples),o.maxByteWidthsCache=ce.populatedBy(o.computeMaxEntryByteWidths),o.indexCache=ce.populatedBy(o.computeIndex),e.set(w.of("Type"),w.of("XRef")),o}return r.prototype.addDeletedEntry=function(e,n){var i=Ar.Deleted;this.entries.push({type:i,ref:e,nextFreeObjectNumber:n}),this.entryTuplesCache.invalidate(),this.maxByteWidthsCache.invalidate(),this.indexCache.invalidate(),this.contentsCache.invalidate()},r.prototype.addUncompressedEntry=function(e,n){var i=Ar.Uncompressed;this.entries.push({type:i,ref:e,offset:n}),this.entryTuplesCache.invalidate(),this.maxByteWidthsCache.invalidate(),this.indexCache.invalidate(),this.contentsCache.invalidate()},r.prototype.addCompressedEntry=function(e,n,i){var o=Ar.Compressed;this.entries.push({type:o,ref:e,objectStreamRef:n,index:i}),this.entryTuplesCache.invalidate(),this.maxByteWidthsCache.invalidate(),this.indexCache.invalidate(),this.contentsCache.invalidate()},r.prototype.clone=function(e){var n=this,i=n.dict,o=n.entries,a=n.encode;return r.of(i.clone(e),o.slice(),a)},r.prototype.getContentsString=function(){for(var e=this.entryTuplesCache.access(),n=this.maxByteWidthsCache.access(),i="",o=0,a=e.length;o<a;o++){for(var s=e[o],u=s[0],f=s[1],l=s[2],c=qr(Gr(u)),h=qr(Gr(f)),d=qr(Gr(l)),p=n[0]-1;p>=0;p--)i+=(c[p]||0).toString(2);for(var p=n[1]-1;p>=0;p--)i+=(h[p]||0).toString(2);for(var p=n[2]-1;p>=0;p--)i+=(d[p]||0).toString(2)}return i},r.prototype.getUnencodedContents=function(){for(var e=this.entryTuplesCache.access(),n=this.maxByteWidthsCache.access(),i=new Uint8Array(this.getUnencodedContentsSize()),o=0,a=0,s=e.length;a<s;a++){for(var u=e[a],f=u[0],l=u[1],c=u[2],h=qr(Gr(f)),d=qr(Gr(l)),p=qr(Gr(c)),v=n[0]-1;v>=0;v--)i[o++]=h[v]||0;for(var v=n[1]-1;v>=0;v--)i[o++]=d[v]||0;for(var v=n[2]-1;v>=0;v--)i[o++]=p[v]||0}return i},r.prototype.getUnencodedContentsSize=function(){var e=this.maxByteWidthsCache.access(),n=du(e);return n*this.entries.length},r.prototype.updateDict=function(){t.prototype.updateDict.call(this);var e=this.maxByteWidthsCache.access(),n=this.indexCache.access(),i=this.dict.context;this.dict.set(w.of("W"),i.obj(e)),this.dict.set(w.of("Index"),i.obj(n))},r.create=function(e,n){n===void 0&&(n=!0);var i=new r(e,[],n);return i.addDeletedEntry(vt.of(0,65535),0),i},r.of=function(e,n,i){return i===void 0&&(i=!0),new r(e,n,i)},r})(rn),_s=Sm;var Dm=(function(t){V(r,t);function r(e,n,i,o){var a=t.call(this,e,n)||this;return a.encodeStreams=i,a.objectsPerStream=o,a}return r.prototype.computeBufferSize=function(){return st(this,void 0,void 0,function(){var e,n,i,o,a,s,u,f,p,v,l,g,c,h,m,d,p,v,m,g,x,F,C,D;return ft(this,function(A){switch(A.label){case 0:e=this.context.largestObjectNumber+1,n=hr.forVersion(1,7),i=n.sizeInBytes()+2,o=_s.create(this.createTrailerDict(),this.encodeStreams),a=[],s=[],u=[],f=this.context.enumerateIndirectObjects(),p=0,v=f.length,A.label=1;case 1:return p<v?(l=f[p],g=l[0],c=l[1],h=g===this.context.trailerInfo.Encrypt||c instanceof qt||c instanceof Vi||g.generationNumber!==0,h?(a.push(l),o.addUncompressedEntry(g,i),i+=this.computeIndirectObjectSize(l),this.shouldWaitForTick(1)?[4,Xe()]:[3,3]):[3,4]):[3,6];case 2:A.sent(),A.label=3;case 3:return[3,5];case 4:m=bn(s),d=bn(u),(!m||m.length%this.objectsPerStream===0)&&(m=[],s.push(m),d=vt.of(e++),u.push(d)),o.addCompressedEntry(g,d,m.length),m.push(l),A.label=5;case 5:return p++,[3,1];case 6:p=0,v=s.length,A.label=7;case 7:return p<v?(m=s[p],g=u[p],x=Li.withContextAndObjects(this.context,m,this.encodeStreams),o.addUncompressedEntry(g,i),i+=this.computeIndirectObjectSize([g,x]),a.push([g,x]),this.shouldWaitForTick(m.length)?[4,Xe()]:[3,9]):[3,10];case 8:A.sent(),A.label=9;case 9:return p++,[3,7];case 10:return F=vt.of(e++),o.dict.set(w.of("Size"),nt.of(e)),o.addUncompressedEntry(F,i),C=i,i+=this.computeIndirectObjectSize([F,o]),a.push([F,o]),D=nn.forLastCrossRefSectionOffset(C),i+=D.sizeInBytes(),[2,{size:i,header:n,indirectObjects:a,trailer:D}]}})})},r.forContext=function(e,n,i,o){return i===void 0&&(i=!0),o===void 0&&(o=50),new r(e,n,i,o)},r})(Wi),Zs=Dm;var km=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.value=e,n}return r.prototype.asBytes=function(){for(var e=this.value+(this.value.length%2===1?"0":""),n=e.length,i=new Uint8Array(e.length/2),o=0,a=0;o<n;){var s=parseInt(e.substring(o,o+2),16);i[a]=s,o+=2,a+=1}return i},r.prototype.decodeText=function(){var e=this.asBytes();return Bo(e)?Ro(e):$o(e)},r.prototype.decodeDate=function(){var e=this.decodeText(),n=To(e);if(!n)throw new ta(e);return n},r.prototype.asString=function(){return this.value},r.prototype.clone=function(){return r.of(this.value)},r.prototype.toString=function(){return"<"+this.value+">"},r.prototype.sizeInBytes=function(){return this.value.length+2},r.prototype.copyBytesInto=function(e,n){return e[n++]=S.LessThan,n+=Lt(this.value,e,n),e[n++]=S.GreaterThan,this.value.length+2},r.of=function(e){return new r(e)},r.fromText=function(e){for(var n=bu(e),i="",o=0,a=n.length;o<a;o++)i+=sr(n[o],4);return new r(i)},r})(Mt),rt=km;var Cm=(function(){function t(r,e){this.encoding=r===tn.ZapfDingbats?zi.ZapfDingbats:r===tn.Symbol?zi.Symbol:zi.WinAnsi,this.font=Tc.load(r),this.fontName=this.font.FontName,this.customName=e}return t.prototype.encodeText=function(r){for(var e=this.encodeTextAsGlyphs(r),n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]=yr(e[i].code);return rt.of(n.join(""))},t.prototype.widthOfTextAtSize=function(r,e){for(var n=this.encodeTextAsGlyphs(r),i=0,o=0,a=n.length;o<a;o++){var s=n[o].name,u=(n[o+1]||{}).name,f=this.font.getXAxisKerningForPair(s,u)||0;i+=this.widthOfGlyph(s)+f}var l=e/1e3;return i*l},t.prototype.heightOfFontAtSize=function(r,e){e===void 0&&(e={});var n=e.descender,i=n===void 0?!0:n,o=this.font,a=o.Ascender,s=o.Descender,u=o.FontBBox,f=a||u[3],l=s||u[1],c=f-l;return i||(c+=s||0),c/1e3*r},t.prototype.sizeOfFontAtHeight=function(r){var e=this.font,n=e.Ascender,i=e.Descender,o=e.FontBBox,a=n||o[3],s=i||o[1];return 1e3*r/(a-s)},t.prototype.embedIntoContext=function(r,e){var n=r.obj({Type:"Font",Subtype:"Type1",BaseFont:this.customName||this.fontName,Encoding:this.encoding===zi.WinAnsi?"WinAnsiEncoding":void 0});return e?(r.assign(e,n),e):r.register(n)},t.prototype.widthOfGlyph=function(r){return this.font.getWidthOfGlyph(r)||250},t.prototype.encodeTextAsGlyphs=function(r){for(var e=Array.from(r),n=new Array(e.length),i=0,o=e.length;i<o;i++){var a=iu(e[i]);n[i]=this.encoding.encodeUnicodeCodePoint(a)}return n},t.for=function(r,e){return new t(r,e)},t})(),on=Cm;var oh=function(t,r){for(var e=new Array(t.length),n=0,i=t.length;n<i;n++){var o=t[n],a=ih(na(r(o))),s=ih.apply(void 0,o.codePoints.map(Am));e[n]=[a,s]}return Pm(e)},Pm=function(t){return`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo <<
  /Registry (Adobe)
  /Ordering (UCS)
  /Supplement 0
>> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000><ffff>
endcodespacerange
`+t.length+` beginbfchar
`+t.map(function(r){var e=r[0],n=r[1];return e+" "+n}).join(`
`)+`
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`},ih=function(){for(var t=[],r=0;r<arguments.length;r++)t[r]=arguments[r];return"<"+t.join("")+">"},na=function(t){return sr(t,4)},Am=function(t){if(xu(t))return na(t);if(wu(t)){var r=rs(t),e=ns(t);return""+na(r)+na(e)}var n=yr(t),i="0x"+n+" is not a valid UTF-8 or UTF-16 codepoint.";throw new Error(i)};var Tm=function(t){var r=0,e=function(n){r|=1<<n-1};return t.fixedPitch&&e(1),t.serif&&e(2),t.symbolic&&e(3),t.script&&e(4),t.nonsymbolic&&e(6),t.italic&&e(7),t.allCap&&e(17),t.smallCap&&e(18),t.forceBold&&e(19),r},ah=function(t){var r=t["OS/2"]?t["OS/2"].sFamilyClass:0,e=Tm({fixedPitch:t.post.isFixedPitch,serif:1<=r&&r<=7,symbolic:!0,script:r===10,italic:t.head.macStyle.italic});return e};var Em=(function(t){V(r,t);function r(e){var n=t.call(this)||this;return n.value=e,n}return r.prototype.asBytes=function(){for(var e=[],n="",i=!1,o=function(c){c!==void 0&&e.push(c),i=!1},a=0,s=this.value.length;a<s;a++){var u=this.value[a],f=mt(u),l=this.value[a+1];i?f===S.Newline||f===S.CarriageReturn?o():f===S.n?o(S.Newline):f===S.r?o(S.CarriageReturn):f===S.t?o(S.Tab):f===S.b?o(S.Backspace):f===S.f?o(S.FormFeed):f===S.LeftParen?o(S.LeftParen):f===S.RightParen?o(S.RightParen):f===S.Backspace?o(S.BackSlash):f>=S.Zero&&f<=S.Seven?(n+=u,(n.length===3||!(l>="0"&&l<="7"))&&(o(parseInt(n,8)),n="")):o(f):f===S.BackSlash?i=!0:o(f)}return new Uint8Array(e)},r.prototype.decodeText=function(){var e=this.asBytes();return Bo(e)?Ro(e):$o(e)},r.prototype.decodeDate=function(){var e=this.decodeText(),n=To(e);if(!n)throw new ta(e);return n},r.prototype.asString=function(){return this.value},r.prototype.clone=function(){return r.of(this.value)},r.prototype.toString=function(){return"("+this.value+")"},r.prototype.sizeInBytes=function(){return this.value.length+2},r.prototype.copyBytesInto=function(e,n){return e[n++]=S.LeftParen,n+=Lt(this.value,e,n),e[n++]=S.RightParen,this.value.length+2},r.of=function(e){return new r(e)},r.fromDate=function(e){var n=ke(String(e.getUTCFullYear()),4,"0"),i=ke(String(e.getUTCMonth()+1),2,"0"),o=ke(String(e.getUTCDate()),2,"0"),a=ke(String(e.getUTCHours()),2,"0"),s=ke(String(e.getUTCMinutes()),2,"0"),u=ke(String(e.getUTCSeconds()),2,"0");return new r("D:"+n+i+o+a+s+u+"Z")},r})(Mt),kt=Em;var Om=(function(){function t(r,e,n,i){var o=this;this.allGlyphsInFontSortedById=function(){for(var a=new Array(o.font.characterSet.length),s=0,u=a.length;s<u;s++){var f=o.font.characterSet[s];a[s]=o.font.glyphForCodePoint(f)}return hu(a.sort(cu),function(l){return l.id})},this.font=r,this.scale=1e3/this.font.unitsPerEm,this.fontData=e,this.fontName=this.font.postscriptName||"Font",this.customName=n,this.fontFeatures=i,this.baseFontName="",this.glyphCache=ce.populatedBy(this.allGlyphsInFontSortedById)}return t.for=function(r,e,n,i){return st(this,void 0,void 0,function(){var o;return ft(this,function(a){switch(a.label){case 0:return[4,r.create(e)];case 1:return o=a.sent(),[2,new t(o,e,n,i)]}})})},t.prototype.encodeText=function(r){for(var e=this.font.layout(r,this.fontFeatures).glyphs,n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]=sr(e[i].id,4);return rt.of(n.join(""))},t.prototype.widthOfTextAtSize=function(r,e){for(var n=this.font.layout(r,this.fontFeatures).glyphs,i=0,o=0,a=n.length;o<a;o++)i+=n[o].advanceWidth*this.scale;var s=e/1e3;return i*s},t.prototype.heightOfFontAtSize=function(r,e){e===void 0&&(e={});var n=e.descender,i=n===void 0?!0:n,o=this.font,a=o.ascent,s=o.descent,u=o.bbox,f=(a||u.maxY)*this.scale,l=(s||u.minY)*this.scale,c=f-l;return i||(c-=Math.abs(s)||0),c/1e3*r},t.prototype.sizeOfFontAtHeight=function(r){var e=this.font,n=e.ascent,i=e.descent,o=e.bbox,a=(n||o.maxY)*this.scale,s=(i||o.minY)*this.scale;return 1e3*r/(a-s)},t.prototype.embedIntoContext=function(r,e){return this.baseFontName=this.customName||r.addRandomSuffix(this.fontName),this.embedFontDict(r,e)},t.prototype.embedFontDict=function(r,e){return st(this,void 0,void 0,function(){var n,i,o;return ft(this,function(a){switch(a.label){case 0:return[4,this.embedCIDFontDict(r)];case 1:return n=a.sent(),i=this.embedUnicodeCmap(r),o=r.obj({Type:"Font",Subtype:"Type0",BaseFont:this.baseFontName,Encoding:"Identity-H",DescendantFonts:[n],ToUnicode:i}),e?(r.assign(e,o),[2,e]):[2,r.register(o)]}})})},t.prototype.isCFF=function(){return this.font.cff},t.prototype.embedCIDFontDict=function(r){return st(this,void 0,void 0,function(){var e,n;return ft(this,function(i){switch(i.label){case 0:return[4,this.embedFontDescriptor(r)];case 1:return e=i.sent(),n=r.obj({Type:"Font",Subtype:this.isCFF()?"CIDFontType0":"CIDFontType2",CIDToGIDMap:"Identity",BaseFont:this.baseFontName,CIDSystemInfo:{Registry:kt.of("Adobe"),Ordering:kt.of("Identity"),Supplement:0},FontDescriptor:e,W:this.computeWidths()}),[2,r.register(n)]}})})},t.prototype.embedFontDescriptor=function(r){return st(this,void 0,void 0,function(){var e,n,i,o,a,s,u,f,l,c,h,d,p,v,m;return ft(this,function(g){switch(g.label){case 0:return[4,this.embedFontStream(r)];case 1:return e=g.sent(),n=this.scale,i=this.font,o=i.italicAngle,a=i.ascent,s=i.descent,u=i.capHeight,f=i.xHeight,l=this.font.bbox,c=l.minX,h=l.minY,d=l.maxX,p=l.maxY,v=r.obj((m={Type:"FontDescriptor",FontName:this.baseFontName,Flags:ah(this.font),FontBBox:[c*n,h*n,d*n,p*n],ItalicAngle:o,Ascent:a*n,Descent:s*n,CapHeight:(u||a)*n,XHeight:(f||0)*n,StemV:0},m[this.isCFF()?"FontFile3":"FontFile2"]=e,m)),[2,r.register(v)]}})})},t.prototype.serializeFont=function(){return st(this,void 0,void 0,function(){return ft(this,function(r){return[2,this.fontData]})})},t.prototype.embedFontStream=function(r){return st(this,void 0,void 0,function(){var e,n,i;return ft(this,function(o){switch(o.label){case 0:return i=(n=r).flateStream,[4,this.serializeFont()];case 1:return e=i.apply(n,[o.sent(),{Subtype:this.isCFF()?"CIDFontType0C":void 0}]),[2,r.register(e)]}})})},t.prototype.embedUnicodeCmap=function(r){var e=oh(this.glyphCache.access(),this.glyphId.bind(this)),n=r.flateStream(e);return r.register(n)},t.prototype.glyphId=function(r){return r?r.id:-1},t.prototype.computeWidths=function(){for(var r=this.glyphCache.access(),e=[],n=[],i=0,o=r.length;i<o;i++){var a=r[i],s=r[i-1],u=this.glyphId(a),f=this.glyphId(s);i===0?e.push(u):u-f!==1&&(e.push(n),e.push(u),n=[]),n.push(a.advanceWidth*this.scale)}return e.push(n),e},t})(),an=Om;var Rm=(function(t){V(r,t);function r(e,n,i,o){var a=t.call(this,e,n,i,o)||this;return a.subset=a.font.createSubset(),a.glyphs=[],a.glyphCache=ce.populatedBy(function(){return a.glyphs}),a.glyphIdMap=new Map,a}return r.for=function(e,n,i,o){return st(this,void 0,void 0,function(){var a;return ft(this,function(s){switch(s.label){case 0:return[4,e.create(n)];case 1:return a=s.sent(),[2,new r(a,n,i,o)]}})})},r.prototype.encodeText=function(e){for(var n=this.font.layout(e,this.fontFeatures).glyphs,i=new Array(n.length),o=0,a=n.length;o<a;o++){var s=n[o],u=this.subset.includeGlyph(s);this.glyphs[u-1]=s,this.glyphIdMap.set(s.id,u),i[o]=sr(u,4)}return this.glyphCache.invalidate(),rt.of(i.join(""))},r.prototype.isCFF=function(){return this.subset.cff},r.prototype.glyphId=function(e){return e?this.glyphIdMap.get(e.id):-1},r.prototype.serializeFont=function(){var e=this;return new Promise(function(n,i){var o=[];e.subset.encodeStream().on("data",function(a){return o.push(a)}).on("end",function(){return n(lu(o))}).on("error",function(a){return i(a)})})},r})(an),Ys=Rm;var qi;(function(t){t.Source="Source",t.Data="Data",t.Alternative="Alternative",t.Supplement="Supplement",t.EncryptedPayload="EncryptedPayload",t.FormData="EncryptedPayload",t.Schema="Schema",t.Unspecified="Unspecified"})(qi||(qi={}));var Bm=(function(){function t(r,e,n){n===void 0&&(n={}),this.fileData=r,this.fileName=e,this.options=n}return t.for=function(r,e,n){return n===void 0&&(n={}),new t(r,e,n)},t.prototype.embedIntoContext=function(r,e){return st(this,void 0,void 0,function(){var n,i,o,a,s,u,f,l,c;return ft(this,function(h){return n=this.options,i=n.mimeType,o=n.description,a=n.creationDate,s=n.modificationDate,u=n.afRelationship,f=r.flateStream(this.fileData,{Type:"EmbeddedFile",Subtype:i??void 0,Params:{Size:this.fileData.length,CreationDate:a?kt.fromDate(a):void 0,ModDate:s?kt.fromDate(s):void 0}}),l=r.register(f),c=r.obj({Type:"Filespec",F:kt.of(this.fileName),UF:rt.fromText(this.fileName),EF:{F:l},Desc:o?rt.fromText(o):void 0,AFRelationship:u??void 0}),e?(r.assign(e,c),[2,e]):[2,r.register(c)]})})},t})(),Js=Bm;var sh=[65472,65473,65474,65475,65477,65478,65479,65480,65481,65482,65483,65484,65485,65486,65487],jn;(function(t){t.DeviceGray="DeviceGray",t.DeviceRGB="DeviceRGB",t.DeviceCMYK="DeviceCMYK"})(jn||(jn={}));var Im={1:jn.DeviceGray,3:jn.DeviceRGB,4:jn.DeviceCMYK},zm=(function(){function t(r,e,n,i,o){this.imageData=r,this.bitsPerComponent=e,this.width=n,this.height=i,this.colorSpace=o}return t.for=function(r){return st(this,void 0,void 0,function(){var e,n,i,o,a,s,u,f,l,c;return ft(this,function(h){if(e=new DataView(r.buffer),n=e.getUint16(0),n!==65496)throw new Error("SOI not found in JPEG");for(i=2;i<e.byteLength&&(o=e.getUint16(i),i+=2,!sh.includes(o));)i+=e.getUint16(i);if(!sh.includes(o))throw new Error("Invalid JPEG");if(i+=2,a=e.getUint8(i++),s=e.getUint16(i),i+=2,u=e.getUint16(i),i+=2,f=e.getUint8(i++),l=Im[f],!l)throw new Error("Unknown JPEG channel.");return c=l,[2,new t(r,a,u,s,c)]})})},t.prototype.embedIntoContext=function(r,e){return st(this,void 0,void 0,function(){var n;return ft(this,function(i){return n=r.stream(this.imageData,{Type:"XObject",Subtype:"Image",BitsPerComponent:this.bitsPerComponent,Width:this.width,Height:this.height,ColorSpace:this.colorSpace,Filter:"DCTDecode",Decode:this.colorSpace===jn.DeviceCMYK?[1,0,1,0,1,0,1,0]:void 0}),e?(r.assign(e,n),[2,e]):[2,r.register(n)]})})},t})(),Gi=zm;var fh=gn(Ri()),_={};_.toRGBA8=function(t){var r=t.width,e=t.height;if(t.tabs.acTL==null)return[_.toRGBA8.decodeImage(t.data,r,e,t).buffer];var n=[];t.frames[0].data==null&&(t.frames[0].data=t.data);for(var i=r*e*4,o=new Uint8Array(i),a=new Uint8Array(i),s=new Uint8Array(i),u=0;u<t.frames.length;u++){var f=t.frames[u],l=f.rect.x,c=f.rect.y,h=f.rect.width,d=f.rect.height,p=_.toRGBA8.decodeImage(f.data,h,d,t);if(u!=0)for(var v=0;v<i;v++)s[v]=o[v];if(f.blend==0?_._copyTile(p,h,d,o,r,e,l,c,0):f.blend==1&&_._copyTile(p,h,d,o,r,e,l,c,1),n.push(o.buffer.slice(0)),f.dispose!=0){if(f.dispose==1)_._copyTile(a,h,d,o,r,e,l,c,0);else if(f.dispose==2)for(var v=0;v<i;v++)o[v]=s[v]}}return n};_.toRGBA8.decodeImage=function(t,r,e,n){var i=r*e,o=_.decode._getBPP(n),a=Math.ceil(r*o/8),s=new Uint8Array(i*4),u=new Uint32Array(s.buffer),f=n.ctype,l=n.depth,c=_._bin.readUshort,h=Date.now();if(f==6){var d=i<<2;if(l==8)for(var p=0;p<d;p+=4)s[p]=t[p],s[p+1]=t[p+1],s[p+2]=t[p+2],s[p+3]=t[p+3];if(l==16)for(var p=0;p<d;p++)s[p]=t[p<<1]}else if(f==2){var v=n.tabs.tRNS;if(v==null){if(l==8)for(var p=0;p<i;p++){var m=p*3;u[p]=255<<24|t[m+2]<<16|t[m+1]<<8|t[m]}if(l==16)for(var p=0;p<i;p++){var m=p*6;u[p]=255<<24|t[m+4]<<16|t[m+2]<<8|t[m]}}else{var g=v[0],x=v[1],F=v[2];if(l==8)for(var p=0;p<i;p++){var C=p<<2,m=p*3;u[p]=255<<24|t[m+2]<<16|t[m+1]<<8|t[m],t[m]==g&&t[m+1]==x&&t[m+2]==F&&(s[C+3]=0)}if(l==16)for(var p=0;p<i;p++){var C=p<<2,m=p*6;u[p]=255<<24|t[m+4]<<16|t[m+2]<<8|t[m],c(t,m)==g&&c(t,m+2)==x&&c(t,m+4)==F&&(s[C+3]=0)}}}else if(f==3){var D=n.tabs.PLTE,A=n.tabs.tRNS,T=A?A.length:0;if(l==1)for(var R=0;R<e;R++)for(var N=R*a,k=R*r,p=0;p<r;p++){var C=k+p<<2,O=t[N+(p>>3)]>>7-((p&7)<<0)&1,y=3*O;s[C]=D[y],s[C+1]=D[y+1],s[C+2]=D[y+2],s[C+3]=O<T?A[O]:255}if(l==2)for(var R=0;R<e;R++)for(var N=R*a,k=R*r,p=0;p<r;p++){var C=k+p<<2,O=t[N+(p>>2)]>>6-((p&3)<<1)&3,y=3*O;s[C]=D[y],s[C+1]=D[y+1],s[C+2]=D[y+2],s[C+3]=O<T?A[O]:255}if(l==4)for(var R=0;R<e;R++)for(var N=R*a,k=R*r,p=0;p<r;p++){var C=k+p<<2,O=t[N+(p>>1)]>>4-((p&1)<<2)&15,y=3*O;s[C]=D[y],s[C+1]=D[y+1],s[C+2]=D[y+2],s[C+3]=O<T?A[O]:255}if(l==8)for(var p=0;p<i;p++){var C=p<<2,O=t[p],y=3*O;s[C]=D[y],s[C+1]=D[y+1],s[C+2]=D[y+2],s[C+3]=O<T?A[O]:255}}else if(f==4){if(l==8)for(var p=0;p<i;p++){var C=p<<2,B=p<<1,G=t[B];s[C]=G,s[C+1]=G,s[C+2]=G,s[C+3]=t[B+1]}if(l==16)for(var p=0;p<i;p++){var C=p<<2,B=p<<2,G=t[B];s[C]=G,s[C+1]=G,s[C+2]=G,s[C+3]=t[B+2]}}else if(f==0)for(var g=n.tabs.tRNS?n.tabs.tRNS:-1,R=0;R<e;R++){var M=R*a,J=R*r;if(l==1)for(var L=0;L<r;L++){var G=255*(t[M+(L>>>3)]>>>7-(L&7)&1),et=G==g*255?0:255;u[J+L]=et<<24|G<<16|G<<8|G}else if(l==2)for(var L=0;L<r;L++){var G=85*(t[M+(L>>>2)]>>>6-((L&3)<<1)&3),et=G==g*85?0:255;u[J+L]=et<<24|G<<16|G<<8|G}else if(l==4)for(var L=0;L<r;L++){var G=17*(t[M+(L>>>1)]>>>4-((L&1)<<2)&15),et=G==g*17?0:255;u[J+L]=et<<24|G<<16|G<<8|G}else if(l==8)for(var L=0;L<r;L++){var G=t[M+L],et=G==g?0:255;u[J+L]=et<<24|G<<16|G<<8|G}else if(l==16)for(var L=0;L<r;L++){var G=t[M+(L<<1)],et=c(t,M+(L<<p))==g?0:255;u[J+L]=et<<24|G<<16|G<<8|G}}return s};_.decode=function(t){for(var r=new Uint8Array(t),e=8,n=_._bin,i=n.readUshort,o=n.readUint,a={tabs:{},frames:[]},s=new Uint8Array(r.length),u=0,f,l=0,c=[137,80,78,71,13,10,26,10],h=0;h<8;h++)if(r[h]!=c[h])throw"The input is not a PNG file!";for(;e<r.length;){var d=n.readUint(r,e);e+=4;var p=n.readASCII(r,e,4);if(e+=4,p=="IHDR")_.decode._IHDR(r,e,a);else if(p=="IDAT"){for(var h=0;h<d;h++)s[u+h]=r[e+h];u+=d}else if(p=="acTL")a.tabs[p]={num_frames:o(r,e),num_plays:o(r,e+4)},f=new Uint8Array(r.length);else if(p=="fcTL"){if(l!=0){var v=a.frames[a.frames.length-1];v.data=_.decode._decompress(a,f.slice(0,l),v.rect.width,v.rect.height),l=0}var m={x:o(r,e+12),y:o(r,e+16),width:o(r,e+4),height:o(r,e+8)},g=i(r,e+22);g=i(r,e+20)/(g==0?100:g);var x={rect:m,delay:Math.round(g*1e3),dispose:r[e+24],blend:r[e+25]};a.frames.push(x)}else if(p=="fdAT"){for(var h=0;h<d-4;h++)f[l+h]=r[e+h+4];l+=d-4}else if(p=="pHYs")a.tabs[p]=[n.readUint(r,e),n.readUint(r,e+4),r[e+8]];else if(p=="cHRM"){a.tabs[p]=[];for(var h=0;h<8;h++)a.tabs[p].push(n.readUint(r,e+h*4))}else if(p=="tEXt"){a.tabs[p]==null&&(a.tabs[p]={});var F=n.nextZero(r,e),C=n.readASCII(r,e,F-e),D=n.readASCII(r,F+1,e+d-F-1);a.tabs[p][C]=D}else if(p=="iTXt"){a.tabs[p]==null&&(a.tabs[p]={});var F=0,A=e;F=n.nextZero(r,A);var C=n.readASCII(r,A,F-A);A=F+1;var T=r[A],R=r[A+1];A+=2,F=n.nextZero(r,A);var N=n.readASCII(r,A,F-A);A=F+1,F=n.nextZero(r,A);var k=n.readUTF8(r,A,F-A);A=F+1;var D=n.readUTF8(r,A,d-(A-e));a.tabs[p][C]=D}else if(p=="PLTE")a.tabs[p]=n.readBytes(r,e,d);else if(p=="hIST"){var O=a.tabs.PLTE.length/3;a.tabs[p]=[];for(var h=0;h<O;h++)a.tabs[p].push(i(r,e+h*2))}else if(p=="tRNS")a.ctype==3?a.tabs[p]=n.readBytes(r,e,d):a.ctype==0?a.tabs[p]=i(r,e):a.ctype==2&&(a.tabs[p]=[i(r,e),i(r,e+2),i(r,e+4)]);else if(p=="gAMA")a.tabs[p]=n.readUint(r,e)/1e5;else if(p=="sRGB")a.tabs[p]=r[e];else if(p=="bKGD")a.ctype==0||a.ctype==4?a.tabs[p]=[i(r,e)]:a.ctype==2||a.ctype==6?a.tabs[p]=[i(r,e),i(r,e+2),i(r,e+4)]:a.ctype==3&&(a.tabs[p]=r[e]);else if(p=="IEND")break;e+=d;var y=n.readUint(r,e);e+=4}if(l!=0){var v=a.frames[a.frames.length-1];v.data=_.decode._decompress(a,f.slice(0,l),v.rect.width,v.rect.height),l=0}return a.data=_.decode._decompress(a,s,a.width,a.height),delete a.compress,delete a.interlace,delete a.filter,a};_.decode._decompress=function(t,r,e,n){var s=Date.now(),i=_.decode._getBPP(t),o=Math.ceil(e*i/8),a=new Uint8Array((o+1+t.interlace)*n);r=_.decode._inflate(r,a);var s=Date.now();return t.interlace==0?r=_.decode._filterZero(r,t,0,e,n):t.interlace==1&&(r=_.decode._readInterlace(r,t)),r};_.decode._inflate=function(t,r){var e=_.inflateRaw(new Uint8Array(t.buffer,2,t.length-6),r);return e};_.inflateRaw=(function(){var t={};return t.H={},t.H.N=function(r,e){var n=Uint8Array,i=0,o=0,a=0,s=0,u=0,f=0,l=0,c=0,h=0,d,p;if(r[0]==3&&r[1]==0)return e||new n(0);var v=t.H,m=v.b,g=v.e,x=v.R,F=v.n,C=v.A,D=v.Z,A=v.m,T=e==null;for(T&&(e=new n(r.length>>>2<<3));i==0;){if(i=m(r,h,1),o=m(r,h+1,2),h+=3,o==0){(h&7)!=0&&(h+=8-(h&7));var R=(h>>>3)+4,N=r[R-4]|r[R-3]<<8;T&&(e=t.H.W(e,c+N)),e.set(new n(r.buffer,r.byteOffset+R,N),c),h=R+N<<3,c+=N;continue}if(T&&(e=t.H.W(e,c+(1<<17))),o==1&&(d=A.J,p=A.h,f=511,l=31),o==2){a=g(r,h,5)+257,s=g(r,h+5,5)+1,u=g(r,h+10,4)+4,h+=14;for(var k=h,O=1,y=0;y<38;y+=2)A.Q[y]=0,A.Q[y+1]=0;for(var y=0;y<u;y++){var B=g(r,h+y*3,3);A.Q[(A.X[y]<<1)+1]=B,B>O&&(O=B)}h+=3*u,F(A.Q,O),C(A.Q,O,A.u),d=A.w,p=A.d,h=x(A.u,(1<<O)-1,a+s,r,h,A.v);var G=v.V(A.v,0,a,A.C);f=(1<<G)-1;var M=v.V(A.v,a,s,A.D);l=(1<<M)-1,F(A.C,G),C(A.C,G,d),F(A.D,M),C(A.D,M,p)}for(;;){var J=d[D(r,h)&f];h+=J&15;var L=J>>>4;if(!(L>>>8))e[c++]=L;else{if(L==256)break;var et=c+L-254;if(L>264){var j=A.q[L-257];et=c+(j>>>3)+g(r,h,j&7),h+=j&7}var U=p[D(r,h)&l];h+=U&15;var at=U>>>4,Q=A.c[at],Y=(Q>>>4)+m(r,h,Q&15);for(h+=Q&15;c<et;)e[c]=e[c++-Y],e[c]=e[c++-Y],e[c]=e[c++-Y],e[c]=e[c++-Y];c=et}}}return e.length==c?e:e.slice(0,c)},t.H.W=function(r,e){var n=r.length;if(e<=n)return r;var i=new Uint8Array(n<<1);return i.set(r,0),i},t.H.R=function(r,e,n,i,o,a){for(var s=t.H.e,u=t.H.Z,f=0;f<n;){var l=r[u(i,o)&e];o+=l&15;var c=l>>>4;if(c<=15)a[f]=c,f++;else{var h=0,d=0;c==16?(d=3+s(i,o,2),o+=2,h=a[f-1]):c==17?(d=3+s(i,o,3),o+=3):c==18&&(d=11+s(i,o,7),o+=7);for(var p=f+d;f<p;)a[f]=h,f++}}return o},t.H.V=function(r,e,n,i){for(var o=0,a=0,s=i.length>>>1;a<n;){var u=r[a+e];i[a<<1]=0,i[(a<<1)+1]=u,u>o&&(o=u),a++}for(;a<s;)i[a<<1]=0,i[(a<<1)+1]=0,a++;return o},t.H.n=function(r,e){for(var n=t.H.m,i=r.length,o,a,s,u,f,l=n.j,u=0;u<=e;u++)l[u]=0;for(u=1;u<i;u+=2)l[r[u]]++;var c=n.K;for(o=0,l[0]=0,a=1;a<=e;a++)o=o+l[a-1]<<1,c[a]=o;for(s=0;s<i;s+=2)f=r[s+1],f!=0&&(r[s]=c[f],c[f]++)},t.H.A=function(r,e,n){for(var i=r.length,o=t.H.m,a=o.r,s=0;s<i;s+=2)if(r[s+1]!=0)for(var u=s>>1,f=r[s+1],l=u<<4|f,c=e-f,h=r[s]<<c,d=h+(1<<c);h!=d;){var p=a[h]>>>15-e;n[p]=l,h++}},t.H.l=function(r,e){for(var n=t.H.m.r,i=15-e,o=0;o<r.length;o+=2){var a=r[o]<<e-r[o+1];r[o]=n[a]>>>i}},t.H.M=function(r,e,n){n=n<<(e&7);var i=e>>>3;r[i]|=n,r[i+1]|=n>>>8},t.H.I=function(r,e,n){n=n<<(e&7);var i=e>>>3;r[i]|=n,r[i+1]|=n>>>8,r[i+2]|=n>>>16},t.H.e=function(r,e,n){return(r[e>>>3]|r[(e>>>3)+1]<<8)>>>(e&7)&(1<<n)-1},t.H.b=function(r,e,n){return(r[e>>>3]|r[(e>>>3)+1]<<8|r[(e>>>3)+2]<<16)>>>(e&7)&(1<<n)-1},t.H.Z=function(r,e){return(r[e>>>3]|r[(e>>>3)+1]<<8|r[(e>>>3)+2]<<16)>>>(e&7)},t.H.i=function(r,e){return(r[e>>>3]|r[(e>>>3)+1]<<8|r[(e>>>3)+2]<<16|r[(e>>>3)+3]<<24)>>>(e&7)},t.H.m=(function(){var r=Uint16Array,e=Uint32Array;return{K:new r(16),j:new r(16),X:[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],S:[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258,999,999,999],T:[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0],q:new r(32),p:[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577,65535,65535],z:[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0],c:new e(32),J:new r(512),_:[],h:new r(32),$:[],w:new r(32768),C:[],v:[],d:new r(32768),D:[],u:new r(512),Q:[],r:new r(32768),s:new e(286),Y:new e(30),a:new e(19),t:new e(15e3),k:new r(65536),g:new r(32768)}})(),(function(){for(var r=t.H.m,e=32768,n=0;n<e;n++){var i=n;i=(i&2863311530)>>>1|(i&1431655765)<<1,i=(i&3435973836)>>>2|(i&858993459)<<2,i=(i&4042322160)>>>4|(i&252645135)<<4,i=(i&4278255360)>>>8|(i&16711935)<<8,r.r[n]=(i>>>16|i<<16)>>>17}function o(a,s,u){for(;s--!=0;)a.push(0,u)}for(var n=0;n<32;n++)r.q[n]=r.S[n]<<3|r.T[n],r.c[n]=r.p[n]<<4|r.z[n];o(r._,144,8),o(r._,112,9),o(r._,24,7),o(r._,8,8),t.H.n(r._,9),t.H.A(r._,9,r.J),t.H.l(r._,9),o(r.$,32,5),t.H.n(r.$,5),t.H.A(r.$,5,r.h),t.H.l(r.$,5),o(r.Q,19,0),o(r.C,286,0),o(r.D,30,0),o(r.v,320,0)})(),t.H.N})();_.decode._readInterlace=function(t,r){for(var e=r.width,n=r.height,i=_.decode._getBPP(r),o=i>>3,a=Math.ceil(e*i/8),s=new Uint8Array(n*a),u=0,f=[0,0,4,0,2,0,1],l=[0,4,0,2,0,1,0],c=[8,8,8,4,4,2,2],h=[8,8,4,4,2,2,1],d=0;d<7;){for(var p=c[d],v=h[d],m=0,g=0,x=f[d];x<n;)x+=p,g++;for(var F=l[d];F<e;)F+=v,m++;var C=Math.ceil(m*i/8);_.decode._filterZero(t,r,u,m,g);for(var D=0,A=f[d];A<n;){for(var T=l[d],R=u+D*C<<3;T<e;){if(i==1){var N=t[R>>3];N=N>>7-(R&7)&1,s[A*a+(T>>3)]|=N<<7-((T&7)<<0)}if(i==2){var N=t[R>>3];N=N>>6-(R&7)&3,s[A*a+(T>>2)]|=N<<6-((T&3)<<1)}if(i==4){var N=t[R>>3];N=N>>4-(R&7)&15,s[A*a+(T>>1)]|=N<<4-((T&1)<<2)}if(i>=8)for(var k=A*a+T*o,O=0;O<o;O++)s[k+O]=t[(R>>3)+O];R+=i,T+=v}D++,A+=p}m*g!=0&&(u+=g*(1+C)),d=d+1}return s};_.decode._getBPP=function(t){var r=[1,null,3,1,2,null,4][t.ctype];return r*t.depth};_.decode._filterZero=function(t,r,e,n,i){var o=_.decode._getBPP(r),a=Math.ceil(n*o/8),s=_.decode._paeth;o=Math.ceil(o/8);var u=0,f=1,l=t[e],c=0;if(l>1&&(t[e]=[0,0,1][l-2]),l==3)for(c=o;c<a;c++)t[c+1]=t[c+1]+(t[c+1-o]>>>1)&255;for(var h=0;h<i;h++)if(u=e+h*a,f=u+h+1,l=t[f-1],c=0,l==0)for(;c<a;c++)t[u+c]=t[f+c];else if(l==1){for(;c<o;c++)t[u+c]=t[f+c];for(;c<a;c++)t[u+c]=t[f+c]+t[u+c-o]}else if(l==2)for(;c<a;c++)t[u+c]=t[f+c]+t[u+c-a];else if(l==3){for(;c<o;c++)t[u+c]=t[f+c]+(t[u+c-a]>>>1);for(;c<a;c++)t[u+c]=t[f+c]+(t[u+c-a]+t[u+c-o]>>>1)}else{for(;c<o;c++)t[u+c]=t[f+c]+s(0,t[u+c-a],0);for(;c<a;c++)t[u+c]=t[f+c]+s(t[u+c-o],t[u+c-a],t[u+c-o-a])}return t};_.decode._paeth=function(t,r,e){var n=t+r-e,i=n-t,o=n-r,a=n-e;return i*i<=o*o&&i*i<=a*a?t:o*o<=a*a?r:e};_.decode._IHDR=function(t,r,e){var n=_._bin;e.width=n.readUint(t,r),r+=4,e.height=n.readUint(t,r),r+=4,e.depth=t[r],r++,e.ctype=t[r],r++,e.compress=t[r],r++,e.filter=t[r],r++,e.interlace=t[r],r++};_._bin={nextZero:function(t,r){for(;t[r]!=0;)r++;return r},readUshort:function(t,r){return t[r]<<8|t[r+1]},writeUshort:function(t,r,e){t[r]=e>>8&255,t[r+1]=e&255},readUint:function(t,r){return t[r]*(256*256*256)+(t[r+1]<<16|t[r+2]<<8|t[r+3])},writeUint:function(t,r,e){t[r]=e>>24&255,t[r+1]=e>>16&255,t[r+2]=e>>8&255,t[r+3]=e&255},readASCII:function(t,r,e){for(var n="",i=0;i<e;i++)n+=String.fromCharCode(t[r+i]);return n},writeASCII:function(t,r,e){for(var n=0;n<e.length;n++)t[r+n]=e.charCodeAt(n)},readBytes:function(t,r,e){for(var n=[],i=0;i<e;i++)n.push(t[r+i]);return n},pad:function(t){return t.length<2?"0"+t:t},readUTF8:function(t,r,e){for(var n="",i,o=0;o<e;o++)n+="%"+_._bin.pad(t[r+o].toString(16));try{i=decodeURIComponent(n)}catch{return _._bin.readASCII(t,r,e)}return i}};_._copyTile=function(t,r,e,n,i,o,a,s,u){for(var f=Math.min(r,i),l=Math.min(e,o),c=0,h=0,d=0;d<l;d++)for(var p=0;p<f;p++)if(a>=0&&s>=0?(c=d*r+p<<2,h=(s+d)*i+a+p<<2):(c=(-s+d)*r-a+p<<2,h=d*i+p<<2),u==0)n[h]=t[c],n[h+1]=t[c+1],n[h+2]=t[c+2],n[h+3]=t[c+3];else if(u==1){var v=t[c+3]*.00392156862745098,m=t[c]*v,g=t[c+1]*v,x=t[c+2]*v,F=n[h+3]*(1/255),C=n[h]*F,D=n[h+1]*F,A=n[h+2]*F,T=1-v,R=v+F*T,N=R==0?0:1/R;n[h+3]=255*R,n[h+0]=(m+C*T)*N,n[h+1]=(g+D*T)*N,n[h+2]=(x+A*T)*N}else if(u==2){var v=t[c+3],m=t[c],g=t[c+1],x=t[c+2],F=n[h+3],C=n[h],D=n[h+1],A=n[h+2];v==F&&m==C&&g==D&&x==A?(n[h]=0,n[h+1]=0,n[h+2]=0,n[h+3]=0):(n[h]=m,n[h+1]=g,n[h+2]=x,n[h+3]=v)}else if(u==3){var v=t[c+3],m=t[c],g=t[c+1],x=t[c+2],F=n[h+3],C=n[h],D=n[h+1],A=n[h+2];if(v==F&&m==C&&g==D&&x==A)continue;if(v<220&&F>20)return!1}return!0};_.encode=function(t,r,e,n,i,o,a){n==null&&(n=0),a==null&&(a=!1);var s=_.encode.compress(t,r,e,n,[!1,!1,!1,0,a]);return _.encode.compressPNG(s,-1),_.encode._main(s,r,e,i,o)};_.encodeLL=function(t,r,e,n,i,o,a,s){for(var u={ctype:0+(n==1?0:2)+(i==0?0:4),depth:o,frames:[]},f=Date.now(),l=(n+i)*o,c=l*r,h=0;h<t.length;h++)u.frames.push({rect:{x:0,y:0,width:r,height:e},img:new Uint8Array(t[h]),blend:0,dispose:1,bpp:Math.ceil(l/8),bpl:Math.ceil(c/8)});_.encode.compressPNG(u,0,!0);var d=_.encode._main(u,r,e,a,s);return d};_.encode._main=function(t,r,e,n,i){i==null&&(i={});var o=_.crc.crc,a=_._bin.writeUint,s=_._bin.writeUshort,u=_._bin.writeASCII,f=8,l=t.frames.length>1,c=!1,h=33+(l?20:0);if(i.sRGB!=null&&(h+=13),i.pHYs!=null&&(h+=21),t.ctype==3){for(var d=t.plte.length,p=0;p<d;p++)t.plte[p]>>>24!=255&&(c=!0);h+=8+d*3+4+(c?8+d*1+4:0)}for(var v=0;v<t.frames.length;v++){var m=t.frames[v];l&&(h+=38),h+=m.cimg.length+12,v!=0&&(h+=4)}h+=12;for(var g=new Uint8Array(h),x=[137,80,78,71,13,10,26,10],p=0;p<8;p++)g[p]=x[p];if(a(g,f,13),f+=4,u(g,f,"IHDR"),f+=4,a(g,f,r),f+=4,a(g,f,e),f+=4,g[f]=t.depth,f++,g[f]=t.ctype,f++,g[f]=0,f++,g[f]=0,f++,g[f]=0,f++,a(g,f,o(g,f-17,17)),f+=4,i.sRGB!=null&&(a(g,f,1),f+=4,u(g,f,"sRGB"),f+=4,g[f]=i.sRGB,f++,a(g,f,o(g,f-5,5)),f+=4),i.pHYs!=null&&(a(g,f,9),f+=4,u(g,f,"pHYs"),f+=4,a(g,f,i.pHYs[0]),f+=4,a(g,f,i.pHYs[1]),f+=4,g[f]=i.pHYs[2],f++,a(g,f,o(g,f-13,13)),f+=4),l&&(a(g,f,8),f+=4,u(g,f,"acTL"),f+=4,a(g,f,t.frames.length),f+=4,a(g,f,i.loop!=null?i.loop:0),f+=4,a(g,f,o(g,f-12,12)),f+=4),t.ctype==3){var d=t.plte.length;a(g,f,d*3),f+=4,u(g,f,"PLTE"),f+=4;for(var p=0;p<d;p++){var F=p*3,C=t.plte[p],D=C&255,A=C>>>8&255,T=C>>>16&255;g[f+F+0]=D,g[f+F+1]=A,g[f+F+2]=T}if(f+=d*3,a(g,f,o(g,f-d*3-4,d*3+4)),f+=4,c){a(g,f,d),f+=4,u(g,f,"tRNS"),f+=4;for(var p=0;p<d;p++)g[f+p]=t.plte[p]>>>24&255;f+=d,a(g,f,o(g,f-d-4,d+4)),f+=4}}for(var R=0,v=0;v<t.frames.length;v++){var m=t.frames[v];l&&(a(g,f,26),f+=4,u(g,f,"fcTL"),f+=4,a(g,f,R++),f+=4,a(g,f,m.rect.width),f+=4,a(g,f,m.rect.height),f+=4,a(g,f,m.rect.x),f+=4,a(g,f,m.rect.y),f+=4,s(g,f,n[v]),f+=2,s(g,f,1e3),f+=2,g[f]=m.dispose,f++,g[f]=m.blend,f++,a(g,f,o(g,f-30,30)),f+=4);var N=m.cimg,d=N.length;a(g,f,d+(v==0?0:4)),f+=4;var k=f;u(g,f,v==0?"IDAT":"fdAT"),f+=4,v!=0&&(a(g,f,R++),f+=4),g.set(N,f),f+=d,a(g,f,o(g,k,f-k)),f+=4}return a(g,f,0),f+=4,u(g,f,"IEND"),f+=4,a(g,f,o(g,f-4,4)),f+=4,g.buffer};_.encode.compressPNG=function(t,r,e){for(var n=0;n<t.frames.length;n++){var i=t.frames[n],o=i.rect.width,a=i.rect.height,s=new Uint8Array(a*i.bpl+a);i.cimg=_.encode._filterZero(i.img,a,i.bpp,i.bpl,s,r,e)}};_.encode.compress=function(t,r,e,n,i){for(var o=i[0],a=i[1],s=i[2],u=i[3],f=i[4],l=6,c=8,h=255,d=0;d<t.length;d++)for(var p=new Uint8Array(t[d]),v=p.length,m=0;m<v;m+=4)h&=p[m+3];var g=h!=255,x=_.encode.framize(t,r,e,o,a,s),F={},C=[],D=[];if(n!=0){for(var A=[],m=0;m<x.length;m++)A.push(x[m].img.buffer);for(var T=_.encode.concatRGBA(A),R=_.quantize(T,n),N=0,k=new Uint8Array(R.abuf),m=0;m<x.length;m++){var O=x[m].img,y=O.length;D.push(new Uint8Array(R.inds.buffer,N>>2,y>>2));for(var d=0;d<y;d+=4)O[d]=k[N+d],O[d+1]=k[N+d+1],O[d+2]=k[N+d+2],O[d+3]=k[N+d+3];N+=y}for(var m=0;m<R.plte.length;m++)C.push(R.plte[m].est.rgba)}else for(var d=0;d<x.length;d++){var B=x[d],G=new Uint32Array(B.img.buffer),M=B.rect.width,v=G.length,J=new Uint8Array(v);D.push(J);for(var m=0;m<v;m++){var L=G[m];if(m!=0&&L==G[m-1])J[m]=J[m-1];else if(m>M&&L==G[m-M])J[m]=J[m-M];else{var et=F[L];if(et==null&&(F[L]=et=C.length,C.push(L),C.length>=300))break;J[m]=et}}}var j=C.length;j<=256&&f==!1&&(j<=2?c=1:j<=4?c=2:j<=16?c=4:c=8,c=Math.max(c,u));for(var d=0;d<x.length;d++){var B=x[d],U=B.rect.x,at=B.rect.y,M=B.rect.width,Q=B.rect.height,Y=B.img,zt=new Uint32Array(Y.buffer),Nt=4*M,xt=4;if(j<=256&&f==!1){Nt=Math.ceil(c*M/8);for(var yt=new Uint8Array(Nt*Q),Ut=D[d],At=0;At<Q;At++){var m=At*Nt,Vt=At*M;if(c==8)for(var St=0;St<M;St++)yt[m+St]=Ut[Vt+St];else if(c==4)for(var St=0;St<M;St++)yt[m+(St>>1)]|=Ut[Vt+St]<<4-(St&1)*4;else if(c==2)for(var St=0;St<M;St++)yt[m+(St>>2)]|=Ut[Vt+St]<<6-(St&3)*2;else if(c==1)for(var St=0;St<M;St++)yt[m+(St>>3)]|=Ut[Vt+St]<<7-(St&7)*1}Y=yt,l=3,xt=1}else if(g==!1&&x.length==1){for(var yt=new Uint8Array(M*Q*3),b=M*Q,m=0;m<b;m++){var O=m*3,H=m*4;yt[O]=Y[H],yt[O+1]=Y[H+1],yt[O+2]=Y[H+2]}Y=yt,l=2,xt=3,Nt=3*M}B.img=Y,B.bpl=Nt,B.bpp=xt}return{ctype:l,depth:c,plte:C,frames:x}};_.encode.framize=function(t,r,e,n,i,o){for(var a=[],s=0;s<t.length;s++){var u=new Uint8Array(t[s]),f=new Uint32Array(u.buffer),l,c=0,h=0,d=r,p=e,v=n?1:0;if(s!=0){for(var m=o||n||s==1||a[s-2].dispose!=0?1:2,g=0,x=1e9,F=0;F<m;F++){for(var B=new Uint8Array(t[s-1-F]),C=new Uint32Array(t[s-1-F]),D=r,A=e,T=-1,R=-1,N=0;N<e;N++)for(var k=0;k<r;k++){var O=N*r+k;f[O]!=C[O]&&(k<D&&(D=k),k>T&&(T=k),N<A&&(A=N),N>R&&(R=N))}T==-1&&(D=A=T=R=0),i&&((D&1)==1&&D--,(A&1)==1&&A--);var y=(T-D+1)*(R-A+1);y<x&&(x=y,g=F,c=D,h=A,d=T-D+1,p=R-A+1)}var B=new Uint8Array(t[s-1-g]);g==1&&(a[s-1].dispose=2),l=new Uint8Array(d*p*4),_._copyTile(B,r,e,l,d,p,-c,-h,0),v=_._copyTile(u,r,e,l,d,p,-c,-h,3)?1:0,v==1?_.encode._prepareDiff(u,r,e,l,{x:c,y:h,width:d,height:p}):_._copyTile(u,r,e,l,d,p,-c,-h,0)}else l=u.slice(0);a.push({rect:{x:c,y:h,width:d,height:p},img:l,blend:v,dispose:0})}if(n)for(var s=0;s<a.length;s++){var G=a[s];if(G.blend!=1){var M=G.rect,J=a[s-1].rect,L=Math.min(M.x,J.x),et=Math.min(M.y,J.y),j=Math.max(M.x+M.width,J.x+J.width),U=Math.max(M.y+M.height,J.y+J.height),at={x:L,y:et,width:j-L,height:U-et};a[s-1].dispose=1,s-1!=0&&_.encode._updateFrame(t,r,e,a,s-1,at,i),_.encode._updateFrame(t,r,e,a,s,at,i)}}var Q=0;if(t.length!=1)for(var O=0;O<a.length;O++){var G=a[O];Q+=G.rect.width*G.rect.height}return a};_.encode._updateFrame=function(t,r,e,n,i,o,a){for(var s=Uint8Array,u=Uint32Array,f=new s(t[i-1]),l=new u(t[i-1]),c=i+1<t.length?new s(t[i+1]):null,h=new s(t[i]),d=new u(h.buffer),p=r,v=e,m=-1,g=-1,x=0;x<o.height;x++)for(var F=0;F<o.width;F++){var C=o.x+F,D=o.y+x,A=D*r+C,T=d[A];T==0||n[i-1].dispose==0&&l[A]==T&&(c==null||c[A*4+3]!=0)||(C<p&&(p=C),C>m&&(m=C),D<v&&(v=D),D>g&&(g=D))}m==-1&&(p=v=m=g=0),a&&((p&1)==1&&p--,(v&1)==1&&v--),o={x:p,y:v,width:m-p+1,height:g-v+1};var R=n[i];R.rect=o,R.blend=1,R.img=new Uint8Array(o.width*o.height*4),n[i-1].dispose==0?(_._copyTile(f,r,e,R.img,o.width,o.height,-o.x,-o.y,0),_.encode._prepareDiff(h,r,e,R.img,o)):_._copyTile(h,r,e,R.img,o.width,o.height,-o.x,-o.y,0)};_.encode._prepareDiff=function(t,r,e,n,i){_._copyTile(t,r,e,n,i.width,i.height,-i.x,-i.y,2)};_.encode._filterZero=function(t,r,e,n,i,o,a){var s=[],u=[0,1,2,3,4];o!=-1?u=[o]:(r*n>5e5||e==1)&&(u=[0]);var f;a&&(f={level:0});for(var l=a&&UZIP!=null?UZIP:fh.default,c=0;c<u.length;c++){for(var h=0;h<r;h++)_.encode._filterLine(i,t,h,n,e,u[c]);s.push(l.deflate(i,f))}for(var d,p=1e9,c=0;c<s.length;c++)s[c].length<p&&(d=c,p=s[c].length);return s[d]};_.encode._filterLine=function(t,r,e,n,i,o){var a=e*n,s=a+e,u=_.decode._paeth;if(t[s]=o,s++,o==0)if(n<500)for(var f=0;f<n;f++)t[s+f]=r[a+f];else t.set(new Uint8Array(r.buffer,a,n),s);else if(o==1){for(var f=0;f<i;f++)t[s+f]=r[a+f];for(var f=i;f<n;f++)t[s+f]=r[a+f]-r[a+f-i]+256&255}else if(e==0){for(var f=0;f<i;f++)t[s+f]=r[a+f];if(o==2)for(var f=i;f<n;f++)t[s+f]=r[a+f];if(o==3)for(var f=i;f<n;f++)t[s+f]=r[a+f]-(r[a+f-i]>>1)+256&255;if(o==4)for(var f=i;f<n;f++)t[s+f]=r[a+f]-u(r[a+f-i],0,0)+256&255}else{if(o==2)for(var f=0;f<n;f++)t[s+f]=r[a+f]+256-r[a+f-n]&255;if(o==3){for(var f=0;f<i;f++)t[s+f]=r[a+f]+256-(r[a+f-n]>>1)&255;for(var f=i;f<n;f++)t[s+f]=r[a+f]+256-(r[a+f-n]+r[a+f-i]>>1)&255}if(o==4){for(var f=0;f<i;f++)t[s+f]=r[a+f]+256-u(0,r[a+f-n],0)&255;for(var f=i;f<n;f++)t[s+f]=r[a+f]+256-u(r[a+f-i],r[a+f-n],r[a+f-i-n])&255}}};_.crc={table:(function(){for(var t=new Uint32Array(256),r=0;r<256;r++){for(var e=r,n=0;n<8;n++)e&1?e=3988292384^e>>>1:e=e>>>1;t[r]=e}return t})(),update:function(t,r,e,n){for(var i=0;i<n;i++)t=_.crc.table[(t^r[e+i])&255]^t>>>8;return t},crc:function(t,r,e){return _.crc.update(4294967295,t,r,e)^4294967295}};_.quantize=function(t,r){for(var e=new Uint8Array(t),n=e.slice(0),i=new Uint32Array(n.buffer),o=_.quantize.getKDtree(n,r),a=o[0],s=o[1],u=_.quantize.planeDst,f=e,l=i,c=f.length,h=new Uint8Array(e.length>>2),d=0;d<c;d+=4){var p=f[d]*.00392156862745098,v=f[d+1]*(1/255),m=f[d+2]*(1/255),g=f[d+3]*(1/255),x=_.quantize.getNearest(a,p,v,m,g);h[d>>2]=x.ind,l[d>>2]=x.est.rgba}return{abuf:n.buffer,inds:h,plte:s}};_.quantize.getKDtree=function(t,r,e){e==null&&(e=1e-4);var n=new Uint32Array(t.buffer),i={i0:0,i1:t.length,bst:null,est:null,tdst:0,left:null,right:null};i.bst=_.quantize.stats(t,i.i0,i.i1),i.est=_.quantize.estats(i.bst);for(var o=[i];o.length<r;){for(var a=0,s=0,u=0;u<o.length;u++)o[u].est.L>a&&(a=o[u].est.L,s=u);if(a<e)break;var f=o[s],l=_.quantize.splitPixels(t,n,f.i0,f.i1,f.est.e,f.est.eMq255),c=f.i0>=l||f.i1<=l;if(c){f.est.L=0;continue}var h={i0:f.i0,i1:l,bst:null,est:null,tdst:0,left:null,right:null};h.bst=_.quantize.stats(t,h.i0,h.i1),h.est=_.quantize.estats(h.bst);var d={i0:l,i1:f.i1,bst:null,est:null,tdst:0,left:null,right:null};d.bst={R:[],m:[],N:f.bst.N-h.bst.N};for(var u=0;u<16;u++)d.bst.R[u]=f.bst.R[u]-h.bst.R[u];for(var u=0;u<4;u++)d.bst.m[u]=f.bst.m[u]-h.bst.m[u];d.est=_.quantize.estats(d.bst),f.left=h,f.right=d,o[s]=h,o.push(d)}o.sort(function(p,v){return v.bst.N-p.bst.N});for(var u=0;u<o.length;u++)o[u].ind=u;return[i,o]};_.quantize.getNearest=function(t,r,e,n,i){if(t.left==null)return t.tdst=_.quantize.dist(t.est.q,r,e,n,i),t;var o=_.quantize.planeDst(t.est,r,e,n,i),a=t.left,s=t.right;o>0&&(a=t.right,s=t.left);var u=_.quantize.getNearest(a,r,e,n,i);if(u.tdst<=o*o)return u;var f=_.quantize.getNearest(s,r,e,n,i);return f.tdst<u.tdst?f:u};_.quantize.planeDst=function(t,r,e,n,i){var o=t.e;return o[0]*r+o[1]*e+o[2]*n+o[3]*i-t.eMq};_.quantize.dist=function(t,r,e,n,i){var o=r-t[0],a=e-t[1],s=n-t[2],u=i-t[3];return o*o+a*a+s*s+u*u};_.quantize.splitPixels=function(t,r,e,n,i,o){var a=_.quantize.vecDot;n-=4;for(var s=0;e<n;){for(;a(t,e,i)<=o;)e+=4;for(;a(t,n,i)>o;)n-=4;if(e>=n)break;var u=r[e>>2];r[e>>2]=r[n>>2],r[n>>2]=u,e+=4,n-=4}for(;a(t,e,i)>o;)e-=4;return e+4};_.quantize.vecDot=function(t,r,e){return t[r]*e[0]+t[r+1]*e[1]+t[r+2]*e[2]+t[r+3]*e[3]};_.quantize.stats=function(t,r,e){for(var n=[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],i=[0,0,0,0],o=e-r>>2,a=r;a<e;a+=4){var s=t[a]*.00392156862745098,u=t[a+1]*(1/255),f=t[a+2]*(1/255),l=t[a+3]*(1/255);i[0]+=s,i[1]+=u,i[2]+=f,i[3]+=l,n[0]+=s*s,n[1]+=s*u,n[2]+=s*f,n[3]+=s*l,n[5]+=u*u,n[6]+=u*f,n[7]+=u*l,n[10]+=f*f,n[11]+=f*l,n[15]+=l*l}return n[4]=n[1],n[8]=n[2],n[9]=n[6],n[12]=n[3],n[13]=n[7],n[14]=n[11],{R:n,m:i,N:o}};_.quantize.estats=function(t){var r=t.R,e=t.m,n=t.N,i=e[0],o=e[1],a=e[2],s=e[3],u=n==0?0:1/n,f=[r[0]-i*i*u,r[1]-i*o*u,r[2]-i*a*u,r[3]-i*s*u,r[4]-o*i*u,r[5]-o*o*u,r[6]-o*a*u,r[7]-o*s*u,r[8]-a*i*u,r[9]-a*o*u,r[10]-a*a*u,r[11]-a*s*u,r[12]-s*i*u,r[13]-s*o*u,r[14]-s*a*u,r[15]-s*s*u],l=f,c=_.M4,h=[.5,.5,.5,.5],d=0,p=0;if(n!=0)for(var v=0;v<10&&(h=c.multVec(l,h),p=Math.sqrt(c.dot(h,h)),h=c.sml(1/p,h),!(Math.abs(p-d)<1e-9));v++)d=p;var m=[i*u,o*u,a*u,s*u],g=c.dot(c.sml(255,m),h);return{Cov:f,q:m,e:h,L:d,eMq255:g,eMq:c.dot(h,m),rgba:(Math.round(255*m[3])<<24|Math.round(255*m[2])<<16|Math.round(255*m[1])<<8|Math.round(255*m[0])<<0)>>>0}};_.M4={multVec:function(t,r){return[t[0]*r[0]+t[1]*r[1]+t[2]*r[2]+t[3]*r[3],t[4]*r[0]+t[5]*r[1]+t[6]*r[2]+t[7]*r[3],t[8]*r[0]+t[9]*r[1]+t[10]*r[2]+t[11]*r[3],t[12]*r[0]+t[13]*r[1]+t[14]*r[2]+t[15]*r[3]]},dot:function(t,r){return t[0]*r[0]+t[1]*r[1]+t[2]*r[2]+t[3]*r[3]},sml:function(t,r){return[t*r[0],t*r[1],t*r[2],t*r[3]]}};_.encode.concatRGBA=function(t){for(var r=0,e=0;e<t.length;e++)r+=t[e].byteLength;for(var n=new Uint8Array(r),i=0,e=0;e<t.length;e++){for(var o=new Uint8Array(t[e]),a=o.length,s=0;s<a;s+=4){var u=o[s],f=o[s+1],l=o[s+2],c=o[s+3];c==0&&(u=f=l=0),n[i+s]=u,n[i+s+1]=f,n[i+s+2]=l,n[i+s+3]=c}i+=a}return n.buffer};var Qs=_;var Nm=function(t){if(t===0)return sn.Greyscale;if(t===2)return sn.Truecolour;if(t===3)return sn.IndexedColour;if(t===4)return sn.GreyscaleWithAlpha;if(t===6)return sn.TruecolourWithAlpha;throw new Error("Unknown color type: "+t)},jm=function(t){for(var r=Math.floor(t.length/4),e=new Uint8Array(r*3),n=new Uint8Array(r*1),i=0,o=0,a=0;i<t.length;)e[o++]=t[i++],e[o++]=t[i++],e[o++]=t[i++],n[a++]=t[i++];return{rgbChannel:e,alphaChannel:n}},sn;(function(t){t.Greyscale="Greyscale",t.Truecolour="Truecolour",t.IndexedColour="IndexedColour",t.GreyscaleWithAlpha="GreyscaleWithAlpha",t.TruecolourWithAlpha="TruecolourWithAlpha"})(sn||(sn={}));var uh=(function(){function t(r){var e=Qs.decode(r),n=Qs.toRGBA8(e);if(n.length>1)throw new Error("Animated PNGs are not supported");var i=new Uint8Array(n[0]),o=jm(i),a=o.rgbChannel,s=o.alphaChannel;this.rgbChannel=a;var u=s.some(function(f){return f<255});u&&(this.alphaChannel=s),this.type=Nm(e.ctype),this.width=e.width,this.height=e.height,this.bitsPerComponent=8}return t.load=function(r){return new t(r)},t})();var Um=(function(){function t(r){this.image=r,this.bitsPerComponent=r.bitsPerComponent,this.width=r.width,this.height=r.height,this.colorSpace="DeviceRGB"}return t.for=function(r){return st(this,void 0,void 0,function(){var e;return ft(this,function(n){return e=uh.load(r),[2,new t(e)]})})},t.prototype.embedIntoContext=function(r,e){return st(this,void 0,void 0,function(){var n,i;return ft(this,function(o){return n=this.embedAlphaChannel(r),i=r.flateStream(this.image.rgbChannel,{Type:"XObject",Subtype:"Image",BitsPerComponent:this.image.bitsPerComponent,Width:this.image.width,Height:this.image.height,ColorSpace:this.colorSpace,SMask:n}),e?(r.assign(e,i),[2,e]):[2,r.register(i)]})})},t.prototype.embedAlphaChannel=function(r){if(this.image.alphaChannel){var e=r.flateStream(this.image.alphaChannel,{Type:"XObject",Subtype:"Image",Height:this.image.height,Width:this.image.width,BitsPerComponent:this.image.bitsPerComponent,ColorSpace:"DeviceGray",Decode:[0,1]});return r.register(e)}},t})(),Hi=Um;var Mm=(function(){function t(r,e,n){this.bytes=r,this.start=e||0,this.pos=this.start,this.end=e&&n?e+n:this.bytes.length}return Object.defineProperty(t.prototype,"length",{get:function(){return this.end-this.start},enumerable:!1,configurable:!0}),Object.defineProperty(t.prototype,"isEmpty",{get:function(){return this.length===0},enumerable:!1,configurable:!0}),t.prototype.getByte=function(){return this.pos>=this.end?-1:this.bytes[this.pos++]},t.prototype.getUint16=function(){var r=this.getByte(),e=this.getByte();return r===-1||e===-1?-1:(r<<8)+e},t.prototype.getInt32=function(){var r=this.getByte(),e=this.getByte(),n=this.getByte(),i=this.getByte();return(r<<24)+(e<<16)+(n<<8)+i},t.prototype.getBytes=function(r,e){e===void 0&&(e=!1);var n=this.bytes,i=this.pos,o=this.end;if(r){var s=i+r;s>o&&(s=o),this.pos=s;var a=n.subarray(i,s);return e?new Uint8ClampedArray(a):a}else{var a=n.subarray(i,o);return e?new Uint8ClampedArray(a):a}},t.prototype.peekByte=function(){var r=this.getByte();return this.pos--,r},t.prototype.peekBytes=function(r,e){e===void 0&&(e=!1);var n=this.getBytes(r,e);return this.pos-=n.length,n},t.prototype.skip=function(r){r||(r=1),this.pos+=r},t.prototype.reset=function(){this.pos=this.start},t.prototype.moveStart=function(){this.start=this.pos},t.prototype.makeSubStream=function(r,e){return new t(this.bytes,r,e)},t.prototype.decode=function(){return this.bytes},t})(),ia=Mm;var Lm=new Uint8Array(0),Wm=(function(){function t(r){if(this.pos=0,this.bufferLength=0,this.eof=!1,this.buffer=Lm,this.minBufferLength=512,r)for(;this.minBufferLength<r;)this.minBufferLength*=2}return Object.defineProperty(t.prototype,"isEmpty",{get:function(){for(;!this.eof&&this.bufferLength===0;)this.readBlock();return this.bufferLength===0},enumerable:!1,configurable:!0}),t.prototype.getByte=function(){for(var r=this.pos;this.bufferLength<=r;){if(this.eof)return-1;this.readBlock()}return this.buffer[this.pos++]},t.prototype.getUint16=function(){var r=this.getByte(),e=this.getByte();return r===-1||e===-1?-1:(r<<8)+e},t.prototype.getInt32=function(){var r=this.getByte(),e=this.getByte(),n=this.getByte(),i=this.getByte();return(r<<24)+(e<<16)+(n<<8)+i},t.prototype.getBytes=function(r,e){e===void 0&&(e=!1);var n,i=this.pos;if(r){for(this.ensureBuffer(i+r),n=i+r;!this.eof&&this.bufferLength<n;)this.readBlock();var o=this.bufferLength;n>o&&(n=o)}else{for(;!this.eof;)this.readBlock();n=this.bufferLength}this.pos=n;var a=this.buffer.subarray(i,n);return e&&!(a instanceof Uint8ClampedArray)?new Uint8ClampedArray(a):a},t.prototype.peekByte=function(){var r=this.getByte();return this.pos--,r},t.prototype.peekBytes=function(r,e){e===void 0&&(e=!1);var n=this.getBytes(r,e);return this.pos-=n.length,n},t.prototype.skip=function(r){r||(r=1),this.pos+=r},t.prototype.reset=function(){this.pos=0},t.prototype.makeSubStream=function(r,e){for(var n=r+e;this.bufferLength<=n&&!this.eof;)this.readBlock();return new ia(this.buffer,r,e)},t.prototype.decode=function(){for(;!this.eof;)this.readBlock();return this.buffer.subarray(0,this.bufferLength)},t.prototype.readBlock=function(){throw new ue(this.constructor.name,"readBlock")},t.prototype.ensureBuffer=function(r){var e=this.buffer;if(r<=e.byteLength)return e;for(var n=this.minBufferLength;n<r;)n*=2;var i=new Uint8Array(n);return i.set(e),this.buffer=i},t})(),tr=Wm;var lh=function(t){return t===32||t===9||t===13||t===10},Vm=(function(t){V(r,t);function r(e,n){var i=t.call(this,n)||this;return i.stream=e,i.input=new Uint8Array(5),n&&(n=.8*n),i}return r.prototype.readBlock=function(){for(var e=126,n=122,i=-1,o=this.stream,a=o.getByte();lh(a);)a=o.getByte();if(a===i||a===e){this.eof=!0;return}var s=this.bufferLength,u,f;if(a===n){for(u=this.ensureBuffer(s+4),f=0;f<4;++f)u[s+f]=0;this.bufferLength+=4}else{var l=this.input;for(l[0]=a,f=1;f<5;++f){for(a=o.getByte();lh(a);)a=o.getByte();if(l[f]=a,a===i||a===e)break}if(u=this.ensureBuffer(s+f-1),this.bufferLength+=f-1,f<5){for(;f<5;++f)l[f]=117;this.eof=!0}var c=0;for(f=0;f<5;++f)c=c*85+(l[f]-33);for(f=3;f>=0;--f)u[s+f]=c&255,c>>=8}},r})(tr),ch=Vm;var qm=(function(t){V(r,t);function r(e,n){var i=t.call(this,n)||this;return i.stream=e,i.firstDigit=-1,n&&(n=.5*n),i}return r.prototype.readBlock=function(){var e=8e3,n=this.stream.getBytes(e);if(!n.length){this.eof=!0;return}for(var i=n.length+1>>1,o=this.ensureBuffer(this.bufferLength+i),a=this.bufferLength,s=this.firstDigit,u=0,f=n.length;u<f;u++){var l=n[u],c=void 0;if(l>=48&&l<=57)c=l&15;else if(l>=65&&l<=70||l>=97&&l<=102)c=(l&15)+9;else if(l===62){this.eof=!0;break}else continue;s<0?s=c:(o[a++]=s<<4|c,s=-1)}s>=0&&this.eof&&(o[a++]=s<<4,s=-1),this.firstDigit=s,this.bufferLength=a},r})(tr),hh=qm;var dh=new Int32Array([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),Gm=new Int32Array([3,4,5,6,7,8,9,10,65547,65549,65551,65553,131091,131095,131099,131103,196643,196651,196659,196667,262211,262227,262243,262259,327811,327843,327875,327907,258,258,258]),Hm=new Int32Array([1,2,3,4,65541,65543,131081,131085,196625,196633,262177,262193,327745,327777,393345,393409,459009,459137,524801,525057,590849,591361,657409,658433,724993,727041,794625,798721,868353,876545]),Km=[new Int32Array([459008,524368,524304,524568,459024,524400,524336,590016,459016,524384,524320,589984,524288,524416,524352,590048,459012,524376,524312,589968,459028,524408,524344,590032,459020,524392,524328,59e4,524296,524424,524360,590064,459010,524372,524308,524572,459026,524404,524340,590024,459018,524388,524324,589992,524292,524420,524356,590056,459014,524380,524316,589976,459030,524412,524348,590040,459022,524396,524332,590008,524300,524428,524364,590072,459009,524370,524306,524570,459025,524402,524338,590020,459017,524386,524322,589988,524290,524418,524354,590052,459013,524378,524314,589972,459029,524410,524346,590036,459021,524394,524330,590004,524298,524426,524362,590068,459011,524374,524310,524574,459027,524406,524342,590028,459019,524390,524326,589996,524294,524422,524358,590060,459015,524382,524318,589980,459031,524414,524350,590044,459023,524398,524334,590012,524302,524430,524366,590076,459008,524369,524305,524569,459024,524401,524337,590018,459016,524385,524321,589986,524289,524417,524353,590050,459012,524377,524313,589970,459028,524409,524345,590034,459020,524393,524329,590002,524297,524425,524361,590066,459010,524373,524309,524573,459026,524405,524341,590026,459018,524389,524325,589994,524293,524421,524357,590058,459014,524381,524317,589978,459030,524413,524349,590042,459022,524397,524333,590010,524301,524429,524365,590074,459009,524371,524307,524571,459025,524403,524339,590022,459017,524387,524323,589990,524291,524419,524355,590054,459013,524379,524315,589974,459029,524411,524347,590038,459021,524395,524331,590006,524299,524427,524363,590070,459011,524375,524311,524575,459027,524407,524343,590030,459019,524391,524327,589998,524295,524423,524359,590062,459015,524383,524319,589982,459031,524415,524351,590046,459023,524399,524335,590014,524303,524431,524367,590078,459008,524368,524304,524568,459024,524400,524336,590017,459016,524384,524320,589985,524288,524416,524352,590049,459012,524376,524312,589969,459028,524408,524344,590033,459020,524392,524328,590001,524296,524424,524360,590065,459010,524372,524308,524572,459026,524404,524340,590025,459018,524388,524324,589993,524292,524420,524356,590057,459014,524380,524316,589977,459030,524412,524348,590041,459022,524396,524332,590009,524300,524428,524364,590073,459009,524370,524306,524570,459025,524402,524338,590021,459017,524386,524322,589989,524290,524418,524354,590053,459013,524378,524314,589973,459029,524410,524346,590037,459021,524394,524330,590005,524298,524426,524362,590069,459011,524374,524310,524574,459027,524406,524342,590029,459019,524390,524326,589997,524294,524422,524358,590061,459015,524382,524318,589981,459031,524414,524350,590045,459023,524398,524334,590013,524302,524430,524366,590077,459008,524369,524305,524569,459024,524401,524337,590019,459016,524385,524321,589987,524289,524417,524353,590051,459012,524377,524313,589971,459028,524409,524345,590035,459020,524393,524329,590003,524297,524425,524361,590067,459010,524373,524309,524573,459026,524405,524341,590027,459018,524389,524325,589995,524293,524421,524357,590059,459014,524381,524317,589979,459030,524413,524349,590043,459022,524397,524333,590011,524301,524429,524365,590075,459009,524371,524307,524571,459025,524403,524339,590023,459017,524387,524323,589991,524291,524419,524355,590055,459013,524379,524315,589975,459029,524411,524347,590039,459021,524395,524331,590007,524299,524427,524363,590071,459011,524375,524311,524575,459027,524407,524343,590031,459019,524391,524327,589999,524295,524423,524359,590063,459015,524383,524319,589983,459031,524415,524351,590047,459023,524399,524335,590015,524303,524431,524367,590079]),9],Xm=[new Int32Array([327680,327696,327688,327704,327684,327700,327692,327708,327682,327698,327690,327706,327686,327702,327694,0,327681,327697,327689,327705,327685,327701,327693,327709,327683,327699,327691,327707,327687,327703,327695,0]),5],_m=(function(t){V(r,t);function r(e,n){var i=t.call(this,n)||this;i.stream=e;var o=e.getByte(),a=e.getByte();if(o===-1||a===-1)throw new Error("Invalid header in flate stream: "+o+", "+a);if((o&15)!==8)throw new Error("Unknown compression method in flate stream: "+o+", "+a);if(((o<<8)+a)%31!==0)throw new Error("Bad FCHECK in flate stream: "+o+", "+a);if(a&32)throw new Error("FDICT bit set in flate stream: "+o+", "+a);return i.codeSize=0,i.codeBuf=0,i}return r.prototype.readBlock=function(){var e,n,i=this.stream,o=this.getBits(3);if(o&1&&(this.eof=!0),o>>=1,o===0){var a=void 0;if((a=i.getByte())===-1)throw new Error("Bad block header in flate stream");var s=a;if((a=i.getByte())===-1)throw new Error("Bad block header in flate stream");if(s|=a<<8,(a=i.getByte())===-1)throw new Error("Bad block header in flate stream");var u=a;if((a=i.getByte())===-1)throw new Error("Bad block header in flate stream");if(u|=a<<8,u!==(~s&65535)&&(s!==0||u!==0))throw new Error("Bad uncompressed block length in flate stream");this.codeBuf=0,this.codeSize=0;var f=this.bufferLength;e=this.ensureBuffer(f+s);var l=f+s;if(this.bufferLength=l,s===0)i.peekByte()===-1&&(this.eof=!0);else for(var c=f;c<l;++c){if((a=i.getByte())===-1){this.eof=!0;break}e[c]=a}return}var h,d;if(o===1)h=Km,d=Xm;else if(o===2){var p=this.getBits(5)+257,v=this.getBits(5)+1,m=this.getBits(4)+4,g=new Uint8Array(dh.length),x=void 0;for(x=0;x<m;++x)g[dh[x]]=this.getBits(3);var F=this.generateHuffmanTable(g);n=0,x=0;for(var C=p+v,D=new Uint8Array(C),A=void 0,T=void 0,R=void 0;x<C;){var N=this.getCode(F);if(N===16)A=2,T=3,R=n;else if(N===17)A=3,T=3,R=n=0;else if(N===18)A=7,T=11,R=n=0;else{D[x++]=n=N;continue}for(var k=this.getBits(A)+T;k-- >0;)D[x++]=R}h=this.generateHuffmanTable(D.subarray(0,p)),d=this.generateHuffmanTable(D.subarray(p,C))}else throw new Error("Unknown block type in flate stream");e=this.buffer;for(var O=e?e.length:0,y=this.bufferLength;;){var B=this.getCode(h);if(B<256){y+1>=O&&(e=this.ensureBuffer(y+1),O=e.length),e[y++]=B;continue}if(B===256){this.bufferLength=y;return}B-=257,B=Gm[B];var G=B>>16;G>0&&(G=this.getBits(G)),n=(B&65535)+G,B=this.getCode(d),B=Hm[B],G=B>>16,G>0&&(G=this.getBits(G));var M=(B&65535)+G;y+n>=O&&(e=this.ensureBuffer(y+n),O=e.length);for(var J=0;J<n;++J,++y)e[y]=e[y-M]}},r.prototype.getBits=function(e){for(var n=this.stream,i=this.codeSize,o=this.codeBuf,a;i<e;){if((a=n.getByte())===-1)throw new Error("Bad encoding in flate stream");o|=a<<i,i+=8}return a=o&(1<<e)-1,this.codeBuf=o>>e,this.codeSize=i-=e,a},r.prototype.getCode=function(e){for(var n=this.stream,i=e[0],o=e[1],a=this.codeSize,s=this.codeBuf,u;a<o&&(u=n.getByte())!==-1;)s|=u<<a,a+=8;var f=i[s&(1<<o)-1];typeof i=="number"&&console.log("FLATE:",f);var l=f>>16,c=f&65535;if(l<1||a<l)throw new Error("Bad encoding in flate stream");return this.codeBuf=s>>l,this.codeSize=a-l,c},r.prototype.generateHuffmanTable=function(e){var n=e.length,i=0,o;for(o=0;o<n;++o)e[o]>i&&(i=e[o]);for(var a=1<<i,s=new Int32Array(a),u=1,f=0,l=2;u<=i;++u,f<<=1,l<<=1)for(var c=0;c<n;++c)if(e[c]===u){var h=0,d=f;for(o=0;o<u;++o)h=h<<1|d&1,d>>=1;for(o=h;o<a;o+=l)s[o]=u<<16|c;++f}return[s,i]},r})(tr),ph=_m;var Zm=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,n)||this;o.stream=e,o.cachedData=0,o.bitsCached=0;for(var a=4096,s={earlyChange:i,codeLength:9,nextCode:258,dictionaryValues:new Uint8Array(a),dictionaryLengths:new Uint16Array(a),dictionaryPrevCodes:new Uint16Array(a),currentSequence:new Uint8Array(a),currentSequenceLength:0},u=0;u<256;++u)s.dictionaryValues[u]=u,s.dictionaryLengths[u]=1;return o.lzwState=s,o}return r.prototype.readBlock=function(){var e=512,n=e*2,i=e,o,a,s,u=this.lzwState;if(u){var f=u.earlyChange,l=u.nextCode,c=u.dictionaryValues,h=u.dictionaryLengths,d=u.dictionaryPrevCodes,p=u.codeLength,v=u.prevCode,m=u.currentSequence,g=u.currentSequenceLength,x=0,F=this.bufferLength,C=this.ensureBuffer(this.bufferLength+n);for(o=0;o<e;o++){var D=this.readBits(p),A=g>0;if(!D||D<256)m[0]=D,g=1;else if(D>=258)if(D<l)for(g=h[D],a=g-1,s=D;a>=0;a--)m[a]=c[s],s=d[s];else m[g++]=m[0];else if(D===256){p=9,l=258,g=0;continue}else{this.eof=!0,delete this.lzwState;break}if(A&&(d[l]=v,h[l]=h[v]+1,c[l]=m[0],l++,p=l+f&l+f-1?p:Math.min(Math.log(l+f)/.6931471805599453+1,12)|0),v=D,x+=g,n<x){do n+=i;while(n<x);C=this.ensureBuffer(this.bufferLength+n)}for(a=0;a<g;a++)C[F++]=m[a]}u.nextCode=l,u.codeLength=p,u.prevCode=v,u.currentSequenceLength=g,this.bufferLength=F}},r.prototype.readBits=function(e){for(var n=this.bitsCached,i=this.cachedData;n<e;){var o=this.stream.getByte();if(o===-1)return this.eof=!0,null;i=i<<8|o,n+=8}return this.bitsCached=n-=e,this.cachedData=i,i>>>n&(1<<e)-1},r})(tr),vh=Zm;var Ym=(function(t){V(r,t);function r(e,n){var i=t.call(this,n)||this;return i.stream=e,i}return r.prototype.readBlock=function(){var e=this.stream.getBytes(2);if(!e||e.length<2||e[0]===128){this.eof=!0;return}var n,i=this.bufferLength,o=e[0];if(o<128){if(n=this.ensureBuffer(i+o+1),n[i++]=e[1],o>0){var a=this.stream.getBytes(o);n.set(a,i),i+=o}}else{o=257-o;var s=e[1];n=this.ensureBuffer(i+o+1);for(var u=0;u<o;u++)n[i++]=s}this.bufferLength=i},r})(tr),mh=Ym;var gh=function(t,r,e){if(r===w.of("FlateDecode"))return new ph(t);if(r===w.of("LZWDecode")){var n=1;if(e instanceof ot){var i=e.lookup(w.of("EarlyChange"));i instanceof nt&&(n=i.asNumber())}return new vh(t,void 0,n)}if(r===w.of("ASCII85Decode"))return new ch(t);if(r===w.of("ASCIIHexDecode"))return new hh(t);if(r===w.of("RunLengthDecode"))return new mh(t);throw new Ic(r.asString())},Ki=function(t){var r=t.dict,e=t.contents,n=new ia(e),i=r.lookup(w.of("Filter")),o=r.lookup(w.of("DecodeParms"));if(i instanceof w)n=gh(n,i,o);else if(i instanceof dt)for(var a=0,s=i.size();a<s;a++)n=gh(n,i.lookup(a,w),o&&o.lookupMaybe(a,ot));else if(i)throw new en([w,dt],i);return n};var Jm=function(t){var r=t.MediaBox(),e=r.lookup(2,nt).asNumber()-r.lookup(0,nt).asNumber(),n=r.lookup(3,nt).asNumber()-r.lookup(1,nt).asNumber();return{left:0,bottom:0,right:e,top:n}},Qm=function(t){return[1,0,0,1,-t.left,-t.bottom]},$m=(function(){function t(r,e,n){this.page=r;var i=e??Jm(r);this.width=i.right-i.left,this.height=i.top-i.bottom,this.boundingBox=i,this.transformationMatrix=n??Qm(i)}return t.for=function(r,e,n){return st(this,void 0,void 0,function(){return ft(this,function(i){return[2,new t(r,e,n)]})})},t.prototype.embedIntoContext=function(r,e){return st(this,void 0,void 0,function(){var n,i,o,a,s,u,f,l,c,h;return ft(this,function(d){if(n=this.page.normalizedEntries(),i=n.Contents,o=n.Resources,!i)throw new zc;return a=this.decodeContents(i),s=this.boundingBox,u=s.left,f=s.bottom,l=s.right,c=s.top,h=r.flateStream(a,{Type:"XObject",Subtype:"Form",FormType:1,BBox:[u,f,l,c],Matrix:this.transformationMatrix,Resources:o}),e?(r.assign(e,h),[2,e]):[2,r.register(h)]})})},t.prototype.decodeContents=function(r){for(var e=Uint8Array.of(S.Newline),n=[],i=0,o=r.size();i<o;i++){var a=r.lookup(i,qt),s=void 0;if(a instanceof $e)s=Ki(a).decode();else if(a instanceof pr)s=a.getUnencodedContents();else throw new Nc(a);n.push(s,e)}return uu.apply(void 0,n)},t})(),Xi=$m;var oa=function(t,r){if(t!==void 0)return r[t]},Un;(function(t){t.UseNone="UseNone",t.UseOutlines="UseOutlines",t.UseThumbs="UseThumbs",t.UseOC="UseOC"})(Un||(Un={}));var Mn;(function(t){t.L2R="L2R",t.R2L="R2L"})(Mn||(Mn={}));var Ln;(function(t){t.None="None",t.AppDefault="AppDefault"})(Ln||(Ln={}));var _i;(function(t){t.Simplex="Simplex",t.DuplexFlipShortEdge="DuplexFlipShortEdge",t.DuplexFlipLongEdge="DuplexFlipLongEdge"})(_i||(_i={}));var tg=(function(){function t(r){this.dict=r}return t.prototype.lookupBool=function(r){var e=this.dict.lookup(w.of(r));if(e instanceof dr)return e},t.prototype.lookupName=function(r){var e=this.dict.lookup(w.of(r));if(e instanceof w)return e},t.prototype.HideToolbar=function(){return this.lookupBool("HideToolbar")},t.prototype.HideMenubar=function(){return this.lookupBool("HideMenubar")},t.prototype.HideWindowUI=function(){return this.lookupBool("HideWindowUI")},t.prototype.FitWindow=function(){return this.lookupBool("FitWindow")},t.prototype.CenterWindow=function(){return this.lookupBool("CenterWindow")},t.prototype.DisplayDocTitle=function(){return this.lookupBool("DisplayDocTitle")},t.prototype.NonFullScreenPageMode=function(){return this.lookupName("NonFullScreenPageMode")},t.prototype.Direction=function(){return this.lookupName("Direction")},t.prototype.PrintScaling=function(){return this.lookupName("PrintScaling")},t.prototype.Duplex=function(){return this.lookupName("Duplex")},t.prototype.PickTrayByPDFSize=function(){return this.lookupBool("PickTrayByPDFSize")},t.prototype.PrintPageRange=function(){var r=this.dict.lookup(w.of("PrintPageRange"));if(r instanceof dt)return r},t.prototype.NumCopies=function(){var r=this.dict.lookup(w.of("NumCopies"));if(r instanceof nt)return r},t.prototype.getHideToolbar=function(){var r,e;return(e=(r=this.HideToolbar())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getHideMenubar=function(){var r,e;return(e=(r=this.HideMenubar())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getHideWindowUI=function(){var r,e;return(e=(r=this.HideWindowUI())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getFitWindow=function(){var r,e;return(e=(r=this.FitWindow())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getCenterWindow=function(){var r,e;return(e=(r=this.CenterWindow())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getDisplayDocTitle=function(){var r,e;return(e=(r=this.DisplayDocTitle())===null||r===void 0?void 0:r.asBoolean())!==null&&e!==void 0?e:!1},t.prototype.getNonFullScreenPageMode=function(){var r,e,n=(r=this.NonFullScreenPageMode())===null||r===void 0?void 0:r.decodeText();return(e=oa(n,Un))!==null&&e!==void 0?e:Un.UseNone},t.prototype.getReadingDirection=function(){var r,e,n=(r=this.Direction())===null||r===void 0?void 0:r.decodeText();return(e=oa(n,Mn))!==null&&e!==void 0?e:Mn.L2R},t.prototype.getPrintScaling=function(){var r,e,n=(r=this.PrintScaling())===null||r===void 0?void 0:r.decodeText();return(e=oa(n,Ln))!==null&&e!==void 0?e:Ln.AppDefault},t.prototype.getDuplex=function(){var r,e=(r=this.Duplex())===null||r===void 0?void 0:r.decodeText();return oa(e,_i)},t.prototype.getPickTrayByPDFSize=function(){var r;return(r=this.PickTrayByPDFSize())===null||r===void 0?void 0:r.asBoolean()},t.prototype.getPrintPageRange=function(){var r=this.PrintPageRange();if(!r)return[];for(var e=[],n=0;n<r.size();n+=2){var i=r.lookup(n,nt).asNumber(),o=r.lookup(n+1,nt).asNumber();e.push({start:i,end:o})}return e},t.prototype.getNumCopies=function(){var r,e;return(e=(r=this.NumCopies())===null||r===void 0?void 0:r.asNumber())!==null&&e!==void 0?e:1},t.prototype.setHideToolbar=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("HideToolbar"),e)},t.prototype.setHideMenubar=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("HideMenubar"),e)},t.prototype.setHideWindowUI=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("HideWindowUI"),e)},t.prototype.setFitWindow=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("FitWindow"),e)},t.prototype.setCenterWindow=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("CenterWindow"),e)},t.prototype.setDisplayDocTitle=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("DisplayDocTitle"),e)},t.prototype.setNonFullScreenPageMode=function(r){Ve(r,"nonFullScreenPageMode",Un);var e=w.of(r);this.dict.set(w.of("NonFullScreenPageMode"),e)},t.prototype.setReadingDirection=function(r){Ve(r,"readingDirection",Mn);var e=w.of(r);this.dict.set(w.of("Direction"),e)},t.prototype.setPrintScaling=function(r){Ve(r,"printScaling",Ln);var e=w.of(r);this.dict.set(w.of("PrintScaling"),e)},t.prototype.setDuplex=function(r){Ve(r,"duplex",_i);var e=w.of(r);this.dict.set(w.of("Duplex"),e)},t.prototype.setPickTrayByPDFSize=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("PickTrayByPDFSize"),e)},t.prototype.setPrintPageRange=function(r){Array.isArray(r)||(r=[r]);for(var e=[],n=0,i=r.length;n<i;n++)e.push(r[n].start),e.push(r[n].end);Jo(e,"printPageRange",["number"]);var o=this.dict.context.obj(e);this.dict.set(w.of("PrintPageRange"),o)},t.prototype.setNumCopies=function(r){le(r,"numCopies",1,Number.MAX_VALUE),Bc(r,"numCopies");var e=this.dict.context.obj(r);this.dict.set(w.of("NumCopies"),e)},t.fromDict=function(r){return new t(r)},t.create=function(r){var e=r.obj({});return new t(e)},t})(),aa=tg;var eg=/\/([^\0\t\n\f\r\ ]+)[\0\t\n\f\r\ ]*(\d*\.\d+|\d+)?[\0\t\n\f\r\ ]+Tf/,rg=(function(){function t(r,e){this.dict=r,this.ref=e}return t.prototype.T=function(){return this.dict.lookupMaybe(w.of("T"),kt,rt)},t.prototype.Ff=function(){var r=this.getInheritableAttribute(w.of("Ff"));return this.dict.context.lookupMaybe(r,nt)},t.prototype.V=function(){var r=this.getInheritableAttribute(w.of("V"));return this.dict.context.lookup(r)},t.prototype.Kids=function(){return this.dict.lookupMaybe(w.of("Kids"),dt)},t.prototype.DA=function(){var r=this.dict.lookup(w.of("DA"));if(r instanceof kt||r instanceof rt)return r},t.prototype.setKids=function(r){this.dict.set(w.of("Kids"),this.dict.context.obj(r))},t.prototype.getParent=function(){var r=this.dict.get(w.of("Parent"));if(r instanceof vt){var e=this.dict.lookup(w.of("Parent"),ot);return new t(e,r)}},t.prototype.setParent=function(r){r?this.dict.set(w.of("Parent"),r):this.dict.delete(w.of("Parent"))},t.prototype.getFullyQualifiedName=function(){var r=this.getParent();return r?r.getFullyQualifiedName()+"."+this.getPartialName():this.getPartialName()},t.prototype.getPartialName=function(){var r;return(r=this.T())===null||r===void 0?void 0:r.decodeText()},t.prototype.setPartialName=function(r){r?this.dict.set(w.of("T"),rt.fromText(r)):this.dict.delete(w.of("T"))},t.prototype.setDefaultAppearance=function(r){this.dict.set(w.of("DA"),kt.of(r))},t.prototype.getDefaultAppearance=function(){var r=this.DA();return r instanceof rt?r.decodeText():r?.asString()},t.prototype.setFontSize=function(r){var e,n=(e=this.getFullyQualifiedName())!==null&&e!==void 0?e:"",i=this.getDefaultAppearance();if(!i)throw new Lc(n);var o=di(i,eg);if(!o.match)throw new Wc(n);var a=i.slice(0,o.pos-o.match[0].length),s=o.pos<=i.length?i.slice(o.pos):"",u=o.match[1],f=a+" /"+u+" "+r+" Tf "+s;this.setDefaultAppearance(f)},t.prototype.getFlags=function(){var r,e;return(e=(r=this.Ff())===null||r===void 0?void 0:r.asNumber())!==null&&e!==void 0?e:0},t.prototype.setFlags=function(r){this.dict.set(w.of("Ff"),nt.of(r))},t.prototype.hasFlag=function(r){var e=this.getFlags();return(e&r)!==0},t.prototype.setFlag=function(r){var e=this.getFlags();this.setFlags(e|r)},t.prototype.clearFlag=function(r){var e=this.getFlags();this.setFlags(e&~r)},t.prototype.setFlagTo=function(r,e){e?this.setFlag(r):this.clearFlag(r)},t.prototype.getInheritableAttribute=function(r){var e;return this.ascend(function(n){e||(e=n.dict.get(r))}),e},t.prototype.ascend=function(r){r(this);var e=this.getParent();e&&e.ascend(r)},t})(),Zi=rg;var ng=(function(){function t(r){this.dict=r}return t.prototype.W=function(){var r=this.dict.lookup(w.of("W"));if(r instanceof nt)return r},t.prototype.getWidth=function(){var r,e;return(e=(r=this.W())===null||r===void 0?void 0:r.asNumber())!==null&&e!==void 0?e:1},t.prototype.setWidth=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("W"),e)},t.fromDict=function(r){return new t(r)},t})(),sa=ng;var ig=(function(){function t(r){this.dict=r}return t.prototype.Rect=function(){return this.dict.lookup(w.of("Rect"),dt)},t.prototype.AP=function(){return this.dict.lookupMaybe(w.of("AP"),ot)},t.prototype.F=function(){var r=this.dict.lookup(w.of("F"));return this.dict.context.lookupMaybe(r,nt)},t.prototype.getRectangle=function(){var r,e=this.Rect();return(r=e?.asRectangle())!==null&&r!==void 0?r:{x:0,y:0,width:0,height:0}},t.prototype.setRectangle=function(r){var e=r.x,n=r.y,i=r.width,o=r.height,a=this.dict.context.obj([e,n,e+i,n+o]);this.dict.set(w.of("Rect"),a)},t.prototype.getAppearanceState=function(){var r=this.dict.lookup(w.of("AS"));if(r instanceof w)return r},t.prototype.setAppearanceState=function(r){this.dict.set(w.of("AS"),r)},t.prototype.setAppearances=function(r){this.dict.set(w.of("AP"),r)},t.prototype.ensureAP=function(){var r=this.AP();return r||(r=this.dict.context.obj({}),this.dict.set(w.of("AP"),r)),r},t.prototype.getNormalAppearance=function(){var r=this.ensureAP(),e=r.get(w.of("N"));if(e instanceof vt||e instanceof ot)return e;throw new Error("Unexpected N type: "+e?.constructor.name)},t.prototype.setNormalAppearance=function(r){var e=this.ensureAP();e.set(w.of("N"),r)},t.prototype.setRolloverAppearance=function(r){var e=this.ensureAP();e.set(w.of("R"),r)},t.prototype.setDownAppearance=function(r){var e=this.ensureAP();e.set(w.of("D"),r)},t.prototype.removeRolloverAppearance=function(){var r=this.AP();r?.delete(w.of("R"))},t.prototype.removeDownAppearance=function(){var r=this.AP();r?.delete(w.of("D"))},t.prototype.getAppearances=function(){var r=this.AP();if(r){var e=r.lookup(w.of("N"),ot,qt),n=r.lookupMaybe(w.of("R"),ot,qt),i=r.lookupMaybe(w.of("D"),ot,qt);return{normal:e,rollover:n,down:i}}},t.prototype.getFlags=function(){var r,e;return(e=(r=this.F())===null||r===void 0?void 0:r.asNumber())!==null&&e!==void 0?e:0},t.prototype.setFlags=function(r){this.dict.set(w.of("F"),nt.of(r))},t.prototype.hasFlag=function(r){var e=this.getFlags();return(e&r)!==0},t.prototype.setFlag=function(r){var e=this.getFlags();this.setFlags(e|r)},t.prototype.clearFlag=function(r){var e=this.getFlags();this.setFlags(e&~r)},t.prototype.setFlagTo=function(r,e){e?this.setFlag(r):this.clearFlag(r)},t.fromDict=function(r){return new t(r)},t})(),$s=ig;var og=(function(){function t(r){this.dict=r}return t.prototype.R=function(){var r=this.dict.lookup(w.of("R"));if(r instanceof nt)return r},t.prototype.BC=function(){var r=this.dict.lookup(w.of("BC"));if(r instanceof dt)return r},t.prototype.BG=function(){var r=this.dict.lookup(w.of("BG"));if(r instanceof dt)return r},t.prototype.CA=function(){var r=this.dict.lookup(w.of("CA"));if(r instanceof rt||r instanceof kt)return r},t.prototype.RC=function(){var r=this.dict.lookup(w.of("RC"));if(r instanceof rt||r instanceof kt)return r},t.prototype.AC=function(){var r=this.dict.lookup(w.of("AC"));if(r instanceof rt||r instanceof kt)return r},t.prototype.getRotation=function(){var r;return(r=this.R())===null||r===void 0?void 0:r.asNumber()},t.prototype.getBorderColor=function(){var r=this.BC();if(r){for(var e=[],n=0,i=r?.size();n<i;n++){var o=r.get(n);o instanceof nt&&e.push(o.asNumber())}return e}},t.prototype.getBackgroundColor=function(){var r=this.BG();if(r){for(var e=[],n=0,i=r?.size();n<i;n++){var o=r.get(n);o instanceof nt&&e.push(o.asNumber())}return e}},t.prototype.getCaptions=function(){var r=this.CA(),e=this.RC(),n=this.AC();return{normal:r?.decodeText(),rollover:e?.decodeText(),down:n?.decodeText()}},t.prototype.setRotation=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("R"),e)},t.prototype.setBorderColor=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("BC"),e)},t.prototype.setBackgroundColor=function(r){var e=this.dict.context.obj(r);this.dict.set(w.of("BG"),e)},t.prototype.setCaptions=function(r){var e=rt.fromText(r.normal);if(this.dict.set(w.of("CA"),e),r.rollover){var n=rt.fromText(r.rollover);this.dict.set(w.of("RC"),n)}else this.dict.delete(w.of("RC"));if(r.down){var i=rt.fromText(r.down);this.dict.set(w.of("AC"),i)}else this.dict.delete(w.of("AC"))},t.fromDict=function(r){return new t(r)},t})(),Yi=og;var ag=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.MK=function(){var e=this.dict.lookup(w.of("MK"));if(e instanceof ot)return e},r.prototype.BS=function(){var e=this.dict.lookup(w.of("BS"));if(e instanceof ot)return e},r.prototype.DA=function(){var e=this.dict.lookup(w.of("DA"));if(e instanceof kt||e instanceof rt)return e},r.prototype.P=function(){var e=this.dict.get(w.of("P"));if(e instanceof vt)return e},r.prototype.setP=function(e){this.dict.set(w.of("P"),e)},r.prototype.setDefaultAppearance=function(e){this.dict.set(w.of("DA"),kt.of(e))},r.prototype.getDefaultAppearance=function(){var e=this.DA();return e instanceof rt?e.decodeText():e?.asString()},r.prototype.getAppearanceCharacteristics=function(){var e=this.MK();if(e)return Yi.fromDict(e)},r.prototype.getOrCreateAppearanceCharacteristics=function(){var e=this.MK();if(e)return Yi.fromDict(e);var n=Yi.fromDict(this.dict.context.obj({}));return this.dict.set(w.of("MK"),n.dict),n},r.prototype.getBorderStyle=function(){var e=this.BS();if(e)return sa.fromDict(e)},r.prototype.getOrCreateBorderStyle=function(){var e=this.BS();if(e)return sa.fromDict(e);var n=sa.fromDict(this.dict.context.obj({}));return this.dict.set(w.of("BS"),n.dict),n},r.prototype.getOnValue=function(){var e,n=(e=this.getAppearances())===null||e===void 0?void 0:e.normal;if(n instanceof ot)for(var i=n.keys(),o=0,a=i.length;o<a;o++){var s=i[o];if(s!==w.of("Off"))return s}},r.fromDict=function(e){return new r(e)},r.create=function(e,n){var i=e.obj({Type:"Annot",Subtype:"Widget",Rect:[0,0,0,0],Parent:n});return new r(i)},r})($s),Wn=ag;var sg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.FT=function(){var e=this.getInheritableAttribute(w.of("FT"));return this.dict.context.lookup(e,w)},r.prototype.getWidgets=function(){var e=this.Kids();if(!e)return[Wn.fromDict(this.dict)];for(var n=new Array(e.size()),i=0,o=e.size();i<o;i++){var a=e.lookup(i,ot);n[i]=Wn.fromDict(a)}return n},r.prototype.addWidget=function(e){var n=this.normalizedEntries().Kids;n.push(e)},r.prototype.removeWidget=function(e){var n=this.Kids();if(n){if(e<0||e>n.size())throw new Bn(e,0,n.size());n.remove(e)}else{if(e!==0)throw new Bn(e,0,0);this.setKids([])}},r.prototype.normalizedEntries=function(){var e=this.Kids();return e||(e=this.dict.context.obj([this.ref]),this.dict.set(w.of("Kids"),e)),{Kids:e}},r.fromDict=function(e,n){return new r(e,n)},r})(Zi),Ae=sg;var fg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.Opt=function(){return this.dict.lookupMaybe(w.of("Opt"),kt,rt,dt)},r.prototype.setOpt=function(e){this.dict.set(w.of("Opt"),this.dict.context.obj(e))},r.prototype.getExportValues=function(){var e=this.Opt();if(e){if(e instanceof kt||e instanceof rt)return[e];for(var n=[],i=0,o=e.size();i<o;i++){var a=e.lookup(i);(a instanceof kt||a instanceof rt)&&n.push(a)}return n}},r.prototype.removeExportValue=function(e){var n=this.Opt();if(n)if(n instanceof kt||n instanceof rt){if(e!==0)throw new Bn(e,0,0);this.setOpt([])}else{if(e<0||e>n.size())throw new Bn(e,0,n.size());n.remove(e)}},r.prototype.normalizeExportValues=function(){for(var e,n,i,o,a=(e=this.getExportValues())!==null&&e!==void 0?e:[],s=[],u=this.getWidgets(),f=0,l=u.length;f<l;f++){var c=u[f],h=(n=a[f])!==null&&n!==void 0?n:rt.fromText((o=(i=c.getOnValue())===null||i===void 0?void 0:i.decodeText())!==null&&o!==void 0?o:"");s.push(h)}this.setOpt(s)},r.prototype.addOpt=function(e,n){var i;this.normalizeExportValues();var o=e.decodeText(),a;if(n)for(var s=(i=this.getExportValues())!==null&&i!==void 0?i:[],u=0,f=s.length;u<f;u++){var l=s[u];l.decodeText()===o&&(a=u)}var c=this.Opt();return c.push(e),a??c.size()-1},r.prototype.addWidgetWithOpt=function(e,n,i){var o=this.addOpt(n,i),a=w.of(String(o));return this.addWidget(e),a},r})(Ae),fn=fg;var ug=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.setValue=function(e){var n,i=(n=this.getOnValue())!==null&&n!==void 0?n:w.of("Yes");if(e!==i&&e!==w.of("Off"))throw new In;this.dict.set(w.of("V"),e);for(var o=this.getWidgets(),a=0,s=o.length;a<s;a++){var u=o[a],f=u.getOnValue()===e?e:w.of("Off");u.setAppearanceState(f)}},r.prototype.getValue=function(){var e=this.V();return e instanceof w?e:w.of("Off")},r.prototype.getOnValue=function(){var e=this.getWidgets()[0];return e?.getOnValue()},r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Btn",Kids:[]}),i=e.register(n);return new r(n,i)},r})(fn),Tr=ug;var $t=function(t){return 1<<t},Ie;(function(t){t[t.ReadOnly=$t(0)]="ReadOnly",t[t.Required=$t(1)]="Required",t[t.NoExport=$t(2)]="NoExport"})(Ie||(Ie={}));var he;(function(t){t[t.NoToggleToOff=$t(14)]="NoToggleToOff",t[t.Radio=$t(15)]="Radio",t[t.PushButton=$t(16)]="PushButton",t[t.RadiosInUnison=$t(25)]="RadiosInUnison"})(he||(he={}));var Ht;(function(t){t[t.Multiline=$t(12)]="Multiline",t[t.Password=$t(13)]="Password",t[t.FileSelect=$t(20)]="FileSelect",t[t.DoNotSpellCheck=$t(22)]="DoNotSpellCheck",t[t.DoNotScroll=$t(23)]="DoNotScroll",t[t.Comb=$t(24)]="Comb",t[t.RichText=$t(25)]="RichText"})(Ht||(Ht={}));var Tt;(function(t){t[t.Combo=$t(17)]="Combo",t[t.Edit=$t(18)]="Edit",t[t.Sort=$t(19)]="Sort",t[t.MultiSelect=$t(21)]="MultiSelect",t[t.DoNotSpellCheck=$t(22)]="DoNotSpellCheck",t[t.CommitOnSelChange=$t(26)]="CommitOnSelChange"})(Tt||(Tt={}));var lg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.setValues=function(e){if(this.hasFlag(Tt.Combo)&&!this.hasFlag(Tt.Edit)&&!this.valuesAreValid(e))throw new In;if(e.length===0&&this.dict.delete(w.of("V")),e.length===1&&this.dict.set(w.of("V"),e[0]),e.length>1){if(!this.hasFlag(Tt.MultiSelect))throw new Mc;this.dict.set(w.of("V"),this.dict.context.obj(e))}this.updateSelectedIndices(e)},r.prototype.valuesAreValid=function(e){for(var n=this.getOptions(),i=function(u,f){var l=e[u].decodeText();if(!n.find(function(c){return l===(c.display||c.value).decodeText()}))return{value:!1}},o=0,a=e.length;o<a;o++){var s=i(o,a);if(typeof s=="object")return s.value}return!0},r.prototype.updateSelectedIndices=function(e){if(e.length>1){for(var n=new Array(e.length),i=this.getOptions(),o=function(u,f){var l=e[u].decodeText();n[u]=i.findIndex(function(c){return l===(c.display||c.value).decodeText()})},a=0,s=e.length;a<s;a++)o(a,s);this.dict.set(w.of("I"),this.dict.context.obj(n.sort()))}else this.dict.delete(w.of("I"))},r.prototype.getValues=function(){var e=this.V();if(e instanceof kt||e instanceof rt)return[e];if(e instanceof dt){for(var n=[],i=0,o=e.size();i<o;i++){var a=e.lookup(i);(a instanceof kt||a instanceof rt)&&n.push(a)}return n}return[]},r.prototype.Opt=function(){return this.dict.lookupMaybe(w.of("Opt"),kt,rt,dt)},r.prototype.setOptions=function(e){for(var n=new Array(e.length),i=0,o=e.length;i<o;i++){var a=e[i],s=a.value,u=a.display;n[i]=this.dict.context.obj([s,u||s])}this.dict.set(w.of("Opt"),this.dict.context.obj(n))},r.prototype.getOptions=function(){var e=this.Opt();if(e instanceof kt||e instanceof rt)return[{value:e,display:e}];if(e instanceof dt){for(var n=[],i=0,o=e.size();i<o;i++){var a=e.lookup(i);if((a instanceof kt||a instanceof rt)&&n.push({value:a,display:a}),a instanceof dt&&a.size()>0){var s=a.lookup(0,kt,rt),u=a.lookupMaybe(1,kt,rt);n.push({value:s,display:u||s})}}return n}return[]},r})(Ae),Ji=lg;var cg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Ch",Ff:Tt.Combo,Kids:[]}),i=e.register(n);return new r(n,i)},r})(Ji),Er=cg;var hg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.addField=function(e){var n=this.normalizedEntries().Kids;n?.push(e)},r.prototype.normalizedEntries=function(){var e=this.Kids();return e||(e=this.dict.context.obj([]),this.dict.set(w.of("Kids"),e)),{Kids:e}},r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({}),i=e.register(n);return new r(n,i)},r})(Zi),Or=hg;var dg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.fromDict=function(e,n){return new r(e,n)},r})(Ae),un=dg;var pg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.MaxLen=function(){var e=this.dict.lookup(w.of("MaxLen"));if(e instanceof nt)return e},r.prototype.Q=function(){var e=this.dict.lookup(w.of("Q"));if(e instanceof nt)return e},r.prototype.setMaxLength=function(e){this.dict.set(w.of("MaxLen"),nt.of(e))},r.prototype.removeMaxLength=function(){this.dict.delete(w.of("MaxLen"))},r.prototype.getMaxLength=function(){var e;return(e=this.MaxLen())===null||e===void 0?void 0:e.asNumber()},r.prototype.setQuadding=function(e){this.dict.set(w.of("Q"),nt.of(e))},r.prototype.getQuadding=function(){var e;return(e=this.Q())===null||e===void 0?void 0:e.asNumber()},r.prototype.setValue=function(e){this.dict.set(w.of("V"),e)},r.prototype.removeValue=function(){this.dict.delete(w.of("V"))},r.prototype.getValue=function(){var e=this.V();if(e instanceof kt||e instanceof rt)return e},r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Tx",Kids:[]}),i=e.register(n);return new r(n,i)},r})(Ae),Rr=pg;var vg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Btn",Ff:he.PushButton,Kids:[]}),i=e.register(n);return new r(n,i)},r})(fn),Br=vg;var mg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.setValue=function(e){var n=this.getOnValues();if(!n.includes(e)&&e!==w.of("Off"))throw new In;this.dict.set(w.of("V"),e);for(var i=this.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o],u=s.getOnValue()===e?e:w.of("Off");s.setAppearanceState(u)}},r.prototype.getValue=function(){var e=this.V();return e instanceof w?e:w.of("Off")},r.prototype.getOnValues=function(){for(var e=this.getWidgets(),n=[],i=0,o=e.length;i<o;i++){var a=e[i].getOnValue();a&&n.push(a)}return n},r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Btn",Ff:he.Radio,Kids:[]}),i=e.register(n);return new r(n,i)},r})(fn),Ir=mg;var gg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.fromDict=function(e,n){return new r(e,n)},r.create=function(e){var n=e.obj({FT:"Ch",Kids:[]}),i=e.register(n);return new r(n,i)},r})(Ji),zr=gg;var Qi=function(t){if(!t)return[];for(var r=[],e=0,n=t.size();e<n;e++){var i=t.get(e),o=t.lookup(e);i instanceof vt&&o instanceof ot&&r.push([ef(o,i),i])}return r},ef=function(t,r){var e=yg(t);return e?Or.fromDict(t,r):bg(t,r)},yg=function(t){var r=t.lookup(w.of("Kids"));if(r instanceof dt)for(var e=0,n=r.size();e<n;e++){var i=r.lookup(e),o=i instanceof ot&&i.has(w.of("T"));if(o)return!0}return!1},bg=function(t,r){var e=rf(t,w.of("FT")),n=t.context.lookup(e,w);return n===w.of("Btn")?xg(t,r):n===w.of("Ch")?wg(t,r):n===w.of("Tx")?Rr.fromDict(t,r):n===w.of("Sig")?un.fromDict(t,r):Ae.fromDict(t,r)},xg=function(t,r){var e,n=rf(t,w.of("Ff")),i=t.context.lookupMaybe(n,nt),o=(e=i?.asNumber())!==null&&e!==void 0?e:0;return tf(o,he.PushButton)?Br.fromDict(t,r):tf(o,he.Radio)?Ir.fromDict(t,r):Tr.fromDict(t,r)},wg=function(t,r){var e,n=rf(t,w.of("Ff")),i=t.context.lookupMaybe(n,nt),o=(e=i?.asNumber())!==null&&e!==void 0?e:0;return tf(o,Tt.Combo)?Er.fromDict(t,r):zr.fromDict(t,r)},tf=function(t,r){return(t&r)!==0},rf=function(t,r){var e;return yh(t,function(n){e||(e=n.get(r))}),e},yh=function(t,r){r(t);var e=t.lookupMaybe(w.of("Parent"),ot);e&&yh(e,r)};var Fg=(function(){function t(r){this.dict=r}return t.prototype.Fields=function(){var r=this.dict.lookup(w.of("Fields"));if(r instanceof dt)return r},t.prototype.getFields=function(){for(var r=this.normalizedEntries().Fields,e=new Array(r.size()),n=0,i=r.size();n<i;n++){var o=r.get(n),a=r.lookup(n,ot);e[n]=[ef(a,o),o]}return e},t.prototype.getAllFields=function(){var r=[],e=function(n){if(n)for(var i=0,o=n.length;i<o;i++){var a=n[i];r.push(a);var s=a[0];s instanceof Or&&e(Qi(s.Kids()))}};return e(this.getFields()),r},t.prototype.addField=function(r){var e=this.normalizedEntries().Fields;e?.push(r)},t.prototype.removeField=function(r){var e=r.getParent(),n=e===void 0?this.normalizedEntries().Fields:e.Kids(),i=n?.indexOf(r.ref);if(n===void 0||i===void 0)throw new Error("Tried to remove inexistent field "+r.getFullyQualifiedName());n.remove(i),e!==void 0&&n.size()===0&&this.removeField(e)},t.prototype.normalizedEntries=function(){var r=this.Fields();return r||(r=this.dict.context.obj([]),this.dict.set(w.of("Fields"),r)),{Fields:r}},t.fromDict=function(r){return new t(r)},t.create=function(r){var e=r.obj({Fields:[]});return new t(e)},t})(),ln=Fg;var Sg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.Pages=function(){return this.lookup(w.of("Pages"),ot)},r.prototype.AcroForm=function(){return this.lookupMaybe(w.of("AcroForm"),ot)},r.prototype.getAcroForm=function(){var e=this.AcroForm();if(e)return ln.fromDict(e)},r.prototype.getOrCreateAcroForm=function(){var e=this.getAcroForm();if(!e){e=ln.create(this.context);var n=this.context.register(e.dict);this.set(w.of("AcroForm"),n)}return e},r.prototype.ViewerPreferences=function(){return this.lookupMaybe(w.of("ViewerPreferences"),ot)},r.prototype.getViewerPreferences=function(){var e=this.ViewerPreferences();if(e)return aa.fromDict(e)},r.prototype.getOrCreateViewerPreferences=function(){var e=this.getViewerPreferences();if(!e){e=aa.create(this.context);var n=this.context.register(e.dict);this.set(w.of("ViewerPreferences"),n)}return e},r.prototype.insertLeafNode=function(e,n){var i=this.get(w.of("Pages")),o=this.Pages().insertLeafNode(e,n);return o||i},r.prototype.removeLeafNode=function(e){this.Pages().removeLeafNode(e)},r.withContextAndPages=function(e,n){var i=new Map;return i.set(w.of("Type"),w.of("Catalog")),i.set(w.of("Pages"),n),new r(i,e)},r.fromMapWithContext=function(e,n){return new r(e,n)},r})(ot),$i=Sg;var Dg=(function(t){V(r,t);function r(){return t!==null&&t.apply(this,arguments)||this}return r.prototype.Parent=function(){return this.lookup(w.of("Parent"))},r.prototype.Kids=function(){return this.lookup(w.of("Kids"),dt)},r.prototype.Count=function(){return this.lookup(w.of("Count"),nt)},r.prototype.pushTreeNode=function(e){var n=this.Kids();n.push(e)},r.prototype.pushLeafNode=function(e){var n=this.Kids();this.insertLeafKid(n.size(),e)},r.prototype.insertLeafNode=function(e,n){var i=this.Kids(),o=this.Count().asNumber();if(n>o)throw new Ws(n,o);for(var a=n,s=0,u=i.size();s<u;s++){if(a===0){this.insertLeafKid(s,e);return}var f=i.get(s),l=this.context.lookup(f);if(l instanceof r){if(l.Count().asNumber()>a)return l.insertLeafNode(e,a)||f;a-=l.Count().asNumber()}l instanceof ge&&(a-=1)}if(a===0){this.insertLeafKid(i.size(),e);return}throw new Vs(n,"insertLeafNode")},r.prototype.removeLeafNode=function(e,n){n===void 0&&(n=!0);var i=this.Kids(),o=this.Count().asNumber();if(e>=o)throw new Ws(e,o);for(var a=e,s=0,u=i.size();s<u;s++){var f=i.get(s),l=this.context.lookup(f);if(l instanceof r)if(l.Count().asNumber()>a){l.removeLeafNode(a,n),n&&l.Kids().size()===0&&i.remove(s);return}else a-=l.Count().asNumber();if(l instanceof ge)if(a===0){this.removeKid(s);return}else a-=1}throw new Vs(e,"removeLeafNode")},r.prototype.ascend=function(e){e(this);var n=this.Parent();n&&n.ascend(e)},r.prototype.traverse=function(e){for(var n=this.Kids(),i=0,o=n.size();i<o;i++){var a=n.get(i),s=this.context.lookup(a);s instanceof r&&s.traverse(e),e(s,a)}},r.prototype.insertLeafKid=function(e,n){var i=this.Kids();this.ascend(function(o){var a=o.Count().asNumber()+1;o.set(w.of("Count"),nt.of(a))}),i.insert(e,n)},r.prototype.removeKid=function(e){var n=this.Kids(),i=n.lookup(e);i instanceof ge&&this.ascend(function(o){var a=o.Count().asNumber()-1;o.set(w.of("Count"),nt.of(a))}),n.remove(e)},r.withContext=function(e,n){var i=new Map;return i.set(w.of("Type"),w.of("Pages")),i.set(w.of("Kids"),e.obj([])),i.set(w.of("Count"),e.obj(0)),n&&i.set(w.of("Parent"),n),new r(i,e)},r.fromMapWithContext=function(e,n){return new r(e,n)},r})(ot),to=Dg;var ie=new Uint8Array(256);ie[S.Zero]=1;ie[S.One]=1;ie[S.Two]=1;ie[S.Three]=1;ie[S.Four]=1;ie[S.Five]=1;ie[S.Six]=1;ie[S.Seven]=1;ie[S.Eight]=1;ie[S.Nine]=1;var fa=new Uint8Array(256);fa[S.Period]=1;fa[S.Plus]=1;fa[S.Minus]=1;var eo=new Uint8Array(256);for(Vn=0,bh=256;Vn<bh;Vn++)eo[Vn]=ie[Vn]||fa[Vn]?1:0;var Vn,bh;var xh=S.Newline,wh=S.CarriageReturn,kg=(function(){function t(r,e){e===void 0&&(e=!1),this.bytes=r,this.capNumbers=e}return t.prototype.parseRawInt=function(){for(var r="";!this.bytes.done();){var e=this.bytes.peek();if(!ie[e])break;r+=De(this.bytes.next())}var n=Number(r);if(!r||!isFinite(n))throw new qs(this.bytes.position(),r);return n},t.prototype.parseRawNumber=function(){for(var r="";!this.bytes.done();){var e=this.bytes.peek();if(!eo[e]||(r+=De(this.bytes.next()),e===S.Period))break}for(;!this.bytes.done();){var e=this.bytes.peek();if(!ie[e])break;r+=De(this.bytes.next())}var n=Number(r);if(!r||!isFinite(n))throw new qs(this.bytes.position(),r);if(n>Number.MAX_SAFE_INTEGER)if(this.capNumbers){var i="Parsed number that is too large for some PDF readers: "+r+", using Number.MAX_SAFE_INTEGER instead.";return console.warn(i),Number.MAX_SAFE_INTEGER}else{var i="Parsed number that is too large for some PDF readers: "+r+", not capping.";console.warn(i)}return n},t.prototype.skipWhitespace=function(){for(;!this.bytes.done()&&Be[this.bytes.peek()];)this.bytes.next()},t.prototype.skipLine=function(){for(;!this.bytes.done();){var r=this.bytes.peek();if(r===xh||r===wh)return;this.bytes.next()}},t.prototype.skipComment=function(){if(this.bytes.peek()!==S.Percent)return!1;for(;!this.bytes.done();){var r=this.bytes.peek();if(r===xh||r===wh)return!0;this.bytes.next()}return!0},t.prototype.skipWhitespaceAndComments=function(){for(this.skipWhitespace();this.skipComment();)this.skipWhitespace()},t.prototype.matchKeyword=function(r){for(var e=this.bytes.offset(),n=0,i=r.length;n<i;n++)if(this.bytes.done()||this.bytes.next()!==r[n])return this.bytes.moveTo(e),!1;return!0},t})(),Fh=kg;var Cg=(function(){function t(r){this.idx=0,this.line=0,this.column=0,this.bytes=r,this.length=this.bytes.length}return t.prototype.moveTo=function(r){this.idx=r},t.prototype.next=function(){var r=this.bytes[this.idx++];return r===S.Newline?(this.line+=1,this.column=0):this.column+=1,r},t.prototype.assertNext=function(r){if(this.peek()!==r)throw new Vc(this.position(),r,this.peek());return this.next()},t.prototype.peek=function(){return this.bytes[this.idx]},t.prototype.peekAhead=function(r){return this.bytes[this.idx+r]},t.prototype.peekAt=function(r){return this.bytes[r]},t.prototype.done=function(){return this.idx>=this.length},t.prototype.offset=function(){return this.idx},t.prototype.slice=function(r,e){return this.bytes.slice(r,e)},t.prototype.position=function(){return{line:this.line,column:this.column,offset:this.idx}},t.of=function(r){return new t(r)},t.fromPDFRawStream=function(r){return t.of(Ki(r).decode())},t})(),Nr=Cg;var Pg=S.Space,ro=S.CarriageReturn,no=S.Newline,io=[S.s,S.t,S.r,S.e,S.a,S.m],ua=[S.e,S.n,S.d,S.s,S.t,S.r,S.e,S.a,S.m],jt={header:[S.Percent,S.P,S.D,S.F,S.Dash],eof:[S.Percent,S.Percent,S.E,S.O,S.F],obj:[S.o,S.b,S.j],endobj:[S.e,S.n,S.d,S.o,S.b,S.j],xref:[S.x,S.r,S.e,S.f],trailer:[S.t,S.r,S.a,S.i,S.l,S.e,S.r],startxref:[S.s,S.t,S.a,S.r,S.t,S.x,S.r,S.e,S.f],true:[S.t,S.r,S.u,S.e],false:[S.f,S.a,S.l,S.s,S.e],null:[S.n,S.u,S.l,S.l],stream:io,streamEOF1:Dt(io,[Pg,ro,no]),streamEOF2:Dt(io,[ro,no]),streamEOF3:Dt(io,[ro]),streamEOF4:Dt(io,[no]),endstream:ua,EOF1endstream:Dt([ro,no],ua),EOF2endstream:Dt([ro],ua),EOF3endstream:Dt([no],ua)};var Ag=(function(t){V(r,t);function r(e,n,i){i===void 0&&(i=!1);var o=t.call(this,e,i)||this;return o.context=n,o}return r.prototype.parseObject=function(){if(this.skipWhitespaceAndComments(),this.matchKeyword(jt.true))return dr.True;if(this.matchKeyword(jt.false))return dr.False;if(this.matchKeyword(jt.null))return ae;var e=this.bytes.peek();if(e===S.LessThan&&this.bytes.peekAhead(1)===S.LessThan)return this.parseDictOrStream();if(e===S.LessThan)return this.parseHexString();if(e===S.LeftParen)return this.parseString();if(e===S.ForwardSlash)return this.parseName();if(e===S.LeftSquareBracket)return this.parseArray();if(eo[e])return this.parseNumberOrRef();throw new qc(this.bytes.position(),e)},r.prototype.parseNumberOrRef=function(){var e=this.parseRawNumber();this.skipWhitespaceAndComments();var n=this.bytes.offset();if(ie[this.bytes.peek()]){var i=this.parseRawNumber();if(this.skipWhitespaceAndComments(),this.bytes.peek()===S.R)return this.bytes.assertNext(S.R),vt.of(e,i)}return this.bytes.moveTo(n),nt.of(e)},r.prototype.parseHexString=function(){var e="";for(this.bytes.assertNext(S.LessThan);!this.bytes.done()&&this.bytes.peek()!==S.GreaterThan;)e+=De(this.bytes.next());return this.bytes.assertNext(S.GreaterThan),rt.of(e)},r.prototype.parseString=function(){for(var e=0,n=!1,i="";!this.bytes.done();){var o=this.bytes.next();if(i+=De(o),n||(o===S.LeftParen&&(e+=1),o===S.RightParen&&(e-=1)),o===S.BackSlash?n=!n:n&&(n=!1),e===0)return kt.of(i.substring(1,i.length-1))}throw new Kc(this.bytes.position())},r.prototype.parseName=function(){this.bytes.assertNext(S.ForwardSlash);for(var e="";!this.bytes.done();){var n=this.bytes.peek();if(Be[n]||Se[n])break;e+=De(n),this.bytes.next()}return w.of(e)},r.prototype.parseArray=function(){this.bytes.assertNext(S.LeftSquareBracket),this.skipWhitespaceAndComments();for(var e=dt.withContext(this.context);this.bytes.peek()!==S.RightSquareBracket;){var n=this.parseObject();e.push(n),this.skipWhitespaceAndComments()}return this.bytes.assertNext(S.RightSquareBracket),e},r.prototype.parseDict=function(){this.bytes.assertNext(S.LessThan),this.bytes.assertNext(S.LessThan),this.skipWhitespaceAndComments();for(var e=new Map;!this.bytes.done()&&this.bytes.peek()!==S.GreaterThan&&this.bytes.peekAhead(1)!==S.GreaterThan;){var n=this.parseName(),i=this.parseObject();e.set(n,i),this.skipWhitespaceAndComments()}this.skipWhitespaceAndComments(),this.bytes.assertNext(S.GreaterThan),this.bytes.assertNext(S.GreaterThan);var o=e.get(w.of("Type"));return o===w.of("Catalog")?$i.fromMapWithContext(e,this.context):o===w.of("Pages")?to.fromMapWithContext(e,this.context):o===w.of("Page")?ge.fromMapWithContext(e,this.context):ot.fromMapWithContext(e,this.context)},r.prototype.parseDictOrStream=function(){var e=this.bytes.position(),n=this.parseDict();if(this.skipWhitespaceAndComments(),!this.matchKeyword(jt.streamEOF1)&&!this.matchKeyword(jt.streamEOF2)&&!this.matchKeyword(jt.streamEOF3)&&!this.matchKeyword(jt.streamEOF4)&&!this.matchKeyword(jt.stream))return n;var i=this.bytes.offset(),o,a=n.get(w.of("Length"));a instanceof nt?(o=i+a.asNumber(),this.bytes.moveTo(o),this.skipWhitespaceAndComments(),this.matchKeyword(jt.endstream)||(this.bytes.moveTo(i),o=this.findEndOfStreamFallback(e))):o=this.findEndOfStreamFallback(e);var s=this.bytes.slice(i,o);return $e.of(n,s)},r.prototype.findEndOfStreamFallback=function(e){for(var n=1,i=this.bytes.offset();!this.bytes.done()&&(i=this.bytes.offset(),this.matchKeyword(jt.stream)?n+=1:this.matchKeyword(jt.EOF1endstream)||this.matchKeyword(jt.EOF2endstream)||this.matchKeyword(jt.EOF3endstream)||this.matchKeyword(jt.endstream)?n-=1:this.bytes.next(),n!==0););if(n!==0)throw new Hc(e);return i},r.forBytes=function(e,n,i){return new r(Nr.of(e),n,i)},r.forByteStream=function(e,n,i){return i===void 0&&(i=!1),new r(e,n,i)},r})(Fh),oo=Ag;var Tg=(function(t){V(r,t);function r(e,n){var i=t.call(this,Nr.fromPDFRawStream(e),e.dict.context)||this,o=e.dict;return i.alreadyParsed=!1,i.shouldWaitForTick=n||(function(){return!1}),i.firstOffset=o.lookup(w.of("First"),nt).asNumber(),i.objectCount=o.lookup(w.of("N"),nt).asNumber(),i}return r.prototype.parseIntoContext=function(){return st(this,void 0,void 0,function(){var e,n,i,o,a,s,u,f;return ft(this,function(l){switch(l.label){case 0:if(this.alreadyParsed)throw new Rn("PDFObjectStreamParser","parseIntoContext");this.alreadyParsed=!0,e=this.parseOffsetsAndObjectNumbers(),n=0,i=e.length,l.label=1;case 1:return n<i?(o=e[n],a=o.objectNumber,s=o.offset,this.bytes.moveTo(this.firstOffset+s),u=this.parseObject(),f=vt.of(a,0),this.context.assign(f,u),this.shouldWaitForTick()?[4,Xe()]:[3,3]):[3,4];case 2:l.sent(),l.label=3;case 3:return n++,[3,1];case 4:return[2]}})})},r.prototype.parseOffsetsAndObjectNumbers=function(){for(var e=[],n=0,i=this.objectCount;n<i;n++){this.skipWhitespaceAndComments();var o=this.parseRawInt();this.skipWhitespaceAndComments();var a=this.parseRawInt();e.push({objectNumber:o,offset:a})}return e},r.forStream=function(e,n){return new r(e,n)},r})(oo),nf=Tg;var Eg=(function(){function t(r){this.alreadyParsed=!1,this.dict=r.dict,this.bytes=Nr.fromPDFRawStream(r),this.context=this.dict.context;var e=this.dict.lookup(w.of("Size"),nt),n=this.dict.lookup(w.of("Index"));if(n instanceof dt){this.subsections=[];for(var i=0,o=n.size();i<o;i+=2){var a=n.lookup(i+0,nt).asNumber(),s=n.lookup(i+1,nt).asNumber();this.subsections.push({firstObjectNumber:a,length:s})}}else this.subsections=[{firstObjectNumber:0,length:e.asNumber()}];var u=this.dict.lookup(w.of("W"),dt);this.byteWidths=[-1,-1,-1];for(var i=0,o=u.size();i<o;i++)this.byteWidths[i]=u.lookup(i,nt).asNumber()}return t.prototype.parseIntoContext=function(){if(this.alreadyParsed)throw new Rn("PDFXRefStreamParser","parseIntoContext");this.alreadyParsed=!0,this.context.trailerInfo={Root:this.dict.get(w.of("Root")),Encrypt:this.dict.get(w.of("Encrypt")),Info:this.dict.get(w.of("Info")),ID:this.dict.get(w.of("ID"))};var r=this.parseEntries();return r},t.prototype.parseEntries=function(){for(var r=[],e=this.byteWidths,n=e[0],i=e[1],o=e[2],a=0,s=this.subsections.length;a<s;a++)for(var u=this.subsections[a],f=u.firstObjectNumber,l=u.length,c=0;c<l;c++){for(var h=0,d=0,p=n;d<p;d++)h=h<<8|this.bytes.next();for(var v=0,d=0,p=i;d<p;d++)v=v<<8|this.bytes.next();for(var m=0,d=0,p=o;d<p;d++)m=m<<8|this.bytes.next();n===0&&(h=1);var g=f+c,x={ref:vt.of(g,m),offset:v,deleted:h===0,inObjectStream:h===2};r.push(x)}return r},t.forStream=function(r){return new t(r)},t})(),of=Eg;var Og=(function(t){V(r,t);function r(e,n,i,o){n===void 0&&(n=1/0),i===void 0&&(i=!1),o===void 0&&(o=!1);var a=t.call(this,Nr.of(e),Nn.create(),o)||this;return a.alreadyParsed=!1,a.parsedObjects=0,a.shouldWaitForTick=function(){return a.parsedObjects+=1,a.parsedObjects%a.objectsPerTick===0},a.objectsPerTick=n,a.throwOnInvalidObject=i,a}return r.prototype.parseDocument=function(){return st(this,void 0,void 0,function(){var e,n;return ft(this,function(i){switch(i.label){case 0:if(this.alreadyParsed)throw new Rn("PDFParser","parseDocument");this.alreadyParsed=!0,this.context.header=this.parseHeader(),i.label=1;case 1:return this.bytes.done()?[3,3]:[4,this.parseDocumentSection()];case 2:if(i.sent(),n=this.bytes.offset(),n===e)throw new Xc(this.bytes.position());return e=n,[3,1];case 3:return this.maybeRecoverRoot(),this.context.lookup(vt.of(0))&&(console.warn("Removing parsed object: 0 0 R"),this.context.delete(vt.of(0))),[2,this.context]}})})},r.prototype.maybeRecoverRoot=function(){var e=function(l){return l instanceof ot&&l.lookup(w.of("Type"))===w.of("Catalog")},n=this.context.lookup(this.context.trailerInfo.Root);if(!e(n))for(var i=this.context.enumerateIndirectObjects(),o=0,a=i.length;o<a;o++){var s=i[o],u=s[0],f=s[1];e(f)&&(this.context.trailerInfo.Root=u)}},r.prototype.parseHeader=function(){for(;!this.bytes.done();){if(this.matchKeyword(jt.header)){var e=this.parseRawInt();this.bytes.assertNext(S.Period);var n=this.parseRawInt(),i=hr.forVersion(e,n);return this.skipBinaryHeaderComment(),i}this.bytes.next()}throw new _c(this.bytes.position())},r.prototype.parseIndirectObjectHeader=function(){this.skipWhitespaceAndComments();var e=this.parseRawInt();this.skipWhitespaceAndComments();var n=this.parseRawInt();if(this.skipWhitespaceAndComments(),!this.matchKeyword(jt.obj))throw new Zc(this.bytes.position(),jt.obj);return vt.of(e,n)},r.prototype.matchIndirectObjectHeader=function(){var e=this.bytes.offset();try{return this.parseIndirectObjectHeader(),!0}catch{return this.bytes.moveTo(e),!1}},r.prototype.parseIndirectObject=function(){return st(this,void 0,void 0,function(){var e,n;return ft(this,function(i){switch(i.label){case 0:return e=this.parseIndirectObjectHeader(),this.skipWhitespaceAndComments(),n=this.parseObject(),this.skipWhitespaceAndComments(),this.matchKeyword(jt.endobj),n instanceof $e&&n.dict.lookup(w.of("Type"))===w.of("ObjStm")?[4,nf.forStream(n,this.shouldWaitForTick).parseIntoContext()]:[3,2];case 1:return i.sent(),[3,3];case 2:n instanceof $e&&n.dict.lookup(w.of("Type"))===w.of("XRef")?of.forStream(n).parseIntoContext():this.context.assign(e,n),i.label=3;case 3:return[2,e]}})})},r.prototype.tryToParseInvalidIndirectObject=function(){var e=this.bytes.position(),n="Trying to parse invalid object: "+JSON.stringify(e)+")";if(this.throwOnInvalidObject)throw new Error(n);console.warn(n);var i=this.parseIndirectObjectHeader();console.warn("Invalid object ref: "+i),this.skipWhitespaceAndComments();for(var o=this.bytes.offset(),a=!0;!this.bytes.done()&&(this.matchKeyword(jt.endobj)&&(a=!1),!!a);)this.bytes.next();if(a)throw new Gc(e);var s=this.bytes.offset()-jt.endobj.length,u=Vi.of(this.bytes.slice(o,s));return this.context.assign(i,u),i},r.prototype.parseIndirectObjects=function(){return st(this,void 0,void 0,function(){var e,n;return ft(this,function(i){switch(i.label){case 0:this.skipWhitespaceAndComments(),i.label=1;case 1:if(!(!this.bytes.done()&&ie[this.bytes.peek()]))return[3,8];e=this.bytes.offset(),i.label=2;case 2:return i.trys.push([2,4,,5]),[4,this.parseIndirectObject()];case 3:return i.sent(),[3,5];case 4:return n=i.sent(),this.bytes.moveTo(e),this.tryToParseInvalidIndirectObject(),[3,5];case 5:return this.skipWhitespaceAndComments(),this.skipJibberish(),this.shouldWaitForTick()?[4,Xe()]:[3,7];case 6:i.sent(),i.label=7;case 7:return[3,1];case 8:return[2]}})})},r.prototype.maybeParseCrossRefSection=function(){if(this.skipWhitespaceAndComments(),!!this.matchKeyword(jt.xref)){this.skipWhitespaceAndComments();for(var e=-1,n=Mi.createEmpty();!this.bytes.done()&&ie[this.bytes.peek()];){var i=this.parseRawInt();this.skipWhitespaceAndComments();var o=this.parseRawInt();this.skipWhitespaceAndComments();var a=this.bytes.peek();if(a===S.n||a===S.f){var s=vt.of(e,o);this.bytes.next()===S.n?n.addEntry(s,i):n.addDeletedEntry(s,i),e+=1}else e=i;this.skipWhitespaceAndComments()}return n}},r.prototype.maybeParseTrailerDict=function(){if(this.skipWhitespaceAndComments(),!!this.matchKeyword(jt.trailer)){this.skipWhitespaceAndComments();var e=this.parseDict(),n=this.context;n.trailerInfo={Root:e.get(w.of("Root"))||n.trailerInfo.Root,Encrypt:e.get(w.of("Encrypt"))||n.trailerInfo.Encrypt,Info:e.get(w.of("Info"))||n.trailerInfo.Info,ID:e.get(w.of("ID"))||n.trailerInfo.ID}}},r.prototype.maybeParseTrailer=function(){if(this.skipWhitespaceAndComments(),!!this.matchKeyword(jt.startxref)){this.skipWhitespaceAndComments();var e=this.parseRawInt();return this.skipWhitespace(),this.matchKeyword(jt.eof),this.skipWhitespaceAndComments(),this.matchKeyword(jt.eof),this.skipWhitespaceAndComments(),nn.forLastCrossRefSectionOffset(e)}},r.prototype.parseDocumentSection=function(){return st(this,void 0,void 0,function(){return ft(this,function(e){switch(e.label){case 0:return[4,this.parseIndirectObjects()];case 1:return e.sent(),this.maybeParseCrossRefSection(),this.maybeParseTrailerDict(),this.maybeParseTrailer(),this.skipJibberish(),[2]}})})},r.prototype.skipJibberish=function(){for(this.skipWhitespaceAndComments();!this.bytes.done();){var e=this.bytes.offset(),n=this.bytes.peek(),i=n>=S.Space&&n<=S.Tilde;if(i&&(this.matchKeyword(jt.xref)||this.matchKeyword(jt.trailer)||this.matchKeyword(jt.startxref)||this.matchIndirectObjectHeader())){this.bytes.moveTo(e);break}this.bytes.next()}},r.prototype.skipBinaryHeaderComment=function(){this.skipWhitespaceAndComments();try{var e=this.bytes.offset();this.parseIndirectObjectHeader(),this.bytes.moveTo(e)}catch{this.bytes.next(),this.skipWhitespaceAndComments()}},r.forBytesWithOptions=function(e,n,i,o){return new r(e,n,i,o)},r})(oo),af=Og;var er=function(t){return 1<<t},qn;(function(t){t[t.Invisible=er(0)]="Invisible",t[t.Hidden=er(1)]="Hidden",t[t.Print=er(2)]="Print",t[t.NoZoom=er(3)]="NoZoom",t[t.NoRotate=er(4)]="NoRotate",t[t.NoView=er(5)]="NoView",t[t.ReadOnly=er(6)]="ReadOnly",t[t.Locked=er(7)]="Locked",t[t.ToggleNoView=er(8)]="ToggleNoView",t[t.LockedContents=er(9)]="LockedContents"})(qn||(qn={}));var ao=function(t){return t instanceof w?t:w.of(t)},gt=function(t){return t instanceof nt?t:nt.of(t)},wt=function(t){return t instanceof nt?t.asNumber():t};var so;(function(t){t.Degrees="degrees",t.Radians="radians"})(so||(so={}));var ut=function(t){return I(t,"degreeAngle",["number"]),{type:so.Degrees,angle:t}},Sh=so.Radians,Dh=so.Degrees,sf=function(t){return t*Math.PI/180},Rg=function(t){return t*180/Math.PI},se=function(t){return t.type===Sh?t.angle:t.type===Dh?sf(t.angle):Hr("Invalid rotation: "+JSON.stringify(t))},la=function(t){return t.type===Sh?Rg(t.angle):t.type===Dh?t.angle:Hr("Invalid rotation: "+JSON.stringify(t))},qe=function(t){t===void 0&&(t=0);var r=t/90%4;return r===0?0:r===1?90:r===2?180:r===3?270:0},vr=function(t,r){r===void 0&&(r=0);var e=qe(r);return e===90||e===270?{width:t.height,height:t.width}:{width:t.width,height:t.height}},kh=function(t,r,e){r===void 0&&(r=0),e===void 0&&(e=0);var n=t.x,i=t.y,o=t.width,a=t.height,s=qe(e),u=r/2;return s===0?{x:n-u,y:i-u,width:o,height:a}:s===90?{x:n-a+u,y:i-u,width:a,height:o}:s===180?{x:n-o+u,y:i-a+u,width:o,height:a}:s===270?{x:n-u,y:i-o+u,width:a,height:o}:{x:n-u,y:i-u,width:o,height:a}};var ff=function(){return Ct.of(Pt.ClipNonZero)};var ca=Math.cos,ha=Math.sin,da=Math.tan,pa=function(t,r,e,n,i,o){return Ct.of(Pt.ConcatTransformationMatrix,[gt(t),gt(r),gt(e),gt(n),gt(i),gt(o)])},ye=function(t,r){return pa(1,0,0,1,t,r)},hn=function(t,r){return pa(t,0,0,r,0,0)},dn=function(t){return pa(ca(wt(t)),ha(wt(t)),-ha(wt(t)),ca(wt(t)),0,0)},fo=function(t){return dn(sf(wt(t)))},va=function(t,r){return pa(1,da(wt(t)),da(wt(r)),1,0,0)};var uo=function(t,r){return Ct.of(Pt.SetLineDashPattern,["["+t.map(gt).join(" ")+"]",gt(r)])};var cn;(function(t){t[t.Butt=0]="Butt",t[t.Round=1]="Round",t[t.Projecting=2]="Projecting"})(cn||(cn={}));var lo=function(t){return Ct.of(Pt.SetLineCapStyle,[gt(t)])},Ch;(function(t){t[t.Miter=0]="Miter",t[t.Round=1]="Round",t[t.Bevel=2]="Bevel"})(Ch||(Ch={}));var jr=function(t){return Ct.of(Pt.SetGraphicsStateParams,[ao(t)])},Kt=function(){return Ct.of(Pt.PushGraphicsState)},Xt=function(){return Ct.of(Pt.PopGraphicsState)},Gn=function(t){return Ct.of(Pt.SetLineWidth,[gt(t)])},be=function(t,r,e,n,i,o){return Ct.of(Pt.AppendBezierCurve,[gt(t),gt(r),gt(e),gt(n),gt(i),gt(o)])},co=function(t,r,e,n){return Ct.of(Pt.CurveToReplicateInitialPoint,[gt(t),gt(r),gt(e),gt(n)])},rr=function(){return Ct.of(Pt.ClosePath)},ze=function(t,r){return Ct.of(Pt.MoveTo,[gt(t),gt(r)])},te=function(t,r){return Ct.of(Pt.LineTo,[gt(t),gt(r)])};var Hn=function(){return Ct.of(Pt.StrokePath)},ma=function(){return Ct.of(Pt.FillNonZero)},ga=function(){return Ct.of(Pt.FillNonZeroAndStroke)},uf=function(){return Ct.of(Pt.EndPath)},Ah=function(){return Ct.of(Pt.NextLine)};var lf=function(t){return Ct.of(Pt.ShowText,[t])},cf=function(){return Ct.of(Pt.BeginText)},hf=function(){return Ct.of(Pt.EndText)},ho=function(t,r){return Ct.of(Pt.SetFontAndSize,[ao(t),gt(r)])};var Th=function(t){return Ct.of(Pt.SetTextLineHeight,[gt(t)])};var Ph;(function(t){t[t.Fill=0]="Fill",t[t.Outline=1]="Outline",t[t.FillAndOutline=2]="FillAndOutline",t[t.Invisible=3]="Invisible",t[t.FillAndClip=4]="FillAndClip",t[t.OutlineAndClip=5]="OutlineAndClip",t[t.FillAndOutlineAndClip=6]="FillAndOutlineAndClip",t[t.Clip=7]="Clip"})(Ph||(Ph={}));var Bg=function(t,r,e,n,i,o){return Ct.of(Pt.SetTextMatrix,[gt(t),gt(r),gt(e),gt(n),gt(i),gt(o)])},df=function(t,r,e,n,i){return Bg(ca(wt(t)),ha(wt(t))+da(wt(r)),-ha(wt(t))+da(wt(e)),ca(wt(t)),n,i)};var po=function(t){return Ct.of(Pt.DrawObject,[ao(t)])},Eh=function(t){return Ct.of(Pt.NonStrokingColorGray,[gt(t)])},Oh=function(t){return Ct.of(Pt.StrokingColorGray,[gt(t)])},Rh=function(t,r,e){return Ct.of(Pt.NonStrokingColorRgb,[gt(t),gt(r),gt(e)])},Bh=function(t,r,e){return Ct.of(Pt.StrokingColorRgb,[gt(t),gt(r),gt(e)])},Ih=function(t,r,e,n){return Ct.of(Pt.NonStrokingColorCmyk,[gt(t),gt(r),gt(e),gt(n)])},zh=function(t,r,e,n){return Ct.of(Pt.StrokingColorCmyk,[gt(t),gt(r),gt(e),gt(n)])},pf=function(t){return Ct.of(Pt.BeginMarkedContent,[ao(t)])},vf=function(){return Ct.of(Pt.EndMarkedContent)};var Ur;(function(t){t.Grayscale="Grayscale",t.RGB="RGB",t.CMYK="CMYK"})(Ur||(Ur={}));var mf=function(t){return le(t,"gray",0,1),{type:Ur.Grayscale,gray:t}},Ft=function(t,r,e){return le(t,"red",0,1),le(r,"green",0,1),le(e,"blue",0,1),{type:Ur.RGB,red:t,green:r,blue:e}},gf=function(t,r,e,n){return le(t,"cyan",0,1),le(r,"magenta",0,1),le(e,"yellow",0,1),le(n,"key",0,1),{type:Ur.CMYK,cyan:t,magenta:r,yellow:e,key:n}},yf=Ur.Grayscale,bf=Ur.RGB,xf=Ur.CMYK,nr=function(t){return t.type===yf?Eh(t.gray):t.type===bf?Rh(t.red,t.green,t.blue):t.type===xf?Ih(t.cyan,t.magenta,t.yellow,t.key):Hr("Invalid color: "+JSON.stringify(t))},Kn=function(t){return t.type===yf?Oh(t.gray):t.type===bf?Bh(t.red,t.green,t.blue):t.type===xf?zh(t.cyan,t.magenta,t.yellow,t.key):Hr("Invalid color: "+JSON.stringify(t))},de=function(t,r){return r===void 0&&(r=1),t?.length===1?mf(t[0]*r):t?.length===3?Ft(t[0]*r,t[1]*r,t[2]*r):t?.length===4?gf(t[0]*r,t[1]*r,t[2]*r,t[3]*r):void 0},wf=function(t){return t.type===yf?[t.gray]:t.type===bf?[t.red,t.green,t.blue]:t.type===xf?[t.cyan,t.magenta,t.yellow,t.key]:Hr("Invalid color: "+JSON.stringify(t))};var lt=0,ct=0,Et=0,Ot=0,vo=0,mo=0,Nh=new Map([["A",7],["a",7],["C",6],["c",6],["H",1],["h",1],["L",2],["l",2],["M",2],["m",2],["Q",4],["q",4],["S",4],["s",4],["T",2],["t",2],["V",1],["v",1],["Z",0],["z",0]]),Ig=function(t){for(var r,e=[],n=[],i="",o=!1,a=0,s=0,u=t;s<u.length;s++){var f=u[s];if(Nh.has(f))a=Nh.get(f),r&&(i.length>0&&(n[n.length]=+i),e[e.length]={cmd:r,args:n},n=[],i="",o=!1),r=f;else if([" ",","].includes(f)||f==="-"&&i.length>0&&i[i.length-1]!=="e"||f==="."&&o){if(i.length===0)continue;n.length===a?(e[e.length]={cmd:r,args:n},n=[+i],r==="M"&&(r="L"),r==="m"&&(r="l")):n[n.length]=+i,o=f===".",i=["-","."].includes(f)?f:""}else i+=f,f==="."&&(o=!0)}return i.length>0&&(n.length===a?(e[e.length]={cmd:r,args:n},n=[+i],r==="M"&&(r="L"),r==="m"&&(r="l")):n[n.length]=+i),e[e.length]={cmd:r,args:n},e},zg=function(t){lt=ct=Et=Ot=vo=mo=0;for(var r=[],e=0;e<t.length;e++){var n=t[e];if(n.cmd&&typeof jh[n.cmd]=="function"){var i=jh[n.cmd](n.args);Array.isArray(i)?r=r.concat(i):r.push(i)}}return r},jh={M:function(t){return lt=t[0],ct=t[1],Et=Ot=null,vo=lt,mo=ct,ze(lt,ct)},m:function(t){return lt+=t[0],ct+=t[1],Et=Ot=null,vo=lt,mo=ct,ze(lt,ct)},C:function(t){return lt=t[4],ct=t[5],Et=t[2],Ot=t[3],be(t[0],t[1],t[2],t[3],t[4],t[5])},c:function(t){var r=be(t[0]+lt,t[1]+ct,t[2]+lt,t[3]+ct,t[4]+lt,t[5]+ct);return Et=lt+t[2],Ot=ct+t[3],lt+=t[4],ct+=t[5],r},S:function(t){(Et===null||Ot===null)&&(Et=lt,Ot=ct);var r=be(lt-(Et-lt),ct-(Ot-ct),t[0],t[1],t[2],t[3]);return Et=t[0],Ot=t[1],lt=t[2],ct=t[3],r},s:function(t){(Et===null||Ot===null)&&(Et=lt,Ot=ct);var r=be(lt-(Et-lt),ct-(Ot-ct),lt+t[0],ct+t[1],lt+t[2],ct+t[3]);return Et=lt+t[0],Ot=ct+t[1],lt+=t[2],ct+=t[3],r},Q:function(t){return Et=t[0],Ot=t[1],lt=t[2],ct=t[3],co(t[0],t[1],lt,ct)},q:function(t){var r=co(t[0]+lt,t[1]+ct,t[2]+lt,t[3]+ct);return Et=lt+t[0],Ot=ct+t[1],lt+=t[2],ct+=t[3],r},T:function(t){Et===null||Ot===null?(Et=lt,Ot=ct):(Et=lt-(Et-lt),Ot=ct-(Ot-ct));var r=co(Et,Ot,t[0],t[1]);return Et=lt-(Et-lt),Ot=ct-(Ot-ct),lt=t[0],ct=t[1],r},t:function(t){Et===null||Ot===null?(Et=lt,Ot=ct):(Et=lt-(Et-lt),Ot=ct-(Ot-ct));var r=co(Et,Ot,lt+t[0],ct+t[1]);return lt+=t[0],ct+=t[1],r},A:function(t){var r=Uh(lt,ct,t);return lt=t[5],ct=t[6],r},a:function(t){t[5]+=lt,t[6]+=ct;var r=Uh(lt,ct,t);return lt=t[5],ct=t[6],r},L:function(t){return lt=t[0],ct=t[1],Et=Ot=null,te(lt,ct)},l:function(t){return lt+=t[0],ct+=t[1],Et=Ot=null,te(lt,ct)},H:function(t){return lt=t[0],Et=Ot=null,te(lt,ct)},h:function(t){return lt+=t[0],Et=Ot=null,te(lt,ct)},V:function(t){return ct=t[0],Et=Ot=null,te(lt,ct)},v:function(t){return ct+=t[0],Et=Ot=null,te(lt,ct)},Z:function(){var t=rr();return lt=vo,ct=mo,t},z:function(){var t=rr();return lt=vo,ct=mo,t}},Uh=function(t,r,e){for(var n=e[0],i=e[1],o=e[2],a=e[3],s=e[4],u=e[5],f=e[6],l=Ng(u,f,n,i,a,s,o,t,r),c=[],h=0,d=l;h<d.length;h++){var p=d[h],v=jg.apply(void 0,p);c.push(be.apply(void 0,v))}return c},Ng=function(t,r,e,n,i,o,a,s,u){var f=a*(Math.PI/180),l=Math.sin(f),c=Math.cos(f);e=Math.abs(e),n=Math.abs(n),Et=c*(s-t)*.5+l*(u-r)*.5,Ot=c*(u-r)*.5-l*(s-t)*.5;var h=Et*Et/(e*e)+Ot*Ot/(n*n);h>1&&(h=Math.sqrt(h),e*=h,n*=h);var d=c/e,p=l/e,v=-l/n,m=c/n,g=d*s+p*u,x=v*s+m*u,F=d*t+p*r,C=v*t+m*r,D=(F-g)*(F-g)+(C-x)*(C-x),A=1/D-.25;A<0&&(A=0);var T=Math.sqrt(A);o===i&&(T=-T);var R=.5*(g+F)-T*(C-x),N=.5*(x+C)+T*(F-g),k=Math.atan2(x-N,g-R),O=Math.atan2(C-N,F-R),y=O-k;y<0&&o===1?y+=2*Math.PI:y>0&&o===0&&(y-=2*Math.PI);for(var B=Math.ceil(Math.abs(y/(Math.PI*.5+.001))),G=[],M=0;M<B;M++){var J=k+M*y/B,L=k+(M+1)*y/B;G[M]=[R,N,J,L,e,n,l,c]}return G},jg=function(t,r,e,n,i,o,a,s){var u=s*i,f=-a*o,l=a*i,c=s*o,h=.5*(n-e),d=8/3*Math.sin(h*.5)*Math.sin(h*.5)/Math.sin(h),p=t+Math.cos(e)-d*Math.sin(e),v=r+Math.sin(e)+d*Math.cos(e),m=t+Math.cos(n),g=r+Math.sin(n),x=m+d*Math.sin(n),F=g-d*Math.cos(n),C=[u*p+f*v,l*p+c*v,u*x+f*F,l*x+c*F,u*m+f*g,l*m+c*g];return C},Mh=function(t){return zg(Ig(t))};var Lh=function(t,r){for(var e=[Kt(),r.graphicsState&&jr(r.graphicsState),cf(),nr(r.color),ho(r.font,r.size),Th(r.lineHeight),df(se(r.rotate),se(r.xSkew),se(r.ySkew),r.x,r.y)].filter(Boolean),n=0,i=t.length;n<i;n++)e.push(lf(t[n]),Ah());return e.push(hf(),Xt()),e},xa=function(t,r){return[Kt(),r.graphicsState&&jr(r.graphicsState),ye(r.x,r.y),dn(se(r.rotate)),hn(r.width,r.height),va(se(r.xSkew),se(r.ySkew)),po(t),Xt()].filter(Boolean)},Wh=function(t,r){return[Kt(),r.graphicsState&&jr(r.graphicsState),ye(r.x,r.y),dn(se(r.rotate)),hn(r.xScale,r.yScale),va(se(r.xSkew),se(r.ySkew)),po(t),Xt()].filter(Boolean)},Vh=function(t){var r,e;return[Kt(),t.graphicsState&&jr(t.graphicsState),t.color&&Kn(t.color),Gn(t.thickness),uo((r=t.dashArray)!==null&&r!==void 0?r:[],(e=t.dashPhase)!==null&&e!==void 0?e:0),ze(t.start.x,t.start.y),t.lineCap&&lo(t.lineCap),ze(t.start.x,t.start.y),te(t.end.x,t.end.y),Hn(),Xt()].filter(Boolean)},pn=function(t){var r,e;return[Kt(),t.graphicsState&&jr(t.graphicsState),t.color&&nr(t.color),t.borderColor&&Kn(t.borderColor),Gn(t.borderWidth),t.borderLineCap&&lo(t.borderLineCap),uo((r=t.borderDashArray)!==null&&r!==void 0?r:[],(e=t.borderDashPhase)!==null&&e!==void 0?e:0),ye(t.x,t.y),dn(se(t.rotate)),va(se(t.xSkew),se(t.ySkew)),ze(0,0),te(0,t.height),te(t.width,t.height),te(t.width,0),rr(),t.color&&t.borderWidth?ga():t.color?ma():t.borderColor?Hn():rr(),Xt()].filter(Boolean)},ya=4*((Math.sqrt(2)-1)/3),Ug=function(t){var r=wt(t.x),e=wt(t.y),n=wt(t.xScale),i=wt(t.yScale);r-=n,e-=i;var o=n*ya,a=i*ya,s=r+n*2,u=e+i*2,f=r+n,l=e+i;return[Kt(),ze(r,l),be(r,l-a,f-o,e,f,e),be(f+o,e,s,l-a,s,l),be(s,l+a,f+o,u,f,u),be(f-o,u,r,l+a,r,l),Xt()]},Mg=function(t){var r=wt(t.x),e=wt(t.y),n=wt(t.xScale),i=wt(t.yScale),o=-n,a=-i,s=n*ya,u=i*ya,f=o+n*2,l=a+i*2,c=o+n,h=a+i;return[ye(r,e),dn(se(t.rotate)),ze(o,h),be(o,h-u,c-s,a,c,a),be(c+s,a,f,h-u,f,h),be(f,h+u,c+s,l,c,l),be(c-s,l,o,h+u,o,h)]},ba=function(t){var r,e,n;return Dt([Kt(),t.graphicsState&&jr(t.graphicsState),t.color&&nr(t.color),t.borderColor&&Kn(t.borderColor),Gn(t.borderWidth),t.borderLineCap&&lo(t.borderLineCap),uo((r=t.borderDashArray)!==null&&r!==void 0?r:[],(e=t.borderDashPhase)!==null&&e!==void 0?e:0)],t.rotate===void 0?Ug({x:t.x,y:t.y,xScale:t.xScale,yScale:t.yScale}):Mg({x:t.x,y:t.y,xScale:t.xScale,yScale:t.yScale,rotate:(n=t.rotate)!==null&&n!==void 0?n:ut(0)}),[t.color&&t.borderWidth?ga():t.color?ma():t.borderColor?Hn():rr(),Xt()]).filter(Boolean)},qh=function(t,r){var e,n,i;return Dt([Kt(),r.graphicsState&&jr(r.graphicsState),ye(r.x,r.y),dn(se((e=r.rotate)!==null&&e!==void 0?e:ut(0))),r.scale?hn(r.scale,-r.scale):hn(1,-1),r.color&&nr(r.color),r.borderColor&&Kn(r.borderColor),r.borderWidth&&Gn(r.borderWidth),r.borderLineCap&&lo(r.borderLineCap),uo((n=r.borderDashArray)!==null&&n!==void 0?n:[],(i=r.borderDashPhase)!==null&&i!==void 0?i:0)],Mh(t),[r.color&&r.borderWidth?ga():r.color?ma():r.borderColor?Hn():rr(),Xt()]).filter(Boolean)},Lg=function(t){var r=wt(t.size),e=-1+.75,n=-1+.51,i=1-.525,o=1-.31,a=-1+.325,s=-((a-e)*(o-e))/(i-n)+n;return[Kt(),t.color&&Kn(t.color),Gn(t.thickness),ye(t.x,t.y),ze(a*r,s*r),te(e*r,n*r),te(o*r,i*r),Hn(),Xt()].filter(Boolean)},Ge=function(t){return t.rotation===0?[ye(0,0),fo(0)]:t.rotation===90?[ye(t.width,0),fo(90)]:t.rotation===180?[ye(t.width,t.height),fo(180)]:t.rotation===270?[ye(0,t.height),fo(270)]:[]},go=function(t){var r=pn({x:t.x,y:t.y,width:t.width,height:t.height,borderWidth:t.borderWidth,color:t.color,borderColor:t.borderColor,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)});if(!t.filled)return r;var e=wt(t.width),n=wt(t.height),i=Math.min(e,n)/2,o=Lg({x:e/2,y:n/2,size:i,thickness:t.thickness,color:t.markColor});return Dt([Kt()],r,o,[Xt()])},yo=function(t){var r=wt(t.width),e=wt(t.height),n=Math.min(r,e)/2,i=ba({x:t.x,y:t.y,xScale:n,yScale:n,color:t.color,borderColor:t.borderColor,borderWidth:t.borderWidth});if(!t.filled)return i;var o=ba({x:t.x,y:t.y,xScale:n*.45,yScale:n*.45,color:t.dotColor,borderColor:void 0,borderWidth:0});return Dt([Kt()],i,o,[Xt()])},Ff=function(t){var r=wt(t.x),e=wt(t.y),n=wt(t.width),i=wt(t.height),o=pn({x:r,y:e,width:n,height:i,borderWidth:t.borderWidth,color:t.color,borderColor:t.borderColor,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}),a=Sf(t.textLines,{color:t.textColor,font:t.font,size:t.fontSize,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)});return Dt([Kt()],o,a,[Xt()])},Sf=function(t,r){for(var e=[cf(),nr(r.color),ho(r.font,r.size)],n=0,i=t.length;n<i;n++){var o=t[n],a=o.encoded,s=o.x,u=o.y;e.push(df(se(r.rotate),se(r.xSkew),se(r.ySkew),s,u),lf(a))}return e.push(hf()),e},Df=function(t){var r=wt(t.x),e=wt(t.y),n=wt(t.width),i=wt(t.height),o=wt(t.borderWidth),a=wt(t.padding),s=r+o/2+a,u=e+o/2+a,f=n-(o/2+a)*2,l=i-(o/2+a)*2,c=[ze(s,u),te(s,u+l),te(s+f,u+l),te(s+f,u),rr(),ff(),uf()],h=pn({x:r,y:e,width:n,height:i,borderWidth:t.borderWidth,color:t.color,borderColor:t.borderColor,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}),d=Sf(t.textLines,{color:t.textColor,font:t.font,size:t.fontSize,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}),p=Dt([pf("Tx"),Kt()],d,[Xt(),vf()]);return Dt([Kt()],h,c,p,[Xt()])},Gh=function(t){for(var r=wt(t.x),e=wt(t.y),n=wt(t.width),i=wt(t.height),o=wt(t.lineHeight),a=wt(t.borderWidth),s=wt(t.padding),u=r+a/2+s,f=e+a/2+s,l=n-(a/2+s)*2,c=i-(a/2+s)*2,h=[ze(u,f),te(u,f+c),te(u+l,f+c),te(u+l,f),rr(),ff(),uf()],d=pn({x:r,y:e,width:n,height:i,borderWidth:t.borderWidth,color:t.color,borderColor:t.borderColor,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}),p=[],v=0,m=t.selectedLines.length;v<m;v++){var g=t.textLines[t.selectedLines[v]];p.push.apply(p,pn({x:g.x-s,y:g.y-(o-g.height)/2,width:n-a,height:g.height+(o-g.height)/2,borderWidth:0,color:t.selectedColor,borderColor:void 0,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}))}var x=Sf(t.textLines,{color:t.textColor,font:t.font,size:t.fontSize,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)}),F=Dt([pf("Tx"),Kt()],x,[Xt(),vf()]);return Dt([Kt()],d,p,h,F,[Xt()])};var Hh=(function(t){V(r,t);function r(){var e=this,n="Input document to `PDFDocument.load` is encrypted. You can use `PDFDocument.load(..., { ignoreEncryption: true })` if you wish to load the document anyways.";return e=t.call(this,n)||this,e}return r})(Error);var Kh=(function(t){V(r,t);function r(){var e=this,n="Input to `PDFDocument.embedFont` was a custom font, but no `fontkit` instance was found. You must register a `fontkit` instance with `PDFDocument.registerFontkit(...)` before embedding custom fonts.";return e=t.call(this,n)||this,e}return r})(Error);var Xh=(function(t){V(r,t);function r(){var e=this,n="A `page` passed to `PDFDocument.addPage` or `PDFDocument.insertPage` was from a different (foreign) PDF document. If you want to copy pages from one PDFDocument to another, you must use `PDFDocument.copyPages(...)` to copy the pages before adding or inserting them.";return e=t.call(this,n)||this,e}return r})(Error);var _h=(function(t){V(r,t);function r(){var e=this,n="PDFDocument has no pages so `PDFDocument.removePage` cannot be called";return e=t.call(this,n)||this,e}return r})(Error);var Zh=(function(t){V(r,t);function r(e){var n=this,i='PDFDocument has no form field with the name "'+e+'"';return n=t.call(this,i)||this,n}return r})(Error);var Mr=(function(t){V(r,t);function r(e,n,i){var o,a,s=this,u=n?.name,f=(a=(o=i?.constructor)===null||o===void 0?void 0:o.name)!==null&&a!==void 0?a:i,l='Expected field "'+e+'" to be of type '+u+", "+("but it is actually of type "+f);return s=t.call(this,l)||this,s}return r})(Error);var B5=(function(t){V(r,t);function r(e){var n=this,i='Failed to select check box due to missing onValue: "'+e+'"';return n=t.call(this,i)||this,n}return r})(Error);var kf=(function(t){V(r,t);function r(e){var n=this,i='A field already exists with the specified name: "'+e+'"';return n=t.call(this,i)||this,n}return r})(Error);var Yh=(function(t){V(r,t);function r(e){var n=this,i='Field name contains invalid component: "'+e+'"';return n=t.call(this,i)||this,n}return r})(Error);var I5=(function(t){V(r,t);function r(e){var n=this,i='A non-terminal field already exists with the specified name: "'+e+'"';return n=t.call(this,i)||this,n}return r})(Error);var Jh=(function(t){V(r,t);function r(e){var n=this,i="Reading rich text fields is not supported: Attempted to read rich text field: "+e;return n=t.call(this,i)||this,n}return r})(Error);var Qh=(function(t){V(r,t);function r(e,n){var i=this,o="Failed to layout combed text as lineLength="+e+" is greater than cellCount="+n;return i=t.call(this,o)||this,i}return r})(Error);var $h=(function(t){V(r,t);function r(e,n,i){var o=this,a="Attempted to set text with length="+e+" for TextField with maxLength="+n+" and name="+i;return o=t.call(this,a)||this,o}return r})(Error);var td=(function(t){V(r,t);function r(e,n,i){var o=this,a="Attempted to set maxLength="+n+", which is less than "+e+", the length of this field's current value (name="+i+")";return o=t.call(this,a)||this,o}return r})(Error);var _t;(function(t){t[t.Left=0]="Left",t[t.Center=1]="Center",t[t.Right=2]="Right"})(_t||(_t={}));var ed=4,rd=500,nd=function(t,r,e,n){n===void 0&&(n=!1);for(var i=ed;i<rd;){for(var o=0,a=0,s=t.length;a<s;a++){o+=1;for(var u=t[a],f=u.split(" "),l=e.width,c=0,h=f.length;c<h;c++){var d=c===h-1,p=d?f[c]:f[c]+" ",v=r.widthOfTextAtSize(p,i);l-=v,l<=0&&(o+=1,l=e.width-v)}}if(!n&&o>t.length)return i-1;var m=r.heightAtSize(i),g=m+m*.2,x=g*o;if(x>Math.abs(e.height))return i-1;i+=1}return i},Wg=function(t,r,e,n){for(var i=e.width/n,o=e.height,a=ed,s=su(t);a<rd;){for(var u=0,f=s.length;u<f;u++){var l=s[u],c=r.widthOfTextAtSize(l,a)>i*.75;if(c)return a-1}var h=r.heightAtSize(a,{descender:!1});if(h>o)return a-1;a+=1}return a},Vg=function(t){for(var r=t.length;r>0;r--)if(/\s/.test(t[r]))return r},qg=function(t,r,e,n){for(var i,o=t.length;o>0;){var a=t.substring(0,o),s=e.encodeText(a),u=e.widthOfTextAtSize(a,n);if(u<r){var f=t.substring(o)||void 0;return{line:a,encoded:s,width:u,remainder:f}}o=(i=Vg(a))!==null&&i!==void 0?i:0}return{line:t,encoded:e.encodeText(t),width:e.widthOfTextAtSize(t,n),remainder:void 0}},Cf=function(t,r){var e=r.alignment,n=r.fontSize,i=r.font,o=r.bounds,a=Ao(Vr(t));(n===void 0||n===0)&&(n=nd(a,i,o,!0));for(var s=i.heightAtSize(n),u=s+s*.2,f=[],l=o.x,c=o.y,h=o.x+o.width,d=o.y+o.height,p=o.y+o.height,v=0,m=a.length;v<m;v++)for(var g=a[v];g!==void 0;){var x=qg(g,o.width,i,n),F=x.line,C=x.encoded,D=x.width,A=x.remainder,T=e===_t.Left?o.x:e===_t.Center?o.x+o.width/2-D/2:e===_t.Right?o.x+o.width-D:o.x;p-=u,T<l&&(l=T),p<c&&(c=p),T+D>h&&(h=T+D),p+s>d&&(d=p+s),f.push({text:F,encoded:C,width:D,height:s,x:T,y:p}),g=A?.trim()}return{fontSize:n,lineHeight:u,lines:f,bounds:{x:l,y:c,width:h-l,height:d-c}}},id=function(t,r){var e=r.fontSize,n=r.font,i=r.bounds,o=r.cellCount,a=ts(Vr(t));if(a.length>o)throw new Qh(a.length,o);(e===void 0||e===0)&&(e=Wg(a,n,i,o));for(var s=i.width/o,u=n.heightAtSize(e,{descender:!1}),f=i.y+(i.height/2-u/2),l=[],c=i.x,h=i.y,d=i.x+i.width,p=i.y+i.height,v=0,m=0;v<o;){var g=es(a,m),x=g[0],F=g[1],C=n.encodeText(x),D=n.widthOfTextAtSize(x,e),A=i.x+(s*v+s/2),T=A-D/2;T<c&&(c=T),f<h&&(h=f),T+D>d&&(d=T+D),f+u>p&&(p=f+u),l.push({text:a,encoded:C,width:D,height:u,x:T,y:f}),v+=1,m+=F}return{fontSize:e,cells:l,bounds:{x:c,y:h,width:d-c,height:p-h}}},bo=function(t,r){var e=r.alignment,n=r.fontSize,i=r.font,o=r.bounds,a=ts(Vr(t));(n===void 0||n===0)&&(n=nd([a],i,o));var s=i.encodeText(a),u=i.widthOfTextAtSize(a,n),f=i.heightAtSize(n,{descender:!1}),l=e===_t.Left?o.x:e===_t.Center?o.x+o.width/2-u/2:e===_t.Right?o.x+o.width-u:o.x,c=o.y+(o.height/2-f/2);return{fontSize:n,line:{text:a,encoded:s,width:u,height:f,x:l,y:c},bounds:{x:l,y:c,width:u,height:f}}};var Ue=function(t){return"normal"in t?t:{normal:t}},Gg=/\/([^\0\t\n\f\r\ ]+)[\0\t\n\f\r\ ]+(\d*\.\d+|\d+)[\0\t\n\f\r\ ]+Tf/,Lr=function(t){var r,e,n=(r=t.getDefaultAppearance())!==null&&r!==void 0?r:"",i=(e=di(n,Gg).match)!==null&&e!==void 0?e:[],o=Number(i[2]);return isFinite(o)?o:void 0},Hg=/(\d*\.\d+|\d+)[\0\t\n\f\r\ ]*(\d*\.\d+|\d+)?[\0\t\n\f\r\ ]*(\d*\.\d+|\d+)?[\0\t\n\f\r\ ]*(\d*\.\d+|\d+)?[\0\t\n\f\r\ ]+(g|rg|k)/,Ne=function(t){var r,e=(r=t.getDefaultAppearance())!==null&&r!==void 0?r:"",n=di(e,Hg).match,i=n??[],o=i[1],a=i[2],s=i[3],u=i[4],f=i[5];if(f==="g"&&o)return mf(Number(o));if(f==="rg"&&o&&a&&s)return Ft(Number(o),Number(a),Number(s));if(f==="k"&&o&&a&&s&&u)return gf(Number(o),Number(a),Number(s),Number(u))},je=function(t,r,e,n){var i;n===void 0&&(n=0);var o=[nr(r).toString(),ho((i=e?.name)!==null&&i!==void 0?i:"dummy__noop",n).toString()].join(`
`);t.setDefaultAppearance(o)},od=function(t,r){var e,n,i,o=Ne(r),a=Ne(t.acroField),s=r.getRectangle(),u=r.getAppearanceCharacteristics(),f=r.getBorderStyle(),l=(e=f?.getWidth())!==null&&e!==void 0?e:0,c=qe(u?.getRotation()),h=vr(s,c),d=h.width,p=h.height,v=Ge(pt(pt({},s),{rotation:c})),m=Ft(0,0,0),g=(n=de(u?.getBorderColor()))!==null&&n!==void 0?n:m,x=de(u?.getBackgroundColor()),F=de(u?.getBackgroundColor(),.8),C=(i=o??a)!==null&&i!==void 0?i:m;je(o?r:t.acroField,C);var D={x:0+l/2,y:0+l/2,width:d-l,height:p-l,thickness:1.5,borderWidth:l,borderColor:g,markColor:C};return{normal:{on:Dt(v,go(pt(pt({},D),{color:x,filled:!0}))),off:Dt(v,go(pt(pt({},D),{color:x,filled:!1})))},down:{on:Dt(v,go(pt(pt({},D),{color:F,filled:!0}))),off:Dt(v,go(pt(pt({},D),{color:F,filled:!1})))}}},ad=function(t,r){var e,n,i,o=Ne(r),a=Ne(t.acroField),s=r.getRectangle(),u=r.getAppearanceCharacteristics(),f=r.getBorderStyle(),l=(e=f?.getWidth())!==null&&e!==void 0?e:0,c=qe(u?.getRotation()),h=vr(s,c),d=h.width,p=h.height,v=Ge(pt(pt({},s),{rotation:c})),m=Ft(0,0,0),g=(n=de(u?.getBorderColor()))!==null&&n!==void 0?n:m,x=de(u?.getBackgroundColor()),F=de(u?.getBackgroundColor(),.8),C=(i=o??a)!==null&&i!==void 0?i:m;je(o?r:t.acroField,C);var D={x:d/2,y:p/2,width:d-l,height:p-l,borderWidth:l,borderColor:g,dotColor:C};return{normal:{on:Dt(v,yo(pt(pt({},D),{color:x,filled:!0}))),off:Dt(v,yo(pt(pt({},D),{color:x,filled:!1})))},down:{on:Dt(v,yo(pt(pt({},D),{color:F,filled:!0}))),off:Dt(v,yo(pt(pt({},D),{color:F,filled:!1})))}}},sd=function(t,r,e){var n,i,o,a,s,u=Ne(r),f=Ne(t.acroField),l=Lr(r),c=Lr(t.acroField),h=r.getRectangle(),d=r.getAppearanceCharacteristics(),p=r.getBorderStyle(),v=d?.getCaptions(),m=(n=v?.normal)!==null&&n!==void 0?n:"",g=(o=(i=v?.down)!==null&&i!==void 0?i:m)!==null&&o!==void 0?o:"",x=(a=p?.getWidth())!==null&&a!==void 0?a:0,F=qe(d?.getRotation()),C=vr(h,F),D=C.width,A=C.height,T=Ge(pt(pt({},h),{rotation:F})),R=Ft(0,0,0),N=de(d?.getBorderColor()),k=de(d?.getBackgroundColor()),O=de(d?.getBackgroundColor(),.8),y={x,y:x,width:D-x*2,height:A-x*2},B=bo(m,{alignment:_t.Center,fontSize:l??c,font:e,bounds:y}),G=bo(g,{alignment:_t.Center,fontSize:l??c,font:e,bounds:y}),M=Math.min(B.fontSize,G.fontSize),J=(s=u??f)!==null&&s!==void 0?s:R;je(u||l!==void 0?r:t.acroField,J,e,M);var L={x:0+x/2,y:0+x/2,width:D-x,height:A-x,borderWidth:x,borderColor:N,textColor:J,font:e.name,fontSize:M};return{normal:Dt(T,Ff(pt(pt({},L),{color:k,textLines:[B.line]}))),down:Dt(T,Ff(pt(pt({},L),{color:O,textLines:[G.line]})))}},fd=function(t,r,e){var n,i,o,a,s=Ne(r),u=Ne(t.acroField),f=Lr(r),l=Lr(t.acroField),c=r.getRectangle(),h=r.getAppearanceCharacteristics(),d=r.getBorderStyle(),p=(n=t.getText())!==null&&n!==void 0?n:"",v=(i=d?.getWidth())!==null&&i!==void 0?i:0,m=qe(h?.getRotation()),g=vr(c,m),x=g.width,F=g.height,C=Ge(pt(pt({},c),{rotation:m})),D=Ft(0,0,0),A=de(h?.getBorderColor()),T=de(h?.getBackgroundColor()),R,N,k=t.isCombed()?0:1,O={x:v+k,y:v+k,width:x-(v+k)*2,height:F-(v+k)*2};if(t.isMultiline()){var y=Cf(p,{alignment:t.getAlignment(),fontSize:f??l,font:e,bounds:O});R=y.lines,N=y.fontSize}else if(t.isCombed()){var y=id(p,{fontSize:f??l,font:e,bounds:O,cellCount:(o=t.getMaxLength())!==null&&o!==void 0?o:0});R=y.cells,N=y.fontSize}else{var y=bo(p,{alignment:t.getAlignment(),fontSize:f??l,font:e,bounds:O});R=[y.line],N=y.fontSize}var B=(a=s??u)!==null&&a!==void 0?a:D;je(s||f!==void 0?r:t.acroField,B,e,N);var G={x:0+v/2,y:0+v/2,width:x-v,height:F-v,borderWidth:v??0,borderColor:A,textColor:B,font:e.name,fontSize:N,color:T,textLines:R,padding:k};return Dt(C,Df(G))},ud=function(t,r,e){var n,i,o,a=Ne(r),s=Ne(t.acroField),u=Lr(r),f=Lr(t.acroField),l=r.getRectangle(),c=r.getAppearanceCharacteristics(),h=r.getBorderStyle(),d=(n=t.getSelected()[0])!==null&&n!==void 0?n:"",p=(i=h?.getWidth())!==null&&i!==void 0?i:0,v=qe(c?.getRotation()),m=vr(l,v),g=m.width,x=m.height,F=Ge(pt(pt({},l),{rotation:v})),C=Ft(0,0,0),D=de(c?.getBorderColor()),A=de(c?.getBackgroundColor()),T=1,R={x:p+T,y:p+T,width:g-(p+T)*2,height:x-(p+T)*2},N=bo(d,{alignment:_t.Left,fontSize:u??f,font:e,bounds:R}),k=N.line,O=N.fontSize,y=(o=a??s)!==null&&o!==void 0?o:C;je(a||u!==void 0?r:t.acroField,y,e,O);var B={x:0+p/2,y:0+p/2,width:g-p,height:x-p,borderWidth:p??0,borderColor:D,textColor:y,font:e.name,fontSize:O,color:A,textLines:[k],padding:T};return Dt(F,Df(B))},ld=function(t,r,e){var n,i,o=Ne(r),a=Ne(t.acroField),s=Lr(r),u=Lr(t.acroField),f=r.getRectangle(),l=r.getAppearanceCharacteristics(),c=r.getBorderStyle(),h=(n=c?.getWidth())!==null&&n!==void 0?n:0,d=qe(l?.getRotation()),p=vr(f,d),v=p.width,m=p.height,g=Ge(pt(pt({},f),{rotation:d})),x=Ft(0,0,0),F=de(l?.getBorderColor()),C=de(l?.getBackgroundColor()),D=t.getOptions(),A=t.getSelected();t.isSorted()&&D.sort();for(var T="",R=0,N=D.length;R<N;R++)T+=D[R],R<N-1&&(T+=`
`);for(var k=1,O={x:h+k,y:h+k,width:v-(h+k)*2,height:m-(h+k)*2},y=Cf(T,{alignment:_t.Left,fontSize:s??u,font:e,bounds:O}),B=y.lines,G=y.fontSize,M=y.lineHeight,J=[],R=0,N=B.length;R<N;R++){var L=B[R];A.includes(L.text)&&J.push(R)}var et=Ft(153/255,193/255,218/255),j=(i=o??a)!==null&&i!==void 0?i:x;return je(o||s!==void 0?r:t.acroField,j,e,G),Dt(g,Gh({x:0+h/2,y:0+h/2,width:v-h,height:m-h,borderWidth:h??0,borderColor:F,textColor:j,font:e.name,fontSize:G,color:C,textLines:B,lineHeight:M,selectedColor:et,selectedLines:J,padding:k}))};var Kg=(function(){function t(r,e,n){this.alreadyEmbedded=!1,I(r,"ref",[[vt,"PDFRef"]]),I(e,"doc",[[pe,"PDFDocument"]]),I(n,"embedder",[[Xi,"PDFPageEmbedder"]]),this.ref=r,this.doc=e,this.width=n.width,this.height=n.height,this.embedder=n}return t.prototype.scale=function(r){return I(r,"factor",["number"]),{width:this.width*r,height:this.height*r}},t.prototype.size=function(){return this.scale(1)},t.prototype.embed=function(){return st(this,void 0,void 0,function(){return ft(this,function(r){switch(r.label){case 0:return this.alreadyEmbedded?[3,2]:[4,this.embedder.embedIntoContext(this.doc.context,this.ref)];case 1:r.sent(),this.alreadyEmbedded=!0,r.label=2;case 2:return[2]}})})},t.of=function(r,e,n){return new t(r,e,n)},t})(),xo=Kg;var Xg=(function(){function t(r,e,n){this.modified=!0,I(r,"ref",[[vt,"PDFRef"]]),I(e,"doc",[[pe,"PDFDocument"]]),I(n,"embedder",[[an,"CustomFontEmbedder"],[on,"StandardFontEmbedder"]]),this.ref=r,this.doc=e,this.name=n.fontName,this.embedder=n}return t.prototype.encodeText=function(r){return I(r,"text",["string"]),this.modified=!0,this.embedder.encodeText(r)},t.prototype.widthOfTextAtSize=function(r,e){return I(r,"text",["string"]),I(e,"size",["number"]),this.embedder.widthOfTextAtSize(r,e)},t.prototype.heightAtSize=function(r,e){var n;return I(r,"size",["number"]),X(e?.descender,"options.descender",["boolean"]),this.embedder.heightOfFontAtSize(r,{descender:(n=e?.descender)!==null&&n!==void 0?n:!0})},t.prototype.sizeAtHeight=function(r){return I(r,"height",["number"]),this.embedder.sizeOfFontAtHeight(r)},t.prototype.getCharacterSet=function(){return this.embedder instanceof on?this.embedder.encoding.supportedCodePoints:this.embedder.font.characterSet},t.prototype.embed=function(){return st(this,void 0,void 0,function(){return ft(this,function(r){switch(r.label){case 0:return this.modified?[4,this.embedder.embedIntoContext(this.doc.context,this.ref)]:[3,2];case 1:r.sent(),this.modified=!1,r.label=2;case 2:return[2]}})})},t.of=function(r,e,n){return new t(r,e,n)},t})(),Jt=Xg;var _g=(function(){function t(r,e,n){I(r,"ref",[[vt,"PDFRef"]]),I(e,"doc",[[pe,"PDFDocument"]]),I(n,"embedder",[[Gi,"JpegEmbedder"],[Hi,"PngEmbedder"]]),this.ref=r,this.doc=e,this.width=n.width,this.height=n.height,this.embedder=n}return t.prototype.scale=function(r){return I(r,"factor",["number"]),{width:this.width*r,height:this.height*r}},t.prototype.scaleToFit=function(r,e){I(r,"width",["number"]),I(e,"height",["number"]);var n=r/this.width,i=e/this.height,o=Math.min(n,i);return this.scale(o)},t.prototype.size=function(){return this.scale(1)},t.prototype.embed=function(){return st(this,void 0,void 0,function(){var r,e,n;return ft(this,function(i){switch(i.label){case 0:return this.embedder?(this.embedTask||(r=this,e=r.doc,n=r.ref,this.embedTask=this.embedder.embedIntoContext(e.context,n)),[4,this.embedTask]):[2];case 1:return i.sent(),this.embedder=void 0,[2]}})})},t.of=function(r,e,n){return new t(r,e,n)},t})(),Xn=_g;var He;(function(t){t[t.Left=0]="Left",t[t.Center=1]="Center",t[t.Right=2]="Right"})(He||(He={}));var Me=function(t){X(t?.x,"options.x",["number"]),X(t?.y,"options.y",["number"]),X(t?.width,"options.width",["number"]),X(t?.height,"options.height",["number"]),X(t?.textColor,"options.textColor",[[Object,"Color"]]),X(t?.backgroundColor,"options.backgroundColor",[[Object,"Color"]]),X(t?.borderColor,"options.borderColor",[[Object,"Color"]]),X(t?.borderWidth,"options.borderWidth",["number"]),X(t?.rotate,"options.rotate",[[Object,"Rotation"]])},Zg=(function(){function t(r,e,n){I(r,"acroField",[[Ae,"PDFAcroTerminal"]]),I(e,"ref",[[vt,"PDFRef"]]),I(n,"doc",[[pe,"PDFDocument"]]),this.acroField=r,this.ref=e,this.doc=n}return t.prototype.getName=function(){var r;return(r=this.acroField.getFullyQualifiedName())!==null&&r!==void 0?r:""},t.prototype.isReadOnly=function(){return this.acroField.hasFlag(Ie.ReadOnly)},t.prototype.enableReadOnly=function(){this.acroField.setFlagTo(Ie.ReadOnly,!0)},t.prototype.disableReadOnly=function(){this.acroField.setFlagTo(Ie.ReadOnly,!1)},t.prototype.isRequired=function(){return this.acroField.hasFlag(Ie.Required)},t.prototype.enableRequired=function(){this.acroField.setFlagTo(Ie.Required,!0)},t.prototype.disableRequired=function(){this.acroField.setFlagTo(Ie.Required,!1)},t.prototype.isExported=function(){return!this.acroField.hasFlag(Ie.NoExport)},t.prototype.enableExporting=function(){this.acroField.setFlagTo(Ie.NoExport,!1)},t.prototype.disableExporting=function(){this.acroField.setFlagTo(Ie.NoExport,!0)},t.prototype.needsAppearancesUpdate=function(){throw new ue(this.constructor.name,"needsAppearancesUpdate")},t.prototype.defaultUpdateAppearances=function(r){throw new ue(this.constructor.name,"defaultUpdateAppearances")},t.prototype.markAsDirty=function(){this.doc.getForm().markFieldAsDirty(this.ref)},t.prototype.markAsClean=function(){this.doc.getForm().markFieldAsClean(this.ref)},t.prototype.isDirty=function(){return this.doc.getForm().fieldIsDirty(this.ref)},t.prototype.createWidget=function(r){var e,n=r.textColor,i=r.backgroundColor,o=r.borderColor,a=r.borderWidth,s=la(r.rotate),u=r.caption,f=r.x,l=r.y,c=r.width+a,h=r.height+a,d=!!r.hidden,p=r.page;Qo(s,"degreesAngle",90);var v=Wn.create(this.doc.context,this.ref),m=kh({x:f,y:l,width:c,height:h},a,s);v.setRectangle(m),p&&v.setP(p);var g=v.getOrCreateAppearanceCharacteristics();i&&g.setBackgroundColor(wf(i)),g.setRotation(s),u&&g.setCaptions({normal:u}),o&&g.setBorderColor(wf(o));var x=v.getOrCreateBorderStyle();if(a!==void 0&&x.setWidth(a),v.setFlagTo(qn.Print,!0),v.setFlagTo(qn.Hidden,d),v.setFlagTo(qn.Invisible,!1),n){var F=(e=this.acroField.getDefaultAppearance())!==null&&e!==void 0?e:"",C=F+`
`+nr(n).toString();this.acroField.setDefaultAppearance(C)}return v},t.prototype.updateWidgetAppearanceWithFont=function(r,e,n){var i=n.normal,o=n.rollover,a=n.down;this.updateWidgetAppearances(r,{normal:this.createAppearanceStream(r,i,e),rollover:o&&this.createAppearanceStream(r,o,e),down:a&&this.createAppearanceStream(r,a,e)})},t.prototype.updateOnOffWidgetAppearance=function(r,e,n){var i=n.normal,o=n.rollover,a=n.down;this.updateWidgetAppearances(r,{normal:this.createAppearanceDict(r,i,e),rollover:o&&this.createAppearanceDict(r,o,e),down:a&&this.createAppearanceDict(r,a,e)})},t.prototype.updateWidgetAppearances=function(r,e){var n=e.normal,i=e.rollover,o=e.down;r.setNormalAppearance(n),i?r.setRolloverAppearance(i):r.removeRolloverAppearance(),o?r.setDownAppearance(o):r.removeDownAppearance()},t.prototype.createAppearanceStream=function(r,e,n){var i,o=this.acroField.dict.context,a=r.getRectangle(),s=a.width,u=a.height,f=n&&{Font:(i={},i[n.name]=n.ref,i)},l=o.formXObject(e,{Resources:f,BBox:o.obj([0,0,s,u]),Matrix:o.obj([1,0,0,1,0,0])}),c=o.register(l);return c},t.prototype.createImageAppearanceStream=function(r,e,n){var i,o,a=this.acroField.dict.context,s=r.getRectangle(),u=r.getAppearanceCharacteristics(),f=r.getBorderStyle(),l=(o=f?.getWidth())!==null&&o!==void 0?o:0,c=qe(u?.getRotation()),h=Ge(pt(pt({},s),{rotation:c})),d=vr(s,c),p=e.scaleToFit(d.width-l*2,d.height-l*2),v={x:l,y:l,width:p.width,height:p.height,rotate:ut(0),xSkew:ut(0),ySkew:ut(0)};n===He.Center?(v.x+=(d.width-l*2)/2-p.width/2,v.y+=(d.height-l*2)/2-p.height/2):n===He.Right&&(v.x=d.width-l-p.width,v.y=d.height-l-p.height);var m=this.doc.context.addRandomSuffix("Image",10),g=Dt(h,xa(m,v)),x={XObject:(i={},i[m]=e.ref,i)},F=a.formXObject(g,{Resources:x,BBox:a.obj([0,0,s.width,s.height]),Matrix:a.obj([1,0,0,1,0,0])});return a.register(F)},t.prototype.createAppearanceDict=function(r,e,n){var i=this.acroField.dict.context,o=this.createAppearanceStream(r,e.on),a=this.createAppearanceStream(r,e.off),s=i.obj({});return s.set(n,o),s.set(w.of("Off"),a),s},t})(),xe=Zg;var Yg=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroCheckBox",[[Tr,"PDFAcroCheckBox"]]),o.acroField=e,o}return r.prototype.check=function(){var e,n=(e=this.acroField.getOnValue())!==null&&e!==void 0?e:w.of("Yes");this.markAsDirty(),this.acroField.setValue(n)},r.prototype.uncheck=function(){this.markAsDirty(),this.acroField.setValue(w.of("Off"))},r.prototype.isChecked=function(){var e=this.acroField.getOnValue();return!!e&&e===this.acroField.getValue()},r.prototype.addToPage=function(e,n){var i,o,a,s,u,f;I(e,"page",[[ee,"PDFPage"]]),Me(n),n||(n={}),"textColor"in n||(n.textColor=Ft(0,0,0)),"backgroundColor"in n||(n.backgroundColor=Ft(1,1,1)),"borderColor"in n||(n.borderColor=Ft(0,0,0)),"borderWidth"in n||(n.borderWidth=1);var l=this.createWidget({x:(i=n.x)!==null&&i!==void 0?i:0,y:(o=n.y)!==null&&o!==void 0?o:0,width:(a=n.width)!==null&&a!==void 0?a:50,height:(s=n.height)!==null&&s!==void 0?s:50,textColor:n.textColor,backgroundColor:n.backgroundColor,borderColor:n.borderColor,borderWidth:(u=n.borderWidth)!==null&&u!==void 0?u:0,rotate:(f=n.rotate)!==null&&f!==void 0?f:ut(0),hidden:n.hidden,page:e.ref}),c=this.doc.context.register(l.dict);this.acroField.addWidget(c),l.setAppearanceState(w.of("Off")),this.updateWidgetAppearance(l,w.of("Yes")),e.node.addAnnot(c)},r.prototype.needsAppearancesUpdate=function(){for(var e,n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=a.getAppearanceState(),u=(e=a.getAppearances())===null||e===void 0?void 0:e.normal;if(!(u instanceof ot)||s&&!u.has(s))return!0}return!1},r.prototype.defaultUpdateAppearances=function(){this.updateAppearances()},r.prototype.updateAppearances=function(e){var n;X(e,"provider",[Function]);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o],u=(n=s.getOnValue())!==null&&n!==void 0?n:w.of("Yes");u&&this.updateWidgetAppearance(s,u,e)}this.markAsClean()},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??od,a=Ue(o(this,e));this.updateOnOffWidgetAppearance(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),vn=Yg;var Jg=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroComboBox",[[Er,"PDFAcroComboBox"]]),o.acroField=e,o}return r.prototype.getOptions=function(){for(var e=this.acroField.getOptions(),n=new Array(e.length),i=0,o=n.length;i<o;i++){var a=e[i],s=a.display,u=a.value;n[i]=(s??u).decodeText()}return n},r.prototype.getSelected=function(){for(var e=this.acroField.getValues(),n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]=e[i].decodeText();return n},r.prototype.setOptions=function(e){I(e,"options",[Array]);for(var n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]={value:rt.fromText(e[i])};this.acroField.setOptions(n)},r.prototype.addOptions=function(e){I(e,"options",["string",Array]);for(var n=Array.isArray(e)?e:[e],i=this.acroField.getOptions(),o=new Array(n.length),a=0,s=n.length;a<s;a++)o[a]={value:rt.fromText(n[a])};this.acroField.setOptions(i.concat(o))},r.prototype.select=function(e,n){n===void 0&&(n=!1),I(e,"options",["string",Array]),I(n,"merge",["boolean"]);var i=Array.isArray(e)?e:[e],o=this.getOptions(),a=i.find(function(c){return!o.includes(c)});a&&this.enableEditing(),this.markAsDirty(),(i.length>1||i.length===1&&n)&&this.enableMultiselect();for(var s=new Array(i.length),u=0,f=i.length;u<f;u++)s[u]=rt.fromText(i[u]);if(n){var l=this.acroField.getValues();this.acroField.setValues(l.concat(s))}else this.acroField.setValues(s)},r.prototype.clear=function(){this.markAsDirty(),this.acroField.setValues([])},r.prototype.setFontSize=function(e){Cr(e,"fontSize"),this.acroField.setFontSize(e),this.markAsDirty()},r.prototype.isEditable=function(){return this.acroField.hasFlag(Tt.Edit)},r.prototype.enableEditing=function(){this.acroField.setFlagTo(Tt.Edit,!0)},r.prototype.disableEditing=function(){this.acroField.setFlagTo(Tt.Edit,!1)},r.prototype.isSorted=function(){return this.acroField.hasFlag(Tt.Sort)},r.prototype.enableSorting=function(){this.acroField.setFlagTo(Tt.Sort,!0)},r.prototype.disableSorting=function(){this.acroField.setFlagTo(Tt.Sort,!1)},r.prototype.isMultiselect=function(){return this.acroField.hasFlag(Tt.MultiSelect)},r.prototype.enableMultiselect=function(){this.acroField.setFlagTo(Tt.MultiSelect,!0)},r.prototype.disableMultiselect=function(){this.acroField.setFlagTo(Tt.MultiSelect,!1)},r.prototype.isSpellChecked=function(){return!this.acroField.hasFlag(Tt.DoNotSpellCheck)},r.prototype.enableSpellChecking=function(){this.acroField.setFlagTo(Tt.DoNotSpellCheck,!1)},r.prototype.disableSpellChecking=function(){this.acroField.setFlagTo(Tt.DoNotSpellCheck,!0)},r.prototype.isSelectOnClick=function(){return this.acroField.hasFlag(Tt.CommitOnSelChange)},r.prototype.enableSelectOnClick=function(){this.acroField.setFlagTo(Tt.CommitOnSelChange,!0)},r.prototype.disableSelectOnClick=function(){this.acroField.setFlagTo(Tt.CommitOnSelChange,!1)},r.prototype.addToPage=function(e,n){var i,o,a,s,u,f,l;I(e,"page",[[ee,"PDFPage"]]),Me(n),n||(n={}),"textColor"in n||(n.textColor=Ft(0,0,0)),"backgroundColor"in n||(n.backgroundColor=Ft(1,1,1)),"borderColor"in n||(n.borderColor=Ft(0,0,0)),"borderWidth"in n||(n.borderWidth=1);var c=this.createWidget({x:(i=n.x)!==null&&i!==void 0?i:0,y:(o=n.y)!==null&&o!==void 0?o:0,width:(a=n.width)!==null&&a!==void 0?a:200,height:(s=n.height)!==null&&s!==void 0?s:50,textColor:n.textColor,backgroundColor:n.backgroundColor,borderColor:n.borderColor,borderWidth:(u=n.borderWidth)!==null&&u!==void 0?u:0,rotate:(f=n.rotate)!==null&&f!==void 0?f:ut(0),hidden:n.hidden,page:e.ref}),h=this.doc.context.register(c.dict);this.acroField.addWidget(h);var d=(l=n.font)!==null&&l!==void 0?l:this.doc.getForm().getDefaultFont();this.updateWidgetAppearance(c,d),e.node.addAnnot(h)},r.prototype.needsAppearancesUpdate=function(){var e;if(this.isDirty())return!0;for(var n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=((e=a.getAppearances())===null||e===void 0?void 0:e.normal)instanceof qt;if(!s)return!0}return!1},r.prototype.defaultUpdateAppearances=function(e){I(e,"font",[[Jt,"PDFFont"]]),this.updateAppearances(e)},r.prototype.updateAppearances=function(e,n){I(e,"font",[[Jt,"PDFFont"]]),X(n,"provider",[Function]);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o];this.updateWidgetAppearance(s,e,n)}this.markAsClean()},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??ud,a=Ue(o(this,e,n));this.updateWidgetAppearanceWithFont(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),_n=Jg;var Qg=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroListBox",[[zr,"PDFAcroListBox"]]),o.acroField=e,o}return r.prototype.getOptions=function(){for(var e=this.acroField.getOptions(),n=new Array(e.length),i=0,o=n.length;i<o;i++){var a=e[i],s=a.display,u=a.value;n[i]=(s??u).decodeText()}return n},r.prototype.getSelected=function(){for(var e=this.acroField.getValues(),n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]=e[i].decodeText();return n},r.prototype.setOptions=function(e){I(e,"options",[Array]),this.markAsDirty();for(var n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]={value:rt.fromText(e[i])};this.acroField.setOptions(n)},r.prototype.addOptions=function(e){I(e,"options",["string",Array]),this.markAsDirty();for(var n=Array.isArray(e)?e:[e],i=this.acroField.getOptions(),o=new Array(n.length),a=0,s=n.length;a<s;a++)o[a]={value:rt.fromText(n[a])};this.acroField.setOptions(i.concat(o))},r.prototype.select=function(e,n){n===void 0&&(n=!1),I(e,"options",["string",Array]),I(n,"merge",["boolean"]);var i=Array.isArray(e)?e:[e],o=this.getOptions();Rc(i,"option",o),this.markAsDirty(),(i.length>1||i.length===1&&n)&&this.enableMultiselect();for(var a=new Array(i.length),s=0,u=i.length;s<u;s++)a[s]=rt.fromText(i[s]);if(n){var f=this.acroField.getValues();this.acroField.setValues(f.concat(a))}else this.acroField.setValues(a)},r.prototype.clear=function(){this.markAsDirty(),this.acroField.setValues([])},r.prototype.setFontSize=function(e){Cr(e,"fontSize"),this.acroField.setFontSize(e),this.markAsDirty()},r.prototype.isSorted=function(){return this.acroField.hasFlag(Tt.Sort)},r.prototype.enableSorting=function(){this.acroField.setFlagTo(Tt.Sort,!0)},r.prototype.disableSorting=function(){this.acroField.setFlagTo(Tt.Sort,!1)},r.prototype.isMultiselect=function(){return this.acroField.hasFlag(Tt.MultiSelect)},r.prototype.enableMultiselect=function(){this.acroField.setFlagTo(Tt.MultiSelect,!0)},r.prototype.disableMultiselect=function(){this.acroField.setFlagTo(Tt.MultiSelect,!1)},r.prototype.isSelectOnClick=function(){return this.acroField.hasFlag(Tt.CommitOnSelChange)},r.prototype.enableSelectOnClick=function(){this.acroField.setFlagTo(Tt.CommitOnSelChange,!0)},r.prototype.disableSelectOnClick=function(){this.acroField.setFlagTo(Tt.CommitOnSelChange,!1)},r.prototype.addToPage=function(e,n){var i,o,a,s,u,f,l;I(e,"page",[[ee,"PDFPage"]]),Me(n),n||(n={}),"textColor"in n||(n.textColor=Ft(0,0,0)),"backgroundColor"in n||(n.backgroundColor=Ft(1,1,1)),"borderColor"in n||(n.borderColor=Ft(0,0,0)),"borderWidth"in n||(n.borderWidth=1);var c=this.createWidget({x:(i=n.x)!==null&&i!==void 0?i:0,y:(o=n.y)!==null&&o!==void 0?o:0,width:(a=n.width)!==null&&a!==void 0?a:200,height:(s=n.height)!==null&&s!==void 0?s:100,textColor:n.textColor,backgroundColor:n.backgroundColor,borderColor:n.borderColor,borderWidth:(u=n.borderWidth)!==null&&u!==void 0?u:0,rotate:(f=n.rotate)!==null&&f!==void 0?f:ut(0),hidden:n.hidden,page:e.ref}),h=this.doc.context.register(c.dict);this.acroField.addWidget(h);var d=(l=n.font)!==null&&l!==void 0?l:this.doc.getForm().getDefaultFont();this.updateWidgetAppearance(c,d),e.node.addAnnot(h)},r.prototype.needsAppearancesUpdate=function(){var e;if(this.isDirty())return!0;for(var n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=((e=a.getAppearances())===null||e===void 0?void 0:e.normal)instanceof qt;if(!s)return!0}return!1},r.prototype.defaultUpdateAppearances=function(e){I(e,"font",[[Jt,"PDFFont"]]),this.updateAppearances(e)},r.prototype.updateAppearances=function(e,n){I(e,"font",[[Jt,"PDFFont"]]),X(n,"provider",[Function]);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o];this.updateWidgetAppearance(s,e,n)}this.markAsClean()},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??ld,a=Ue(o(this,e,n));this.updateWidgetAppearanceWithFont(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),Zn=Qg;var $g=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroRadioButton",[[Ir,"PDFAcroRadioButton"]]),o.acroField=e,o}return r.prototype.getOptions=function(){var e=this.acroField.getExportValues();if(e){for(var n=new Array(e.length),i=0,o=e.length;i<o;i++)n[i]=e[i].decodeText();return n}for(var a=this.acroField.getOnValues(),s=new Array(a.length),i=0,o=s.length;i<o;i++)s[i]=a[i].decodeText();return s},r.prototype.getSelected=function(){var e=this.acroField.getValue();if(e!==w.of("Off")){var n=this.acroField.getExportValues();if(n){for(var i=this.acroField.getOnValues(),o=0,a=i.length;o<a;o++)if(i[o]===e)return n[o].decodeText()}return e.decodeText()}},r.prototype.select=function(e){I(e,"option",["string"]);var n=this.getOptions();Ve(e,"option",n),this.markAsDirty();var i=this.acroField.getOnValues(),o=this.acroField.getExportValues();if(o)for(var a=0,s=o.length;a<s;a++)o[a].decodeText()===e&&this.acroField.setValue(i[a]);else for(var a=0,s=i.length;a<s;a++){var u=i[a];u.decodeText()===e&&this.acroField.setValue(u)}},r.prototype.clear=function(){this.markAsDirty(),this.acroField.setValue(w.of("Off"))},r.prototype.isOffToggleable=function(){return!this.acroField.hasFlag(he.NoToggleToOff)},r.prototype.enableOffToggling=function(){this.acroField.setFlagTo(he.NoToggleToOff,!1)},r.prototype.disableOffToggling=function(){this.acroField.setFlagTo(he.NoToggleToOff,!0)},r.prototype.isMutuallyExclusive=function(){return!this.acroField.hasFlag(he.RadiosInUnison)},r.prototype.enableMutualExclusion=function(){this.acroField.setFlagTo(he.RadiosInUnison,!1)},r.prototype.disableMutualExclusion=function(){this.acroField.setFlagTo(he.RadiosInUnison,!0)},r.prototype.addOptionToPage=function(e,n,i){var o,a,s,u,f,l,c,h,d;I(e,"option",["string"]),I(n,"page",[[ee,"PDFPage"]]),Me(i);var p=this.createWidget({x:(o=i?.x)!==null&&o!==void 0?o:0,y:(a=i?.y)!==null&&a!==void 0?a:0,width:(s=i?.width)!==null&&s!==void 0?s:50,height:(u=i?.height)!==null&&u!==void 0?u:50,textColor:(f=i?.textColor)!==null&&f!==void 0?f:Ft(0,0,0),backgroundColor:(l=i?.backgroundColor)!==null&&l!==void 0?l:Ft(1,1,1),borderColor:(c=i?.borderColor)!==null&&c!==void 0?c:Ft(0,0,0),borderWidth:(h=i?.borderWidth)!==null&&h!==void 0?h:1,rotate:(d=i?.rotate)!==null&&d!==void 0?d:ut(0),hidden:i?.hidden,page:n.ref}),v=this.doc.context.register(p.dict),m=this.acroField.addWidgetWithOpt(v,rt.fromText(e),!this.isMutuallyExclusive());p.setAppearanceState(w.of("Off")),this.updateWidgetAppearance(p,m),n.node.addAnnot(v)},r.prototype.needsAppearancesUpdate=function(){for(var e,n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=a.getAppearanceState(),u=(e=a.getAppearances())===null||e===void 0?void 0:e.normal;if(!(u instanceof ot)||s&&!u.has(s))return!0}return!1},r.prototype.defaultUpdateAppearances=function(){this.updateAppearances()},r.prototype.updateAppearances=function(e){X(e,"provider",[Function]);for(var n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=a.getOnValue();s&&this.updateWidgetAppearance(a,s,e)}},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??ad,a=Ue(o(this,e));this.updateOnOffWidgetAppearance(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),mn=$g;var ty=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroSignature",[[un,"PDFAcroSignature"]]),o.acroField=e,o}return r.prototype.needsAppearancesUpdate=function(){return!1},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),wo=ty;var ey=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroText",[[Rr,"PDFAcroText"]]),o.acroField=e,o}return r.prototype.getText=function(){var e=this.acroField.getValue();if(!e&&this.isRichFormatted())throw new Jh(this.getName());return e?.decodeText()},r.prototype.setText=function(e){X(e,"text",["string"]);var n=this.getMaxLength();if(n!==void 0&&e&&e.length>n)throw new $h(e.length,n,this.getName());this.markAsDirty(),this.disableRichFormatting(),e?this.acroField.setValue(rt.fromText(e)):this.acroField.removeValue()},r.prototype.getAlignment=function(){var e=this.acroField.getQuadding();return e===0?_t.Left:e===1?_t.Center:e===2?_t.Right:_t.Left},r.prototype.setAlignment=function(e){Ve(e,"alignment",_t),this.markAsDirty(),this.acroField.setQuadding(e)},r.prototype.getMaxLength=function(){return this.acroField.getMaxLength()},r.prototype.setMaxLength=function(e){if(Pe(e,"maxLength",0,Number.MAX_SAFE_INTEGER),this.markAsDirty(),e===void 0)this.acroField.removeMaxLength();else{var n=this.getText();if(n&&n.length>e)throw new td(n.length,e,this.getName());this.acroField.setMaxLength(e)}},r.prototype.removeMaxLength=function(){this.markAsDirty(),this.acroField.removeMaxLength()},r.prototype.setImage=function(e){for(var n=this.getAlignment(),i=n===_t.Center?He.Center:n===_t.Right?He.Right:He.Left,o=this.acroField.getWidgets(),a=0,s=o.length;a<s;a++){var u=o[a],f=this.createImageAppearanceStream(u,e,i);this.updateWidgetAppearances(u,{normal:f})}this.markAsClean()},r.prototype.setFontSize=function(e){Cr(e,"fontSize"),this.acroField.setFontSize(e),this.markAsDirty()},r.prototype.isMultiline=function(){return this.acroField.hasFlag(Ht.Multiline)},r.prototype.enableMultiline=function(){this.markAsDirty(),this.acroField.setFlagTo(Ht.Multiline,!0)},r.prototype.disableMultiline=function(){this.markAsDirty(),this.acroField.setFlagTo(Ht.Multiline,!1)},r.prototype.isPassword=function(){return this.acroField.hasFlag(Ht.Password)},r.prototype.enablePassword=function(){this.acroField.setFlagTo(Ht.Password,!0)},r.prototype.disablePassword=function(){this.acroField.setFlagTo(Ht.Password,!1)},r.prototype.isFileSelector=function(){return this.acroField.hasFlag(Ht.FileSelect)},r.prototype.enableFileSelection=function(){this.acroField.setFlagTo(Ht.FileSelect,!0)},r.prototype.disableFileSelection=function(){this.acroField.setFlagTo(Ht.FileSelect,!1)},r.prototype.isSpellChecked=function(){return!this.acroField.hasFlag(Ht.DoNotSpellCheck)},r.prototype.enableSpellChecking=function(){this.acroField.setFlagTo(Ht.DoNotSpellCheck,!1)},r.prototype.disableSpellChecking=function(){this.acroField.setFlagTo(Ht.DoNotSpellCheck,!0)},r.prototype.isScrollable=function(){return!this.acroField.hasFlag(Ht.DoNotScroll)},r.prototype.enableScrolling=function(){this.acroField.setFlagTo(Ht.DoNotScroll,!1)},r.prototype.disableScrolling=function(){this.acroField.setFlagTo(Ht.DoNotScroll,!0)},r.prototype.isCombed=function(){return this.acroField.hasFlag(Ht.Comb)&&!this.isMultiline()&&!this.isPassword()&&!this.isFileSelector()&&this.getMaxLength()!==void 0},r.prototype.enableCombing=function(){if(this.getMaxLength()===void 0){var e="PDFTextFields must have a max length in order to be combed";console.warn(e)}this.markAsDirty(),this.disableMultiline(),this.disablePassword(),this.disableFileSelection(),this.acroField.setFlagTo(Ht.Comb,!0)},r.prototype.disableCombing=function(){this.markAsDirty(),this.acroField.setFlagTo(Ht.Comb,!1)},r.prototype.isRichFormatted=function(){return this.acroField.hasFlag(Ht.RichText)},r.prototype.enableRichFormatting=function(){this.acroField.setFlagTo(Ht.RichText,!0)},r.prototype.disableRichFormatting=function(){this.acroField.setFlagTo(Ht.RichText,!1)},r.prototype.addToPage=function(e,n){var i,o,a,s,u,f,l;I(e,"page",[[ee,"PDFPage"]]),Me(n),n||(n={}),"textColor"in n||(n.textColor=Ft(0,0,0)),"backgroundColor"in n||(n.backgroundColor=Ft(1,1,1)),"borderColor"in n||(n.borderColor=Ft(0,0,0)),"borderWidth"in n||(n.borderWidth=1);var c=this.createWidget({x:(i=n.x)!==null&&i!==void 0?i:0,y:(o=n.y)!==null&&o!==void 0?o:0,width:(a=n.width)!==null&&a!==void 0?a:200,height:(s=n.height)!==null&&s!==void 0?s:50,textColor:n.textColor,backgroundColor:n.backgroundColor,borderColor:n.borderColor,borderWidth:(u=n.borderWidth)!==null&&u!==void 0?u:0,rotate:(f=n.rotate)!==null&&f!==void 0?f:ut(0),hidden:n.hidden,page:e.ref}),h=this.doc.context.register(c.dict);this.acroField.addWidget(h);var d=(l=n.font)!==null&&l!==void 0?l:this.doc.getForm().getDefaultFont();this.updateWidgetAppearance(c,d),e.node.addAnnot(h)},r.prototype.needsAppearancesUpdate=function(){var e;if(this.isDirty())return!0;for(var n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=((e=a.getAppearances())===null||e===void 0?void 0:e.normal)instanceof qt;if(!s)return!0}return!1},r.prototype.defaultUpdateAppearances=function(e){I(e,"font",[[Jt,"PDFFont"]]),this.updateAppearances(e)},r.prototype.updateAppearances=function(e,n){I(e,"font",[[Jt,"PDFFont"]]),X(n,"provider",[Function]);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o];this.updateWidgetAppearance(s,e,n)}this.markAsClean()},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??fd,a=Ue(o(this,e,n));this.updateWidgetAppearanceWithFont(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),Yn=ey;var mr;(function(t){t.Courier="Courier",t.CourierBold="Courier-Bold",t.CourierOblique="Courier-Oblique",t.CourierBoldOblique="Courier-BoldOblique",t.Helvetica="Helvetica",t.HelveticaBold="Helvetica-Bold",t.HelveticaOblique="Helvetica-Oblique",t.HelveticaBoldOblique="Helvetica-BoldOblique",t.TimesRoman="Times-Roman",t.TimesRomanBold="Times-Bold",t.TimesRomanItalic="Times-Italic",t.TimesRomanBoldItalic="Times-BoldItalic",t.Symbol="Symbol",t.ZapfDingbats="ZapfDingbats"})(mr||(mr={}));var ry=(function(){function t(r,e){var n=this;this.embedDefaultFont=function(){return n.doc.embedStandardFont(mr.Helvetica)},I(r,"acroForm",[[ln,"PDFAcroForm"]]),I(e,"doc",[[pe,"PDFDocument"]]),this.acroForm=r,this.doc=e,this.dirtyFields=new Set,this.defaultFontCache=ce.populatedBy(this.embedDefaultFont)}return t.prototype.hasXFA=function(){return this.acroForm.dict.has(w.of("XFA"))},t.prototype.deleteXFA=function(){this.acroForm.dict.delete(w.of("XFA"))},t.prototype.getFields=function(){for(var r=this.acroForm.getAllFields(),e=[],n=0,i=r.length;n<i;n++){var o=r[n],a=o[0],s=o[1],u=ny(a,s,this.doc);u&&e.push(u)}return e},t.prototype.getFieldMaybe=function(r){I(r,"name",["string"]);for(var e=this.getFields(),n=0,i=e.length;n<i;n++){var o=e[n];if(o.getName()===r)return o}},t.prototype.getField=function(r){I(r,"name",["string"]);var e=this.getFieldMaybe(r);if(e)return e;throw new Zh(r)},t.prototype.getButton=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof $n)return e;throw new Mr(r,$n,e)},t.prototype.getCheckBox=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof vn)return e;throw new Mr(r,vn,e)},t.prototype.getDropdown=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof _n)return e;throw new Mr(r,_n,e)},t.prototype.getOptionList=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof Zn)return e;throw new Mr(r,Zn,e)},t.prototype.getRadioGroup=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof mn)return e;throw new Mr(r,mn,e)},t.prototype.getSignature=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof wo)return e;throw new Mr(r,wo,e)},t.prototype.getTextField=function(r){I(r,"name",["string"]);var e=this.getField(r);if(e instanceof Yn)return e;throw new Mr(r,Yn,e)},t.prototype.createButton=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=Br.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),$n.of(i,i.ref,this.doc)},t.prototype.createCheckBox=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=Tr.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),vn.of(i,i.ref,this.doc)},t.prototype.createDropdown=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=Er.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),_n.of(i,i.ref,this.doc)},t.prototype.createOptionList=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=zr.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),Zn.of(i,i.ref,this.doc)},t.prototype.createRadioGroup=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=Ir.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),mn.of(i,i.ref,this.doc)},t.prototype.createTextField=function(r){I(r,"name",["string"]);var e=Jn(r),n=this.findOrCreateNonTerminals(e.nonTerminal),i=Rr.create(this.doc.context);return i.setPartialName(e.terminal),Qn(n,[i,i.ref],e.terminal),Yn.of(i,i.ref,this.doc)},t.prototype.flatten=function(r){r===void 0&&(r={updateFieldAppearances:!0}),r.updateFieldAppearances&&this.updateFieldAppearances();for(var e=this.getFields(),n=0,i=e.length;n<i;n++){for(var o=e[n],a=o.acroField.getWidgets(),s=0,u=a.length;s<u;s++){var f=a[s],l=this.findWidgetPage(f),c=this.findWidgetAppearanceRef(o,f),h=l.node.newXObject("FlatWidget",c),d=f.getRectangle(),p=Dt([Kt(),ye(d.x,d.y)],Ge(pt(pt({},d),{rotation:0})),[po(h),Xt()]).filter(Boolean);l.pushOperators.apply(l,p)}this.removeField(o)}},t.prototype.removeField=function(r){for(var e=r.acroField.getWidgets(),n=new Set,i=0,o=e.length;i<o;i++){var a=e[i],s=this.findWidgetAppearanceRef(r,a),u=this.findWidgetPage(a);n.add(u),u.node.removeAnnot(s)}n.forEach(function(d){return d.node.removeAnnot(r.ref)}),this.acroForm.removeField(r.acroField);for(var f=r.acroField.normalizedEntries().Kids,l=f.size(),c=0;c<l;c++){var h=f.get(c);h instanceof vt&&this.doc.context.delete(h)}this.doc.context.delete(r.ref)},t.prototype.updateFieldAppearances=function(r){X(r,"font",[[Jt,"PDFFont"]]),r=r??this.getDefaultFont();for(var e=this.getFields(),n=0,i=e.length;n<i;n++){var o=e[n];o.needsAppearancesUpdate()&&o.defaultUpdateAppearances(r)}},t.prototype.markFieldAsDirty=function(r){X(r,"fieldRef",[[vt,"PDFRef"]]),this.dirtyFields.add(r)},t.prototype.markFieldAsClean=function(r){X(r,"fieldRef",[[vt,"PDFRef"]]),this.dirtyFields.delete(r)},t.prototype.fieldIsDirty=function(r){return X(r,"fieldRef",[[vt,"PDFRef"]]),this.dirtyFields.has(r)},t.prototype.getDefaultFont=function(){return this.defaultFontCache.access()},t.prototype.findWidgetPage=function(r){var e=r.P(),n=this.doc.getPages().find(function(o){return o.ref===e});if(n===void 0){var i=this.doc.context.getObjectRef(r.dict);if(i===void 0)throw new Error("Could not find PDFRef for PDFObject");if(n=this.doc.findPageForAnnotationRef(i),n===void 0)throw new Error("Could not find page for PDFRef "+i)}return n},t.prototype.findWidgetAppearanceRef=function(r,e){var n,i=e.getNormalAppearance();if(i instanceof ot&&(r instanceof vn||r instanceof mn)){var o=r.acroField.getValue(),a=(n=i.get(o))!==null&&n!==void 0?n:i.get(w.of("Off"));a instanceof vt&&(i=a)}if(!(i instanceof vt)){var s=r.getName();throw new Error("Failed to extract appearance ref for: "+s)}return i},t.prototype.findOrCreateNonTerminals=function(r){for(var e=[this.acroForm],n=0,i=r.length;n<i;n++){var o=r[n];if(!o)throw new Yh(o);var a=e[0],s=e[1],u=this.findNonTerminal(o,a);if(u)e=u;else{var f=Or.create(this.doc.context);f.setPartialName(o),f.setParent(s);var l=this.doc.context.register(f.dict);a.addField(l),e=[f,l]}}return e},t.prototype.findNonTerminal=function(r,e){for(var n=e instanceof ln?this.acroForm.getFields():Qi(e.Kids()),i=0,o=n.length;i<o;i++){var a=n[i],s=a[0],u=a[1];if(s.getPartialName()===r){if(s instanceof Or)return[s,u];throw new kf(r)}}},t.of=function(r,e){return new t(r,e)},t})(),Pf=ry,ny=function(t,r,e){if(t instanceof Br)return $n.of(t,r,e);if(t instanceof Tr)return vn.of(t,r,e);if(t instanceof Er)return _n.of(t,r,e);if(t instanceof zr)return Zn.of(t,r,e);if(t instanceof Rr)return Yn.of(t,r,e);if(t instanceof Ir)return mn.of(t,r,e);if(t instanceof un)return wo.of(t,r,e)},Jn=function(t){if(t.length===0)throw new Error("PDF field names must not be empty strings");for(var r=t.split("."),e=0,n=r.length;e<n;e++)if(r[e]==="")throw new Error('Periods in PDF field names must be separated by at least one character: "'+t+'"');return r.length===1?{nonTerminal:[],terminal:r[0]}:{nonTerminal:r.slice(0,r.length-1),terminal:r[r.length-1]}},Qn=function(t,r,e){for(var n=t[0],i=t[1],o=r[0],a=r[1],s=n.normalizedEntries(),u=Qi("Kids"in s?s.Kids:s.Fields),f=0,l=u.length;f<l;f++)if(u[f][0].getPartialName()===e)throw new kf(e);n.addField(a),o.setParent(i)};var cd={"4A0":[4767.87,6740.79],"2A0":[3370.39,4767.87],A0:[2383.94,3370.39],A1:[1683.78,2383.94],A2:[1190.55,1683.78],A3:[841.89,1190.55],A4:[595.28,841.89],A5:[419.53,595.28],A6:[297.64,419.53],A7:[209.76,297.64],A8:[147.4,209.76],A9:[104.88,147.4],A10:[73.7,104.88],B0:[2834.65,4008.19],B1:[2004.09,2834.65],B2:[1417.32,2004.09],B3:[1000.63,1417.32],B4:[708.66,1000.63],B5:[498.9,708.66],B6:[354.33,498.9],B7:[249.45,354.33],B8:[175.75,249.45],B9:[124.72,175.75],B10:[87.87,124.72],C0:[2599.37,3676.54],C1:[1836.85,2599.37],C2:[1298.27,1836.85],C3:[918.43,1298.27],C4:[649.13,918.43],C5:[459.21,649.13],C6:[323.15,459.21],C7:[229.61,323.15],C8:[161.57,229.61],C9:[113.39,161.57],C10:[79.37,113.39],RA0:[2437.8,3458.27],RA1:[1729.13,2437.8],RA2:[1218.9,1729.13],RA3:[864.57,1218.9],RA4:[609.45,864.57],SRA0:[2551.18,3628.35],SRA1:[1814.17,2551.18],SRA2:[1275.59,1814.17],SRA3:[907.09,1275.59],SRA4:[637.8,907.09],Executive:[521.86,756],Folio:[612,936],Legal:[612,1008],Letter:[612,792],Tabloid:[792,1224]};var wa;(function(t){t[t.Fastest=1/0]="Fastest",t[t.Fast=1500]="Fast",t[t.Medium=500]="Medium",t[t.Slow=100]="Slow"})(wa||(wa={}));var iy=(function(){function t(r,e,n){this.alreadyEmbedded=!1,this.ref=r,this.doc=e,this.embedder=n}return t.prototype.embed=function(){return st(this,void 0,void 0,function(){var r,e,n,i,o;return ft(this,function(a){switch(a.label){case 0:return this.alreadyEmbedded?[3,2]:[4,this.embedder.embedIntoContext(this.doc.context,this.ref)];case 1:r=a.sent(),this.doc.catalog.has(w.of("Names"))||this.doc.catalog.set(w.of("Names"),this.doc.context.obj({})),e=this.doc.catalog.lookup(w.of("Names"),ot),e.has(w.of("EmbeddedFiles"))||e.set(w.of("EmbeddedFiles"),this.doc.context.obj({})),n=e.lookup(w.of("EmbeddedFiles"),ot),n.has(w.of("Names"))||n.set(w.of("Names"),this.doc.context.obj([])),i=n.lookup(w.of("Names"),dt),i.push(rt.fromText(this.embedder.fileName)),i.push(r),this.doc.catalog.has(w.of("AF"))||this.doc.catalog.set(w.of("AF"),this.doc.context.obj([])),o=this.doc.catalog.lookup(w.of("AF"),dt),o.push(r),this.alreadyEmbedded=!0,a.label=2;case 2:return[2]}})})},t.of=function(r,e,n){return new t(r,e,n)},t})(),hd=iy;var oy=(function(){function t(r,e,n){this.alreadyEmbedded=!1,this.ref=r,this.doc=e,this.embedder=n}return t.prototype.embed=function(){return st(this,void 0,void 0,function(){var r,e,n,i,o,a,s;return ft(this,function(u){switch(u.label){case 0:return this.alreadyEmbedded?[3,2]:(r=this.doc,e=r.catalog,n=r.context,[4,this.embedder.embedIntoContext(this.doc.context,this.ref)]);case 1:i=u.sent(),e.has(w.of("Names"))||e.set(w.of("Names"),n.obj({})),o=e.lookup(w.of("Names"),ot),o.has(w.of("JavaScript"))||o.set(w.of("JavaScript"),n.obj({})),a=o.lookup(w.of("JavaScript"),ot),a.has(w.of("Names"))||a.set(w.of("Names"),n.obj([])),s=a.lookup(w.of("Names"),dt),s.push(rt.fromText(this.embedder.scriptName)),s.push(i),this.alreadyEmbedded=!0,u.label=2;case 2:return[2]}})})},t.of=function(r,e,n){return new t(r,e,n)},t})(),Af=oy;var ay=(function(){function t(r,e){this.script=r,this.scriptName=e}return t.for=function(r,e){return new t(r,e)},t.prototype.embedIntoContext=function(r,e){return st(this,void 0,void 0,function(){var n;return ft(this,function(i){return n=r.obj({Type:"Action",S:"JavaScript",JS:rt.fromText(this.script)}),e?(r.assign(e,n),[2,e]):[2,r.register(n)]})})},t})(),dd=ay;var sy=(function(){function t(r,e,n){var i=this;if(this.defaultWordBreaks=[" "],this.computePages=function(){var o=[];return i.catalog.Pages().traverse(function(a,s){if(a instanceof ge){var u=i.pageMap.get(a);u||(u=ee.of(a,s,i),i.pageMap.set(a,u)),o.push(u)}}),o},this.getOrCreateForm=function(){var o=i.catalog.getOrCreateAcroForm();return Pf.of(o,i)},I(r,"context",[[Nn,"PDFContext"]]),I(e,"ignoreEncryption",["boolean"]),this.context=r,this.catalog=r.lookup(r.trailerInfo.Root),this.isEncrypted=!!r.lookup(r.trailerInfo.Encrypt),this.pageCache=ce.populatedBy(this.computePages),this.pageMap=new Map,this.formCache=ce.populatedBy(this.getOrCreateForm),this.fonts=[],this.images=[],this.embeddedPages=[],this.embeddedFiles=[],this.javaScripts=[],!e&&this.isEncrypted)throw new Hh;n&&this.updateInfoDict()}return t.load=function(r,e){return e===void 0&&(e={}),st(this,void 0,void 0,function(){var n,i,o,a,s,u,f,l,c,h,d,p;return ft(this,function(v){switch(v.label){case 0:return n=e.ignoreEncryption,i=n===void 0?!1:n,o=e.parseSpeed,a=o===void 0?wa.Slow:o,s=e.throwOnInvalidObject,u=s===void 0?!1:s,f=e.updateMetadata,l=f===void 0?!0:f,c=e.capNumbers,h=c===void 0?!1:c,I(r,"pdf",["string",Uint8Array,ArrayBuffer]),I(i,"ignoreEncryption",["boolean"]),I(a,"parseSpeed",["number"]),I(u,"throwOnInvalidObject",["boolean"]),d=xn(r),[4,af.forBytesWithOptions(d,a,u,h).parseDocument()];case 1:return p=v.sent(),[2,new t(p,i,l)]}})})},t.create=function(r){return r===void 0&&(r={}),st(this,void 0,void 0,function(){var e,n,i,o,a,s;return ft(this,function(u){return e=r.updateMetadata,n=e===void 0?!0:e,i=Nn.create(),o=to.withContext(i),a=i.register(o),s=$i.withContextAndPages(i,a),i.trailerInfo.Root=i.register(s),[2,new t(i,!1,n)]})})},t.prototype.registerFontkit=function(r){this.fontkit=r},t.prototype.getForm=function(){var r=this.formCache.access();return r.hasXFA()&&(console.warn("Removing XFA form data as pdf-lib does not support reading or writing XFA"),r.deleteXFA()),r},t.prototype.getTitle=function(){var r=this.getInfoDict().lookup(w.Title);if(r)return Wr(r),r.decodeText()},t.prototype.getAuthor=function(){var r=this.getInfoDict().lookup(w.Author);if(r)return Wr(r),r.decodeText()},t.prototype.getSubject=function(){var r=this.getInfoDict().lookup(w.Subject);if(r)return Wr(r),r.decodeText()},t.prototype.getKeywords=function(){var r=this.getInfoDict().lookup(w.Keywords);if(r)return Wr(r),r.decodeText()},t.prototype.getCreator=function(){var r=this.getInfoDict().lookup(w.Creator);if(r)return Wr(r),r.decodeText()},t.prototype.getProducer=function(){var r=this.getInfoDict().lookup(w.Producer);if(r)return Wr(r),r.decodeText()},t.prototype.getCreationDate=function(){var r=this.getInfoDict().lookup(w.CreationDate);if(r)return Wr(r),r.decodeDate()},t.prototype.getModificationDate=function(){var r=this.getInfoDict().lookup(w.ModDate);if(r)return Wr(r),r.decodeDate()},t.prototype.setTitle=function(r,e){I(r,"title",["string"]);var n=w.of("Title");if(this.getInfoDict().set(n,rt.fromText(r)),e?.showInWindowTitleBar){var i=this.catalog.getOrCreateViewerPreferences();i.setDisplayDocTitle(!0)}},t.prototype.setAuthor=function(r){I(r,"author",["string"]);var e=w.of("Author");this.getInfoDict().set(e,rt.fromText(r))},t.prototype.setSubject=function(r){I(r,"author",["string"]);var e=w.of("Subject");this.getInfoDict().set(e,rt.fromText(r))},t.prototype.setKeywords=function(r){I(r,"keywords",[Array]);var e=w.of("Keywords");this.getInfoDict().set(e,rt.fromText(r.join(" ")))},t.prototype.setCreator=function(r){I(r,"creator",["string"]);var e=w.of("Creator");this.getInfoDict().set(e,rt.fromText(r))},t.prototype.setProducer=function(r){I(r,"creator",["string"]);var e=w.of("Producer");this.getInfoDict().set(e,rt.fromText(r))},t.prototype.setLanguage=function(r){I(r,"language",["string"]);var e=w.of("Lang");this.catalog.set(e,kt.of(r))},t.prototype.setCreationDate=function(r){I(r,"creationDate",[[Date,"Date"]]);var e=w.of("CreationDate");this.getInfoDict().set(e,kt.fromDate(r))},t.prototype.setModificationDate=function(r){I(r,"modificationDate",[[Date,"Date"]]);var e=w.of("ModDate");this.getInfoDict().set(e,kt.fromDate(r))},t.prototype.getPageCount=function(){return this.pageCount===void 0&&(this.pageCount=this.getPages().length),this.pageCount},t.prototype.getPages=function(){return this.pageCache.access()},t.prototype.getPage=function(r){var e=this.getPages();return le(r,"index",0,e.length-1),e[r]},t.prototype.getPageIndices=function(){return pu(0,this.getPageCount())},t.prototype.removePage=function(r){var e=this.getPageCount();if(this.pageCount===0)throw new _h;le(r,"index",0,e-1),this.catalog.removeLeafNode(r),this.pageCount=e-1},t.prototype.addPage=function(r){return I(r,"page",["undefined",[ee,"PDFPage"],Array]),this.insertPage(this.getPageCount(),r)},t.prototype.insertPage=function(r,e){var n=this.getPageCount();if(le(r,"index",0,n),I(e,"page",["undefined",[ee,"PDFPage"],Array]),!e||Array.isArray(e)){var i=Array.isArray(e)?e:cd.A4;e=ee.create(this),e.setSize.apply(e,i)}else if(e.doc!==this)throw new Xh;var o=this.catalog.insertLeafNode(e.ref,r);return e.node.setParent(o),this.pageMap.set(e.node,e),this.pageCache.invalidate(),this.pageCount=n+1,e},t.prototype.copyPages=function(r,e){return st(this,void 0,void 0,function(){var n,i,o,a,s,u,f,l;return ft(this,function(c){switch(c.label){case 0:return I(r,"srcDoc",[[t,"PDFDocument"]]),I(e,"indices",[Array]),[4,r.flush()];case 1:for(c.sent(),n=ra.for(r.context,this.context),i=r.getPages(),o=new Array(e.length),a=0,s=e.length;a<s;a++)u=i[e[a]],f=n.copy(u.node),l=this.context.register(f),o[a]=ee.of(f,l,this);return[2,o]}})})},t.prototype.copy=function(){return st(this,void 0,void 0,function(){var r,e,n,i;return ft(this,function(o){switch(o.label){case 0:return[4,t.create()];case 1:return r=o.sent(),[4,r.copyPages(this,this.getPageIndices())];case 2:for(e=o.sent(),n=0,i=e.length;n<i;n++)r.addPage(e[n]);return this.getAuthor()!==void 0&&r.setAuthor(this.getAuthor()),this.getCreationDate()!==void 0&&r.setCreationDate(this.getCreationDate()),this.getCreator()!==void 0&&r.setCreator(this.getCreator()),this.getModificationDate()!==void 0&&r.setModificationDate(this.getModificationDate()),this.getProducer()!==void 0&&r.setProducer(this.getProducer()),this.getSubject()!==void 0&&r.setSubject(this.getSubject()),this.getTitle()!==void 0&&r.setTitle(this.getTitle()),r.defaultWordBreaks=this.defaultWordBreaks,[2,r]}})})},t.prototype.addJavaScript=function(r,e){I(r,"name",["string"]),I(e,"script",["string"]);var n=dd.for(e,r),i=this.context.nextRef(),o=Af.of(i,this,n);this.javaScripts.push(o)},t.prototype.attach=function(r,e,n){return n===void 0&&(n={}),st(this,void 0,void 0,function(){var i,o,a,s;return ft(this,function(u){return I(r,"attachment",["string",Uint8Array,ArrayBuffer]),I(e,"name",["string"]),X(n.mimeType,"mimeType",["string"]),X(n.description,"description",["string"]),X(n.creationDate,"options.creationDate",[Date]),X(n.modificationDate,"options.modificationDate",[Date]),Fe(n.afRelationship,"options.afRelationship",qi),i=xn(r),o=Js.for(i,e,n),a=this.context.nextRef(),s=hd.of(a,this,o),this.embeddedFiles.push(s),[2]})})},t.prototype.embedFont=function(r,e){return e===void 0&&(e={}),st(this,void 0,void 0,function(){var n,i,o,a,s,u,f,l,c,h;return ft(this,function(d){switch(d.label){case 0:return n=e.subset,i=n===void 0?!1:n,o=e.customName,a=e.features,I(r,"font",["string",Uint8Array,ArrayBuffer]),I(i,"subset",["boolean"]),Ls(r)?(s=on.for(r,o),[3,7]):[3,1];case 1:return mu(r)?(u=xn(r),f=this.assertFontkit(),i?[4,Ys.for(f,u,o,a)]:[3,3]):[3,6];case 2:return l=d.sent(),[3,5];case 3:return[4,an.for(f,u,o,a)];case 4:l=d.sent(),d.label=5;case 5:return s=l,[3,7];case 6:throw new TypeError("`font` must be one of `StandardFonts | string | Uint8Array | ArrayBuffer`");case 7:return c=this.context.nextRef(),h=Jt.of(c,this,s),this.fonts.push(h),[2,h]}})})},t.prototype.embedStandardFont=function(r,e){if(I(r,"font",["string"]),!Ls(r))throw new TypeError("`font` must be one of type `StandardFonts`");var n=on.for(r,e),i=this.context.nextRef(),o=Jt.of(i,this,n);return this.fonts.push(o),o},t.prototype.embedJpg=function(r){return st(this,void 0,void 0,function(){var e,n,i,o;return ft(this,function(a){switch(a.label){case 0:return I(r,"jpg",["string",Uint8Array,ArrayBuffer]),e=xn(r),[4,Gi.for(e)];case 1:return n=a.sent(),i=this.context.nextRef(),o=Xn.of(i,this,n),this.images.push(o),[2,o]}})})},t.prototype.embedPng=function(r){return st(this,void 0,void 0,function(){var e,n,i,o;return ft(this,function(a){switch(a.label){case 0:return I(r,"png",["string",Uint8Array,ArrayBuffer]),e=xn(r),[4,Hi.for(e)];case 1:return n=a.sent(),i=this.context.nextRef(),o=Xn.of(i,this,n),this.images.push(o),[2,o]}})})},t.prototype.embedPdf=function(r,e){return e===void 0&&(e=[0]),st(this,void 0,void 0,function(){var n,i,o;return ft(this,function(a){switch(a.label){case 0:return I(r,"pdf",["string",Uint8Array,ArrayBuffer,[t,"PDFDocument"]]),I(e,"indices",[Array]),r instanceof t?(i=r,[3,3]):[3,1];case 1:return[4,t.load(r)];case 2:i=a.sent(),a.label=3;case 3:return n=i,o=vu(n.getPages(),e),[2,this.embedPages(o)]}})})},t.prototype.embedPage=function(r,e,n){return st(this,void 0,void 0,function(){var i;return ft(this,function(o){switch(o.label){case 0:return I(r,"page",[[ee,"PDFPage"]]),[4,this.embedPages([r],[e],[n])];case 1:return i=o.sent()[0],[2,i]}})})},t.prototype.embedPages=function(r,e,n){return e===void 0&&(e=[]),n===void 0&&(n=[]),st(this,void 0,void 0,function(){var f,l,i,o,a,s,u,f,l,c,h,d,p,v,m;return ft(this,function(g){switch(g.label){case 0:if(r.length===0)return[2,[]];for(f=0,l=r.length-1;f<l;f++)if(i=r[f],o=r[f+1],i.node.context!==o.node.context)throw new jc;a=r[0].node.context,s=a===this.context?function(x){return x}:ra.for(a,this.context).copy,u=new Array(r.length),f=0,l=r.length,g.label=1;case 1:return f<l?(c=s(r[f].node),h=e[f],d=n[f],[4,Xi.for(c,h,d)]):[3,4];case 2:p=g.sent(),v=this.context.nextRef(),u[f]=xo.of(v,this,p),g.label=3;case 3:return f++,[3,1];case 4:return(m=this.embeddedPages).push.apply(m,u),[2,u]}})})},t.prototype.flush=function(){return st(this,void 0,void 0,function(){return ft(this,function(r){switch(r.label){case 0:return[4,this.embedAll(this.fonts)];case 1:return r.sent(),[4,this.embedAll(this.images)];case 2:return r.sent(),[4,this.embedAll(this.embeddedPages)];case 3:return r.sent(),[4,this.embedAll(this.embeddedFiles)];case 4:return r.sent(),[4,this.embedAll(this.javaScripts)];case 5:return r.sent(),[2]}})})},t.prototype.save=function(r){return r===void 0&&(r={}),st(this,void 0,void 0,function(){var e,n,i,o,a,s,u,f,l,c;return ft(this,function(h){switch(h.label){case 0:return e=r.useObjectStreams,n=e===void 0?!0:e,i=r.addDefaultPage,o=i===void 0?!0:i,a=r.objectsPerTick,s=a===void 0?50:a,u=r.updateFieldAppearances,f=u===void 0?!0:u,I(n,"useObjectStreams",["boolean"]),I(o,"addDefaultPage",["boolean"]),I(s,"objectsPerTick",["number"]),I(f,"updateFieldAppearances",["boolean"]),o&&this.getPageCount()===0&&this.addPage(),f&&(l=this.formCache.getValue(),l&&l.updateFieldAppearances()),[4,this.flush()];case 1:return h.sent(),c=n?Zs:Wi,[2,c.forContext(this.context,s).serializeToBuffer()]}})})},t.prototype.saveAsBase64=function(r){return r===void 0&&(r={}),st(this,void 0,void 0,function(){var e,n,i,o,a;return ft(this,function(s){switch(s.label){case 0:return e=r.dataUri,n=e===void 0?!1:e,i=tu(r,["dataUri"]),I(n,"dataUri",["boolean"]),[4,this.save(i)];case 1:return o=s.sent(),a=ru(o),[2,n?"data:application/pdf;base64,"+a:a]}})})},t.prototype.findPageForAnnotationRef=function(r){for(var e=this.getPages(),n=0,i=e.length;n<i;n++){var o=e[n],a=o.node.Annots();if(a?.indexOf(r)!==void 0)return o}},t.prototype.embedAll=function(r){return st(this,void 0,void 0,function(){var e,n;return ft(this,function(i){switch(i.label){case 0:e=0,n=r.length,i.label=1;case 1:return e<n?[4,r[e].embed()]:[3,4];case 2:i.sent(),i.label=3;case 3:return e++,[3,1];case 4:return[2]}})})},t.prototype.updateInfoDict=function(){var r="pdf-lib (https://github.com/Hopding/pdf-lib)",e=new Date,n=this.getInfoDict();this.setProducer(r),this.setModificationDate(e),n.get(w.of("Creator"))||this.setCreator(r),n.get(w.of("CreationDate"))||this.setCreationDate(e)},t.prototype.getInfoDict=function(){var r=this.context.lookup(this.context.trailerInfo.Info);if(r instanceof ot)return r;var e=this.context.obj({});return this.context.trailerInfo.Info=this.context.register(e),e},t.prototype.assertFontkit=function(){if(!this.fontkit)throw new Kh;return this.fontkit},t})(),pe=sy;function Wr(t){if(!(t instanceof rt)&&!(t instanceof kt))throw new en([rt,kt],t)}var ir;(function(t){t.Normal="Normal",t.Multiply="Multiply",t.Screen="Screen",t.Overlay="Overlay",t.Darken="Darken",t.Lighten="Lighten",t.ColorDodge="ColorDodge",t.ColorBurn="ColorBurn",t.HardLight="HardLight",t.SoftLight="SoftLight",t.Difference="Difference",t.Exclusion="Exclusion"})(ir||(ir={}));var fy=(function(){function t(r,e,n){this.fontSize=24,this.fontColor=Ft(0,0,0),this.lineHeight=24,this.x=0,this.y=0,I(r,"leafNode",[[ge,"PDFPageLeaf"]]),I(e,"ref",[[vt,"PDFRef"]]),I(n,"doc",[[pe,"PDFDocument"]]),this.node=r,this.ref=e,this.doc=n}return t.prototype.setRotation=function(r){var e=la(r);Qo(e,"degreesAngle",90),this.node.set(w.of("Rotate"),this.doc.context.obj(e))},t.prototype.getRotation=function(){var r=this.node.Rotate();return ut(r?r.asNumber():0)},t.prototype.setSize=function(r,e){I(r,"width",["number"]),I(e,"height",["number"]);var n=this.getMediaBox();this.setMediaBox(n.x,n.y,r,e);var i=this.getCropBox(),o=this.getBleedBox(),a=this.getTrimBox(),s=this.getArtBox(),u=this.node.CropBox(),f=this.node.BleedBox(),l=this.node.TrimBox(),c=this.node.ArtBox();u&&ji(i,n)&&this.setCropBox(n.x,n.y,r,e),f&&ji(o,n)&&this.setBleedBox(n.x,n.y,r,e),l&&ji(a,n)&&this.setTrimBox(n.x,n.y,r,e),c&&ji(s,n)&&this.setArtBox(n.x,n.y,r,e)},t.prototype.setWidth=function(r){I(r,"width",["number"]),this.setSize(r,this.getSize().height)},t.prototype.setHeight=function(r){I(r,"height",["number"]),this.setSize(this.getSize().width,r)},t.prototype.setMediaBox=function(r,e,n,i){I(r,"x",["number"]),I(e,"y",["number"]),I(n,"width",["number"]),I(i,"height",["number"]);var o=this.doc.context.obj([r,e,r+n,e+i]);this.node.set(w.MediaBox,o)},t.prototype.setCropBox=function(r,e,n,i){I(r,"x",["number"]),I(e,"y",["number"]),I(n,"width",["number"]),I(i,"height",["number"]);var o=this.doc.context.obj([r,e,r+n,e+i]);this.node.set(w.CropBox,o)},t.prototype.setBleedBox=function(r,e,n,i){I(r,"x",["number"]),I(e,"y",["number"]),I(n,"width",["number"]),I(i,"height",["number"]);var o=this.doc.context.obj([r,e,r+n,e+i]);this.node.set(w.BleedBox,o)},t.prototype.setTrimBox=function(r,e,n,i){I(r,"x",["number"]),I(e,"y",["number"]),I(n,"width",["number"]),I(i,"height",["number"]);var o=this.doc.context.obj([r,e,r+n,e+i]);this.node.set(w.TrimBox,o)},t.prototype.setArtBox=function(r,e,n,i){I(r,"x",["number"]),I(e,"y",["number"]),I(n,"width",["number"]),I(i,"height",["number"]);var o=this.doc.context.obj([r,e,r+n,e+i]);this.node.set(w.ArtBox,o)},t.prototype.getSize=function(){var r=this.getMediaBox(),e=r.width,n=r.height;return{width:e,height:n}},t.prototype.getWidth=function(){return this.getSize().width},t.prototype.getHeight=function(){return this.getSize().height},t.prototype.getMediaBox=function(){var r=this.node.MediaBox();return r.asRectangle()},t.prototype.getCropBox=function(){var r,e=this.node.CropBox();return(r=e?.asRectangle())!==null&&r!==void 0?r:this.getMediaBox()},t.prototype.getBleedBox=function(){var r,e=this.node.BleedBox();return(r=e?.asRectangle())!==null&&r!==void 0?r:this.getCropBox()},t.prototype.getTrimBox=function(){var r,e=this.node.TrimBox();return(r=e?.asRectangle())!==null&&r!==void 0?r:this.getCropBox()},t.prototype.getArtBox=function(){var r,e=this.node.ArtBox();return(r=e?.asRectangle())!==null&&r!==void 0?r:this.getCropBox()},t.prototype.translateContent=function(r,e){I(r,"x",["number"]),I(e,"y",["number"]),this.node.normalize(),this.getContentStream();var n=this.createContentStream(Kt(),ye(r,e)),i=this.doc.context.register(n),o=this.createContentStream(Xt()),a=this.doc.context.register(o);this.node.wrapContentStreams(i,a)},t.prototype.scale=function(r,e){I(r,"x",["number"]),I(e,"y",["number"]),this.setSize(this.getWidth()*r,this.getHeight()*e),this.scaleContent(r,e),this.scaleAnnotations(r,e)},t.prototype.scaleContent=function(r,e){I(r,"x",["number"]),I(e,"y",["number"]),this.node.normalize(),this.getContentStream();var n=this.createContentStream(Kt(),hn(r,e)),i=this.doc.context.register(n),o=this.createContentStream(Xt()),a=this.doc.context.register(o);this.node.wrapContentStreams(i,a)},t.prototype.scaleAnnotations=function(r,e){I(r,"x",["number"]),I(e,"y",["number"]);var n=this.node.Annots();if(n)for(var i=0;i<n.size();i++){var o=n.lookup(i);o instanceof ot&&this.scaleAnnot(o,r,e)}},t.prototype.resetPosition=function(){this.getContentStream(!1),this.x=0,this.y=0},t.prototype.setFont=function(r){I(r,"font",[[Jt,"PDFFont"]]),this.font=r,this.fontKey=this.node.newFontDictionary(this.font.name,this.font.ref)},t.prototype.setFontSize=function(r){I(r,"fontSize",["number"]),this.fontSize=r},t.prototype.setFontColor=function(r){I(r,"fontColor",[[Object,"Color"]]),this.fontColor=r},t.prototype.setLineHeight=function(r){I(r,"lineHeight",["number"]),this.lineHeight=r},t.prototype.getPosition=function(){return{x:this.x,y:this.y}},t.prototype.getX=function(){return this.x},t.prototype.getY=function(){return this.y},t.prototype.moveTo=function(r,e){I(r,"x",["number"]),I(e,"y",["number"]),this.x=r,this.y=e},t.prototype.moveDown=function(r){I(r,"yDecrease",["number"]),this.y-=r},t.prototype.moveUp=function(r){I(r,"yIncrease",["number"]),this.y+=r},t.prototype.moveLeft=function(r){I(r,"xDecrease",["number"]),this.x-=r},t.prototype.moveRight=function(r){I(r,"xIncrease",["number"]),this.x+=r},t.prototype.pushOperators=function(){for(var r=[],e=0;e<arguments.length;e++)r[e]=arguments[e];Jo(r,"operator",[[Ct,"PDFOperator"]]);var n=this.getContentStream();n.push.apply(n,r)},t.prototype.drawText=function(r,e){var n,i,o,a,s,u,f;e===void 0&&(e={}),I(r,"text",["string"]),X(e.color,"options.color",[[Object,"Color"]]),Pe(e.opacity,"opacity.opacity",0,1),X(e.font,"options.font",[[Jt,"PDFFont"]]),X(e.size,"options.size",["number"]),X(e.rotate,"options.rotate",[[Object,"Rotation"]]),X(e.xSkew,"options.xSkew",[[Object,"Rotation"]]),X(e.ySkew,"options.ySkew",[[Object,"Rotation"]]),X(e.x,"options.x",["number"]),X(e.y,"options.y",["number"]),X(e.lineHeight,"options.lineHeight",["number"]),X(e.maxWidth,"options.maxWidth",["number"]),X(e.wordBreaks,"options.wordBreaks",[Array]),Fe(e.blendMode,"options.blendMode",ir);for(var l=this.setOrEmbedFont(e.font),c=l.oldFont,h=l.newFont,d=l.newFontKey,p=e.size||this.fontSize,v=e.wordBreaks||this.doc.defaultWordBreaks,m=function(T){return h.widthOfTextAtSize(T,p)},g=e.maxWidth===void 0?Ao(Vr(r)):fu(r,v,e.maxWidth,m),x=new Array(g.length),F=0,C=g.length;F<C;F++)x[F]=h.encodeText(g[F]);var D=this.maybeEmbedGraphicsState({opacity:e.opacity,blendMode:e.blendMode}),A=this.getContentStream();A.push.apply(A,Lh(x,{color:(n=e.color)!==null&&n!==void 0?n:this.fontColor,font:d,size:p,rotate:(i=e.rotate)!==null&&i!==void 0?i:ut(0),xSkew:(o=e.xSkew)!==null&&o!==void 0?o:ut(0),ySkew:(a=e.ySkew)!==null&&a!==void 0?a:ut(0),x:(s=e.x)!==null&&s!==void 0?s:this.x,y:(u=e.y)!==null&&u!==void 0?u:this.y,lineHeight:(f=e.lineHeight)!==null&&f!==void 0?f:this.lineHeight,graphicsState:D})),e.font&&(c?this.setFont(c):this.resetFont())},t.prototype.drawImage=function(r,e){var n,i,o,a,s,u,f;e===void 0&&(e={}),I(r,"image",[[Xn,"PDFImage"]]),X(e.x,"options.x",["number"]),X(e.y,"options.y",["number"]),X(e.width,"options.width",["number"]),X(e.height,"options.height",["number"]),X(e.rotate,"options.rotate",[[Object,"Rotation"]]),X(e.xSkew,"options.xSkew",[[Object,"Rotation"]]),X(e.ySkew,"options.ySkew",[[Object,"Rotation"]]),Pe(e.opacity,"opacity.opacity",0,1),Fe(e.blendMode,"options.blendMode",ir);var l=this.node.newXObject("Image",r.ref),c=this.maybeEmbedGraphicsState({opacity:e.opacity,blendMode:e.blendMode}),h=this.getContentStream();h.push.apply(h,xa(l,{x:(n=e.x)!==null&&n!==void 0?n:this.x,y:(i=e.y)!==null&&i!==void 0?i:this.y,width:(o=e.width)!==null&&o!==void 0?o:r.size().width,height:(a=e.height)!==null&&a!==void 0?a:r.size().height,rotate:(s=e.rotate)!==null&&s!==void 0?s:ut(0),xSkew:(u=e.xSkew)!==null&&u!==void 0?u:ut(0),ySkew:(f=e.ySkew)!==null&&f!==void 0?f:ut(0),graphicsState:c}))},t.prototype.drawPage=function(r,e){var n,i,o,a,s;e===void 0&&(e={}),I(r,"embeddedPage",[[xo,"PDFEmbeddedPage"]]),X(e.x,"options.x",["number"]),X(e.y,"options.y",["number"]),X(e.xScale,"options.xScale",["number"]),X(e.yScale,"options.yScale",["number"]),X(e.width,"options.width",["number"]),X(e.height,"options.height",["number"]),X(e.rotate,"options.rotate",[[Object,"Rotation"]]),X(e.xSkew,"options.xSkew",[[Object,"Rotation"]]),X(e.ySkew,"options.ySkew",[[Object,"Rotation"]]),Pe(e.opacity,"opacity.opacity",0,1),Fe(e.blendMode,"options.blendMode",ir);var u=this.node.newXObject("EmbeddedPdfPage",r.ref),f=this.maybeEmbedGraphicsState({opacity:e.opacity,blendMode:e.blendMode}),l=e.width!==void 0?e.width/r.width:e.xScale!==void 0?e.xScale:1,c=e.height!==void 0?e.height/r.height:e.yScale!==void 0?e.yScale:1,h=this.getContentStream();h.push.apply(h,Wh(u,{x:(n=e.x)!==null&&n!==void 0?n:this.x,y:(i=e.y)!==null&&i!==void 0?i:this.y,xScale:l,yScale:c,rotate:(o=e.rotate)!==null&&o!==void 0?o:ut(0),xSkew:(a=e.xSkew)!==null&&a!==void 0?a:ut(0),ySkew:(s=e.ySkew)!==null&&s!==void 0?s:ut(0),graphicsState:f}))},t.prototype.drawSvgPath=function(r,e){var n,i,o,a,s,u,f,l,c;e===void 0&&(e={}),I(r,"path",["string"]),X(e.x,"options.x",["number"]),X(e.y,"options.y",["number"]),X(e.scale,"options.scale",["number"]),X(e.rotate,"options.rotate",[[Object,"Rotation"]]),X(e.borderWidth,"options.borderWidth",["number"]),X(e.color,"options.color",[[Object,"Color"]]),Pe(e.opacity,"opacity.opacity",0,1),X(e.borderColor,"options.borderColor",[[Object,"Color"]]),X(e.borderDashArray,"options.borderDashArray",[Array]),X(e.borderDashPhase,"options.borderDashPhase",["number"]),Fe(e.borderLineCap,"options.borderLineCap",cn),Pe(e.borderOpacity,"options.borderOpacity",0,1),Fe(e.blendMode,"options.blendMode",ir);var h=this.maybeEmbedGraphicsState({opacity:e.opacity,borderOpacity:e.borderOpacity,blendMode:e.blendMode});!("color"in e)&&!("borderColor"in e)&&(e.borderColor=Ft(0,0,0));var d=this.getContentStream();d.push.apply(d,qh(r,{x:(n=e.x)!==null&&n!==void 0?n:this.x,y:(i=e.y)!==null&&i!==void 0?i:this.y,scale:e.scale,rotate:(o=e.rotate)!==null&&o!==void 0?o:ut(0),color:(a=e.color)!==null&&a!==void 0?a:void 0,borderColor:(s=e.borderColor)!==null&&s!==void 0?s:void 0,borderWidth:(u=e.borderWidth)!==null&&u!==void 0?u:0,borderDashArray:(f=e.borderDashArray)!==null&&f!==void 0?f:void 0,borderDashPhase:(l=e.borderDashPhase)!==null&&l!==void 0?l:void 0,borderLineCap:(c=e.borderLineCap)!==null&&c!==void 0?c:void 0,graphicsState:h}))},t.prototype.drawLine=function(r){var e,n,i,o,a;I(r.start,"options.start",[[Object,"{ x: number, y: number }"]]),I(r.end,"options.end",[[Object,"{ x: number, y: number }"]]),I(r.start.x,"options.start.x",["number"]),I(r.start.y,"options.start.y",["number"]),I(r.end.x,"options.end.x",["number"]),I(r.end.y,"options.end.y",["number"]),X(r.thickness,"options.thickness",["number"]),X(r.color,"options.color",[[Object,"Color"]]),X(r.dashArray,"options.dashArray",[Array]),X(r.dashPhase,"options.dashPhase",["number"]),Fe(r.lineCap,"options.lineCap",cn),Pe(r.opacity,"opacity.opacity",0,1),Fe(r.blendMode,"options.blendMode",ir);var s=this.maybeEmbedGraphicsState({borderOpacity:r.opacity,blendMode:r.blendMode});"color"in r||(r.color=Ft(0,0,0));var u=this.getContentStream();u.push.apply(u,Vh({start:r.start,end:r.end,thickness:(e=r.thickness)!==null&&e!==void 0?e:1,color:(n=r.color)!==null&&n!==void 0?n:void 0,dashArray:(i=r.dashArray)!==null&&i!==void 0?i:void 0,dashPhase:(o=r.dashPhase)!==null&&o!==void 0?o:void 0,lineCap:(a=r.lineCap)!==null&&a!==void 0?a:void 0,graphicsState:s}))},t.prototype.drawRectangle=function(r){var e,n,i,o,a,s,u,f,l,c,h,d,p;r===void 0&&(r={}),X(r.x,"options.x",["number"]),X(r.y,"options.y",["number"]),X(r.width,"options.width",["number"]),X(r.height,"options.height",["number"]),X(r.rotate,"options.rotate",[[Object,"Rotation"]]),X(r.xSkew,"options.xSkew",[[Object,"Rotation"]]),X(r.ySkew,"options.ySkew",[[Object,"Rotation"]]),X(r.borderWidth,"options.borderWidth",["number"]),X(r.color,"options.color",[[Object,"Color"]]),Pe(r.opacity,"opacity.opacity",0,1),X(r.borderColor,"options.borderColor",[[Object,"Color"]]),X(r.borderDashArray,"options.borderDashArray",[Array]),X(r.borderDashPhase,"options.borderDashPhase",["number"]),Fe(r.borderLineCap,"options.borderLineCap",cn),Pe(r.borderOpacity,"options.borderOpacity",0,1),Fe(r.blendMode,"options.blendMode",ir);var v=this.maybeEmbedGraphicsState({opacity:r.opacity,borderOpacity:r.borderOpacity,blendMode:r.blendMode});!("color"in r)&&!("borderColor"in r)&&(r.color=Ft(0,0,0));var m=this.getContentStream();m.push.apply(m,pn({x:(e=r.x)!==null&&e!==void 0?e:this.x,y:(n=r.y)!==null&&n!==void 0?n:this.y,width:(i=r.width)!==null&&i!==void 0?i:150,height:(o=r.height)!==null&&o!==void 0?o:100,rotate:(a=r.rotate)!==null&&a!==void 0?a:ut(0),xSkew:(s=r.xSkew)!==null&&s!==void 0?s:ut(0),ySkew:(u=r.ySkew)!==null&&u!==void 0?u:ut(0),borderWidth:(f=r.borderWidth)!==null&&f!==void 0?f:0,color:(l=r.color)!==null&&l!==void 0?l:void 0,borderColor:(c=r.borderColor)!==null&&c!==void 0?c:void 0,borderDashArray:(h=r.borderDashArray)!==null&&h!==void 0?h:void 0,borderDashPhase:(d=r.borderDashPhase)!==null&&d!==void 0?d:void 0,graphicsState:v,borderLineCap:(p=r.borderLineCap)!==null&&p!==void 0?p:void 0}))},t.prototype.drawSquare=function(r){r===void 0&&(r={});var e=r.size;X(e,"size",["number"]),this.drawRectangle(pt(pt({},r),{width:e,height:e}))},t.prototype.drawEllipse=function(r){var e,n,i,o,a,s,u,f,l,c,h;r===void 0&&(r={}),X(r.x,"options.x",["number"]),X(r.y,"options.y",["number"]),X(r.xScale,"options.xScale",["number"]),X(r.yScale,"options.yScale",["number"]),X(r.rotate,"options.rotate",[[Object,"Rotation"]]),X(r.color,"options.color",[[Object,"Color"]]),Pe(r.opacity,"opacity.opacity",0,1),X(r.borderColor,"options.borderColor",[[Object,"Color"]]),Pe(r.borderOpacity,"options.borderOpacity",0,1),X(r.borderWidth,"options.borderWidth",["number"]),X(r.borderDashArray,"options.borderDashArray",[Array]),X(r.borderDashPhase,"options.borderDashPhase",["number"]),Fe(r.borderLineCap,"options.borderLineCap",cn),Fe(r.blendMode,"options.blendMode",ir);var d=this.maybeEmbedGraphicsState({opacity:r.opacity,borderOpacity:r.borderOpacity,blendMode:r.blendMode});!("color"in r)&&!("borderColor"in r)&&(r.color=Ft(0,0,0));var p=this.getContentStream();p.push.apply(p,ba({x:(e=r.x)!==null&&e!==void 0?e:this.x,y:(n=r.y)!==null&&n!==void 0?n:this.y,xScale:(i=r.xScale)!==null&&i!==void 0?i:100,yScale:(o=r.yScale)!==null&&o!==void 0?o:100,rotate:(a=r.rotate)!==null&&a!==void 0?a:void 0,color:(s=r.color)!==null&&s!==void 0?s:void 0,borderColor:(u=r.borderColor)!==null&&u!==void 0?u:void 0,borderWidth:(f=r.borderWidth)!==null&&f!==void 0?f:0,borderDashArray:(l=r.borderDashArray)!==null&&l!==void 0?l:void 0,borderDashPhase:(c=r.borderDashPhase)!==null&&c!==void 0?c:void 0,borderLineCap:(h=r.borderLineCap)!==null&&h!==void 0?h:void 0,graphicsState:d}))},t.prototype.drawCircle=function(r){r===void 0&&(r={});var e=r.size,n=e===void 0?100:e;X(n,"size",["number"]),this.drawEllipse(pt(pt({},r),{xScale:n,yScale:n}))},t.prototype.setOrEmbedFont=function(r){var e=this.font,n=this.fontKey;r?this.setFont(r):this.getFont();var i=this.font,o=this.fontKey;return{oldFont:e,oldFontKey:n,newFont:i,newFontKey:o}},t.prototype.getFont=function(){if(!this.font||!this.fontKey){var r=this.doc.embedStandardFont(mr.Helvetica);this.setFont(r)}return[this.font,this.fontKey]},t.prototype.resetFont=function(){this.font=void 0,this.fontKey=void 0},t.prototype.getContentStream=function(r){return r===void 0&&(r=!0),r&&this.contentStream?this.contentStream:(this.contentStream=this.createContentStream(),this.contentStreamRef=this.doc.context.register(this.contentStream),this.node.addContentStream(this.contentStreamRef),this.contentStream)},t.prototype.createContentStream=function(){for(var r=[],e=0;e<arguments.length;e++)r[e]=arguments[e];var n=this.doc.context.obj({}),i=pr.of(n,r);return i},t.prototype.maybeEmbedGraphicsState=function(r){var e=r.opacity,n=r.borderOpacity,i=r.blendMode;if(!(e===void 0&&n===void 0&&i===void 0)){var o=this.doc.context.obj({Type:"ExtGState",ca:e,CA:n,BM:i}),a=this.node.newExtGState("GS",o);return a}},t.prototype.scaleAnnot=function(r,e,n){for(var i=["RD","CL","Vertices","QuadPoints","L","Rect"],o=0,a=i.length;o<a;o++){var s=r.lookup(w.of(i[o]));s instanceof dt&&s.scalePDFNumbers(e,n)}var u=r.lookup(w.of("InkList"));if(u instanceof dt)for(var o=0,a=u.size();o<a;o++){var f=u.lookup(o);f instanceof dt&&f.scalePDFNumbers(e,n)}},t.of=function(r,e,n){return new t(r,e,n)},t.create=function(r){I(r,"doc",[[pe,"PDFDocument"]]);var e=vt.of(-1),n=ge.withContextAndParent(r.context,e),i=r.context.register(n);return new t(n,i,r)},t})(),ee=fy;var uy=(function(t){V(r,t);function r(e,n,i){var o=t.call(this,e,n,i)||this;return I(e,"acroButton",[[Br,"PDFAcroPushButton"]]),o.acroField=e,o}return r.prototype.setImage=function(e,n){n===void 0&&(n=He.Center);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o],u=this.createImageAppearanceStream(s,e,n);this.updateWidgetAppearances(s,{normal:u})}this.markAsClean()},r.prototype.setFontSize=function(e){Cr(e,"fontSize"),this.acroField.setFontSize(e),this.markAsDirty()},r.prototype.addToPage=function(e,n,i){var o,a,s,u,f,l,c,h,d,p,v;X(e,"text",["string"]),X(n,"page",[[ee,"PDFPage"]]),Me(i);var m=this.createWidget({x:((o=i?.x)!==null&&o!==void 0?o:0)-((a=i?.borderWidth)!==null&&a!==void 0?a:0)/2,y:((s=i?.y)!==null&&s!==void 0?s:0)-((u=i?.borderWidth)!==null&&u!==void 0?u:0)/2,width:(f=i?.width)!==null&&f!==void 0?f:100,height:(l=i?.height)!==null&&l!==void 0?l:50,textColor:(c=i?.textColor)!==null&&c!==void 0?c:Ft(0,0,0),backgroundColor:(h=i?.backgroundColor)!==null&&h!==void 0?h:Ft(.75,.75,.75),borderColor:i?.borderColor,borderWidth:(d=i?.borderWidth)!==null&&d!==void 0?d:0,rotate:(p=i?.rotate)!==null&&p!==void 0?p:ut(0),caption:e,hidden:i?.hidden,page:n.ref}),g=this.doc.context.register(m.dict);this.acroField.addWidget(g);var x=(v=i?.font)!==null&&v!==void 0?v:this.doc.getForm().getDefaultFont();this.updateWidgetAppearance(m,x),n.node.addAnnot(g)},r.prototype.needsAppearancesUpdate=function(){var e;if(this.isDirty())return!0;for(var n=this.acroField.getWidgets(),i=0,o=n.length;i<o;i++){var a=n[i],s=((e=a.getAppearances())===null||e===void 0?void 0:e.normal)instanceof qt;if(!s)return!0}return!1},r.prototype.defaultUpdateAppearances=function(e){I(e,"font",[[Jt,"PDFFont"]]),this.updateAppearances(e)},r.prototype.updateAppearances=function(e,n){I(e,"font",[[Jt,"PDFFont"]]),X(n,"provider",[Function]);for(var i=this.acroField.getWidgets(),o=0,a=i.length;o<a;o++){var s=i[o];this.updateWidgetAppearance(s,e,n)}},r.prototype.updateWidgetAppearance=function(e,n,i){var o=i??sd,a=Ue(o(this,e,n));this.updateWidgetAppearanceWithFont(e,n,a)},r.of=function(e,n,i){return new r(e,n,i)},r})(xe),$n=uy;async function ly(t,r,e,n){let i=["Data e hora","Cliente","Profissional","Status","Valor (R$)"];if(t==="xlsx"){let g=F=>F.map(C=>({value:C,fontWeight:"bold",color:"#FFFFFF",backgroundColor:"#183453"})),x=F=>F.map((C,D)=>({value:C,type:typeof C=="number"?Number:String,...typeof C=="number"&&(D===4||/R\$/.test(F[0]))?{format:"#,##0.00"}:{}}));return Po([[g(["EasyGend",r]),...e.map(x)],[g(i),...n.map(x)]],{sheets:["Resumo","Movimenta\xE7\xF5es"],columns:[[{width:34},{width:68}],[23,36,36,20,19].map(F=>({width:F}))]})}let o=await pe.create(),a=await o.embedFont(mr.Helvetica),s=await o.embedFont(mr.HelveticaBold),u=Ft(.08,.18,.31),f=Ft(.15,.32,.63),l=Ft(1,1,1),c,h,d=0;function p(g,x,F,C,D=10,A=a,T=u){let R=String(g).replace(/[^ -~\u00a0-\u00ff–—…]/gu,"?");if(A.widthOfTextAtSize(R,D)>C){for(;R&&A.widthOfTextAtSize(R+"\u2026",D)>C;)R=R.slice(0,-1);R+="\u2026"}c.drawText(R,{x,y:F,size:D,font:A,color:T})}function v(g,x=!1){x&&c.drawRectangle({x:26,y:h-7,width:790,height:24,color:u}),g.forEach((F,C)=>p(F,[34,160,385,590,700][C],h,[121,217,198,103,110][C],10,x?s:a,x?l:u)),h-=23}function m(){c=o.addPage([842,595]),d++,p("EasyGend   /   Relat\xF3rio financeiro",30,550,700,19,s),p(r,30,525,775,12,a,f),p("P\xE1gina "+d,740,17,80,9),h=480,d===1&&(e.forEach(([g,x],F)=>{let C=30+F%3*263,D=480-Math.floor(F/3)*50;p(g,C,D,250,10,a,f),p(/R\$/.test(g)?x.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):x,C,D-19,248,14,s)}),h=370),v(i,!0)}m();for(let g of n)h<43&&m(),v([...g.slice(0,4),g[4].toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})]);return n.length||p("Sem movimenta\xE7\xF5es no per\xEDodo.",34,h,500),new Blob([await o.save()],{type:"application/pdf"})}return Sd(cy);})();

    function configurarConsultaFinanceira(
        historico,
        servicos,
        profissionaisMap
    ) {
        preencherFiltroProfissionais(profissionaisMap);

        const inicio = document.querySelector("#fin-filtro-inicio");
        const fim = document.querySelector("#fin-filtro-fim");
        const profissional = document.querySelector("#fin-filtro-profissional");
        const aplicar = document.querySelector("#fin-aplicar-filtro");
        const limpar = document.querySelector("#fin-limpar-filtro");

        if (!inicio || !fim || !profissional || !aplicar || !limpar) return;
        montarExportacao(inicio,fim,profissional,aplicar);

        if (!inicio.value || !fim.value) {
            inicio.value = primeiroDiaMesBarbearia(0);
            fim.value = deslocarMesDataISO(dataHojeBarbearia(),1,0);
        }

        let versaoConsulta = 0;
        aplicar.onclick = async function () {
            const versao = ++versaoConsulta;
            const loja = obterBarbeariaId();
            if (!inicio.value || !fim.value) return;

            if (inicio.value > fim.value) {
                alert("A data inicial não pode ser posterior à data final.");
                return;
            }

            const filtro = {
                inicio: inicio.value,
                fim: fim.value,
                profissionalId: profissional.value
            };

            window.__financeiroFiltroAtual = filtro;

            try {
                const periodo = periodoDatasParaIso(filtro.inicio, filtro.fim);
                const profissionalId = normalizarProfissionalFiltro(filtro.profissionalId);

                const [resumo, rankingServicos, dias, destaques, mensal] = await Promise.all([
                    buscarResumoFinanceiroRpc(periodo, profissionalId),
                    buscarRankingServicosRpc(periodo, profissionalId),
                    buscarDiasSemanaRpc(periodo, profissionalId),
                    destaquesPeriodo(periodo, profissionalId),
                    buscarResumoMensalRpc(obterPeriodoSeisMeses(),profissionalId)
                ]);

                if (versao!==versaoConsulta || loja!==obterBarbeariaId() || !aplicar.isConnected) return;
                const base = window.__financeiroAnaliseAtual || {
                    meses: [],
                    atual: { faturamento: 0, ticket: 0, concluidos: 0 },
                    anterior: { faturamento: 0, ticket: 0, concluidos: 0 }
                };

                const melhorDia = [...dias].sort((a, b) => b.valor - a.valor)[0] || null;
                const taxaCancelamento = resumo.total
                    ? (resumo.cancelados / resumo.total) * 100
                    : 0;

                renderizarDashboardAnalitico({
                    ...base,
                    destaques,
                    meses:base.meses.map(m=>{
                        const linha=mensal.find(r=>String(r.mes).slice(0,7)===m.chave);
                        return {...m,faturamento:Number(linha?.faturamento||0)};
                    }),
                    atual: {
                        faturamento: resumo.faturamento,
                        ticket: resumo.ticket,
                        concluidos: resumo.concluidos
                    },
                    aReceber: resumo.aReceber,
                    rankingServicos,
                    dias,
                    melhorDia,
                    taxaCancelamento
                });

                definirTexto("#fin-kpi-faturamento-delta", "Período consultado");
                definirTexto("#fin-kpi-ticket-delta", "Período consultado");
                definirTexto("#fin-kpi-atendimentos-delta", "Período consultado");

                const nomeProfissional = filtro.profissionalId === "__todos__"
                    ? "Empresa inteira"
                    : (profissionaisMap[filtro.profissionalId]?.nome || "Profissional");

                const periodoResumo = document.querySelector("#fin-periodo-resumo");
                if (periodoResumo) {
                    periodoResumo.innerHTML = `
                        <strong>${escaparHtml(nomeProfissional)}</strong>
                        <span>
                            ${formatarDataCurta(filtro.inicio)} até ${formatarDataCurta(filtro.fim)}
                            · ${resumo.concluidos} atendimento(s) concluído(s)
                            · ${formatarDinheiro(resumo.faturamento)} faturado
                        </span>
                    `;
                }
            } catch (erro) {
                console.error("Erro ao consultar período financeiro:", erro);
                alert("Não foi possível consultar o período financeiro.");
            }
        };

        limpar.onclick = function () {
            versaoConsulta++;
            window.__financeiroFiltroAtual = null;

            inicio.value = primeiroDiaMesBarbearia(0);
            fim.value = deslocarMesDataISO(dataHojeBarbearia(),1,0);
            profissional.value = "__todos__";

            const periodoResumo = document.querySelector("#fin-periodo-resumo");
            if (periodoResumo) periodoResumo.innerHTML = "";

            const analise = window.__financeiroAnaliseAtual;
            if (analise) renderizarDashboardAnalitico(analise);
        };
    }

        function calcularAnaliticos(
        agendamentos,
        servicos
    ) {

        const chaveAtual =
            primeiroDiaMesBarbearia(0)
                .slice(0, 7);

        const chaveAnterior =
            primeiroDiaMesBarbearia(-1)
                .slice(0, 7);

        const meses = [];

        for (
            let i = 5;
            i >= 0;
            i--
        ) {

            const chave =
                primeiroDiaMesBarbearia(-i)
                    .slice(0, 7);

            meses.push({
                chave,
                rotulo:
                    rotuloChaveMes(chave),
                faturamento: 0,
                concluidos: 0,
                ticket: 0
            });
        }

        const porMes =
            Object.fromEntries(
                meses.map(
                    m => [
                        m.chave,
                        m
                    ]
                )
            );

        const concluidos =
            agendamentos.filter(
                a =>
                    a.status ===
                    "concluido"
            );

        const canceladosAtual =
            agendamentos.filter(
                a =>
                    chaveMes(a.inicio) ===
                        chaveAtual &&
                    a.status ===
                        "cancelado"
            ).length;

        concluidos.forEach(
            function (a) {

                const chave =
                    chaveMes(
                        a.inicio
                    );

                if (!porMes[chave]) {
                    return;
                }

                porMes[chave]
                    .faturamento +=
                    Number(
                        a.valor_total ||
                        0
                    );

                porMes[chave]
                    .concluidos += 1;
            }
        );

        meses.forEach(
            function (m) {

                m.ticket =
                    m.concluidos
                        ? m.faturamento /
                            m.concluidos
                        : 0;
            }
        );

        const atual =
            porMes[chaveAtual] || {
                faturamento: 0,
                concluidos: 0,
                ticket: 0
            };

        const anterior =
            porMes[chaveAnterior] || {
                faturamento: 0,
                concluidos: 0,
                ticket: 0
            };

        const agendamentosAtual =
            agendamentos.filter(
                a =>
                    chaveMes(a.inicio) ===
                    chaveAtual
            );

        const aReceber =
            agendamentosAtual
                .filter(
                    a =>
                        a.status !==
                            "cancelado" &&
                        a.status !==
                            "concluido"
                )
                .reduce(
                    (
                        soma,
                        a
                    ) =>
                        soma +
                        Number(
                            a.valor_total ||
                            0
                        ),
                    0
                );

        const idsConcluidosAtual =
            new Set(
                concluidos
                    .filter(
                        a =>
                            chaveMes(
                                a.inicio
                            ) ===
                            chaveAtual
                    )
                    .map(
                        a => a.id
                    )
            );

        const rankingServicosMap =
            {};

        servicos
            .filter(
                s =>
                    idsConcluidosAtual
                        .has(
                            s.agendamento_id
                        )
            )
            .forEach(
                function (s) {

                    const nome =
                        s.nome_servico ||
                        "Serviço";

                    rankingServicosMap[
                        nome
                    ] =
                        (
                            rankingServicosMap[
                                nome
                            ] ||
                            0
                        ) + 1;
                }
            );

        const rankingServicos =
            Object.entries(
                rankingServicosMap
            )
                .map(
                    function (
                        [
                            nome,
                            quantidade
                        ]
                    ) {

                        return {
                            nome,
                            quantidade
                        };
                    }
                )
                .sort(
                    (a, b) =>
                        b.quantidade -
                        a.quantidade
                )
                .slice(
                    0,
                    5
                );

        const dias = [
            {
                nome: "Dom",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Seg",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Ter",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Qua",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Qui",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Sex",
                valor: 0,
                atendimentos: 0
            },
            {
                nome: "Sáb",
                valor: 0,
                atendimentos: 0
            }
        ];

        concluidos
            .filter(
                a =>
                    chaveMes(
                        a.inicio
                    ) ===
                    chaveAtual
            )
            .forEach(
                function (a) {

                    const indice =
                        new Date(
                            a.inicio
                        ).getDay();

                    dias[indice]
                        .valor +=
                        Number(
                            a.valor_total ||
                            0
                        );

                    dias[indice]
                        .atendimentos +=
                        1;
                }
            );

        const melhorDia =
            [...dias]
                .sort(
                    (a, b) =>
                        b.valor -
                        a.valor
                )[0];

        const totalAtual =
            agendamentosAtual.length;

        const taxaCancelamento =
            totalAtual
                ? (
                    canceladosAtual /
                    totalAtual
                ) * 100
                : 0;

        return {
            meses,
            atual,
            anterior,
            aReceber,
            rankingServicos,
            dias,
            melhorDia,
            taxaCancelamento
        };
    }


    function dimensoesCanvas(
        canvas,
        alturaMinima
    ) {

        const wrap =
            canvas.parentElement;

        const largura =
            Math.max(
                wrap.clientWidth,
                320
            );

        const altura =
            Math.max(
                wrap.clientHeight,
                alturaMinima ||
                220
            );

        const dpr =
            window.devicePixelRatio ||
            1;

        canvas.width =
            Math.round(
                largura * dpr
            );

        canvas.height =
            Math.round(
                altura * dpr
            );

        const ctx =
            canvas.getContext(
                "2d"
            );

        ctx.setTransform(
            dpr,
            0,
            0,
            dpr,
            0,
            0
        );

        ctx.clearRect(
            0,
            0,
            largura,
            altura
        );

        return {
            ctx,
            largura,
            altura
        };
    }


    function coresGrafico() {

        const escuro =
            document.body
                .classList
                .contains(
                    "tema-escuro"
                );

        return {
            texto:
                escuro
                    ? "#f5f5f6"
                    : "#22242a",

            secundario:
                escuro
                    ? "#b8bbc2"
                    : "#747983",

            grade:
                escuro
                    ? "rgba(255,255,255,.10)"
                    : "rgba(25,30,40,.09)",

            principal:
                escuro
                    ? "#f4f4f5"
                    : "#24272d",

            preenchimento:
                escuro
                    ? "rgba(244,244,245,.10)"
                    : "rgba(36,39,45,.08)"
        };
    }


    function renderizarGraficoMeses(meses) {
        const canvas = document.querySelector("#fin-grafico-meses");
        if (!canvas) return;

        const { ctx, largura, altura } = dimensoesCanvas(canvas, 240);
        const margem = { topo: 22, direita: 18, baixo: 44, esquerda: 64 };
        const areaW = largura - margem.esquerda - margem.direita;
        const areaH = altura - margem.topo - margem.baixo;
        const maximo = Math.max(...meses.map(m => Number(m.faturamento || 0)), 1);

        ctx.clearRect(0, 0, largura, altura);
        ctx.font = "11px system-ui, -apple-system, sans-serif";
        ctx.textBaseline = "middle";

        for (let i = 0; i <= 4; i++) {
            const y = margem.topo + (areaH / 4) * i;
            const valor = maximo * (1 - i / 4);

            ctx.strokeStyle = "rgba(130,150,190,.12)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(margem.esquerda, y);
            ctx.lineTo(largura - margem.direita, y);
            ctx.stroke();

            ctx.fillStyle = "#9aa7bf";
            ctx.textAlign = "right";
            ctx.fillText(
                valor.toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                    maximumFractionDigits: 0
                }),
                margem.esquerda - 10,
                y
            );
        }

        const slot = areaW / Math.max(meses.length, 1);
        const barraW = Math.min(68, slot * .58);

        meses.forEach((m, i) => {
            const valor = Number(m.faturamento || 0);
            const h = Math.max(valor > 0 ? 5 : 0, (valor / maximo) * areaH);
            const x = margem.esquerda + slot * i + (slot - barraW) / 2;
            const y = margem.topo + areaH - h;

            const grad = ctx.createLinearGradient(x, y, x, margem.topo + areaH);
            grad.addColorStop(0, "#5b5cff");
            grad.addColorStop(.52, "#405cff");
            grad.addColorStop(1, "#26358d");

            ctx.fillStyle = grad;
            ctx.beginPath();
            const r = Math.min(8, barraW / 2, h / 2);
            ctx.roundRect(x, y, barraW, h, [r, r, 2, 2]);
            ctx.fill();

            ctx.fillStyle = "#aab5cb";
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.font = "600 11px system-ui, -apple-system, sans-serif";
            ctx.fillText(m.rotulo, x + barraW / 2, margem.topo + areaH + 14);

            if (i === meses.length - 1 && valor > 0) {
                const label = formatarDinheiro(valor);
                ctx.font = "700 11px system-ui, -apple-system, sans-serif";
                const tw = ctx.measureText(label).width + 16;
                const lx = Math.min(largura - margem.direita - tw, Math.max(margem.esquerda, x + barraW / 2 - tw / 2));
                const ly = Math.max(2, y - 31);

                ctx.fillStyle = "#0c1321";
                ctx.strokeStyle = "rgba(112,140,255,.32)";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.roundRect(lx, ly, tw, 24, 6);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "#f4f7ff";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(label, lx + tw / 2, ly + 12);
            }
        });
    }

    function renderizarGraficoDias(
        dias
    ) {

        const canvas =
            document.querySelector(
                "#fin-grafico-dias"
            );

        if (!canvas) {
            return;
        }

        const {
            ctx,
            largura,
            altura
        } =
            dimensoesCanvas(
                canvas,
                210
            );

        const cores =
            coresGrafico();

        const margem = {
            topo: 10,
            direita: 12,
            baixo: 36,
            esquerda: 16
        };

        const areaW =
            largura -
            margem.esquerda -
            margem.direita;

        const areaH =
            altura -
            margem.topo -
            margem.baixo;

        const maximo =
            Math.max(
                ...dias.map(
                    d => d.valor
                ),
                1
            );

        const passo =
            areaW /
            dias.length;

        const barraW =
            Math.min(
                36,
                passo * 0.55
            );

        dias.forEach(
            function (
                d,
                i
            ) {

                const h =
                    (
                        d.valor /
                        maximo
                    ) * areaH;

                const x =
                    margem.esquerda +
                    i * passo +
                    (
                        passo -
                        barraW
                    ) / 2;

                const y =
                    margem.topo +
                    areaH -
                    h;

                ctx.fillStyle =
                    cores.principal;

                ctx.beginPath();

                if (
                    ctx.roundRect
                ) {

                    ctx.roundRect(
                        x,
                        y,
                        barraW,
                        Math.max(
                            h,
                            3
                        ),
                        6
                    );

                } else {

                    ctx.rect(
                        x,
                        y,
                        barraW,
                        Math.max(
                            h,
                            3
                        )
                    );

                }

                ctx.fill();

                ctx.fillStyle =
                    cores.secundario;

                ctx.font =
                    "10px system-ui, -apple-system, sans-serif";

                ctx.textAlign =
                    "center";

                ctx.textBaseline =
                    "top";

                ctx.fillText(
                    d.nome,
                    x +
                        barraW /
                        2,
                    margem.topo +
                        areaH +
                        10
                );
            }
        );
    }


    function definirDelta(
        seletor,
        valor
    ) {

        const el =
            document.querySelector(
                seletor
            );

        if (!el) {
            return;
        }

        el.textContent =
            textoVariacao(
                valor
            );

        el.classList.remove(
            "positivo",
            "negativo"
        );

        if (valor > 0) {
            el.classList.add(
                "positivo"
            );
        }

        if (valor < 0) {
            el.classList.add(
                "negativo"
            );
        }
    }


    function renderizarDashboardAnalitico(
        analise
    ) {

        garantirEstruturaDashboard();

        definirTexto(
            "#fin-kpi-faturamento",
            formatarDinheiro(
                analise.atual
                    .faturamento
            )
        );

        definirTexto(
            "#fin-kpi-ticket",
            formatarDinheiro(
                analise.atual
                    .ticket
            )
        );

        definirTexto(
            "#fin-kpi-atendimentos",
            String(
                analise.atual
                    .concluidos
            )
        );

        definirTexto(
            "#fin-kpi-receber",
            formatarDinheiro(
                analise.aReceber
            )
        );


        definirDelta(
            "#fin-kpi-faturamento-delta",
            porcentagemVariacao(
                analise.atual
                    .faturamento,
                analise.anterior
                    .faturamento
            )
        );

        definirDelta(
            "#fin-kpi-ticket-delta",
            porcentagemVariacao(
                analise.atual
                    .ticket,
                analise.anterior
                    .ticket
            )
        );

        definirDelta(
            "#fin-kpi-atendimentos-delta",
            porcentagemVariacao(
                analise.atual
                    .concluidos,
                analise.anterior
                    .concluidos
            )
        );


        const ranking =
            document.querySelector(
                "#fin-servicos-ranking"
            );

        const insight =
            document.querySelector(
                "#fin-servicos-insight"
            );


        if (ranking) {

            if (
                !analise
                    .rankingServicos
                    .length
            ) {

                ranking.innerHTML = `
                    <span class="financeiro-vazio">
                        Ainda não há serviços
                        concluídos neste período.
                    </span>
                `;

            } else {

                const max =
                    analise
                        .rankingServicos[0]
                        .quantidade ||
                    1;

                ranking.innerHTML =
                    analise
                        .rankingServicos
                        .map(
                            function (
                                item,
                                indice
                            ) {

                                return `
                                    <div class="financeiro-servico-item">

                                        <strong>
                                            ${indice + 1}.
                                            ${escaparHtml(item.nome)}
                                        </strong>

                                        <span>
                                            ${item.quantidade}
                                            realização(ões)
                                        </span>

                                        <div class="financeiro-servico-barra">
                                            <i
                                                style="
                                                    width:
                                                    ${Math.max(
                                                        6,
                                                        (
                                                            item.quantidade /
                                                            max
                                                        ) * 100
                                                    )}%
                                                "
                                            ></i>
                                        </div>

                                    </div>
                                `;
                            }
                        )
                        .join("");
            }
        }


        if (insight) {

            insight.textContent =
                analise
                    .rankingServicos
                    .length
                    ? `Mais procurado no período: ${escaparHtml(analise.rankingServicos[0].nome)}.`
                    : "O ranking aparecerá conforme os atendimentos forem concluídos.";
        }


        const indicadores =
            document.querySelector(
                "#fin-indicadores"
            );

        if (indicadores) {

            indicadores.innerHTML = `
                <div class="financeiro-servico-item">

                    <strong>
                        Melhor dia
                    </strong>

                    <span>
                        ${
                            analise
                                .melhorDia
                                ?.valor > 0
                                ? analise
                                    .melhorDia
                                    .nome
                                : "—"
                        }
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${
                                    analise
                                        .melhorDia
                                        ?.valor > 0
                                        ? 100
                                        : 0
                                }%
                            "
                        ></i>
                    </div>

                </div>


                <div class="financeiro-servico-item">

                    <strong>
                        Receita no melhor dia
                    </strong>

                    <span>
                        ${formatarDinheiro(
                            analise
                                .melhorDia
                                ?.valor ||
                            0
                        )}
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${
                                    analise
                                        .melhorDia
                                        ?.valor > 0
                                        ? 100
                                        : 0
                                }%
                            "
                        ></i>
                    </div>

                </div>


                <div class="financeiro-servico-item">

                    <strong>
                        Taxa de cancelamento
                    </strong>

                    <span>
                        ${analise
                            .taxaCancelamento
                            .toFixed(1)
                            .replace(
                                ".",
                                ","
                            )}%
                    </span>

                    <div class="financeiro-servico-barra">
                        <i
                            style="
                                width:
                                ${Math.min(
                                    100,
                                    analise
                                        .taxaCancelamento
                                )}%
                            "
                        ></i>
                    </div>

                </div>
            `;
        }


        definirTexto(
            "#fin-melhor-dia-nome",
            analise.melhorDia?.valor > 0
                ? analise.melhorDia.nome
                : "—"
        );

        definirTexto(
            "#fin-melhor-dia-valor",
            formatarDinheiro(analise.melhorDia?.valor || 0)
        );

        const d=analise.destaques;
        const porPessoa=d?.comparar||d?.filtrado;
        const mostrarRanking=d?.comparar&&!d?.filtrado;
        definirTexto("#fin-melhor-horario",d?.hora?.nome||"—");
        definirTexto("#fin-horario-valor",formatarDinheiro((d?.hora?.total||0)/100));
        definirTexto("#fin-titulo-destaque",mostrarRanking?"Profissional em destaque":"Faturamento do período");
        definirTexto("#fin-legenda-destaque",mostrarRanking?"Maior faturamento":"Total");
        definirTexto("#fin-profissional-destaque",porPessoa?(d?.pessoa?.nome||"—"):"Empresa inteira");
        definirTexto("#fin-profissional-destaque-valor",formatarDinheiro(
            porPessoa?(d?.pessoa?.total||0)/100:analise.atual?.faturamento||0
        ));

        renderizarGraficoMeses(
            analise.meses
        );

        renderizarGraficoDias(
            analise.dias
        );
    }
        function renderizarMovimentacoes(
        agendamentos,
        clientes,
        profissionais
    ) {
        const container = document.querySelector("#financeiro-movimentacoes");
        if (!container) return;

        if (!agendamentos.length) {
            container.innerHTML = `
                <div class="financeiro-vazio">
                    Nenhuma movimentação encontrada neste mês.
                </div>
            `;
            return;
        }

        container.innerHTML = agendamentos.map(function (agendamento) {
            const cliente = clientes[agendamento.cliente_id];
            const profissional = profissionais[agendamento.profissional_id];

            const nome = agendamento.cliente_nome || cliente?.nome || "Cliente";
            const nomeProfissional = agendamento.profissional_nome || profissional?.nome || "Profissional";

            return `
                <div class="financeiro-movimentacao">
                    <div class="financeiro-movimentacao-data">
                        <strong>${formatarData(agendamento.inicio)}</strong>
                        <span>${formatarHora(agendamento.inicio)}</span>
                    </div>

                    <div class="financeiro-movimentacao-cliente">
                        <strong>${escaparHtml(nome)}</strong>
                        <span>${escaparHtml(nomeProfissional)}</span>
                    </div>

                    <div class="financeiro-movimentacao-status">
                        ${escaparHtml(formatarStatus(agendamento.status))}
                    </div>

                    <div class="financeiro-movimentacao-valor">
                        ${formatarDinheiro(agendamento.valor_total)}
                    </div>
                </div>
            `;
        }).join("");
    }


    /*
     * =====================================================
     * PERMISSÕES DO FINANCEIRO
     * =====================================================
     *
     * Trial / Essencial:
     * - financeiro básico do mês atual
     * - faturamento
     * - ticket médio
     * - atendimentos concluídos
     * - valores a receber
     * - movimentações
     *
     * Profissional / Barbearia Pro:
     * - tudo acima
     * - histórico
     * - consulta por período
     * - consulta por profissional
     * - gráficos
     * - ranking de serviços
     * - melhores dias
     * - taxa de cancelamento
     * - análises avançadas
     */


    async function obterPermissoesFinanceiro() {

        const estado =
            await window
                .permissoesSaaS
                ?.carregar?.();

        return estado || null;
    }


    function financeiroAvancadoPermitido(
        estado
    ) {

        if (
            !estado ||
            estado.acesso_bloqueado
        ) {
            return false;
        }

        return (
            estado.recursos
                ?.relatorios_avancados ===
                true ||
            estado.recursos
                ?.financeiro_avancado ===
                true
        );
    }


    function aplicarPermissoesFinanceiro(
        estado
    ) {

        try {

            if (
                !estado ||
                estado.acesso_bloqueado
            ) {
                return;
            }

            const avancado =
                financeiroAvancadoPermitido(
                    estado
                );

            /*
             * A consulta por período faz parte do Financeiro Avançado.
             * A RPC atual não retorna a chave "financeiro_periodo";
             * por isso usamos a permissão avançada já calculada acima.
             */
            const consulta =
                avancado;

            document
                .querySelectorAll(
                    "#fin-filtro-inicio, " +
                    "#fin-filtro-fim, " +
                    "#fin-filtro-profissional, " +
                    "#fin-aplicar-filtro, " +
                    "#fin-limpar-filtro"
                )
                .forEach(
                    function (el) {

                        el.disabled =
                            !consulta;

                        el.title =
                            consulta
                                ? ""
                                : "Disponível nos planos pagos com Financeiro Avançado.";
                    }
                );

            const dashboard =
                document.querySelector(
                    ".financeiro-dashboard"
                );

            if (!dashboard) {
                return;
            }

            dashboard
                .querySelectorAll(
                    ".financeiro-bloqueio-avancado"
                )
                .forEach(
                    el => el.remove()
                );

            const consultaArea =
                dashboard.querySelector(
                    ".financeiro-consulta"
                );

            const periodoResumo =
                dashboard.querySelector(
                    "#fin-periodo-resumo"
                );

            const gradeAnalitica =
                dashboard.querySelector(
                    ".financeiro-grade-analitica"
                );

            const destaques = dashboard.querySelector(".financeiro-destaques-v2");
            if(destaques) {
                if(avancado) destaques.style.removeProperty("display");
                else destaques.style.setProperty("display","none","important");
            }
            if (avancado) {

                dashboard.classList.remove(
                    "financeiro-trial-bloqueado"
                );

                if (consultaArea) {
                    consultaArea.style.display = "";
                    consultaArea.classList.remove(
                        "financeiro-conteudo-borrado"
                    );
                }

                if (periodoResumo) {
                    periodoResumo.style.display = "";
                    periodoResumo.classList.remove(
                        "financeiro-conteudo-borrado"
                    );
                }

                if (gradeAnalitica) {
                    gradeAnalitica.style.display = "";
                    gradeAnalitica.classList.remove(
                        "financeiro-conteudo-borrado"
                    );
                }

                return;
            }

            /*
             * Trial / Essencial:
             * os KPIs básicos permanecem totalmente visíveis.
             * A interface avançada continua aparecendo para o
             * usuário entender o que existe, porém borrada e
             * sem interação. Nenhum histórico avançado é
             * carregado nesta situação.
             */

            dashboard.classList.add(
                "financeiro-trial-bloqueado"
            );

            if (consultaArea) {
                consultaArea.style.display = "";
                consultaArea.classList.add(
                    "financeiro-conteudo-borrado"
                );
            }

            if (periodoResumo) {
                periodoResumo.style.display = "none";
                periodoResumo.innerHTML = "";
            }

            if (gradeAnalitica) {

                gradeAnalitica.style.display = "";
                gradeAnalitica.classList.add(
                    "financeiro-conteudo-borrado"
                );

                /*
                 * Conteúdo demonstrativo apenas visual.
                 * Não representa dados reais nem exige buscar
                 * histórico bloqueado para o Trial/Essencial.
                 */
                const ranking =
                    gradeAnalitica.querySelector(
                        "#fin-servicos-ranking"
                    );

                if (ranking && !ranking.children.length) {
                    ranking.innerHTML = `
                        <div class="financeiro-servico-item">
                            <strong>Corte</strong>
                            <span>24 realizações</span>
                            <div class="financeiro-servico-barra"><i style="width:82%"></i></div>
                        </div>
                        <div class="financeiro-servico-item">
                            <strong>Barba</strong>
                            <span>18 realizações</span>
                            <div class="financeiro-servico-barra"><i style="width:61%"></i></div>
                        </div>
                    `;
                }

                const indicadores =
                    gradeAnalitica.querySelector(
                        "#fin-indicadores"
                    );

                if (indicadores && !indicadores.children.length) {
                    indicadores.innerHTML = `
                        <div class="financeiro-servico-item">
                            <strong>Melhor dia</strong>
                            <span>Sábado</span>
                        </div>
                        <div class="financeiro-servico-item">
                            <strong>Receita no melhor dia</strong>
                            <span>R$ 1.240,00</span>
                        </div>
                        <div class="financeiro-servico-item">
                            <strong>Taxa de cancelamento</strong>
                            <span>6,4%</span>
                        </div>
                    `;
                }

                const bloqueio =
                    document.createElement(
                        "div"
                    );

                bloqueio.className =
                    "financeiro-bloqueio-avancado";

                const emTeste =
                    estado.teste?.ativo === true ||
                    estado.teste?.em_teste === true ||
                    estado.em_teste === true;

                bloqueio.innerHTML = `
                    <div class="financeiro-bloqueio-card">
                        <span class="financeiro-bloqueio-icone">✦</span>
                        <span class="financeiro-bloqueio-etiqueta">
                            ${emTeste ? "TESTE GRÁTIS — 7 DIAS" : "RECURSO DO PLANO"}
                        </span>
                        <h3>Análises financeiras avançadas</h3>
                        <p>
                            ${emTeste
                                ? "O teste grátis de 7 dias permite acessar o Financeiro Básico. Consultas por período e profissional, gráficos, rankings e indicadores avançados ficam disponíveis após a assinatura de um plano compatível."
                                : "Seu plano atual inclui o Financeiro Básico. Faça upgrade para acessar consultas por período e profissional, gráficos, rankings e indicadores avançados."}
                        </p>
                        <button
                            type="button"
                            class="botao-primario"
                            data-financeiro-ver-planos
                        >
                            Ver planos
                        </button>
                    </div>
                `;

                gradeAnalitica.appendChild(
                    bloqueio
                );

                bloqueio
                    .querySelector(
                        "[data-financeiro-ver-planos]"
                    )
                    ?.addEventListener(
                        "click",
                        function () {
                            window
                                .permissoesSaaS
                                ?.abrirPlanos?.();
                        }
                    );
            }

            /* CSS local do bloqueio para não exigir alteração
             * em outro arquivo neste passo. */
            if (!document.querySelector("#financeiro-bloqueio-estilos")) {
                const style = document.createElement("style");
                style.id = "financeiro-bloqueio-estilos";
                style.textContent = `
                    .financeiro-trial-bloqueado .financeiro-consulta,
                    .financeiro-trial-bloqueado .financeiro-grade-analitica {
                        position: relative;
                    }

                    .financeiro-conteudo-borrado {
                        filter: blur(5px);
                        opacity: .48;
                        user-select: none;
                        pointer-events: none;
                    }

                    .financeiro-trial-bloqueado .financeiro-grade-analitica {
                        min-height: 520px;
                    }

                    .financeiro-bloqueio-avancado {
                        position: absolute;
                        inset: 0;
                        z-index: 30;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 32px;
                        filter: none !important;
                        pointer-events: auto;
                    }

                    .financeiro-bloqueio-card {
                        width: min(520px, calc(100% - 28px));
                        padding: 30px;
                        border: 1px solid rgba(255,255,255,.12);
                        border-radius: 20px;
                        background: rgba(18,19,22,.96);
                        box-shadow: 0 22px 70px rgba(0,0,0,.42);
                        text-align: center;
                        backdrop-filter: blur(16px);
                        -webkit-backdrop-filter: blur(16px);
                    }

                    .financeiro-bloqueio-icone {
                        display: grid;
                        place-items: center;
                        width: 42px;
                        height: 42px;
                        margin: 0 auto 14px;
                        border-radius: 13px;
                        background: rgba(239,35,48,.13);
                        color: #ef2330;
                        font-size: 20px;
                    }

                    .financeiro-bloqueio-etiqueta {
                        display: block;
                        margin-bottom: 9px;
                        color: #ef2330;
                        font-size: 11px;
                        font-weight: 800;
                        letter-spacing: .12em;
                    }

                    .financeiro-bloqueio-card h3 {
                        margin: 0 0 10px;
                        color: #f7f7f8;
                        font-size: 24px;
                        line-height: 1.15;
                    }

                    .financeiro-bloqueio-card p {
                        max-width: 440px;
                        margin: 0 auto 20px;
                        color: #aeb1b8;
                        font-size: 14px;
                        line-height: 1.6;
                    }

                    .financeiro-bloqueio-card .botao-primario {
                        min-width: 150px;
                    }

                    @media (max-width: 700px) {
                        .financeiro-bloqueio-avancado { padding: 18px; }
                        .financeiro-bloqueio-card { padding: 24px 18px; }
                        .financeiro-bloqueio-card h3 { font-size: 20px; }
                    }
                `;
                document.head.appendChild(style);
            }

        } catch (erro) {

            console.error(
                "Erro ao aplicar permissões financeiras:",
                erro
            );
        }
    }


    /*
     * =====================================================
     * CARREGAMENTO
     * =====================================================
     *
     * Aqui está a proteção mais importante.
     *
     * Antes:
     * todo mundo carregava 24 meses de histórico
     * e depois o JS tentava esconder a interface.
     *
     * Agora:
     * Trial/Essencial nem executam a consulta
     * de histórico deste módulo.
     */


    async function carregarFinanceiro() {
        try {
            const estado = await obterPermissoesFinanceiro();

            if (estado?.acesso_bloqueado) {
                aplicarPermissoesFinanceiro(estado);
                return;
            }

            const avancado = financeiroAvancadoPermitido(estado);
            const profissionais = await buscarProfissionais();
            const periodoMes = obterPeriodoMesAtual();

            periodoMovimentacoesAtual = periodoMes;
            profissionalMovimentacoesAtual = null;
            paginaMovimentacoes = 1;

            const resumoMes = await buscarResumoFinanceiroRpc(periodoMes);

            preencherResumo({
                faturamentoRealizado: resumoMes.faturamento,
                faturamentoPrevisto: resumoMes.aReceber,
                atendimentosConcluidos: resumoMes.concluidos,
                ticketMedio: resumoMes.ticket
            });

            garantirEstruturaDashboard();

            if (!avancado) {
                window.__financeiroFiltroAtual = null;
                window.__financeiroAnaliseAtual = null;

                definirTexto("#fin-kpi-faturamento", formatarDinheiro(resumoMes.faturamento));
                definirTexto("#fin-kpi-ticket", formatarDinheiro(resumoMes.ticket));
                definirTexto("#fin-kpi-atendimentos", String(resumoMes.concluidos));
                definirTexto("#fin-kpi-receber", formatarDinheiro(resumoMes.aReceber));
                definirTexto("#fin-kpi-faturamento-delta", "Mês atual");
                definirTexto("#fin-kpi-ticket-delta", "Mês atual");
                definirTexto("#fin-kpi-atendimentos-delta", "Mês atual");

                aplicarPermissoesFinanceiro(estado);
                await carregarComandasFinanceiro("pendente", 1);
                return;
            }

            const analise = await construirAnaliseFinanceiraAtual();

            renderizarDashboardAnalitico(analise);
            configurarConsultaFinanceira(null, null, profissionais);
            aplicarPermissoesFinanceiro(estado);
            await carregarComandasFinanceiro("pendente", 1);

            window.__financeiroAnaliseAtual = analise;

            if (window.__financeiroFiltroAtual) {
                const aplicar = document.querySelector("#fin-aplicar-filtro");
                if (aplicar) aplicar.click();
            }

        } catch (erro) {
            console.error("Erro ao carregar Financeiro:", erro);
        }
    }


    /*
     * Redesenha os gráficos somente
     * quando existe análise avançada
     * carregada.
     */

    window.addEventListener(
        "resize",
        function () {

            const analise =
                window
                    .__financeiroAnaliseAtual;

            if (!analise) {
                return;
            }

            renderizarGraficoMeses(
                analise.meses
            );

            renderizarGraficoDias(
                analise.dias
            );
        }
    );


    document.addEventListener(
        "tema:alterado",
        function () {

            const analise =
                window
                    .__financeiroAnaliseAtual;

            if (!analise) {
                return;
            }

            renderizarGraficoMeses(
                analise.meses
            );

            renderizarGraficoDias(
                analise.dias
            );
        }
    );


    /*
     * Quando o usuário abre
     * a página Financeiro.
     */

    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "financeiro"
            ) {
                return;
            }

            await carregarFinanceiro();
        }
    );


    /*
     * Quando o contexto da
     * barbearia é carregado/trocado.
     */

    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-financeiro"
                );

            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarFinanceiro();
            }
        }
    );


    /*
     * Atualiza o Financeiro
     * quando profissionais mudarem.
     */

    document.addEventListener(
        "admin:profissionais-atualizados",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-financeiro"
                );

            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarFinanceiro();
            }
        }
    );


    /*
     * Se as permissões forem atualizadas
     * depois de uma assinatura/upgrade,
     * recarregamos o Financeiro caso
     * ele esteja aberto.
     */

    window.addEventListener(
        "permissoes:atualizadas",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-financeiro"
                );

            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                /*
                 * Evita recarregar enquanto
                 * o próprio carregarFinanceiro()
                 * estiver buscando permissões.
                 */
                if (
                    window
                        .__financeiroCarregandoPermissoes
                ) {
                    return;
                }
            }
        }
    );


    window.adminFinanceiro = {
        carregar:
            carregarFinanceiro
    };

    // Utilitários de data compartilhados pelos módulos adicionais
    // (metas, comissões e fechamento de comissões).
    // Mesma composição do Financeiro, com os produtos das comandas concluídas.
    async function listarPeriodo(loja, periodo, profissional=null) {
        const linhas=[], vistos=new Set();
        let total;
        do {
            if (!loja || loja!==obterBarbeariaId()) throw Error('Empresa alterada');
            const {data,error}=await supabaseV2.rpc('listar_movimentacoes_financeiras',{
                p_barbearia_id:loja,p_inicio:periodo.inicio,p_fim:periodo.fim,
                p_profissional_id:profissional,p_limite:100,p_offset:linhas.length
            });
            if(error) throw error;
            const quantidade=Number(data?.[0]?.total_registros || 0);
            total ??= quantidade;
            if(loja!==obterBarbeariaId() || !Number.isSafeInteger(total) || total!==quantidade ||
                (!data?.length && total) || linhas.length+(data?.length||0)>total)
                throw Error('Movimentações alteradas. Atualize a página.');
            for(const item of data||[]){
                if(!item.id || vistos.has(item.id) || (profissional && item.profissional_id!==profissional))
                    throw Error('Confira o período e o profissional.');
                vistos.add(item.id);
                linhas.push(item);
            }
        } while(linhas.length<total);
        return linhas;
    }

    window.financeiroDatasSaaS = {
        listarPeriodo, periodoDatasParaIso, buscarResumoFinanceiroRpc,
        obterTimezoneFinanceiro,
        dataHojeBarbearia,
        primeiroDiaMesBarbearia,
        limitesMesBarbearia
    };


})();


/* =========================================================
   METAS DE FATURAMENTO — PROFESSIONAL / BARBEARIA PRO
   ========================================================= */
(function () {
"use strict";

const ID = "metas-faturamento-saas";
let ocupado = false;

const pagina = () => document.querySelector("#pagina-financeiro");
const barbeariaId = () => window.contextoSaaS?.obterBarbeariaId?.() || null;
const normalizar = v => String(v || "").trim().toLowerCase().replace(/\s+/g, "_");
const moeda = v => Number(v || 0).toLocaleString("pt-BR", { style:"currency", currency:"BRL" });

function temAcesso(){
    const e=window.permissoesSaaS?.obterEstado?.();
    return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.metas===true;
}

async function confirmarAcesso() {
    if (temAcesso()) return true;

    try {
        await window.permissoesSaaS?.carregar?.(true);
    } catch (erro) {
        console.error("Erro ao atualizar permissões das metas:", erro);
    }

    return temAcesso();
}

function referenciaMes() {
    return window.financeiroDatasSaaS.primeiroDiaMesBarbearia(0);
}

function periodoMes() {
    const hoje = window.financeiroDatasSaaS.dataHojeBarbearia();
    const [ano, mes, diaAtual] = hoje.split("-").map(Number);
    const inicioFim = window.financeiroDatasSaaS.limitesMesBarbearia(0);
    const diasMes = new Date(
        Date.UTC(ano, mes, 0)
    ).getUTCDate();

    return {
        inicio: inicioFim.inicio,
        fim: inicioFim.fim,
        diasMes,
        diaAtual
    };
}

function garantirEstilos() {
    if (document.querySelector("#css-metas-faturamento")) return;

    const style = document.createElement("style");
    style.id = "css-metas-faturamento";
    style.textContent = `
        .metas-saas{margin:0 0 24px;border:1px solid rgba(239,68,68,.18);border-radius:18px;background:rgba(17,24,39,.55);overflow:hidden}
        .metas-top{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;flex-wrap:wrap;padding:22px 24px;border-bottom:1px solid rgba(148,163,184,.13)}
        .metas-kicker{color:#ef4444;font-size:11px;font-weight:900;letter-spacing:.13em;text-transform:uppercase}
        .metas-top h2{margin:6px 0 5px;font-size:21px}
        .metas-top p{margin:0;opacity:.65;font-size:13px}
        .metas-editar{border:1px solid rgba(239,68,68,.45);border-radius:9px;background:rgba(239,68,68,.1);color:#f87171;padding:10px 13px;font-weight:900;cursor:pointer}
        .metas-corpo{padding:20px 24px 24px}
        .metas-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:18px}
        .metas-card{padding:14px;border:1px solid rgba(148,163,184,.12);border-radius:12px;background:rgba(2,6,23,.22)}
        .metas-card span{display:block;font-size:10px;font-weight:800;opacity:.55;text-transform:uppercase}
        .metas-card strong{display:block;margin-top:5px;font-size:19px}
        .metas-barra{height:14px;border-radius:999px;background:rgba(148,163,184,.14);overflow:hidden}
        .metas-progresso{height:100%;border-radius:inherit;background:linear-gradient(90deg,#dc2626,#ef4444);transition:width .35s ease}
        .metas-legenda{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-size:12px;opacity:.68}
        .metas-mensagem{margin:16px 0 0;padding:13px 14px;border-radius:11px;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.13);font-weight:700}
        .metas-form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
        .metas-form input{width:190px;border:1px solid rgba(148,163,184,.2);border-radius:9px;background:rgba(2,6,23,.3);color:inherit;padding:10px 12px}
        .metas-salvar,.metas-planos{border:0;border-radius:9px;background:#ef4444;color:white;padding:10px 14px;font-weight:900;cursor:pointer}
        .metas-vazio,.metas-lock{padding:30px 24px;text-align:center}
        .metas-vazio p,.metas-lock p{opacity:.65}
        @media(max-width:850px){.metas-grid{grid-template-columns:1fr 1fr}}
        @media(max-width:520px){.metas-grid{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
}

function garantirPainel() {
    garantirEstilos();

    let painel = document.querySelector("#" + ID);
    if (painel) return painel;

    const pg = pagina();
    if (!pg) return null;

    painel = document.createElement("section");
    painel.id = ID;
    painel.className = "metas-saas";

    const alvo = pg.querySelector(
        ".financeiro-resumo, .financeiro-cards, .dashboard-financeiro, .fin-dashboard, .card-admin"
    );

    if (alvo) {
        alvo.insertAdjacentElement("beforebegin", painel);
    } else {
        pg.appendChild(painel);
    }

    return painel;
}

async function buscarMeta() {
    const { data, error } = await supabaseV2
        .from("metas_faturamento")
        .select("id,valor_meta,mes_referencia")
        .eq("barbearia_id", barbeariaId())
        .eq("mes_referencia", referenciaMes())
        .maybeSingle();

    if (error) throw error;
    return data || null;
}

async function buscarRealizado() {
    const resumo = await window.financeiroDatasSaaS.buscarResumoFinanceiroRpc(periodoMes());
    return resumo.faturamento;
}

async function salvarMeta(valor) {
    const numero = eg102ValorEmReais(valor);

    if (!Number.isFinite(numero) || numero <= 0) {
        alert("Digite uma meta positiva, como 1500,50, sem separador de milhar.");
        return;
    }

    const { error } = await supabaseV2
        .from("metas_faturamento")
        .upsert(
            {
                barbearia_id: barbeariaId(),
                mes_referencia: referenciaMes(),
                valor_meta: numero,
                atualizado_em: new Date().toISOString()
            },
            { onConflict: "barbearia_id,mes_referencia" }
        );

    if (error) throw error;

    ocupado = false;
    await renderizar();
}

function mostrarFormulario(painel, valor = "") {
    painel.innerHTML = `
        <div class="metas-top">
            <div>
                <div class="metas-kicker">META MENSAL</div>
                <h2>Meta de faturamento</h2>
                <p>Defina quanto a barbearia pretende faturar neste mês.</p>
            </div>
        </div>
        <div class="metas-corpo">
            <div class="metas-form">
                <input id="meta-valor-saas" type="text" inputmode="decimal" autocomplete="off"
                    placeholder="Ex.: 30000" value="${valor}">
                <button class="metas-salvar" type="button">Salvar meta</button>
            </div>
        </div>
    `;

    painel.querySelector(".metas-salvar")?.addEventListener("click", async () => {
        try {
            await salvarMeta(
                painel.querySelector("#meta-valor-saas").value
            );
        } catch (erro) {
            console.error("Erro ao salvar meta:", erro);
            alert("Não foi possível salvar a meta.");
        }
    });
}

async function renderizar() {
    const painel = garantirPainel();

    if (!painel || ocupado) return;
    ocupado = true;

    try {
        if (!(await confirmarAcesso())) {
            painel.innerHTML = `
                <div class="metas-lock">
                    <div class="metas-kicker">PROFESSIONAL E BARBEARIA PRO</div>
                    <h2>Metas de faturamento</h2>
                    <p>Defina metas mensais e acompanhe o progresso e a projeção do mês.</p>
                    <button class="metas-planos" type="button">Ver planos</button>
                </div>
            `;

            painel.querySelector(".metas-planos")?.addEventListener(
                "click",
                () => window.permissoesSaaS?.abrirPlanos?.()
            );
            return;
        }

        const [meta, realizado] = await Promise.all([
            buscarMeta(),
            buscarRealizado()
        ]);

        if (!meta) {
            mostrarFormulario(painel);
            return;
        }

        const alvo = Number(meta.valor_meta || 0);
        const falta = Math.max(0, alvo - realizado);
        const percentual = alvo ? (realizado / alvo) * 100 : 0;
        const periodo = periodoMes();
        const projecao = periodo.diaAtual
            ? (realizado / periodo.diaAtual) * periodo.diasMes
            : 0;

        let mensagem;

        if (realizado === alvo) {
            mensagem = "Meta atingida!";
        } else if (realizado > alvo) {
            mensagem = `🎯 Meta atingida! Você ultrapassou a meta em ${moeda(realizado - alvo)}.`;
        } else if (projecao >= alvo) {
            mensagem = `No ritmo atual, a projeção é ${moeda(projecao)}. A meta está no caminho certo.`;
        } else {
            mensagem = `Faltam ${moeda(falta)} para bater a meta. No ritmo atual, a projeção é ${moeda(projecao)}.`;
        }

        painel.innerHTML = `
            <div class="metas-top">
                <div>
                    <div class="metas-kicker">META MENSAL</div>
                    <h2>Meta de faturamento</h2>
                    <p>Serviços e produtos dos atendimentos concluídos neste mês, inclusive comandas em aberto.</p>
                </div>
                <button class="metas-editar" type="button">Editar meta</button>
            </div>

            <div class="metas-corpo">
                <div class="metas-grid">
                    <div class="metas-card"><span>Meta</span><strong>${moeda(alvo)}</strong></div>
                    <div class="metas-card"><span>Realizado</span><strong>${moeda(realizado)}</strong></div>
                    <div class="metas-card"><span>Falta</span><strong>${moeda(falta)}</strong></div>
                    <div class="metas-card"><span>Projeção</span><strong>${moeda(projecao)}</strong></div>
                </div>

                <div class="metas-barra">
                    <div class="metas-progresso"
                        style="width:${Math.min(100, Math.max(0, percentual))}%"></div>
                </div>

                <div class="metas-legenda">
                    <span>${percentual.toFixed(1).replace(".", ",")}% atingido</span>
                    <span>${moeda(realizado)} de ${moeda(alvo)}</span>
                </div>

                <div class="metas-mensagem">${mensagem}</div>
            </div>
        `;

        painel.querySelector(".metas-editar")?.addEventListener(
            "click",
            () => mostrarFormulario(painel, alvo)
        );

    } catch (erro) {
        console.error("Erro em Metas de Faturamento:", erro);
        painel.innerHTML = `
            <div class="metas-vazio">
                <strong>Não foi possível carregar as metas.</strong>
                <p>Confira se a tabela de metas foi criada no Supabase.</p>
            </div>
        `;
    } finally {
        ocupado = false;
    }
}

function atualizar() {
    ocupado = false;
    return renderizar();
}

document.addEventListener("admin:pagina-aberta", event => {
    if (event.detail?.pagina === "financeiro") {
        setTimeout(atualizar, 0);
    }
});

document.addEventListener("admin:agendamentos-atualizados", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("permissoes:atualizadas", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("contexto:alterado", () => {
    if (pagina()?.classList.contains("ativa")) setTimeout(atualizar, 0);
});

window.adminMetasFaturamento = { carregar: atualizar };

})();


/* =========================================================
   COMISSÕES AUTOMÁTICAS — PROFESSIONAL / BARBEARIA PRO
   ========================================================= */
(function () {
"use strict";

const ID = "comissoes-automaticas-saas";
let carregando = false;

const pagina = () => document.querySelector("#pagina-financeiro");
const barbeariaId = () => window.contextoSaaS?.obterBarbeariaId?.() || null;
const moeda = valor => Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
});
const normalizar = valor => String(valor || "").trim().toLowerCase().replace(/\s+/g, "_");

function temAcesso(){
    const e=window.permissoesSaaS?.obterEstado?.();
    return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.comissoes===true;
}

async function confirmarAcesso() {
    if (temAcesso()) return true;

    try {
        await window.permissoesSaaS?.carregar?.(true);
    } catch (erro) {
        console.error("Erro ao atualizar permissões de comissões:", erro);
    }

    return temAcesso();
}

function periodoMesAtual() {
    return window.financeiroDatasSaaS.limitesMesBarbearia(0);
}

function garantirEstilos() {
    if (document.querySelector("#css-comissoes-automaticas")) return;

    const style = document.createElement("style");
    style.id = "css-comissoes-automaticas";
    style.textContent = `
        .comissoes-saas{
            margin:0 0 24px;
            border:1px solid rgba(239,68,68,.18);
            border-radius:18px;
            background:rgba(17,24,39,.55);
            overflow:hidden
        }
        .comissoes-top{
            display:flex;
            justify-content:space-between;
            align-items:flex-start;
            gap:18px;
            flex-wrap:wrap;
            padding:22px 24px;
            border-bottom:1px solid rgba(148,163,184,.13)
        }
        .comissoes-kicker{
            color:#ef4444;
            font-size:11px;
            font-weight:900;
            letter-spacing:.13em;
            text-transform:uppercase
        }
        .comissoes-top h2{margin:6px 0 5px;font-size:21px}
        .comissoes-top p{margin:0;opacity:.65;font-size:13px}
        .comissoes-resumo{
            display:grid;
            grid-template-columns:repeat(3,minmax(0,1fr));
            gap:10px;
            padding:20px 24px 0
        }
        .comissoes-card{
            padding:14px;
            border:1px solid rgba(148,163,184,.12);
            border-radius:12px;
            background:rgba(2,6,23,.22)
        }
        .comissoes-card span{
            display:block;
            font-size:10px;
            font-weight:800;
            opacity:.55;
            text-transform:uppercase
        }
        .comissoes-card strong{
            display:block;
            margin-top:5px;
            font-size:19px
        }
        .comissoes-tabela-wrap{
            overflow-x:auto;
            padding:18px 24px 24px
        }
        .comissoes-tabela{
            width:100%;
            border-collapse:collapse;
            min-width:720px
        }
        .comissoes-tabela th{
            text-align:left;
            padding:11px 10px;
            font-size:10px;
            text-transform:uppercase;
            letter-spacing:.06em;
            opacity:.5;
            border-bottom:1px solid rgba(148,163,184,.14)
        }
        .comissoes-tabela td{
            padding:14px 10px;
            border-bottom:1px solid rgba(148,163,184,.09);
            font-size:13px
        }
        .comissoes-tabela tbody tr:last-child td{border-bottom:0}
        .comissoes-profissional strong{display:block}
        .comissoes-profissional small{display:block;margin-top:3px;opacity:.55}
        .comissoes-percentual{
            display:inline-flex;
            padding:5px 8px;
            border-radius:999px;
            background:rgba(239,68,68,.1);
            border:1px solid rgba(239,68,68,.18);
            color:#f87171;
            font-weight:900
        }
        .comissoes-vazio,.comissoes-lock{
            padding:30px 24px;
            text-align:center
        }
        .comissoes-vazio p,.comissoes-lock p{opacity:.65}
        .comissoes-planos{
            border:0;
            border-radius:9px;
            background:#ef4444;
            color:white;
            padding:10px 14px;
            font-weight:900;
            cursor:pointer
        }
        @media(max-width:700px){
            .comissoes-resumo{grid-template-columns:1fr}
        }
    `;
    document.head.appendChild(style);
}

function garantirPainel() {
    garantirEstilos();

    let painel = document.querySelector("#" + ID);
    if (painel) return painel;

    const pg = pagina();
    if (!pg) return null;

    painel = document.createElement("section");
    painel.id = ID;
    painel.className = "comissoes-saas";

    const metas = document.querySelector("#metas-faturamento-saas");

    if (metas) {
        metas.insertAdjacentElement("afterend", painel);
    } else {
        const primeiro = pg.firstElementChild;
        if (primeiro) {
            primeiro.insertAdjacentElement("beforebegin", painel);
        } else {
            pg.appendChild(painel);
        }
    }

    return painel;
}

function decimalParaCentavos(valor) {
    const texto = String(valor ?? "0").trim().replace(",", ".");
    const match = texto.match(/^(-?)(\d+)(?:\.(\d+))?$/);

    if (!match) return 0n;

    const sinal = match[1] === "-" ? -1n : 1n;
    const inteiros = BigInt(match[2] || "0");
    const decimais = String(match[3] || "").padEnd(2, "0").slice(0, 2);
    const centavos = inteiros * 100n + BigInt(decimais || "0");

    return sinal * centavos;
}

function centavosParaDecimal(centavos) {
    const negativo = centavos < 0n;
    const absoluto = negativo ? -centavos : centavos;
    const inteiros = absoluto / 100n;
    const decimais = String(absoluto % 100n).padStart(2, "0");

    return `${negativo ? "-" : ""}${inteiros}.${decimais}`;
}

function somarMonetarios(valores) {
    return centavosParaDecimal(
        valores.reduce(
            (total, valor) => total + decimalParaCentavos(valor),
            0n
        )
    );
}

async function buscarDados() {
    const id = barbeariaId();
    if (!id) throw new Error("Barbearia não identificada.");

    const periodo = periodoMesAtual();

    const { data, error } = await supabaseV2.rpc(
        "listar_comissoes_calculadas",
        {
            p_barbearia_id: id,
            p_inicio: periodo.inicio,
            p_fim: periodo.fim
        }
    );

    if (error) throw error;

    return data || [];
}

function calcular(dados) {
    const linhas = (dados || []).map(item => ({
        id: item.profissional_id,
        nome: item.profissional_nome || "Profissional",
        ativo: item.ativo === true,
        percentual: Number(item.percentual_comissao || 0),
        atendimentos: Number(item.atendimentos || 0),
        faturamento: String(item.faturamento ?? "0.00"),
        comissao: String(item.valor_comissao ?? "0.00"),
        liquido: String(item.valor_liquido ?? "0.00")
    }));

    return {
        linhas,
        faturamento: somarMonetarios(
            linhas.map(item => item.faturamento)
        ),
        comissao: somarMonetarios(
            linhas.map(item => item.comissao)
        ),
        liquido: somarMonetarios(
            linhas.map(item => item.liquido)
        )
    };
}

function renderizarTabela(painel, analise) {
    const linhas = analise.linhas.map(item => `
        <tr>
            <td class="comissoes-profissional">
                <strong>${escaparHtml(item.nome)}</strong>
                <small>${item.atendimentos} atendimento${item.atendimentos === 1 ? "" : "s"} concluído${item.atendimentos === 1 ? "" : "s"}</small>
            </td>
            <td>
                <span class="comissoes-percentual">
                    ${item.percentual.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
                </span>
            </td>
            <td>${moeda(item.faturamento)}</td>
            <td><strong>${moeda(item.comissao)}</strong></td>
            <td>${moeda(item.liquido)}</td>
        </tr>
    `).join("");

    painel.innerHTML = `
        <div class="comissoes-top">
            <div>
                <div class="comissoes-kicker">COMISSÕES AUTOMÁTICAS</div>
                <h2>Comissões dos profissionais</h2>
                <p>Mês atual · serviços concluídos. Inclui comissões já pagas. A taxa atual se aplica aos atendimentos sem fechamento.</p>
            </div>
        </div>

        <div class="comissoes-resumo">
            <div class="comissoes-card">
                <span>Serviços da equipe</span>
                <strong>${moeda(analise.faturamento)}</strong>
            </div>

            <div class="comissoes-card">
                <span>Comissões calculadas</span>
                <strong>${moeda(analise.comissao)}</strong>
            </div>

            <div class="comissoes-card">
                <span>Serviços menos comissões</span>
                <strong>${moeda(analise.liquido)}</strong>
            </div>
        </div>

        <div class="comissoes-tabela-wrap">
            ${
                linhas
                    ? `
                        <table class="comissoes-tabela">
                            <thead>
                                <tr>
                                    <th>Profissional</th>
                                    <th>Taxa atual</th>
                                    <th>Serviços</th>
                                    <th>Comissão calculada</th>
                                    <th>Líquido</th>
                                </tr>
                            </thead>
                            <tbody>${linhas}</tbody>
                        </table>
                    `
                    : `
                        <div class="comissoes-vazio">
                            <strong>Nenhum profissional para calcular.</strong>
                            <p>Cadastre um profissional e defina a comissão no perfil dele.</p>
                        </div>
                    `
            }
        </div>
    `;
}

function escaparHtml(valor) {
    return String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

async function renderizar() {
    const painel = garantirPainel();
    if (!painel || carregando) return;

    carregando = true;

    try {
        if (!(await confirmarAcesso())) {
            painel.innerHTML = `
                <div class="comissoes-lock">
                    <div class="comissoes-kicker">PROFESSIONAL E BARBEARIA PRO</div>
                    <h2>Comissões automáticas</h2>
                    <p>Calcule automaticamente quanto cada profissional deve receber.</p>
                    <button class="comissoes-planos" type="button">Ver planos</button>
                </div>
            `;

            painel.querySelector(".comissoes-planos")?.addEventListener(
                "click",
                () => window.permissoesSaaS?.abrirPlanos?.()
            );

            return;
        }

        const dados = await buscarDados();
        renderizarTabela(painel, calcular(dados));

    } catch (erro) {
        console.error("Erro ao carregar comissões automáticas:", erro);

        painel.innerHTML = `
            <div class="comissoes-vazio">
                <strong>Não foi possível carregar as comissões.</strong>
                <p>Confira o cadastro dos profissionais e tente novamente.</p>
            </div>
        `;
    } finally {
        carregando = false;
    }
}

function atualizar() {
    carregando = false;
    return renderizar();
}

document.addEventListener("admin:pagina-aberta", event => {
    if (event.detail?.pagina === "financeiro") {
        setTimeout(atualizar, 0);
    }
});

document.addEventListener("admin:agendamentos-atualizados", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

document.addEventListener("admin:profissionais-atualizados", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("permissoes:atualizadas", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("contexto:alterado", () => {
    if (pagina()?.classList.contains("ativa")) setTimeout(atualizar, 0);
});

window.adminComissoes = {
    carregar: atualizar
};

})();


/* =========================================================
   FECHAMENTO DE COMISSÕES — PROFESSIONAL / BARBEARIA PRO
   ========================================================= */
(function () {
"use strict";

const ID = "fechamento-comissoes-saas";
let ocupado = false;

const pagina = () => document.querySelector("#pagina-financeiro");
const barbeariaId = () => window.contextoSaaS?.obterBarbeariaId?.() || null;
const normalizar = valor => String(valor || "").trim().toLowerCase().replace(/\s+/g, "_");
const moeda = valor => Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
});

function escaparHtml(valor) {
    return String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function temAcesso(){
    const e=window.permissoesSaaS?.obterEstado?.();
    return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.comissoes===true;
}

async function confirmarAcesso() {
    if (temAcesso()) return true;

    try {
        await window.permissoesSaaS?.carregar?.(true);
    } catch (erro) {
        console.error("Erro ao atualizar permissões do fechamento de comissões:", erro);
    }

    return temAcesso();
}

function hojeInput() {
    return window.financeiroDatasSaaS.dataHojeBarbearia();
}

function primeiroDiaMesInput() {
    return window.financeiroDatasSaaS.primeiroDiaMesBarbearia(0);
}

function fimExclusivoIso(dataFim) {
    return window.fusoHorarioSaaS
        .limitesDoDiaEmUtc(
            dataFim,
            window.financeiroDatasSaaS.obterTimezoneFinanceiro()
        )
        .fimExclusivo
        .toISOString();
}

function inicioIso(dataInicio) {
    return window.fusoHorarioSaaS
        .limitesDoDiaEmUtc(
            dataInicio,
            window.financeiroDatasSaaS.obterTimezoneFinanceiro()
        )
        .inicio
        .toISOString();
}

function dataBr(data) {
    if (!data) return "—";
    const partes = String(data).slice(0, 10).split("-");
    if (partes.length !== 3) return data;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function dataHoraBr(valor) {
    if (!valor) return "—";

    return window.fusoHorarioSaaS
        .formatarDataHoraFuso(
            valor,
            window.financeiroDatasSaaS.obterTimezoneFinanceiro()
        ) || "—";
}

function garantirEstilos() {
    if (document.querySelector("#css-fechamento-comissoes")) return;

    const style = document.createElement("style");
    style.id = "css-fechamento-comissoes";
    style.textContent = `
        .fechamento-comissoes-saas{
            margin:0 0 24px;
            border:1px solid rgba(239,68,68,.18);
            border-radius:18px;
            background:rgba(17,24,39,.55);
            overflow:hidden
        }
        .fechamento-comissoes-top{
            display:flex;
            align-items:flex-start;
            justify-content:space-between;
            gap:18px;
            flex-wrap:wrap;
            padding:22px 24px;
            border-bottom:1px solid rgba(148,163,184,.13)
        }
        .fechamento-comissoes-kicker{
            color:#ef4444;
            font-size:11px;
            font-weight:900;
            letter-spacing:.13em;
            text-transform:uppercase
        }
        .fechamento-comissoes-top h2{
            margin:6px 0 5px;
            font-size:21px
        }
        .fechamento-comissoes-top p{
            margin:0;
            opacity:.65;
            font-size:13px
        }
        .fechamento-comissoes-filtros{
            display:flex;
            gap:8px;
            align-items:end;
            flex-wrap:wrap;
            padding:18px 24px 0
        }
        .fechamento-comissoes-campo{
            display:flex;
            flex-direction:column;
            gap:5px
        }
        .fechamento-comissoes-campo label{
            font-size:10px;
            font-weight:800;
            opacity:.55;
            text-transform:uppercase
        }
        .fechamento-comissoes-campo input,
        .fechamento-comissoes-campo select{
            min-width:145px;
            border:1px solid rgba(148,163,184,.2);
            border-radius:9px;
            background:rgba(2,6,23,.3);
            color:inherit;
            padding:10px 11px
        }
        .fechamento-comissoes-analisar,
        .fechamento-comissoes-planos,
        .fechamento-comissoes-fechar,
        .fechamento-comissoes-pagar{
            border:0;
            border-radius:9px;
            background:#ef4444;
            color:white;
            padding:10px 13px;
            font-weight:900;
            cursor:pointer
        }
        .fechamento-comissoes-fechar,
        .fechamento-comissoes-pagar{
            padding:8px 10px;
            font-size:12px
        }
        .fechamento-comissoes-fechar[disabled],
        .fechamento-comissoes-pagar[disabled]{
            opacity:.45;
            cursor:not-allowed
        }
        .fechamento-comissoes-resumo{
            display:grid;
            grid-template-columns:repeat(3,minmax(0,1fr));
            gap:10px;
            padding:18px 24px 0
        }
        .fechamento-comissoes-card{
            padding:14px;
            border:1px solid rgba(148,163,184,.12);
            border-radius:12px;
            background:rgba(2,6,23,.22)
        }
        .fechamento-comissoes-card span{
            display:block;
            font-size:10px;
            font-weight:800;
            opacity:.55;
            text-transform:uppercase
        }
        .fechamento-comissoes-card strong{
            display:block;
            margin-top:5px;
            font-size:19px
        }
        .fechamento-comissoes-subtitulo{
            margin:22px 24px 8px;
            font-size:14px;
            font-weight:900
        }
        .fechamento-comissoes-tabela-wrap{
            overflow-x:auto;
            padding:0 24px 22px
        }
        .fechamento-comissoes-tabela{
            width:100%;
            min-width:850px;
            border-collapse:collapse
        }
        .fechamento-comissoes-tabela th{
            text-align:left;
            padding:11px 10px;
            font-size:10px;
            text-transform:uppercase;
            letter-spacing:.06em;
            opacity:.5;
            border-bottom:1px solid rgba(148,163,184,.14)
        }
        .fechamento-comissoes-tabela td{
            padding:13px 10px;
            border-bottom:1px solid rgba(148,163,184,.09);
            font-size:13px;
            vertical-align:middle
        }
        .fechamento-comissoes-tabela tbody tr:last-child td{
            border-bottom:0
        }
        .fechamento-comissoes-prof strong{
            display:block
        }
        .fechamento-comissoes-prof small{
            display:block;
            margin-top:3px;
            opacity:.55
        }
        .fechamento-comissoes-status{
            display:inline-flex;
            align-items:center;
            padding:5px 8px;
            border-radius:999px;
            font-size:11px;
            font-weight:900
        }
        .fechamento-comissoes-status.pendente{
            background:rgba(245,158,11,.11);
            border:1px solid rgba(245,158,11,.2);
            color:#fbbf24
        }
        .fechamento-comissoes-status.pago{
            background:rgba(34,197,94,.11);
            border:1px solid rgba(34,197,94,.2);
            color:#4ade80
        }
        .fechamento-comissoes-status.aberto{
            background:rgba(148,163,184,.1);
            border:1px solid rgba(148,163,184,.17);
            color:inherit;
            opacity:.75
        }
        .fechamento-comissoes-vazio,
        .fechamento-comissoes-lock{
            padding:30px 24px;
            text-align:center
        }
        .fechamento-comissoes-vazio p,
        .fechamento-comissoes-lock p{
            opacity:.65
        }
        .fechamento-comissoes-historico{
            margin-top:4px;
            border-top:1px solid rgba(148,163,184,.1);
            padding-top:2px
        }
        @media(max-width:700px){
            .fechamento-comissoes-resumo{
                grid-template-columns:1fr
            }
            .fechamento-comissoes-campo{
                width:100%
            }
            .fechamento-comissoes-campo input,
            .fechamento-comissoes-campo select,
            .fechamento-comissoes-analisar{
                width:100%
            }
        }
    `;
    document.head.appendChild(style);
}

function garantirPainel() {
    garantirEstilos();

    let painel = document.querySelector("#" + ID);
    if (painel) return painel;

    const pg = pagina();
    if (!pg) return null;

    painel = document.createElement("section");
    painel.id = ID;
    painel.className = "fechamento-comissoes-saas";

    const painelComissoes = document.querySelector("#comissoes-automaticas-saas");

    if (painelComissoes) {
        painelComissoes.insertAdjacentElement("afterend", painel);
    } else {
        pg.appendChild(painel);
    }

    return painel;
}

async function buscarProfissionais() {
    const { data, error } = await supabaseV2
        .from("profissionais")
        .select("id,nome,ativo,comissao_percentual")
        .eq("barbearia_id", barbeariaId())
        .order("nome", { ascending:true });

    if (error) throw error;
    return data || [];
}

async function buscarComissoesCalculadas(inicio, fim) {
    const { data, error } = await supabaseV2.rpc(
        "listar_comissoes_calculadas",
        {
            p_barbearia_id: barbeariaId(),
            p_inicio: inicioIso(inicio),
            p_fim: fimExclusivoIso(fim)
        }
    );

    if (error) throw error;
    return data || [];
}

async function buscarComissoesPendentesCalculadas(inicio, fim) {
    const { data, error } = await supabaseV2.rpc(
        "listar_comissoes_pendentes_calculadas",
        {
            p_barbearia_id: barbeariaId(),
            p_inicio: inicioIso(inicio),
            p_fim: fimExclusivoIso(fim)
        }
    );

    if (error) throw error;
    return data || [];
}

async function buscarFechamentosPeriodo(inicio, fim) {
    const { data, error } = await supabaseV2
        .from("fechamentos_comissoes")
        .select("id,profissional_id,periodo_inicio,periodo_fim,percentual_comissao,faturamento_base,valor_comissao,status,pago_em,criado_em,agendamento_ids")
        .eq("barbearia_id", barbeariaId())
        .gte("periodo_inicio", inicio)
        .lte("periodo_fim", fim);

    if (error) throw error;
    return data || [];
}

function decimalParaCentavos(valor) {
    const texto = String(valor ?? "0").trim().replace(",", ".");
    const match = texto.match(/^(-?)(\d+)(?:\.(\d+))?$/);

    if (!match) return 0n;

    const sinal = match[1] === "-" ? -1n : 1n;
    const inteiros = BigInt(match[2] || "0");
    const decimais = String(match[3] || "").padEnd(2, "0").slice(0, 2);

    return sinal * (inteiros * 100n + BigInt(decimais || "0"));
}

function centavosParaDecimal(centavos) {
    const negativo = centavos < 0n;
    const absoluto = negativo ? -centavos : centavos;
    const inteiros = absoluto / 100n;
    const decimais = String(absoluto % 100n).padStart(2, "0");

    return `${negativo ? "-" : ""}${inteiros}.${decimais}`;
}

function somarMonetarios(valores) {
    return centavosParaDecimal(
        valores.reduce(
            (total, valor) => total + decimalParaCentavos(valor),
            0n
        )
    );
}

function calcular(profissionais, gerais, pendentes, fechamentos) {
    const geraisPorProfissional = new Map(
        (gerais || []).map(item => [item.profissional_id, item])
    );

    const pendentesPorProfissional = new Map(
        (pendentes || []).map(item => [item.profissional_id, item])
    );

    const linhas = (profissionais || [])
        .map(profissional => {
            const geral = geraisPorProfissional.get(profissional.id);
            const pendente = pendentesPorProfissional.get(profissional.id);
            const fechamentosRelacionados = (fechamentos || []).filter(
                item => item.profissional_id === profissional.id
            );

            const fechamentosPendentes = fechamentosRelacionados
                .filter(item => item.status !== "pago")
                .sort((a, b) =>
                    new Date(b.criado_em || 0) - new Date(a.criado_em || 0)
                );

            const fechamentosPagos = fechamentosRelacionados
                .filter(item => item.status === "pago")
                .sort((a, b) =>
                    new Date(b.pago_em || b.criado_em || 0) -
                    new Date(a.pago_em || a.criado_em || 0)
                );

            const idsFechados = fechamentosRelacionados.flatMap(f =>
                Array.isArray(f.agendamento_ids) ? f.agendamento_ids : []);
            const jaFechadosNoPeriodo = new Set(idsFechados).size;

            return {
                id: profissional.id,
                nome: profissional.nome || "Profissional",
                ativo: profissional.ativo === true,
                percentual: Number(
                    geral?.percentual_comissao ??
                    pendente?.percentual_comissao ??
                    profissional.comissao_percentual ??
                    0
                ),
                atendimentosPeriodo: Number(geral?.atendimentos || 0),
                faturamento: String(geral?.faturamento ?? "0.00"),
                comissao: String(geral?.valor_comissao ?? "0.00"),
                liquido: String(geral?.valor_liquido ?? "0.00"),
                atendimentosNovos: Number(
                    pendente?.atendimentos_pendentes || 0
                ),
                faturamentoNovo: String(
                    pendente?.faturamento_pendente ?? "0.00"
                ),
                comissaoNova: String(
                    pendente?.valor_comissao_pendente ?? "0.00"
                ),
                jaFechadosNoPeriodo,
                possuiRepeticao: idsFechados.length !== jaFechadosNoPeriodo,
                fechamentosRelacionados,
                fechamentosPendentes,
                fechamentosPagos
            };
        })
        .filter(item =>
            item.ativo ||
            item.atendimentosPeriodo > 0 ||
            item.atendimentosNovos > 0 ||
            item.fechamentosRelacionados.length > 0
        )
        .sort(
            (a, b) =>
                Number(b.faturamento || 0) -
                Number(a.faturamento || 0)
        );

    return {
        linhas,
        faturamento: somarMonetarios(
            linhas.map(item => item.faturamento)
        ),
        comissao: somarMonetarios(
            linhas.map(item => item.comissao)
        ),
        liquido: somarMonetarios(
            linhas.map(item => item.liquido)
        )
    };
}

async function registrarFechamento(item, inicio, fim) {
    if (!item || !item.id) return;

    if (item.atendimentosNovos <= 0) {
        alert("Não há novas comissões para fechar neste período.");
        return;
    }

    const confirmar = window.confirm(
        `Registrar fechamento de ${item.nome}?\n\n` +
        `Período: ${dataBr(inicio)} a ${dataBr(fim)}\n` +
        `Novos atendimentos: ${item.atendimentosNovos}\n` +
        `Faturamento a fechar: ${moeda(item.faturamentoNovo)}\n` +
        `Comissão: ${item.percentual.toLocaleString("pt-BR", { maximumFractionDigits:2 })}%\n` +
        `Valor a pagar: ${moeda(item.comissaoNova)}`
    );

    if (!confirmar) return;

    const periodoInicio = inicioIso(inicio);
    const periodoFim = fimExclusivoIso(fim);

    const [resResumo, resAgendamentos] = await Promise.all([
        supabaseV2.rpc(
            "listar_comissoes_pendentes_calculadas",
            {
                p_barbearia_id: barbeariaId(),
                p_inicio: periodoInicio,
                p_fim: periodoFim
            }
        ),
        supabaseV2.rpc(
            "listar_agendamentos_comissao_pendente",
            {
                p_barbearia_id: barbeariaId(),
                p_profissional_id: item.id,
                p_inicio: periodoInicio,
                p_fim: periodoFim
            }
        )
    ]);

    if (resResumo.error) throw resResumo.error;
    if (resAgendamentos.error) throw resAgendamentos.error;

    const resumoAtual = (resResumo.data || []).find(
        linha => linha.profissional_id === item.id
    );

    const agendamentoIds = (resAgendamentos.data || [])
        .map(agendamento => agendamento.id)
        .filter(Boolean);

    if (!resumoAtual || agendamentoIds.length === 0) {
        alert("Não há novas comissões para fechar neste período.");
        return;
    }

    if (agendamentoIds.length !== item.atendimentosNovos ||
        Number(resumoAtual.atendimentos_pendentes) !== item.atendimentosNovos ||
        decimalParaCentavos(resumoAtual.valor_comissao_pendente) !== decimalParaCentavos(item.comissaoNova) ||
        decimalParaCentavos(resumoAtual.faturamento_pendente) !== decimalParaCentavos(item.faturamentoNovo) ||
        Number(resumoAtual.percentual_comissao) !== item.percentual) {
        alert("Os dados mudaram. Confira os totais atualizados antes de fechar.");
        return;
    }

    const { error } = await supabaseV2
        .from("fechamentos_comissoes")
        .insert({
            barbearia_id: barbeariaId(),
            profissional_id: item.id,
            periodo_inicio: inicio,
            periodo_fim: fim,
            percentual_comissao: resumoAtual.percentual_comissao,
            faturamento_base: resumoAtual.faturamento_pendente,
            valor_comissao: resumoAtual.valor_comissao_pendente,
            status: "pendente",
            agendamento_ids: agendamentoIds,
            atualizado_em: new Date().toISOString()
        });

    if (error) {
        if (String(error.message).includes("EG96_")) {
            alert("Há atendimentos já fechados ou dados alterados. Atualize e confira o período antes de continuar.");
            return;
        }
        if (error.code==="23505" || String(error.message || "").toLowerCase().includes("duplicate")) {
            alert("Já existe um fechamento para essas datas. Para novas comissões, selecione outro intervalo que inclua os atendimentos pendentes.");
            return;
        }
        throw error;
    }
}

async function marcarPendenciasComoPagas(item) {
    const pendencias = item?.fechamentosPendentes || [];
    const ids = pendencias.map(fechamento => fechamento.id).filter(Boolean);
    const periodos = pendencias.map(f => dataBr(f.periodo_inicio)+" a "+dataBr(f.periodo_fim)+" • "+moeda(f.valor_comissao)).join("\n");

    if (!ids.length) return;

    const total = somarMonetarios(
        pendencias.map(fechamento => fechamento.valor_comissao)
    );

    const confirmar = window.confirm(
        `Marcar ${ids.length === 1 ? "a comissão" : "as comissões"} de ${item.nome} como ${ids.length === 1 ? "paga" : "pagas"}?\n\n` +
        `Fechamentos pendentes: ${ids.length}\n${periodos}\n` +
        `Valor total: ${moeda(total)}`
    );

    if (!confirmar) return;

    const agora = new Date().toISOString();

    const { data: pagos, error } = await supabaseV2
        .from("fechamentos_comissoes")
        .update({
            status: "pago",
            pago_em: agora,
            atualizado_em: agora
        })
        .eq("barbearia_id", barbeariaId())
        .eq("status", "pendente")
        .in("id", ids)
        .select("id");

    if (error) throw error;
    if (pagos?.length !== ids.length) alert("O status de um ou mais fechamentos mudou. Confira a lista atualizada.");
}

function statusPeriodo(item) {
    if (item.possuiRepeticao) {
        return '<span class="fechamento-comissoes-status pendente">Atendimento repetido no histórico. Confira os comprovantes.</span>';
    }
    if (item.atendimentosPeriodo > item.atendimentosNovos + item.jaFechadosNoPeriodo) {
        return '<span class="fechamento-comissoes-status aberto">Amplie o período para ver todos os fechamentos</span>';
    }
    if (item.atendimentosNovos > 0 && item.fechamentosPendentes.length > 0) {
        return `<span class="fechamento-comissoes-status pendente">Novas + pagamento pendente</span>`;
    }

    if (item.atendimentosNovos > 0) {
        return `<span class="fechamento-comissoes-status aberto">Há novas comissões</span>`;
    }

    if (item.fechamentosPendentes.length > 0) {
        return `<span class="fechamento-comissoes-status pendente">Pagamento pendente</span>`;
    }

    if (item.atendimentosPeriodo > 0 && item.fechamentosPagos.length > 0) {
        return `<span class="fechamento-comissoes-status pago">Pago</span>`;
    }

    if (item.atendimentosPeriodo > 0 && !item.fechamentosRelacionados.length) {
        return '<span class="fechamento-comissoes-status aberto">Amplie o período para ver o fechamento</span>';
    }
    if (item.jaFechadosNoPeriodo > 0) {
        return `<span class="fechamento-comissoes-status pago">Fechado</span>`;
    }

    return `<span class="fechamento-comissoes-status aberto">Sem movimento</span>`;
}

function acaoPeriodo(item, indice) {
    const acoes = [];

    if (item.atendimentosNovos > 0) {
        acoes.push(`
            <button
                type="button"
                class="fechamento-comissoes-fechar"
                data-fechar="${indice}"
            >
                Registrar fechamento
            </button>
        `);
    }

    if (!item.possuiRepeticao && item.fechamentosPendentes.length > 0) {
        acoes.push(`
            <button
                type="button"
                class="fechamento-comissoes-pagar"
                data-pagar="${indice}"
            >
                ${item.fechamentosPendentes.length === 1 ? "Marcar como pago" : `Pagar ${item.fechamentosPendentes.length} pendências`}
            </button>
        `);
    }

    if (acoes.length) return acoes.join(" ");

    if (item.fechamentosPagos.length > 0) {
        const ultimo = item.fechamentosPagos[0];
        return `<small>Pago em ${dataHoraBr(ultimo.pago_em)}</small>`;
    }

    if (item.jaFechadosNoPeriodo > 0) {
        return `<small>${item.jaFechadosNoPeriodo} atendimento${item.jaFechadosNoPeriodo === 1 ? "" : "s"} já fechado${item.jaFechadosNoPeriodo === 1 ? "" : "s"}</small>`;
    }

    return `<small>Nenhuma ação pendente</small>`;
}

function opcoesProfissionais(profissionais, selecionado) {
    return [
        `<option value="__todos__" ${selecionado === "__todos__" ? "selected" : ""}>Equipe inteira</option>`,
        ...(profissionais || []).map(profissional => `
            <option
                value="${profissional.id}"
                ${selecionado === profissional.id ? "selected" : ""}
            >
                ${escaparHtml(profissional.nome || "Profissional")}
            </option>
        `)
    ].join("");
}

async function renderizar(inicioSelecionado, fimSelecionado, profissionalSelecionado = "__todos__") {
    const painel = garantirPainel();
    if (!painel || ocupado) return;

    ocupado = true;

    try {
        if (!(await confirmarAcesso())) {
            painel.innerHTML = `
                <div class="fechamento-comissoes-lock">
                    <div class="fechamento-comissoes-kicker">PROFESSIONAL E BARBEARIA PRO</div>
                    <h2>Fechamento de comissões</h2>
                    <p>Feche períodos e controle os pagamentos das comissões.</p>
                    <button class="fechamento-comissoes-planos" type="button">Ver planos</button>
                </div>
            `;

            painel.querySelector(".fechamento-comissoes-planos")?.addEventListener(
                "click",
                () => window.permissoesSaaS?.abrirPlanos?.()
            );

            return;
        }

        const inicio = inicioSelecionado || primeiroDiaMesInput();
        const fim = fimSelecionado || hojeInput();

        if (fim < inicio) {
            alert("A data final não pode ser anterior à data inicial.");
            return;
        }

        const [
            profissionais,
            gerais,
            pendentes,
            fechamentos
        ] = await Promise.all([
            buscarProfissionais(),
            buscarComissoesCalculadas(inicio, fim),
            buscarComissoesPendentesCalculadas(inicio, fim),
            buscarFechamentosPeriodo(inicio, fim)
        ]);

        const selecionadoValido =
            profissionalSelecionado === "__todos__" ||
            profissionais.some(item => item.id === profissionalSelecionado)
                ? profissionalSelecionado
                : "__todos__";

        const profissionaisFiltrados = selecionadoValido === "__todos__"
            ? profissionais
            : profissionais.filter(item => item.id === selecionadoValido);

        const geraisFiltrados = selecionadoValido === "__todos__"
            ? gerais
            : gerais.filter(item => item.profissional_id === selecionadoValido);

        const pendentesFiltrados = selecionadoValido === "__todos__"
            ? pendentes
            : pendentes.filter(item => item.profissional_id === selecionadoValido);

        const fechamentosFiltrados = selecionadoValido === "__todos__"
            ? fechamentos
            : fechamentos.filter(item => item.profissional_id === selecionadoValido);

        const analise = calcular(
            profissionaisFiltrados,
            geraisFiltrados,
            pendentesFiltrados,
            fechamentosFiltrados
        );

        const linhas = analise.linhas.map((item, indice) => `
            <tr>
                <td class="fechamento-comissoes-prof">
                    <strong>${escaparHtml(item.nome)}</strong>
                    <small>
                        ${item.atendimentosPeriodo} atendimento${item.atendimentosPeriodo === 1 ? "" : "s"} no período
                        ${item.atendimentosNovos > 0 ? ` · ${item.atendimentosNovos} novo${item.atendimentosNovos === 1 ? "" : "s"} para fechar` : ""}
                        ${item.fechamentosRelacionados.length > 0 ? ` · ${item.fechamentosRelacionados.length} fechamento${item.fechamentosRelacionados.length === 1 ? "" : "s"}` : ""}
                    </small>
                </td>
                <td>${item.percentual.toLocaleString("pt-BR", { maximumFractionDigits:2 })}%</td>
                <td>${moeda(item.faturamento)}</td>
                <td><strong>${moeda(item.comissao)}</strong></td>
                <td>${statusPeriodo(item)}</td>
                <td>${acaoPeriodo(item, indice)}</td>
            </tr>
        `).join("");

        const rotuloSelecao = selecionadoValido === "__todos__"
            ? "Equipe inteira"
            : escaparHtml(
                profissionais.find(item => item.id === selecionadoValido)?.nome ||
                "Profissional"
            );

        painel.innerHTML = `
            <div class="fechamento-comissoes-top">
                <div>
                    <div class="fechamento-comissoes-kicker">FECHAMENTO DE COMISSÕES</div>
                    <h2>Fechar e controlar pagamentos</h2>
                    <p>Os totais usam as datas dos serviços. Para consultar ou marcar um fechamento como pago, inclua o período inteiro dele no filtro.</p>
                </div>
            </div>

            <div class="fechamento-comissoes-filtros">
                <div class="fechamento-comissoes-campo">
                    <label for="fechamento-comissao-inicio">Início</label>
                    <input id="fechamento-comissao-inicio" type="date" value="${inicio}">
                </div>

                <div class="fechamento-comissoes-campo">
                    <label for="fechamento-comissao-fim">Fim</label>
                    <input id="fechamento-comissao-fim" type="date" value="${fim}">
                </div>

                <div class="fechamento-comissoes-campo">
                    <label for="fechamento-comissao-profissional">Profissional</label>
                    <select id="fechamento-comissao-profissional">
                        ${opcoesProfissionais(profissionais, selecionadoValido)}
                    </select>
                </div>

                <button class="fechamento-comissoes-analisar" type="button">
                    Atualizar
                </button>
            </div>

            <div class="fechamento-comissoes-resumo">
                <div class="fechamento-comissoes-card">
                    <span>Serviços do período</span>
                    <strong>${moeda(analise.faturamento)}</strong>
                </div>
                <div class="fechamento-comissoes-card">
                    <span>Comissões do período</span>
                    <strong>${moeda(analise.comissao)}</strong>
                </div>
                <div class="fechamento-comissoes-card">
                    <span>Serviços menos comissões</span>
                    <strong>${moeda(analise.liquido)}</strong>
                </div>
            </div>

            <div class="fechamento-comissoes-subtitulo">
                ${rotuloSelecao} · ${dataBr(inicio)} a ${dataBr(fim)}
            </div>

            ${
                linhas
                    ? `
                        <div class="fechamento-comissoes-tabela-wrap">
                            <table class="fechamento-comissoes-tabela">
                                <thead>
                                    <tr>
                                        <th>Profissional</th>
                                        <th>Taxa atual</th>
                                        <th>Faturamento</th>
                                        <th>Comissão</th>
                                        <th>Status</th>
                                        <th>Ação</th>
                                    </tr>
                                </thead>
                                <tbody>${linhas}</tbody>
                            </table>
                        </div>
                    `
                    : `
                        <div class="fechamento-comissoes-vazio">
                            <strong>Nenhum movimento encontrado.</strong>
                            <p>Não há atendimentos concluídos nem fechamentos para esta seleção.</p>
                        </div>
                    `
            }
        `;

        const atualizarSelecao = () => {
            const novoInicio = painel.querySelector("#fechamento-comissao-inicio")?.value;
            const novoFim = painel.querySelector("#fechamento-comissao-fim")?.value;
            const novoProfissional = painel.querySelector("#fechamento-comissao-profissional")?.value || "__todos__";

            ocupado = false;
            renderizar(novoInicio, novoFim, novoProfissional);
        };

        painel.querySelector(".fechamento-comissoes-analisar")?.addEventListener(
            "click",
            atualizarSelecao
        );

        painel.querySelector("#fechamento-comissao-profissional")?.addEventListener(
            "change",
            atualizarSelecao
        );

        painel.querySelectorAll("[data-fechar]").forEach(botao => {
            botao.addEventListener("click", async () => {
                const indice = Number(botao.dataset.fechar);
                const item = analise.linhas[indice];

                try {
                    botao.disabled = true;
                    await registrarFechamento(item, inicio, fim);
                    ocupado = false;
                    await renderizar(inicio, fim, selecionadoValido);
                } catch (erro) {
                    console.error("Erro ao registrar fechamento:", erro);
                    alert("Não foi possível registrar o fechamento.");
                    botao.disabled = false;
                }
            });
        });

        painel.querySelectorAll("[data-pagar]").forEach(botao => {
            botao.addEventListener("click", async () => {
                const indice = Number(botao.dataset.pagar);
                const item = analise.linhas[indice];

                try {
                    botao.disabled = true;
                    await marcarPendenciasComoPagas(item);
                    ocupado = false;
                    await renderizar(inicio, fim, selecionadoValido);
                } catch (erro) {
                    console.error("Erro ao marcar comissão como paga:", erro);
                    alert(String(erro?.message || "").includes("EG96_")
                        ? "Fechamento com divergência. Confira os atendimentos e os pagamentos antes de prosseguir."
                        : "Não foi possível confirmar o pagamento. Atualize e confira antes de repetir.");
                    botao.disabled = false;
                }
            });
        });

    } catch (erro) {
        console.error("Erro em Fechamento de Comissões:", erro);

        painel.innerHTML = `
            <div class="fechamento-comissoes-vazio">
                <strong>Não foi possível carregar o fechamento de comissões.</strong>
                <p>Confira a estrutura criada no Supabase e tente novamente.</p>
            </div>
        `;
    } finally {
        ocupado = false;
    }
}

function atualizar() {
    ocupado = false;
    return renderizar();
}

document.addEventListener("admin:pagina-aberta", event => {
    if (event.detail?.pagina === "financeiro") {
        setTimeout(atualizar, 0);
    }
});

document.addEventListener("admin:agendamentos-atualizados", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

document.addEventListener("admin:profissionais-atualizados", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("permissoes:atualizadas", () => {
    if (pagina()?.classList.contains("ativa")) atualizar();
});

window.addEventListener("contexto:alterado", () => {
    if (pagina()?.classList.contains("ativa")) setTimeout(atualizar, 0);
});

window.adminFechamentoComissoes = {
    carregar: atualizar
};

})();



/* =========================================================
   EASYGEND — NAVEGAÇÃO INTERNA DO FINANCEIRO
   Organização visual sem alterar regras financeiras/RPCs.
   ========================================================= */
(function () {
    "use strict";

    const PAGINA_ID = "pagina-financeiro";
    const NAV_ID = "easygend-financeiro-nav";
    let abaAtual = "visao-geral";
    let observer = null;

    const definicoes = [
        { id: "visao-geral", rotulo: "Visão geral" },
        { id: "despesas", rotulo: "Despesas e lucro" },
        { id: "comandas", rotulo: "Comandas" },
        { id: "caixa", rotulo: "Caixa" },
        { id: "comissoes", rotulo: "Comissões" },
        { id: "metas", rotulo: "Metas" },
        { id: "fechamentos", rotulo: "Fechamentos e relatórios" }
    ];

    function pagina() {
        return document.querySelector(`#${PAGINA_ID}`);
    }

    function garantirEstilos() {
        if (document.querySelector("#easygend-css-financeiro-abas")) return;

        const style = document.createElement("style");
        style.id = "easygend-css-financeiro-abas";
        style.textContent = `
            #${PAGINA_ID}{
                --eg-brand:#5b7cff;
                --eg-brand-2:#8b5cf6;
                --eg-brand-soft:rgba(91,124,255,.12);
                --eg-red:#ef4444;
                --eg-green:#22c55e;
                --eg-blue:#3b82f6;
            }

            .easygend-financeiro-nav{
                display:flex;
                align-items:center;
                gap:7px;
                margin:4px 0 24px;
                padding:6px;
                width:max-content;
                max-width:100%;
                overflow-x:auto;
                border:1px solid rgba(91,124,255,.18);
                border-radius:14px;
                background:rgba(17,24,39,.48);
                box-shadow:0 14px 35px rgba(0,0,0,.16);
                scrollbar-width:thin;
            }

            .easygend-financeiro-aba{
                position:relative;
                flex:0 0 auto;
                border:1px solid transparent;
                border-radius:10px;
                background:transparent;
                color:rgba(255,255,255,.60);
                padding:10px 15px;
                font:inherit;
                font-size:13px;
                font-weight:800;
                cursor:pointer;
                transition:background .18s ease,color .18s ease,border-color .18s ease,transform .18s ease;
            }

            .easygend-financeiro-aba:hover{
                color:#fff;
                background:rgba(255,255,255,.035);
            }

            .easygend-financeiro-aba.ativa{
                color:#c7d2fe;
                border-color:rgba(91,124,255,.38);
                background:linear-gradient(180deg,rgba(91,124,255,.16),rgba(139,92,246,.10));
                box-shadow:inset 0 0 0 1px rgba(139,92,246,.05),0 8px 22px rgba(0,0,0,.16);
            }

            .easygend-financeiro-aba.ativa::after{
                content:"";
                position:absolute;
                left:14px;
                right:14px;
                bottom:4px;
                height:2px;
                border-radius:999px;
                background:var(--eg-brand);
            }

            #${PAGINA_ID} [data-easygend-financeiro-painel][hidden]{display:none !important;}

            /* Azul/violeta é a identidade EasyGend. Vermelho fica reservado para alerta/pendência. */
            #${PAGINA_ID} .metas-kicker,
            #${PAGINA_ID} .comissoes-kicker,
            #${PAGINA_ID} .fechamento-comissoes-kicker{
                color:#6d7cff !important;
            }

            #${PAGINA_ID} .metas-saas,
            #${PAGINA_ID} .comissoes-saas,
            #${PAGINA_ID} .fechamento-comissoes-saas{
                border-color:rgba(91,124,255,.20) !important;
            }

            #${PAGINA_ID} .metas-editar,
            #${PAGINA_ID} .metas-salvar,
            #${PAGINA_ID} .metas-planos,
            #${PAGINA_ID} .comissoes-planos,
            #${PAGINA_ID} .fechamento-comissoes-analisar,
            #${PAGINA_ID} .fechamento-comissoes-planos{
                border-color:rgba(91,124,255,.42) !important;
                background:rgba(91,124,255,.14) !important;
                color:#c7d2fe !important;
            }

            #${PAGINA_ID} .metas-progresso{
                background:linear-gradient(90deg,#b88935,#6d7cff) !important;
            }

            #${PAGINA_ID} .metas-mensagem{
                background:rgba(239,68,68,.075) !important;
                border-color:rgba(239,68,68,.18) !important;
            }

            #${PAGINA_ID} .fechamento-comissoes-status.pendente{
                background:rgba(239,68,68,.10) !important;
                border-color:rgba(239,68,68,.24) !important;
                color:#f87171 !important;
            }

            @media(max-width:760px){
                .easygend-financeiro-nav{width:100%;}
                .easygend-financeiro-aba{padding:10px 12px;font-size:12px;}
            }
        `;
        document.head.appendChild(style);
    }

    function garantirNavegacao() {
        const pg = pagina();
        if (!pg) return null;

        let nav = document.querySelector(`#${NAV_ID}`);
        if (nav) return nav;

        const topo = pg.querySelector(":scope > .admin-topo");
        if (!topo) return null;

        nav = document.createElement("nav");
        nav.id = NAV_ID;
        nav.className = "easygend-financeiro-nav";
        nav.setAttribute("aria-label", "Seções do Financeiro");

        nav.innerHTML = definicoes.map(item => `
            <button
                type="button"
                class="easygend-financeiro-aba"
                data-financeiro-aba="${item.id}"
            >${item.rotulo}</button>
        `).join("");

        topo.insertAdjacentElement("afterend", nav);

        nav.querySelectorAll("[data-financeiro-aba]").forEach(botao => {
            botao.addEventListener("click", () => {
                selecionarAba(botao.dataset.financeiroAba);
            });
        });

        return nav;
    }

    function identificarPainel(elemento) {
        if (!(elemento instanceof HTMLElement)) return null;
        if (elemento.id === NAV_ID || elemento.classList.contains("admin-topo")) return null;

        if (elemento.id === "metas-faturamento-saas" || elemento.classList.contains("metas-saas")) {
            return "metas";
        }

        if (elemento.id === "comissoes-automaticas-saas" || elemento.classList.contains("comissoes-saas")) {
            return "comissoes";
        }

        if (elemento.id === "fechamento-comissoes-saas" || elemento.classList.contains("fechamento-comissoes-saas")) {
            return "fechamentos";
        }

        if (elemento.classList.contains("financeiro-historico") || elemento.querySelector?.("#financeiro-movimentacoes")) {
            return "comandas";
        }

        if (elemento.classList.contains("financeiro-resumo") || elemento.classList.contains("financeiro-grafico-card")) {
            return "visao-geral";
        }

        return null;
    }

    function classificarPaineis() {
        const pg = pagina();
        if (!pg) return;

        Array.from(pg.children).forEach(elemento => {
            const grupo = identificarPainel(elemento);
            if (grupo) elemento.dataset.easygendFinanceiroPainel = grupo;
        });
    }

    function aplicarVisibilidade() {
        const pg = pagina();
        if (!pg) return;

        pg.querySelectorAll(":scope > [data-easygend-financeiro-painel]").forEach(painel => {
            painel.hidden = painel.dataset.easygendFinanceiroPainel !== abaAtual;
        });

        pg.querySelectorAll(`#${NAV_ID} [data-financeiro-aba]`).forEach(botao => {
            const ativa = botao.dataset.financeiroAba === abaAtual;
            botao.classList.toggle("ativa", ativa);
            botao.setAttribute("aria-selected", ativa ? "true" : "false");
        });
    }

    let chaveLoja, painel, mesAtual, ocupado=false;
    // Conferência de entradas pela data local do pagamento. Não altera o caixa.
    let painelCaixa;
    function montarTurnos(box,loja,aposGravar){
        const raiz=document.createElement('div');
        raiz.id='eg99';
        box.prepend(raiz);
        raiz.innerHTML=`<style>
            #eg96-caixa #eg99{border-bottom:1px solid #8797b677;padding-bottom:24px;margin-bottom:24px;overflow-wrap:anywhere}
            #eg96-caixa #eg99 *{box-sizing:border-box;min-width:0}
            #eg96-caixa #eg99 .cab{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
            #eg96-caixa #eg99 h2,#eg96-caixa #eg99 h3{margin:0}
            #eg96-caixa #eg99 h3{font-size:1.03rem;margin-top:20px}
            #eg96-caixa #eg99 .saldo{display:grid;gap:6px;padding:16px;background:#15977814;border:1px solid #15977855;border-radius:12px}
            #eg96-caixa #eg99 .saldo strong{font-size:1.55rem;font-variant-numeric:tabular-nums}
            #eg96-caixa #eg99 summary{cursor:pointer;padding:13px 0;line-height:1.55;font-weight:600}
            #eg96-caixa #eg99 details{border-bottom:1px solid #8797b655}
            #eg96-caixa #eg99 details details{margin-left:10px;border:0}
            #eg96-caixa #eg99 ol{padding-left:1.3em;font-size:.92em}
            #eg96-caixa #eg99 li{padding:5px 0;line-height:1.5;white-space:pre-wrap}
            #eg96-caixa #eg99 form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(205px,100%),1fr));padding:15px;border:1px solid #8797b655;border-radius:12px;gap:14px}
            #eg96-caixa #eg99 select,#eg96-caixa #eg99 input,#eg96-caixa #eg99 button{font-size:16px;width:100%;max-width:100%;padding:11px;border-radius:9px}
            #eg96-caixa #eg99 select{border:1px solid #8797b688;background:transparent;color:inherit}
            #eg96-caixa #eg99 option{background:white;color:#192339}
            #eg96-caixa #eg99 button{width:auto;font-size:.93rem}
            #eg96-caixa #eg99 button[type=submit]{background:#175947;color:white;border:1px solid #175947}
            #eg96-caixa #eg99 button:disabled{opacity:.65;cursor:wait}
            #eg96-caixa #eg99 form p{grid-column:1/-1;margin:0}
            #eg96-caixa #eg99 [role=status]:not(:empty){padding:10px;background:#8797b61f;border-radius:8px}
            #eg96-caixa #eg99 [data-erro]{border-left:4px solid #d58927}
            #eg96-caixa #eg99 [data-mais]{margin-top:12px}
        </style>
        <div class="cab"><h2>Caixa por turno</h2><button type="button" data-atualizar>Atualizar caixa</button></div>
        <p role="status" aria-live="polite"></p><div data-turno></div>
        <h3>Histórico de fechamentos</h3><div data-historico></div>
        <button type="button" data-mais hidden>Ver anteriores</button>`;
        const buscar=s=>raiz.querySelector(s), atual=buscar('[data-turno]'), historico=buscar('[data-historico]');
        const aviso=buscar('[role=status]'), mais=buscar('[data-mais]'), atualizar=buscar('[data-atualizar]');
        const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
        const reais=n=>moeda.format(n), centavos=n=>Math.round(n*100);
        const rotulos={abertura:'Abertura',suprimento:'Entrada extra',sangria:'Retirada',fechamento:'Fechamento'};
        const diferenca=n=>n===0?'Sem diferença':(n<0?'Falta de ':'Sobra de ')+reais(Math.abs(n));
        const valido=()=>raiz.isConnected && loja===window.contextoSaaS?.obterBarbeariaId?.();
        let ocupado=false, antes=null, hora, bloqueado=true;
        function texto(pai,tag,valor){
            const item=document.createElement(tag);
            item.textContent=valor;pai.append(item);return item;
        }
        function informar(msg,erro=false){
            aviso.textContent=msg;aviso.toggleAttribute('data-erro',erro);
        }
        function detalhes(pai,t){
            const bloco=document.createElement('details');pai.append(bloco);
            texto(bloco,'summary',t.fechado?'Turno '+t.numero+' · '+hora(t.fechado)+' · '+diferenca(t.diferenca):
                'Recebido no turno · '+reais(t.recebido)+' · Ver detalhes');
            texto(bloco,'p','Aberto em '+hora(t.aberto)+(t.fechado?' · Fechado em '+hora(t.fechado):''));
            const lista=document.createElement('dl');bloco.append(lista);
            const campos={recebido:'Total recebido',dinheiro:'Dinheiro',pix:'Pix',debito:'Débito',credito:'Crédito',
                outros:'Outros',abertura:'Troco inicial',suprimentos:'Entradas extras',sangrias:'Retiradas',esperado:'Dinheiro esperado'};
            if(t.fechado) campos.contado='Dinheiro contado';
            for(const [k,v] of Object.entries(campos)){
                const par=document.createElement('div');lista.append(par);
                texto(par,'dt',v);texto(par,'dd',reais(t[k]));
            }
            texto(bloco,'strong','Movimentações manuais');
            const itens=document.createElement('ol');bloco.append(itens);
            for(const m of t.movimentos)
                texto(itens,'li',hora(m.em)+' · '+rotulos[m.tipo]+' · '+reais(m.valor)+(m.motivo?' — '+m.motivo:''));
        }
        function montar(data){
            const t=data.atual;
            atual.replaceChildren();
            if(t){
                texto(atual,'p','Turno '+t.numero+' aberto em '+hora(t.aberto)+' · Horário da empresa');
                const saldo=texto(atual,'div','Dinheiro esperado na gaveta');saldo.className='saldo';
                texto(saldo,'strong',reais(t.esperado));
                texto(atual,'p','Troco inicial + pagamentos em dinheiro + entradas extras − retiradas. Atualize o caixa antes de contar.');
                detalhes(atual,t);
                texto(atual,'p','Se pagar uma despesa ou comissão com dinheiro da gaveta, registre uma retirada uma única vez. O caixa não desconta esses valores automaticamente.');
            }else{
                texto(atual,'p','Caixa fechado. Abra um turno para toda a empresa antes do primeiro recebimento. Pagamentos sem turno ficam fora do fechamento e aparecem nos recebimentos do dia.');
            }
            const form=document.createElement('form');atual.append(form);
            form.innerHTML=(t?`<label>Operação<select name="acao">
                <option value="suprimento">Entrada extra de dinheiro</option>
                <option value="sangria">Retirada de dinheiro</option>
                <option value="fechamento">Fechar turno</option></select></label>`:'')+`
                <label><span data-valor></span><input name="valor" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" maxlength="11" required></label>
                <label><span data-motivo></span><input name="motivo" type="text" maxlength="180" autocomplete="off"></label>
                <button type="submit"></button><p aria-live="polite"></p>`;
            const {acao,valor,motivo}=form.elements;
            const salvar=form.querySelector('button'), previa=form.querySelector('p');
            const tipo=()=>acao?.value||'abertura';
            function ler(){
                const s=valor.value.trim();
                if(!/^\d{1,8}([.,]\d{1,2})?$/.test(s))return null;
                return centavos(Number(s.replace(',','.')));
            }
            function conferir(){
                const op=tipo(), n=ler(), fim=op==='fechamento', ajuste=op==='suprimento'||op==='sangria';
                const dif=fim&&n!==null?n-centavos(t.esperado):0;
                motivo.required=ajuste||dif!==0;
                buscar('[data-valor]').textContent=(fim?'Dinheiro contado':ajuste?'Valor em dinheiro':'Troco inicial')+' (R$)';
                buscar('[data-motivo]').textContent=motivo.required?'Motivo obrigatório':'Observação opcional';
                salvar.textContent={abertura:'Abrir turno',suprimento:'Registrar entrada',sangria:'Registrar retirada',fechamento:'Conferir e fechar'}[op];
                previa.textContent=fim?(n===null?'Conte apenas o dinheiro físico, incluindo o troco.':diferenca(dif/100)):
                    ajuste?'Esta operação afeta somente o dinheiro da gaveta.':'Se não houver troco, digite 0.';
                valor.setCustomValidity(n===null?'Use um valor como 20,50, sem símbolo ou separador de milhar.':
                    ajuste&&n===0?'Digite um valor maior que zero.':
                    op==='sangria'&&n>centavos(t.esperado)?'A retirada excede o saldo em dinheiro.':'');
                motivo.setCustomValidity(motivo.required&&!motivo.value.trim()?'Informe o motivo.':'');
            }
            acao?.addEventListener('change',()=>{valor.value='';motivo.value='';conferir()});
            form.oninput=conferir;conferir();
            form.onsubmit=e=>{
                e.preventDefault();if(ocupado||bloqueado||!valido())return;
                conferir();if(!form.reportValidity())return;
                const op=tipo(), n=ler()/100;
                if(op==='fechamento'&&!window.confirm('Fechar o turno '+t.numero+'?\nEsperado '+reais(t.esperado)+'\nContado '+reais(n)+'\n'+previa.textContent+'\nO fechamento é definitivo.'))return;
                if(!window.crypto?.randomUUID){informar('Use a versão HTTPS do site em um navegador atualizado.',true);return}
                executar({p_acao:op,p_numero:t?.numero??null,p_versao:t?.versao??data.ultimo,
                    p_pedido:crypto.randomUUID(),p_valor:n,p_motivo:motivo.value.trim()||null});
            };
        }
        async function executar(params={}){
            if(ocupado||!valido())return;
            const gravar=!!params.p_acao&&params.p_acao!=="consultar", adicionar=!!params.p_antes;
            ocupado=true;informar(gravar?'Registrando…':'Consultando caixa…');
            raiz.querySelectorAll('button,input,select').forEach(c=>c.disabled=true);
            try{
                const {data,error}=await supabaseV2.rpc('eg99_turno',{p_loja:loja,...params});
                if(!valido())return;
                if(error)throw error;
                if(!Number.isInteger(data?.ultimo)||!Array.isArray(data.historico))throw new Error();
                const fmt=new Intl.DateTimeFormat('pt-BR',{timeZone:data.zona,dateStyle:'short',timeStyle:'short'});
                hora=iso=>fmt.format(new Date(iso));
                if(!adicionar){
                    montar(data);bloqueado=false;
                    historico.replaceChildren();
                    if(!data.historico.length)texto(historico,'p','Nenhum turno fechado ainda.');
                }
                for(const t of data.historico)detalhes(historico,t);
                antes=data.historico.at(-1)?.numero;
                mais.hidden=!antes||antes===1;
                informar(gravar?rotulos[params.p_acao]+(params.p_acao==='fechamento'?' registrado. '+diferenca(data.historico[0].diferenca):' registrada.'):
                    adicionar?'Histórico atualizado.':'');
                if(gravar||params.p_acao==="consultar")aposGravar();
            }catch(e){
                if(!valido())return;
                const mensagem=String(e?.message||'');
                const acesso=mensagem.includes('EG99_ACESSO');
                if(acesso){atual.replaceChildren();historico.replaceChildren();mais.hidden=true}
                bloqueado=true;
                informar(acesso?'Acesso restrito a administradores com plano ou teste ativo.':
                    mensagem.includes('EG99_ATUALIZAR')?'O caixa mudou. Clique em Atualizar caixa e confira os valores novamente.':
                    mensagem.includes('EG99_SALDO')?'Saldo insuficiente. Atualize o caixa.':
                    gravar?'Não foi possível confirmar o registro. Atualize o caixa e confira o histórico e as movimentações antes de repetir.':
                    'Não foi possível consultar os turnos. Confira o acesso e clique em Atualizar caixa.',true);
            }finally{
                ocupado=false;
                if(valido())raiz.querySelectorAll('button,input,select').forEach(c=>c.disabled=bloqueado&&c!==atualizar);
            }
        }
        atualizar.onclick=()=>executar({p_acao:"consultar"});
        mais.onclick=()=>executar({p_antes:antes});
        executar();
    }

    function abrirCaixa(){
        painelCaixa?.remove();
        const loja=window.contextoSaaS?.obterBarbeariaId?.();
        if (!loja || !pagina()) return;
        const box=painelCaixa=document.createElement("section");
        box.id="eg96-caixa";
        box.dataset.easygendFinanceiroPainel="caixa";
        box.innerHTML=`<style>
         #eg96-caixa{border:1px solid #8797b655;border-radius:16px;padding:clamp(14px,3vw,26px);max-width:100%;color:inherit}
         #eg96-caixa p{line-height:1.5;margin:10px 0;font-size:14px}
         #eg96-caixa form{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:18px 0}
         #eg96-caixa label{display:grid;gap:6px;max-width:100%}
         #eg96-caixa input,#eg96-caixa button{border:1px solid #8797b688;padding:10px 14px;background:transparent;color:inherit;min-width:0;border-radius:10px;font:inherit}
         #eg96-caixa button{cursor:pointer;font-weight:bold}
         #eg96-caixa dl{margin:15px 0}
         #eg96-caixa dl div{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;border-bottom:1px solid #8797b644;padding:12px 0}
         #eg96-caixa dl div:first-child{font-weight:700;font-size:1.14em}
         #eg96-caixa dd{margin:0;font-variant-numeric:tabular-nums}
        </style><h2>Recebimentos do dia</h2>
        <p>Entradas registradas no dia do pagamento, pelo horário da empresa. Uma comanda paga em partes pode aparecer em mais de um dia.</p>
        <form><label>Data do recebimento<input type="date" required></label><button type="submit">Consultar</button></form>
        <p role="status"></p><dl></dl>
        <p>O total inclui pagamentos que geram crédito para o cliente. Não desconta despesas, taxas ou comissões. O valor em dinheiro não inclui troco inicial, suprimentos ou retiradas.</p>`;
        pagina().append(box);
        const campo=box.querySelector("input"),lista=box.querySelector("dl"),aviso=box.querySelector("[role=status]");
        let versao=0;
        function limpar(){versao++;lista.replaceChildren();aviso.textContent="";}
        async function consultar(dia){
            limpar();
            const rodada=versao;
            aviso.textContent="Conferindo recebimentos…";
            const atual=()=>box.isConnected && versao===rodada && loja===window.contextoSaaS?.obterBarbeariaId?.();
            try{
                const {data,error}=await supabaseV2.rpc("eg96_conferencia_caixa",{p_loja:loja,p_dia:dia});
                if (!atual()) return;
                const campos={total:"Total recebido",dinheiro:"Dinheiro",pix:"Pix",debito:"Cartão de débito",credito:"Cartão de crédito",outros:"Outros"};
                if(error || !data?.dia || (dia && data.dia!==dia) || !Number.isInteger(data.quantidade) ||
                    Object.keys(campos).some(k=>data[k]==null || !Number.isFinite(Number(data[k])))) throw new Error();
                campo.value=data.dia;
                aviso.textContent=data.quantidade===0 ? "Nenhum pagamento registrado neste dia." :
                    data.quantidade===1 ? "1 pagamento registrado." : data.quantidade+" pagamentos registrados.";
                const moeda=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
                for(const [k,legenda] of Object.entries(campos)){
                    const linha=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
                    dt.textContent=legenda;dd.textContent=moeda.format(Number(data[k]));
                    linha.append(dt,dd);lista.append(linha);
                }
            }catch{
                if(atual()) aviso.textContent="Não foi possível consultar o caixa. Confira seu acesso e tente novamente.";
            }
        }
        campo.addEventListener("input",limpar);
        box.querySelector("form").onsubmit=e=>{e.preventDefault();if(campo.value)consultar(campo.value)};
        consultar(null);
        montarTurnos(box,loja,()=>consultar(campo.value||null));
    }
    document.addEventListener("saas:contexto-carregado",()=>{painelCaixa?.remove();if(abaAtual==="caixa") selecionarAba("visao-geral")});
    document.addEventListener("admin:pagina-aberta",e=>{if(e.detail?.pagina==="financeiro"&&abaAtual==="caixa")abrirCaixa()});

    function abrirDespesas(){
        const loja=window.contextoSaaS?.obterBarbeariaId?.();
        if(!loja||ocupado)return;
        if(loja!==chaveLoja){mesAtual=null;chaveLoja=loja}
        const zona=window.contextoSaaS.obter?.()?.barbearia?.timezone||window.contextoSaaS.obter?.()?.timezone||'America/Sao_Paulo';
        mesAtual ||= window.fusoHorarioSaaS.formatarInputsDataHora(new Date(),zona).data.slice(0,7);
        painel?.remove();
        const box=painel=document.createElement('section');
        box.dataset.easygendFinanceiroPainel='despesas';
        box.id='eg-despesas';
        pagina().append(box);
        box.innerHTML=`<style>
        #eg-despesas{padding:18px;border-radius:16px;border:1px solid #8797b644;overflow-wrap:anywhere}
        #eg-despesas input,#eg-despesas button{font:inherit;color:inherit;padding:10px;border:1px solid #8797b666;border-radius:9px;background:transparent;min-width:0;max-width:100%;box-sizing:border-box}
        #eg-despesas button{cursor:pointer;font-weight:600}
        #eg-despesas button[type=submit]{background:#334ecd;color:white}
        #eg-despesas fieldset{border:0;padding:0;margin:0;min-width:0}
        #eg-despesas label{display:grid;gap:6px;font-size:13px}
        #eg-despesas form,#eg-despesas .valores{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));align-items:end;margin:18px 0}
        #eg-despesas article{padding:14px;background:#8190c114;border-radius:12px}
        #eg-despesas strong{display:block;font-size:19px;margin-top:7px}
        #eg-despesas .linha{display:flex;align-items:center;flex-wrap:wrap;gap:9px;border-top:1px solid #8797b644;padding:12px 0}
        #eg-despesas p{line-height:1.5;margin:10px 0;font-size:14px}
        </style><h2>Despesas e resultado mensal</h2>
        <p>Empresa inteira · Por data do atendimento concluído, inclusive comandas pendentes.</p>
        <fieldset><div class="linha"><input type="month" aria-label="Mês"><button type="button" data-load>Atualizar</button></div>
        <div class="valores"></div><p data-info></p>
        <details hidden><summary style="cursor:pointer;font-weight:bold">Lançar despesa</summary>
        <p>Inclua aluguel, taxas, impostos e outros gastos. Comissões e custo dos produtos vendidos já entram no cálculo. Evite lançá-los novamente.</p>
        <form>
        <label>Descrição<input required maxlength="140" name="descricao"></label>
        <label>Categoria<input maxlength="60" name="categoria" placeholder="Ex. Aluguel"></label>
        <label>Valor (R$)<input required type="text" inputmode="decimal" autocomplete="off" placeholder="Ex. 12,50" name="valor"></label>
        <label>Data<input type="date" name="data" required></label>
        <button type="submit">Salvar despesa</button><button type="button" data-cancel>Cancelar</button></form></details>
        <p role="status"></p><div data-list></div></fieldset>`;
        const q=s=>box.querySelector(s), mes=q('[type=month]'),form=q('form'),campos=form.elements,msg=q('[role=status]'),lista=q('[data-list]'),det=q('details');
        const moeda=v=>Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        mes.value=mesAtual;
        let edicao=null,hoje,uuid;
        function reset(){
            form.reset();det.open=false;edicao=null;uuid=null;
            q('summary').textContent='Lançar despesa';
            campos.data.min=mesAtual+'-01';
            campos.data.max=hoje;
            campos.data.value=hoje.startsWith(mesAtual)?hoje:campos.data.min;
        }
        function desenhar(d){
            hoje=d.hoje;mes.max=hoje.slice(0,7);
            reset();det.hidden=false;
            q('.valores').replaceChildren();
            for(const [k,n] of Object.entries({receita:'Faturamento',custos:'Custo dos produtos',comissoes:'Comissões',despesas:'Despesas',resultado:'Lucro líquido estimado'})){
                const card=document.createElement('article'),v=document.createElement('strong');
                v.textContent=d[k]===null?'Incompleto':moeda(d[k]);
                if(k==='resultado')card.style.background=d[k]===null?'#d894252b':d[k]<0?'#e5575729':'#13af7926';
                card.append(n,v);q('.valores').append(card);
            }
            q('[data-info]').textContent=(d.faltam?d.faltam+' item(ns) sem custo histórico. O lucro não pôde ser calculado. ':'')+
              (d.zerados?d.zerados+' item(ns) com custo cadastrado em zero. ':'')+
              'Comissões fechadas seguem a taxa do fechamento, com ajuste de centavos entre meses. As abertas usam a taxa atual do profissional. O resultado depende das despesas lançadas.';
            lista.replaceChildren();
            if(!d.itens.length)lista.textContent='Nenhuma despesa neste mês.';
            for(const x of d.itens){
                const linha=document.createElement('div');linha.className='linha';
                const texto=document.createElement('span');texto.style.flex='1 1 180px';
                texto.textContent=[x.data.split('-').reverse().join('/'),x.descricao,x.categoria,moeda(x.valor)].filter(Boolean).join(' · ');
                linha.append(texto);
                for(const acao of ['Editar','Anular']){
                    const btn=document.createElement('button');btn.type='button';btn.textContent=acao;
                    btn.onclick=()=>{
                        if(acao==='Anular'){
                            if(confirm('Anular '+x.descricao+' de '+moeda(x.valor)+'?'))consultar({acao:'anular',id:x.id,versao:x.versao});
                            return;
                        }
                        reset();edicao=x;det.open=true;q('summary').textContent='Editar despesa';
                        for(const i of form.querySelectorAll('input'))i.value=x[i.name]??'';
                        campos.descricao.focus();
                    };
                    linha.append(btn);
                }
                lista.append(linha);
            }
        }
        async function consultar(item=null){
            if(ocupado||loja!==window.contextoSaaS.obterBarbeariaId())return;
            if(!mes.value||!mes.checkValidity()){mes.value=mesAtual;return}
            mesAtual=mes.value;ocupado=true;q('fieldset').disabled=true;
            if(!item){det.hidden=true;det.open=false;lista.replaceChildren();q('.valores').replaceChildren();q('[data-info]').textContent=''}
            msg.textContent='Aguarde…';
            try{
                const {data,error}=await supabaseV2.rpc('eg_resultado_v1',{p_loja:loja,p_mes:mesAtual+'-01',p_item:item});
                if(!box.isConnected||loja!==window.contextoSaaS.obterBarbeariaId())return;
                if(error)throw error;
                desenhar(data);msg.textContent=item?'Resultado atualizado.':'';
            }catch(e){msg.textContent=e.code==='P0001'?e.message:'Falha de conexão ou instalação. Atualize a lista antes de repetir o lançamento.'}
            finally{q('fieldset').disabled=false;ocupado=false}
        }
        form.onsubmit=e=>{
            e.preventDefault();
            if(!campos.descricao.value.trim()){msg.textContent='Informe uma descrição.';return}
            if(!campos.data.value.startsWith(mesAtual)){msg.textContent='Escolha uma data do mês selecionado.';return}
            const valor=eg102ValorEmReais(campos.valor.value);
            if(!Number.isFinite(valor)||valor<=0||valor>99999999.99){
                msg.textContent='Informe um valor entre 0,01 e 99999999,99, sem separador de milhar.';
                campos.valor.focus();return;
            }
            if(!uuid)uuid=edicao?.id||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=crypto.getRandomValues(new Uint8Array(1))[0]&15;return (c==='x'?r:r&3|8).toString(16)});
            consultar({acao:edicao?'editar':'nova',id:uuid,versao:edicao?.versao,descricao:campos.descricao.value.trim(),categoria:campos.categoria.value.trim(),valor,data:campos.data.value});
        };
        q('[data-cancel]').onclick=reset;
        q('[data-load]').onclick=mes.onchange=()=>consultar();
        consultar();
    }
    document.addEventListener('saas:contexto-carregado',()=>{painel?.remove();if(abaAtual==='despesas')selecionarAba('visao-geral')});
    document.addEventListener('admin:pagina-aberta',e=>{if(e.detail?.pagina==='financeiro'&&abaAtual==='despesas')abrirDespesas()});

    function selecionarAba(aba) {
        if (!definicoes.some(item => item.id === aba)) return;
        abaAtual = aba;
        classificarPaineis();
        aplicarVisibilidade();

        if (aba === "despesas") abrirDespesas();
        if (aba === "caixa") abrirCaixa();
        if (aba === "comandas") {
            window.adminFinanceiro?.carregar?.();
        } else if (aba === "comissoes") {
            window.adminComissoes?.carregar?.();
        } else if (aba === "metas") {
            window.adminMetasFaturamento?.carregar?.();
        } else if (aba === "fechamentos") {
            window.adminFechamentoComissoes?.carregar?.();
        }
    }

    function observarMudancas() {
        const pg = pagina();
        if (!pg || observer) return;

        observer = new MutationObserver(() => {
            classificarPaineis();
            aplicarVisibilidade();
        });

        observer.observe(pg, { childList:true });
    }

    function iniciar() {
        if (!pagina()) return;
        garantirEstilos();
        garantirNavegacao();
        classificarPaineis();
        aplicarVisibilidade();
        observarMudancas();
    }

    document.addEventListener("admin:pagina-aberta", evento => {
        if (evento.detail?.pagina === "financeiro") {
            setTimeout(iniciar, 0);
        }
    });

    document.addEventListener("DOMContentLoaded", () => setTimeout(iniciar, 0));
    setTimeout(iniciar, 0);

    window.easyGendFinanceiroAbas = {
        abrir: selecionarAba,
        obterAtual: () => abaAtual
    };
})();

/* =========================================================
   EasyGend — refinamento visual do Financeiro
   Somente aparência; não altera regras financeiras.
   ========================================================= */
(() => {
    const STYLE_ID = "easygend-financeiro-refino-visual";

    function aplicarRefinoVisualFinanceiro() {
        let style = document.getElementById(STYLE_ID);

        if (!style) {
            style = document.createElement("style");
            style.id = STYLE_ID;
            document.head.appendChild(style);
        }

        style.textContent = `#pagina-financeiro .financeiro-dashboard {
    background:
        radial-gradient(circle at 8% 0%, rgba(79,124,255,.075), transparent 24%),
        radial-gradient(circle at 100% 8%, rgba(139,92,246,.055), transparent 28%),
        linear-gradient(145deg, #0b111d 0%, #0d1422 52%, #0a101b 100%) !important;
    border: 1px solid rgba(105,132,255,.17) !important;
    box-shadow: 0 22px 60px rgba(0,0,0,.20), inset 0 1px 0 rgba(255,255,255,.018) !important;
}

#pagina-financeiro .financeiro-filtros,
#pagina-financeiro .financeiro-dashboard .financeiro-filtros {
    background: rgba(8,13,23,.62) !important;
    border: 1px solid rgba(112,140,255,.13) !important;
    border-radius: 16px !important;
    padding: 16px !important;
    gap: 12px !important;
}

#pagina-financeiro .financeiro-filtros label,
#pagina-financeiro .financeiro-dashboard label {
    color: #8995ad !important;
    font-size: 11px !important;
    font-weight: 800 !important;
    letter-spacing: .06em !important;
    text-transform: uppercase !important;
}

#pagina-financeiro .financeiro-filtros input,
#pagina-financeiro .financeiro-filtros select,
#pagina-financeiro .financeiro-dashboard input[type="date"],
#pagina-financeiro .financeiro-dashboard select {
    appearance: none !important;
    -webkit-appearance: none !important;
    min-height: 44px !important;
    border: 1px solid rgba(112,140,255,.18) !important;
    border-radius: 11px !important;
    background-color: #0c1423 !important;
    color: #edf2ff !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.018) !important;
    outline: none !important;
    transition: border-color .18s ease, box-shadow .18s ease, background .18s ease !important;
}

#pagina-financeiro .financeiro-filtros select,
#pagina-financeiro .financeiro-dashboard select {
    padding-right: 42px !important;
    background-image:
        linear-gradient(45deg, transparent 50%, #8292b5 50%),
        linear-gradient(135deg, #8292b5 50%, transparent 50%) !important;
    background-position:
        calc(100% - 18px) 19px,
        calc(100% - 13px) 19px !important;
    background-size: 5px 5px, 5px 5px !important;
    background-repeat: no-repeat !important;
}

#pagina-financeiro .financeiro-filtros input:focus,
#pagina-financeiro .financeiro-filtros select:focus,
#pagina-financeiro .financeiro-dashboard input[type="date"]:focus,
#pagina-financeiro .financeiro-dashboard select:focus {
    border-color: rgba(91,124,255,.68) !important;
    background-color: #0e1829 !important;
    box-shadow: 0 0 0 3px rgba(91,124,255,.10), 0 0 26px rgba(91,124,255,.07) !important;
}

#pagina-financeiro .financeiro-filtros button,
#pagina-financeiro .financeiro-dashboard .btn-financeiro-filtro,
#pagina-financeiro .financeiro-dashboard button[data-acao="consultar-periodo"] {
    min-height: 44px !important;
    border-radius: 11px !important;
    border: 1px solid rgba(112,140,255,.20) !important;
    background: #111a2a !important;
    color: #e8edff !important;
    font-weight: 750 !important;
    box-shadow: none !important;
    transition: transform .16s ease, border-color .16s ease, background .16s ease, box-shadow .16s ease !important;
}

#pagina-financeiro .financeiro-filtros button:first-of-type,
#pagina-financeiro .financeiro-dashboard button[data-acao="consultar-periodo"] {
    border-color: rgba(91,124,255,.42) !important;
    background: linear-gradient(135deg, #4f7cff 0%, #725cff 55%, #8b5cf6 100%) !important;
    color: #fff !important;
    box-shadow: 0 10px 24px rgba(91,124,255,.16) !important;
}

#pagina-financeiro .financeiro-filtros button:hover,
#pagina-financeiro .financeiro-dashboard .btn-financeiro-filtro:hover {
    transform: translateY(-1px) !important;
    border-color: rgba(112,140,255,.44) !important;
    box-shadow: 0 10px 26px rgba(0,0,0,.16) !important;
}

#pagina-financeiro .financeiro-kpis > *,
#pagina-financeiro .financeiro-kpi,
#pagina-financeiro .financeiro-grafico-card,
#pagina-financeiro .financeiro-ranking-card,
#pagina-financeiro .financeiro-historico {
    background:
        radial-gradient(circle at 100% 0%, rgba(91,124,255,.055), transparent 32%),
        linear-gradient(145deg, #101827 0%, #0c1421 100%) !important;
    border: 1px solid rgba(112,140,255,.15) !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.016), 0 14px 34px rgba(0,0,0,.11) !important;
}

#pagina-financeiro .financeiro-kpis > *:hover,
#pagina-financeiro .financeiro-kpi:hover {
    border-color: rgba(112,140,255,.27) !important;
}

#pagina-financeiro .financeiro-abas {
    background: rgba(10,15,27,.78) !important;
    border-color: rgba(112,140,255,.16) !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.015) !important;
}

#pagina-financeiro .financeiro-aba.ativo {
    background: linear-gradient(135deg, rgba(79,124,255,.18), rgba(139,92,246,.15)) !important;
    border-color: rgba(104,113,255,.42) !important;
    color: #f2f5ff !important;
    box-shadow: inset 0 -2px 0 #657bff, 0 8px 20px rgba(91,124,255,.08) !important;
}

#pagina-financeiro .financeiro-aba:not(.ativo):hover {
    background: rgba(91,124,255,.06) !important;
    color: #dce4ff !important;
}

#pagina-financeiro .financeiro-dashboard h2,
#pagina-financeiro .financeiro-dashboard h3,
#pagina-financeiro .financeiro-dashboard strong {
    color: #f3f6ff;
}

#pagina-financeiro .financeiro-dashboard .financeiro-subtitulo,
#pagina-financeiro .financeiro-dashboard p {
    color: #929db4;
}

@media (max-width: 900px) {
    #pagina-financeiro .financeiro-filtros {
        padding: 13px !important;
    }
}`;
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", aplicarRefinoVisualFinanceiro, { once: true });
    } else {
        aplicarRefinoVisualFinanceiro();
    }
})();

/* EasyGend — reconstrução visual da aba Visão geral conforme referência */
(() => {
    const STYLE_ID = "easygend-financeiro-visao-referencia";
    function aplicarLayoutReferencia() {
        let style = document.getElementById(STYLE_ID);
        if (!style) {
            style = document.createElement("style");
            style.id = STYLE_ID;
            document.head.appendChild(style);
        }
        style.textContent = `
/* EasyGend — Visão Geral Financeiro: composição baseada na referência aprovada */
#pagina-financeiro .financeiro-dashboard {
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    overflow: visible !important;
}

#pagina-financeiro .financeiro-dashboard > .financeiro-dashboard-topo,
#pagina-financeiro .financeiro-dashboard > .financeiro-cabecalho,
#pagina-financeiro .financeiro-dashboard > header {
    display: none !important;
}

/* Filtros deixam de ser um painel horizontal gigante e viram um cartão de período */
#pagina-financeiro .financeiro-filtros {
    position: absolute !important;
    top: 0 !important;
    right: 0 !important;
    width: min(345px, 38vw) !important;
    min-height: 70px !important;
    padding: 12px 14px !important;
    display: grid !important;
    grid-template-columns: 1fr 1fr !important;
    gap: 7px 10px !important;
    border-radius: 15px !important;
    background: linear-gradient(145deg,#101827,#0b1220) !important;
    border: 1px solid rgba(112,140,255,.18) !important;
    box-shadow: 0 18px 42px rgba(0,0,0,.22) !important;
    z-index: 2 !important;
}

#pagina-financeiro .financeiro-filtros .financeiro-filtro-profissional,
#pagina-financeiro .financeiro-filtros select,
#pagina-financeiro .financeiro-filtros button {
    display: none !important;
}

#pagina-financeiro .financeiro-filtros > * {
    min-width: 0 !important;
}

#pagina-financeiro .financeiro-filtros label {
    font-size: 9px !important;
    margin-bottom: 2px !important;
    letter-spacing: .08em !important;
}

#pagina-financeiro .financeiro-filtros input {
    min-height: 30px !important;
    padding: 4px 7px !important;
    border: 0 !important;
    background: transparent !important;
    font-size: 13px !important;
    box-shadow: none !important;
}

/* Barra de abas longa, compacta e destacada */
#pagina-financeiro .financeiro-abas {
    width: min(850px, calc(100% - 370px)) !important;
    min-height: 56px !important;
    padding: 5px !important;
    border-radius: 15px !important;
    background: linear-gradient(145deg,rgba(14,22,37,.96),rgba(9,15,27,.96)) !important;
    box-shadow: 0 14px 34px rgba(0,0,0,.16) !important;
}

#pagina-financeiro .financeiro-aba {
    min-height: 44px !important;
    padding: 0 25px !important;
    border-radius: 11px !important;
}

#pagina-financeiro .financeiro-aba.ativo {
    background: linear-gradient(135deg,#3478ff 0%,#5967ff 48%,#8b32ff 100%) !important;
    border-color: rgba(112,132,255,.60) !important;
    box-shadow: 0 8px 24px rgba(91,92,255,.23) !important;
}

/* KPIs: quatro cartões independentes como na referência */
#pagina-financeiro .financeiro-kpis {
    margin-top: 24px !important;
    gap: 14px !important;
}

#pagina-financeiro .financeiro-kpis > *,
#pagina-financeiro .financeiro-kpi {
    min-height: 132px !important;
    border-radius: 15px !important;
    padding: 20px 20px 18px 92px !important;
    position: relative !important;
    background: linear-gradient(145deg,#111a2b,#0b1220) !important;
    border: 1px solid rgba(112,140,255,.17) !important;
    box-shadow: 0 18px 38px rgba(0,0,0,.17) !important;
}

#pagina-financeiro .financeiro-kpis > *::before,
#pagina-financeiro .financeiro-kpi::before {
    content: "$";
    position: absolute;
    left: 20px;
    top: 20px;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: #dfe7ff;
    font-size: 21px;
    font-weight: 850;
    background: linear-gradient(145deg,rgba(52,120,255,.88),rgba(111,67,255,.72));
    border: 1px solid rgba(130,155,255,.30);
    box-shadow: 0 10px 24px rgba(70,93,255,.16);
}

#pagina-financeiro .financeiro-kpis > *:nth-child(2)::before { content: "◇"; }
#pagina-financeiro .financeiro-kpis > *:nth-child(3)::before { content: "◎"; }
#pagina-financeiro .financeiro-kpis > *:nth-child(4)::before { content: "◷"; }

#pagina-financeiro .financeiro-kpis .valor,
#pagina-financeiro .financeiro-kpi .valor {
    font-size: clamp(25px,2vw,33px) !important;
    line-height: 1.05 !important;
}

/* Gráfico e ranking */
#pagina-financeiro .financeiro-graficos,
#pagina-financeiro .financeiro-dashboard-grid {
    gap: 14px !important;
}

#pagina-financeiro .financeiro-grafico-card,
#pagina-financeiro .financeiro-ranking-card {
    border-radius: 15px !important;
    background: linear-gradient(145deg,#101827,#0b1220) !important;
    border: 1px solid rgba(112,140,255,.15) !important;
    box-shadow: 0 18px 40px rgba(0,0,0,.16) !important;
}

/* Barras de ranking em azul/violeta */
#pagina-financeiro .financeiro-ranking-card [style*="width"],
#pagina-financeiro .financeiro-ranking [style*="width"] {
    background: linear-gradient(90deg,#3478ff,#5d72ff 55%,#45c2ff) !important;
}

/* Cartões analíticos inferiores */
#pagina-financeiro .financeiro-insights,
#pagina-financeiro .financeiro-destaques,
#pagina-financeiro .financeiro-resumos {
    display: grid !important;
    grid-template-columns: repeat(3,minmax(0,1fr)) !important;
    gap: 14px !important;
    margin-top: 14px !important;
}

#pagina-financeiro .financeiro-insights > *,
#pagina-financeiro .financeiro-destaques > *,
#pagina-financeiro .financeiro-resumos > * {
    min-height: 128px !important;
    border-radius: 15px !important;
    background: linear-gradient(145deg,#101827,#0b1220) !important;
    border: 1px solid rgba(112,140,255,.15) !important;
    box-shadow: 0 16px 36px rgba(0,0,0,.14) !important;
}

@media (max-width: 1100px) {
    #pagina-financeiro .financeiro-filtros {
        position: static !important;
        width: 100% !important;
        margin: 0 0 14px !important;
    }
    #pagina-financeiro .financeiro-abas {
        width: 100% !important;
    }
}
`;
    }
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", aplicarLayoutReferencia, { once: true });
    } else {
        aplicarLayoutReferencia();
    }
})();

/* EasyGend — composição V2 fiel à referência aprovada */
(() => {
    const id = "easygend-financeiro-referencia-v2-css";
    if (!document.getElementById(id)) {
        const style = document.createElement("style");
        style.id = id;
        style.textContent = `
#pagina-financeiro{position:relative!important;}
#pagina-financeiro>.admin-topo{padding-right:390px!important;min-height:96px!important;margin-bottom:22px!important;}
#easygend-financeiro-periodo{
    position:absolute!important;top:0!important;right:0!important;width:345px!important;z-index:20!important;
}
.fin-periodo-resumo-btn{
    width:100%!important;min-height:70px!important;padding:12px 16px!important;display:flex!important;align-items:center!important;
    gap:12px!important;border:1px solid rgba(112,140,255,.18)!important;border-radius:15px!important;
    background:linear-gradient(145deg,#111a2c,#0b1220)!important;color:#eef3ff!important;
    box-shadow:0 18px 42px rgba(0,0,0,.23)!important;cursor:pointer!important;
}
.fin-periodo-calendario{
    width:22px!important;height:22px!important;flex:0 0 22px!important;display:grid!important;place-items:center!important;color:#91a4ff!important;
}
.fin-periodo-calendario svg{
    width:22px!important;height:22px!important;display:block!important;fill:none!important;stroke:currentColor!important;stroke-width:1.7!important;stroke-linecap:round!important;stroke-linejoin:round!important;
}
.fin-periodo-textos{display:flex!important;flex:1!important;flex-direction:column!important;align-items:flex-start!important;gap:3px!important;}
.fin-periodo-textos>small{font-size:10px!important;color:#8794ad!important;font-weight:700!important;}
.fin-periodo-datas{display:flex!important;align-items:center!important;gap:8px!important;width:100%!important;}
.fin-periodo-datas input{
    width:112px!important;border:0!important;background:transparent!important;color:#f6f8ff!important;padding:0!important;
    min-height:22px!important;font:700 13px system-ui,-apple-system,sans-serif!important;box-shadow:none!important;
}
.fin-periodo-datas i{color:#7888a8!important;font-style:normal!important;}
.fin-periodo-seta{font-size:18px!important;color:#8e9bb5!important;}
.fin-periodo-popover{
    margin-top:8px!important;padding:14px!important;border:1px solid rgba(112,140,255,.18)!important;border-radius:14px!important;
    background:#0c1423!important;box-shadow:0 22px 50px rgba(0,0,0,.35)!important;
}
.fin-periodo-popover label{display:block!important;margin-bottom:7px!important;color:#8995ad!important;font-size:10px!important;font-weight:800!important;text-transform:uppercase!important;}
.fin-periodo-popover select{
    width:100%!important;min-height:42px!important;border-radius:10px!important;border:1px solid rgba(112,140,255,.18)!important;
    background:#101a2b!important;color:#eef3ff!important;padding:0 12px!important;
}
.fin-periodo-acoes{display:grid!important;grid-template-columns:1fr 1fr!important;gap:8px!important;margin-top:10px!important;}
.fin-periodo-acoes button{min-height:40px!important;border-radius:10px!important;}
#fin-aplicar-filtro{background:linear-gradient(135deg,#3478ff,#704fff 58%,#8b32ff)!important;color:#fff!important;border:0!important;}
#fin-limpar-filtro{background:#121c2e!important;color:#c8d2e8!important;border:1px solid rgba(112,140,255,.18)!important;}

.easygend-financeiro-nav{
    width:min(850px,calc(100% - 370px))!important;min-height:58px!important;margin:0 0 24px!important;padding:5px!important;
    display:grid!important;grid-template-columns:repeat(5,max-content)!important;justify-content:space-between!important;
    background:linear-gradient(145deg,#111a2b,#0a1120)!important;border-color:rgba(112,140,255,.18)!important;
}
.easygend-financeiro-aba{min-height:46px!important;padding:0 24px!important;border-radius:11px!important;}
.easygend-financeiro-aba.ativa{
    color:#fff!important;background:linear-gradient(135deg,#3478ff 0%,#5d62ff 52%,#8b32ff 100%)!important;
    border-color:rgba(122,135,255,.65)!important;box-shadow:0 8px 25px rgba(84,76,255,.24)!important;
}
.easygend-financeiro-aba.ativa::after{display:none!important;}

#pagina-financeiro .financeiro-resumo{margin:0!important;}
#pagina-financeiro .financeiro-grafico-card{padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;}
#pagina-financeiro .financeiro-dashboard-v2{padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important;}

#pagina-financeiro .financeiro-kpis{
    display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important;margin:0 0 14px!important;
}
#pagina-financeiro .financeiro-kpi{
    min-height:132px!important;padding:20px!important;display:grid!important;grid-template-columns:58px 1fr!important;align-items:start!important;gap:14px!important;
    border-radius:15px!important;background:linear-gradient(145deg,#111a2b,#0b1220)!important;border:1px solid rgba(112,140,255,.17)!important;
    box-shadow:0 18px 38px rgba(0,0,0,.17)!important;
}
#pagina-financeiro .financeiro-kpi::before{display:none!important;}
.fin-kpi-icone{
    width:54px!important;height:54px!important;border-radius:50%!important;display:grid!important;place-items:center!important;
    background:linear-gradient(145deg,#3478ff,#604cff 65%,#7739d8)!important;box-shadow:0 10px 24px rgba(70,93,255,.18)!important;
}
.fin-kpi-icone svg{width:27px!important;height:27px!important;fill:none!important;stroke:#dfe7ff!important;stroke-width:1.7!important;stroke-linecap:round!important;stroke-linejoin:round!important;}
#pagina-financeiro .financeiro-kpi>div{min-width:0!important;}
#pagina-financeiro .financeiro-kpi small{display:block!important;color:#a4aec2!important;font-size:12px!important;font-weight:500!important;text-transform:none!important;letter-spacing:0!important;margin-bottom:5px!important;}
#pagina-financeiro .financeiro-kpi strong{display:block!important;color:#fff!important;font-size:clamp(25px,2vw,32px)!important;line-height:1.05!important;white-space:nowrap!important;}
#pagina-financeiro .financeiro-kpi div>span{display:block!important;margin-top:8px!important;color:#27c86f!important;font-size:11px!important;}
#pagina-financeiro .financeiro-kpi:nth-child(4) div>span{color:#8f9ab0!important;}

.financeiro-grade-principal{display:grid!important;grid-template-columns:minmax(0,1.8fr) minmax(330px,.95fr)!important;gap:14px!important;}
#pagina-financeiro .financeiro-painel{
    padding:20px!important;border-radius:15px!important;background:linear-gradient(145deg,#101827,#0b1220)!important;
    border:1px solid rgba(112,140,255,.15)!important;box-shadow:0 18px 40px rgba(0,0,0,.16)!important;
}
#pagina-financeiro .financeiro-painel header{margin-bottom:16px!important;}
#pagina-financeiro .financeiro-painel header strong{display:block!important;font-size:16px!important;color:#f5f7ff!important;}
#pagina-financeiro .financeiro-painel header span{display:block!important;margin-top:4px!important;font-size:11px!important;color:#8f9ab0!important;}
#pagina-financeiro .financeiro-canvas-wrap{height:255px!important;}

#pagina-financeiro .financeiro-servico-item{display:grid!important;grid-template-columns:1fr auto!important;gap:5px 12px!important;margin-bottom:12px!important;}
#pagina-financeiro .financeiro-servico-item strong{font-size:12px!important;}
#pagina-financeiro .financeiro-servico-item span{font-size:11px!important;color:#99a5bc!important;}
#pagina-financeiro .financeiro-servico-barra{grid-column:1/-1!important;height:7px!important;border-radius:99px!important;background:#162137!important;overflow:hidden!important;}
#pagina-financeiro .financeiro-servico-barra i{display:block!important;height:100%!important;border-radius:99px!important;background:linear-gradient(90deg,#3478ff,#5b68ff 58%,#45c2ff)!important;}
#pagina-financeiro .financeiro-insight{margin-top:10px!important;padding-top:10px!important;border-top:1px solid rgba(112,140,255,.12)!important;color:#8995ad!important;font-size:11px!important;}

.financeiro-destaques-v2{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important;margin-top:14px!important;}
.financeiro-destaque-card{
    position:relative!important;min-height:126px!important;padding:20px!important;display:grid!important;grid-template-columns:50px 1fr!important;gap:14px!important;
    border-radius:15px!important;background:linear-gradient(145deg,#101827,#0b1220)!important;border:1px solid rgba(112,140,255,.15)!important;
    box-shadow:0 16px 36px rgba(0,0,0,.14)!important;
}
.fin-destaque-icone{width:46px!important;height:46px!important;border-radius:50%!important;display:grid!important;place-items:center!important;background:#17284d!important;color:#6590ff!important;font-size:20px!important;}
.financeiro-destaque-card strong{display:block!important;color:#f5f7ff!important;font-size:13px!important;}
.financeiro-destaque-card small{display:block!important;color:#8f9ab0!important;font-size:11px!important;margin:3px 0 10px!important;}
.financeiro-destaque-card b{display:block!important;color:#fff!important;font-size:16px!important;}
.financeiro-destaque-card div>span{display:block!important;color:#fff!important;font-size:15px!important;font-weight:700!important;margin-top:2px!important;}
.financeiro-destaque-card em{
    position:absolute!important;right:16px!important;bottom:16px!important;padding:5px 10px!important;border-radius:99px!important;
    background:rgba(91,124,255,.12)!important;color:#7793ff!important;font-size:10px!important;font-style:normal!important;
}

@media(max-width:1180px){
    #pagina-financeiro>.admin-topo{padding-right:0!important;}
    #easygend-financeiro-periodo{position:relative!important;top:auto!important;right:auto!important;width:100%!important;margin-bottom:14px!important;}
    .easygend-financeiro-nav{width:100%!important;display:flex!important;justify-content:flex-start!important;}
    #pagina-financeiro .financeiro-kpis{grid-template-columns:repeat(2,minmax(0,1fr))!important;}
}
@media(max-width:820px){
    .financeiro-grade-principal{grid-template-columns:1fr!important;}
    .financeiro-destaques-v2{grid-template-columns:1fr!important;}
    #pagina-financeiro .financeiro-kpis{grid-template-columns:1fr!important;}
}

/* EasyGend — KPIs desktop: regra única e limpa */
@media (min-width:1181px){
    #pagina-financeiro .financeiro-kpis{
        display:grid!important;
        grid-template-columns:repeat(4,minmax(0,1fr))!important;
        gap:12px!important;
        margin:0 0 14px!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi{
        min-width:0!important;
        min-height:96px!important;
        height:96px!important;
        padding:10px 12px!important;
        display:grid!important;
        grid-template-columns:40px minmax(0,1fr) 40px!important;
        grid-template-rows:1fr!important;
        align-items:center!important;
        column-gap:7px!important;
        position:relative!important;
        overflow:visible!important;
        border-radius:14px!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi::before{
        display:none!important;
        content:none!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > .fin-kpi-icone{
        grid-column:1!important;
        grid-row:1!important;
        width:40px!important;
        height:40px!important;
        min-width:40px!important;
        margin:0!important;
        align-self:center!important;
        justify-self:center!important;
        border-radius:50%!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > .fin-kpi-icone svg{
        width:20px!important;
        height:20px!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > div{
        grid-column:2!important;
        grid-row:1!important;
        width:100%!important;
        min-width:0!important;
        max-width:none!important;
        margin:0!important;
        padding:0!important;
        align-self:center!important;
        justify-self:stretch!important;
        text-align:center!important;
        transform:none!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > div > small{
        display:block!important;
        margin:0 0 3px!important;
        padding:0!important;
        font-size:10px!important;
        line-height:1.1!important;
        text-align:center!important;
        white-space:normal!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > div > strong{
        display:block!important;
        width:100%!important;
        max-width:none!important;
        margin:0!important;
        padding:0!important;
        font-size:23px!important;
        line-height:1.05!important;
        letter-spacing:-.02em!important;
        text-align:center!important;
        white-space:nowrap!important;
        overflow:visible!important;
        text-overflow:clip!important;
        transform:none!important;
    }

    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > div > span{
        display:block!important;
        margin:5px 0 0!important;
        padding:0!important;
        font-size:9px!important;
        line-height:1.1!important;
        text-align:center!important;
        white-space:nowrap!important;
    }

    #pagina-financeiro #fin-kpi-atendimentos{
        font-size:24px!important;
    }
}

@media (max-width:1320px) and (min-width:1181px){
    #pagina-financeiro .financeiro-kpis > .financeiro-kpi{
        grid-template-columns:36px minmax(0,1fr) 36px!important;
        column-gap:5px!important;
        padding:9px 8px!important;
        height:92px!important;
        min-height:92px!important;
    }
    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > .fin-kpi-icone{
        width:36px!important;
        height:36px!important;
        min-width:36px!important;
    }
    #pagina-financeiro .financeiro-kpis > .financeiro-kpi > div > strong{
        font-size:20px!important;
    }
    #pagina-financeiro #fin-kpi-atendimentos{
        font-size:22px!important;
    }
}
`;
        document.head.appendChild(style);
    }
})();

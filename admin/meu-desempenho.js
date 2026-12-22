(function () {
    "use strict";

    const supabase =
        (
            typeof supabaseV2 !== "undefined" &&
            supabaseV2
        )
            ? supabaseV2
            : (
                window.supabaseClient ||
                null
            );

    let carregando = false;
    let dadosMes = [];
    let dadosLista = [];
    let versaoLista = 0;
    let profissionalAtual = null;
    let servicosPorAgendamento = {};

    function moeda(valor) {
        return Number(valor || 0).toLocaleString(
            "pt-BR",
            {
                style: "currency",
                currency: "BRL"
            }
        );
    }

    function escapar(valor) {
        return String(valor ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function contexto() {
        return (
            window.contextoSaaS ||
            window.contextoSaas ||
            window.ContextoSaas ||
            null
        );
    }

    function papelAtual() {
        try {
            const ctx = contexto();

            if (
                ctx &&
                typeof ctx.obterPapel === "function"
            ) {
                return String(
                    ctx.obterPapel() || ""
                ).toLowerCase();
            }
        } catch (_) {}

        return "";
    }

    function barbeariaIdAtual() {
        const ctx = contexto();

        for (
            const nome of [
                "obterBarbeariaId",
                "obterBarbeariaID",
                "getBarbeariaId"
            ]
        ) {
            try {
                if (
                    ctx &&
                    typeof ctx[nome] === "function"
                ) {
                    const valor = ctx[nome]();

                    if (valor) {
                        return String(valor);
                    }
                }
            } catch (_) {}
        }

        try {
            const id =
                window.adminApp
                    ?.obterBarbeariaId
                    ?.();

            if (id) {
                return String(id);
            }
        } catch (_) {}

        return "";
    }

    async function profissionalLogado(
        barbeariaId
    ) {
        const {
            data: usuarioData,
            error: usuarioErro
        } = await supabase.auth.getUser();

        if (usuarioErro) {
            throw usuarioErro;
        }

        const userId =
            usuarioData?.user?.id;

        if (!userId) {
            throw new Error(
                "Usuário não autenticado."
            );
        }

        const {
            data,
            error
        } = await supabase
            .from("profissionais")
            .select("id,nome")
            .eq(
                "barbearia_id",
                barbeariaId
            )
            .eq(
                "auth_user_id",
                userId
            )
            .eq(
                "ativo",
                true
            )
            .maybeSingle();

        if (error) {
            throw error;
        }

        if (!data?.id) {
            throw new Error(
                "Seu login não está vinculado a um profissional ativo."
            );
        }

        return data;
    }

    async function buscarServicosDosAgendamentos(linhas) {
        const mapa = {};
        for(let i=0;i<linhas.length;i+=40) {
            const ids = linhas.slice(i,i+40).map(a=>a.id);
            for(let offset=0;;) {
                const {data,error}=await supabase.from("agendamento_servicos")
                    .select("agendamento_id,nome_servico,preco,adicional")
                    .in("agendamento_id",ids).order("nome_servico").order("id")
                    .range(offset,offset+499);
                if(error) throw error;
                if(!data?.length) break;
                for (const servico of data) (mapa[servico.agendamento_id]??=[]).push(servico);
                offset+=data.length;
            }
        }
        return mapa;
    }

    function nomeClienteDoAgendamento(agendamento) {
        return agendamento.cliente_nome || 'Cliente';
    }

    function nomesServicosDoAgendamento(
        agendamento
    ) {
        const lista =
            servicosPorAgendamento[
                agendamento.id
            ] || [];

        if (!lista.length) {
            return "Serviço não informado";
        }

        return lista
            .map(
                servico =>
                    servico.nome_servico
            )
            .filter(Boolean)
            .join(", ");
    }


    function garantirInterfaceCompacta() {
        const pagina =
            document.getElementById(
                "pagina-meu-desempenho"
            );

        if (!pagina) {
            return;
        }

        const lista =
            document.getElementById(
                "profissional-desempenho-lista"
            );

        if (!lista) {
            return;
        }

        const card =
            lista.closest(".card-admin");

        if (!card) {
            return;
        }

        if (
            !document.getElementById(
                "meu-desempenho-filtros"
            )
        ) {
            const filtros =
                document.createElement("div");

            filtros.id =
                "meu-desempenho-filtros";

            filtros.innerHTML = `
                <div class="meu-desempenho-filtros">
                    <div class="meu-desempenho-botoes">
                        <button
                            type="button"
                            class="meu-desempenho-periodo ativo"
                            data-periodo="proximos"
                        >
                            Próximos
                        </button>

                        <button
                            type="button"
                            class="meu-desempenho-periodo"
                            data-periodo="hoje"
                        >
                            Hoje
                        </button>

                        <button
                            type="button"
                            class="meu-desempenho-periodo"
                            data-periodo="7dias"
                        >
                            7 dias
                        </button>

                        <button
                            type="button"
                            class="meu-desempenho-periodo"
                            data-periodo="30dias"
                        >
                            30 dias
                        </button>

                        <button
                            type="button"
                            class="meu-desempenho-periodo"
                            data-periodo="concluidos"
                        >
                            Concluídos
                        </button>

                        <button
                            type="button"
                            class="meu-desempenho-periodo"
                            data-periodo="mes"
                        >
                            Este mês
                        </button>
                    </div>

                    <div class="meu-desempenho-busca-linha">
                        <input
                            id="meu-desempenho-busca"
                            type="search"
                            placeholder="Buscar cliente, serviço, data, horário ou status..."
                            autocomplete="off"
                        >
                    </div>

                    <div class="meu-desempenho-datas">
                        <div class="meu-desempenho-data-campo">
                            <label for="meu-desempenho-data-especifica">
                                Data específica
                            </label>

                            <input
                                id="meu-desempenho-data-especifica"
                                type="date"
                            >
                        </div>

                        <div class="meu-desempenho-data-campo">
                            <label for="meu-desempenho-data-inicio">
                                De
                            </label>

                            <input
                                id="meu-desempenho-data-inicio"
                                type="date"
                            >
                        </div>

                        <div class="meu-desempenho-data-campo">
                            <label for="meu-desempenho-data-fim">
                                Até
                            </label>

                            <input
                                id="meu-desempenho-data-fim"
                                type="date"
                            >
                        </div>

                        <button
                            id="meu-desempenho-aplicar-datas"
                            type="button"
                            class="meu-desempenho-periodo"
                        >
                            Aplicar período
                        </button>

                        <button
                            id="meu-desempenho-limpar-datas"
                            type="button"
                            class="meu-desempenho-periodo"
                        >
                            Limpar
                        </button>
                    </div>
                </div>
            `;

            lista.parentNode.insertBefore(
                filtros,
                lista
            );
        }

        if (
            !document.getElementById(
                "meu-desempenho-estilos"
            )
        ) {
            const style =
                document.createElement("style");

            style.id =
                "meu-desempenho-estilos";

            style.textContent = `
                .meu-desempenho-filtros {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 14px;
                    flex-wrap: wrap;
                    margin: 18px 0 14px;
                }

                .meu-desempenho-botoes {
                    display: flex;
                    gap: 8px;
                    flex-wrap: wrap;
                }

                .meu-desempenho-periodo {
                    border: 1px solid var(--borda, #2a2d31);
                    background: transparent;
                    color: inherit;
                    border-radius: 10px;
                    padding: 9px 13px;
                    cursor: pointer;
                    font: inherit;
                    font-size: 13px;
                }

                .meu-desempenho-periodo.ativo {
                    background: var(--cor-primaria, #e51c2a);
                    border-color: var(--cor-primaria, #e51c2a);
                    color: #fff;
                }

                .meu-desempenho-busca-linha {
                    display: flex;
                    width: 100%;
                    justify-content: flex-end;
                }

                #meu-desempenho-busca {
                    min-width: 260px;
                    width: 100%;
                    max-width: 390px;
                    border: 1px solid var(--borda, #2a2d31);
                    background: transparent;
                    color: inherit;
                    border-radius: 10px;
                    padding: 10px 12px;
                    outline: none;
                    font: inherit;
                }

                .meu-desempenho-datas {
                    width: 100%;
                    display: flex;
                    align-items: end;
                    gap: 10px;
                    flex-wrap: wrap;
                    padding-top: 2px;
                }

                .meu-desempenho-data-campo {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }

                .meu-desempenho-data-campo label {
                    font-size: 11px;
                    text-transform: uppercase;
                    letter-spacing: .04em;
                    opacity: .65;
                }

                .meu-desempenho-data-campo input {
                    border: 1px solid var(--borda, #2a2d31);
                    background: transparent;
                    color: inherit;
                    border-radius: 10px;
                    padding: 9px 11px;
                    outline: none;
                    font: inherit;
                }

                .meu-desempenho-tabela-wrap {
                    width: 100%;
                    overflow-x: auto;
                    border: 1px solid var(--borda, #2a2d31);
                    border-radius: 12px;
                }

                .meu-desempenho-tabela {
                    width: 100%;
                    border-collapse: collapse;
                    min-width: 900px;
                }

                .meu-desempenho-tabela th,
                .meu-desempenho-tabela td {
                    text-align: left;
                    padding: 12px 14px;
                    border-bottom: 1px solid var(--borda, #2a2d31);
                    font-size: 13px;
                    white-space: nowrap;
                }

                .meu-desempenho-tabela th {
                    opacity: .65;
                    font-size: 11px;
                    text-transform: uppercase;
                    letter-spacing: .04em;
                }

                .meu-desempenho-tabela tr:last-child td {
                    border-bottom: 0;
                }

                .meu-desempenho-status {
                    display: inline-flex;
                    align-items: center;
                    border-radius: 999px;
                    padding: 5px 9px;
                    background: rgba(255,255,255,.06);
                    font-size: 12px;
                }

                .meu-desempenho-vazio {
                    padding: 28px 12px;
                    text-align: center;
                    opacity: .65;
                }

                @media (max-width: 720px) {
                    #meu-desempenho-busca {
                        max-width: none;
                        min-width: 100%;
                    }
                }
            `;

            document.head.appendChild(
                style
            );
        }

        document
            .querySelectorAll(
                ".meu-desempenho-periodo"
            )
            .forEach(function (botao) {
                botao.onclick =
                    function () {
                        document
                            .querySelectorAll(
                                ".meu-desempenho-periodo"
                            )
                            .forEach(
                                b =>
                                    b.classList.remove(
                                        "ativo"
                                    )
                            );

                        botao.classList.add("ativo");
                        for (const id of ["especifica","inicio","fim"]) {
                            const campo=document.getElementById("meu-desempenho-data-"+id);
                            if(campo) campo.value="";
                        }

                        atualizarLista();
                    };
            });

        const busca =
            document.getElementById(
                "meu-desempenho-busca"
            );

        if (busca) {
            busca.oninput =
                renderizarLista;
        }

        const dataEspecifica =
            document.getElementById(
                "meu-desempenho-data-especifica"
            );

        const dataInicio =
            document.getElementById(
                "meu-desempenho-data-inicio"
            );

        const dataFim =
            document.getElementById(
                "meu-desempenho-data-fim"
            );

        const aplicarDatas =
            document.getElementById(
                "meu-desempenho-aplicar-datas"
            );

        const limparDatas =
            document.getElementById(
                "meu-desempenho-limpar-datas"
            );

        if (dataEspecifica) {
            dataEspecifica.onchange =
                function () {
                    if (
                        dataEspecifica.value
                    ) {
                        if (dataInicio) {
                            dataInicio.value = "";
                        }

                        if (dataFim) {
                            dataFim.value = "";
                        }
                    }

                    atualizarLista();
                };
        }

        if (aplicarDatas) {
            aplicarDatas.onclick =
                function () {
                    if (
                        dataInicio?.value &&
                        dataFim?.value &&
                        dataInicio.value >
                        dataFim.value
                    ) {
                        alert(
                            "A data inicial não pode ser maior que a data final."
                        );

                        return;
                    }

                    if (
                        dataEspecifica
                    ) {
                        dataEspecifica.value = "";
                    }

                    atualizarLista();
                };
        }

        if (limparDatas) {
            limparDatas.onclick =
                function () {
                    if (dataEspecifica) {
                        dataEspecifica.value = "";
                    }

                    if (dataInicio) {
                        dataInicio.value = "";
                    }

                    if (dataFim) {
                        dataFim.value = "";
                    }

                    atualizarLista();
                };
        }
    }

    function periodoSelecionado() {
        return (
            document.querySelector(
                ".meu-desempenho-periodo.ativo"
            )?.dataset.periodo ||
            "proximos"
        );
    }

    function intervaloLista() {
        const datas=window.financeiroDatasSaaS;
        const data=id=>document.getElementById('meu-desempenho-data-'+id)?.value;
        const unico=data('especifica'), inicio=data('inicio'), fim=data('fim');
        if (unico) return datas.periodoDatasParaIso(unico,unico);
        if (inicio || fim) {
            if(inicio && fim && inicio>fim) throw Error('Datas inválidas');
            const de=inicio || fim.slice(0,7)+'-01';
            const ate=fim || new Date(Date.UTC(Number(de.slice(0,4)),Number(de.slice(5,7)),0)).toISOString().slice(0,10);
            return datas.periodoDatasParaIso(de,ate);
        }
        const periodo=periodoSelecionado();
        const dias={hoje:1,'7dias':7,'30dias':30}[periodo];
        if(!dias) return datas.limitesMesBarbearia();
        const hoje=datas.dataHojeBarbearia();
        const ultimo=new Date(hoje+'T00:00:00Z');
        ultimo.setUTCDate(ultimo.getUTCDate()+dias-1);
        return datas.periodoDatasParaIso(hoje,ultimo.toISOString().slice(0,10));
    }

    async function atualizarLista() {
        const versao=++versaoLista;
        const loja=barbeariaIdAtual(), prof=profissionalAtual?.id;
        const valido=()=>versao===versaoLista && papelAtual()==='profissional' &&
            loja===barbeariaIdAtual() && prof===profissionalAtual?.id;
        const lista=document.getElementById('profissional-desempenho-lista');
        if (!lista || !prof || !valido()) return;
        lista.textContent='Carregando atendimentos…';
        dadosLista=[];
        try {
            const datas=window.financeiroDatasSaaS, mes=datas.limitesMesBarbearia();
            const periodo=intervaloLista();
            let linhas=periodo.inicio===mes.inicio && periodo.fim===mes.fim
                ? dadosMes : await datas.listarPeriodo(loja,periodo,prof);
            if(!valido()) return;
            const personalizado=['especifica','inicio','fim'].some(id=>
                document.getElementById('meu-desempenho-data-'+id)?.value);
            if(!personalizado && periodoSelecionado()==='proximos')
                linhas=linhas.filter(a=>new Date(a.inicio)>=new Date() && !['cancelado','concluido'].includes(a.status));
            if(!personalizado && periodoSelecionado()==='concluidos')
                linhas=linhas.filter(a=>a.status==='concluido');
            const servicos=await buscarServicosDosAgendamentos(linhas);
            if(!valido()) return;
            servicosPorAgendamento=servicos;
            dadosLista=[...linhas].reverse();
            renderizarLista();
        } catch {
            if(valido()) lista.textContent='Não foi possível consultar o período. Confira as datas e tente novamente.';
        }
    }

    function filtrarDados() {
        const busca=String(document.getElementById('meu-desempenho-busca')?.value||'').trim().toLowerCase();
        if (!busca) return dadosLista;
        const fuso=window.fusoHorarioSaaS;
        return dadosLista.filter(item=>[
            nomeClienteDoAgendamento(item),nomesServicosDoAgendamento(item),
            fuso.formatarDataFuso(item.inicio),fuso.formatarHoraFuso(item.inicio),
            item.status,moeda(item.valor_total)
        ].join(' ').toLowerCase().includes(busca));
    }

    function renderizarLista() {
        const lista =
            document.getElementById(
                "profissional-desempenho-lista"
            );

        if (!lista) {
            return;
        }

        const dados =
            filtrarDados();

        if (!dados.length) {
            lista.innerHTML = `
                <div class="meu-desempenho-vazio">
                    Nenhum agendamento encontrado neste filtro.
                </div>
            `;

            return;
        }

        lista.innerHTML = `
            <div class="meu-desempenho-tabela-wrap">
                <table class="meu-desempenho-tabela">
                    <thead>
                        <tr>
                            <th>Data</th>
                            <th>Horário</th>
                            <th>Cliente</th>
                            <th>Serviço</th>
                            <th>Status</th>
                            <th>Valor</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${dados.map(
                            function (item) {
                                const data =
                                    new Date(
                                        item.inicio
                                    );

                                return `
                                    <tr>
                                        <td>
                                            ${escapar(
                                                window.fusoHorarioSaaS.formatarDataFuso(data)
                                            )}
                                        </td>

                                        <td>
                                            ${escapar(
                                                window.fusoHorarioSaaS.formatarHoraFuso(data)
                                            )}
                                        </td>

                                        <td>
                                            ${escapar(
                                                nomeClienteDoAgendamento(
                                                    item
                                                )
                                            )}
                                        </td>

                                        <td>
                                            ${escapar(
                                                nomesServicosDoAgendamento(
                                                    item
                                                )
                                            )}
                                        </td>

                                        <td>
                                            <span class="meu-desempenho-status">
                                                ${escapar(
                                                    item.status ||
                                                    "agendado"
                                                )}
                                            </span>
                                        </td>

                                        <td>
                                            <strong>
                                                ${moeda(
                                                    item.valor_total
                                                )}
                                            </strong>
                                        </td>
                                    </tr>
                                `;
                            }
                        ).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    function atualizarResumo() {
        const concluidos =
            dadosMes.filter(
                item =>
                    String(
                        item.status || ""
                    ).toLowerCase() ===
                    "concluido"
            );

        const faturamento = concluidos.reduce(
            (soma,item)=>soma+Math.round(Number(item.valor_total||0)*100),0
        )/100;

        const ticket =
            concluidos.length
                ? faturamento /
                  concluidos.length
                : 0;

        const atendimentos =
            document.getElementById(
                "profissional-desempenho-atendimentos"
            );

        const faturamentoEl =
            document.getElementById(
                "profissional-desempenho-faturamento"
            );

        const ticketEl =
            document.getElementById(
                "profissional-desempenho-ticket"
            );

        if (atendimentos) {
            atendimentos.textContent =
                String(
                    concluidos.length
                );
        }

        if (faturamentoEl) {
            faturamentoEl.textContent =
                moeda(faturamento);
        }

        if (ticketEl) {
            ticketEl.textContent =
                moeda(ticket);
        }
    }

    async function carregar() {
        if (
            carregando ||
            papelAtual() !==
            "profissional"
        ) {
            return;
        }

        const pagina =
            document.getElementById(
                "pagina-meu-desempenho"
            );

        if (!pagina) {
            return;
        }

        carregando = true;

        const lista =
            document.getElementById(
                "profissional-desempenho-lista"
            );

        try {
            if (!supabase) {
                throw new Error(
                    "Cliente Supabase não disponível."
                );
            }

            const barbeariaId =
                barbeariaIdAtual();

            if (!barbeariaId) {
                throw new Error(
                    "Não foi possível identificar a barbearia."
                );
            }

            ++versaoLista;
            profissionalAtual =
                await profissionalLogado(
                    barbeariaId
                );

            const datas=window.financeiroDatasSaaS;
            const linhas=await datas.listarPeriodo(barbeariaId,datas.limitesMesBarbearia(),profissionalAtual.id);
            if (papelAtual()!=="profissional" || barbeariaId!==barbeariaIdAtual()) return;
            dadosMes=linhas;
            garantirInterfaceCompacta();
            const nota=pagina.querySelector(".card-admin-cabecalho .texto-secundario-admin");
            if(nota) nota.textContent="Os indicadores do mês incluem serviços e produtos dos seus atendimentos concluídos. Os filtros abaixo alteram somente a lista.";
            atualizarResumo();
            await atualizarLista();

        } catch (erro) {
            console.error(
                "Erro ao carregar meu desempenho:",
                erro
            );

            if (lista) {
                lista.innerHTML = `
                    <p class="texto-secundario-admin">
                        Não foi possível carregar seu desempenho.
                        Tente novamente em instantes.
                    </p>
                `;
            }
        } finally {
            carregando = false;
        }
    }

    function iniciar() {
        document.addEventListener(
            "click",
            function (evento) {
                const botao =
                    evento.target.closest(
                        '.admin-menu-item[data-pagina="meu-desempenho"]'
                    );

                if (botao) {
                    setTimeout(
                        carregar,
                        0
                    );
                }
            }
        );

        const pagina =
            document.getElementById(
                "pagina-meu-desempenho"
            );

        if (
            pagina &&
            "MutationObserver" in window
        ) {
            const observer =
                new MutationObserver(
                    function () {
                        if (
                            pagina.classList.contains(
                                "ativa"
                            )
                        ) {
                            carregar();
                        }
                    }
                );

            observer.observe(
                pagina,
                {
                    attributes: true,
                    attributeFilter: [
                        "class"
                    ]
                }
            );
        }
    }

    if (
        document.readyState ===
        "loading"
    ) {
        document.addEventListener(
            "DOMContentLoaded",
            iniciar
        );
    } else {
        iniciar();
    }

    window.meuDesempenhoProfissional = {
        carregar,
        renderizarLista
    };
})();

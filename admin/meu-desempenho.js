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
    let profissionalAtual = null;
    let clientesPorId = {};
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

    function inicioMesAtual() {
        const agora = new Date();

        return new Date(
            agora.getFullYear(),
            agora.getMonth(),
            1,
            0,
            0,
            0,
            0
        ).toISOString();
    }

    function inicioProximoMes() {
        const agora = new Date();

        return new Date(
            agora.getFullYear(),
            agora.getMonth() + 1,
            1,
            0,
            0,
            0,
            0
        ).toISOString();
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

    async function buscarClientesDosAgendamentos(
        agendamentos,
        barbeariaId
    ) {
        const ids = [
            ...new Set(
                (agendamentos || [])
                    .map(
                        item =>
                            item.cliente_id
                    )
                    .filter(Boolean)
            )
        ];

        if (!ids.length) {
            return {};
        }

        const {
            data,
            error
        } = await supabase
            .from("clientes_v2")
            .select("id,nome,whatsapp")
            .eq(
                "barbearia_id",
                barbeariaId
            )
            .in(
                "id",
                ids
            );

        if (error) {
            throw error;
        }

        const mapa = {};

        (data || []).forEach(
            function (cliente) {
                mapa[cliente.id] =
                    cliente;
            }
        );

        return mapa;
    }

    async function buscarServicosDosAgendamentos(
        agendamentos
    ) {
        const ids =
            (agendamentos || [])
                .map(
                    item =>
                        item.id
                )
                .filter(Boolean);

        if (!ids.length) {
            return {};
        }

        const {
            data,
            error
        } = await supabase
            .from(
                "agendamento_servicos"
            )
            .select(
                "agendamento_id,nome_servico,preco,adicional"
            )
            .in(
                "agendamento_id",
                ids
            )
            .order(
                "nome_servico",
                {
                    ascending: true
                }
            );

        if (error) {
            throw error;
        }

        const mapa = {};

        (data || []).forEach(
            function (servico) {
                if (
                    !mapa[
                        servico.agendamento_id
                    ]
                ) {
                    mapa[
                        servico.agendamento_id
                    ] = [];
                }

                mapa[
                    servico.agendamento_id
                ].push(
                    servico
                );
            }
        );

        return mapa;
    }

    function nomeClienteDoAgendamento(
        agendamento
    ) {
        return (
            clientesPorId[
                agendamento.cliente_id
            ]?.nome ||
            "Cliente não encontrado"
        );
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

                        botao.classList.add(
                            "ativo"
                        );

                        renderizarLista();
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

                    renderizarLista();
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

                    renderizarLista();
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

                    renderizarLista();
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

    function somenteData(valor) {
        if (!valor) return null;

        const data = new Date(
            `${valor}T00:00:00`
        );

        return Number.isNaN(data.getTime())
            ? null
            : data;
    }

    function fimDoDia(data) {
        const copia = new Date(data);
        copia.setHours(23, 59, 59, 999);
        return copia;
    }

    function inicioDoDia(data) {
        const copia = new Date(data);
        copia.setHours(0, 0, 0, 0);
        return copia;
    }

    function adicionarDias(data, dias) {
        const copia = new Date(data);
        copia.setDate(copia.getDate() + dias);
        return copia;
    }

    function filtrarDados() {
        const agora = new Date();
        const inicioHoje = inicioDoDia(agora);
        const fimHoje = fimDoDia(agora);

        const periodo =
            periodoSelecionado();

        const busca =
            String(
                document.getElementById(
                    "meu-desempenho-busca"
                )?.value || ""
            )
                .trim()
                .toLowerCase();

        const dataEspecifica =
            somenteData(
                document.getElementById(
                    "meu-desempenho-data-especifica"
                )?.value
            );

        const dataInicio =
            somenteData(
                document.getElementById(
                    "meu-desempenho-data-inicio"
                )?.value
            );

        const dataFimBase =
            somenteData(
                document.getElementById(
                    "meu-desempenho-data-fim"
                )?.value
            );

        const dataFim =
            dataFimBase
                ? fimDoDia(dataFimBase)
                : null;

        return dadosMes.filter(
            function (item) {
                const data =
                    new Date(item.inicio);

                const status =
                    String(
                        item.status || ""
                    ).toLowerCase();

                let entra = true;

                if (dataEspecifica) {
                    entra =
                        data >= inicioDoDia(dataEspecifica) &&
                        data <= fimDoDia(dataEspecifica);
                } else if (dataInicio || dataFim) {
                    if (
                        dataInicio &&
                        data < inicioDoDia(dataInicio)
                    ) {
                        entra = false;
                    }

                    if (
                        dataFim &&
                        data > dataFim
                    ) {
                        entra = false;
                    }
                } else if (
                    periodo ===
                    "proximos"
                ) {
                    entra =
                        data >= agora &&
                        status !== "cancelado" &&
                        status !== "concluido";
                } else if (
                    periodo ===
                    "hoje"
                ) {
                    entra =
                        data >= inicioHoje &&
                        data <= fimHoje;
                } else if (
                    periodo ===
                    "7dias"
                ) {
                    entra =
                        data >= inicioHoje &&
                        data <= fimDoDia(
                            adicionarDias(
                                inicioHoje,
                                6
                            )
                        );
                } else if (
                    periodo ===
                    "30dias"
                ) {
                    entra =
                        data >= inicioHoje &&
                        data <= fimDoDia(
                            adicionarDias(
                                inicioHoje,
                                29
                            )
                        );
                } else if (
                    periodo ===
                    "concluidos"
                ) {
                    entra =
                        status ===
                        "concluido";
                }

                if (!entra) {
                    return false;
                }

                if (!busca) {
                    return true;
                }

                const texto = [
                    nomeClienteDoAgendamento(
                        item
                    ),
                    nomesServicosDoAgendamento(
                        item
                    ),
                    data.toLocaleDateString(
                        "pt-BR"
                    ),
                    data.toLocaleTimeString(
                        "pt-BR",
                        {
                            hour: "2-digit",
                            minute: "2-digit"
                        }
                    ),
                    status,
                    moeda(
                        item.valor_total
                    )
                ]
                    .join(" ")
                    .toLowerCase();

                return texto.includes(
                    busca
                );
            }
        );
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
                                                data.toLocaleDateString(
                                                    "pt-BR"
                                                )
                                            )}
                                        </td>

                                        <td>
                                            ${escapar(
                                                data.toLocaleTimeString(
                                                    "pt-BR",
                                                    {
                                                        hour: "2-digit",
                                                        minute: "2-digit"
                                                    }
                                                )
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

        const faturamento =
            concluidos.reduce(
                (soma, item) =>
                    soma +
                    Number(
                        item.valor_total ||
                        0
                    ),
                0
            );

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

            profissionalAtual =
                await profissionalLogado(
                    barbeariaId
                );

            const {
                data,
                error
            } = await supabase
                .from("agendamentos_v2")
                .select(
                    "id,inicio,fim,status,valor_total,cliente_id"
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
                )
                .eq(
                    "profissional_id",
                    profissionalAtual.id
                )
                .gte(
                    "inicio",
                    inicioMesAtual()
                )
                .lt(
                    "inicio",
                    inicioProximoMes()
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

            dadosMes =
                Array.isArray(data)
                    ? data
                    : [];

            const [
                clientes,
                servicos
            ] = await Promise.all([
                buscarClientesDosAgendamentos(
                    dadosMes,
                    barbeariaId
                ),
                buscarServicosDosAgendamentos(
                    dadosMes
                )
            ]);

            clientesPorId =
                clientes || {};

            servicosPorAgendamento =
                servicos || {};

            garantirInterfaceCompacta();
            atualizarResumo();
            renderizarLista();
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

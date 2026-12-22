(function () {

    "use strict";


    function obterBarbeariaId() {

        const barbeariaId =
            window.contextoSaaS?.obterBarbeariaId();

        if (!barbeariaId) {

            throw new Error(
                "Barbearia n\u00e3o identificada no contexto SaaS."
            );

        }

        return barbeariaId;

    }


    let modal = null;

    let agendamentoAtual = null;


    // =====================================================
    // FORMATADORES
    // =====================================================

    function escaparHtml(valor) {

        return String(
            valor ?? ""
        )
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }


    function formatarDinheiro(valor) {

        return Number(
            valor || 0
        ).toLocaleString(
            "pt-BR",
            {
                style: "currency",
                currency: "BRL"
            }
        );

    }


    function formatarDataHora(dataString) {

        if (!dataString) {

            return "\u2014";

        }


        return window.fusoHorarioSaaS
            .formatarDataHoraFuso(
                dataString
            );

    }


    function formatarHora(dataString) {

        if (!dataString) {

            return "\u2014";

        }


        return window.fusoHorarioSaaS
            .formatarHoraFuso(
                dataString
            );

    }


    function formatarWhatsapp(numero) {

        const digitos =
            String(
                numero || ""
            ).replace(
                /\D/g,
                ""
            );


        if (
            digitos.length === 11
        ) {

            return (
                `(${digitos.slice(0, 2)}) ` +
                `${digitos.slice(2, 7)}-` +
                digitos.slice(7)
            );

        }


        if (
            digitos.length === 10
        ) {

            return (
                `(${digitos.slice(0, 2)}) ` +
                `${digitos.slice(2, 6)}-` +
                digitos.slice(6)
            );

        }


        return numero || "\u2014";

    }


    function formatarStatus(status) {

        const nomes = {

            agendado:
                "Agendado",

            confirmado:
                "Confirmado",

            concluido:
                "Conclu\u00eddo",

            cancelado:
                "Cancelado"

        };


        return nomes[status] ||
            status ||
            "\u2014";

    }


    function formatarConfirmacaoStatus(status) {

        const nomes = {
            aguardando: "Aguardando confirmação",
            confirmado: "Confirmado pelo cliente",
            nao_confirmado: "Não confirmado"
        };

        return nomes[status] ||
            "Aguardando confirmação";

    }


    // =====================================================
    // CSS DO MODAL
    // =====================================================

    function adicionarEstilos() {

        if (
            document.querySelector(
                "#estilos-detalhes-agendamento"
            )
        ) {

            return;

        }


        const style =
            document.createElement(
                "style"
            );


        style.id =
            "estilos-detalhes-agendamento";


        style.textContent = `

            .modal-detalhes-agendamento-overlay {
                position: fixed;
                inset: 0;
                z-index: 99999;
                display: none;
                align-items: center;
                justify-content: center;
                padding: 24px;
                background: rgba(0, 0, 0, .68);
                backdrop-filter: blur(5px);
            }

            .modal-detalhes-agendamento-overlay.ativo {
                display: flex;
            }

            .modal-detalhes-agendamento-card {
                width: min(560px, 100%);
                max-height: 90vh;
                overflow-y: auto;
                padding: 26px;
                border: 1px solid var(--cor-borda);
                border-radius: 20px;
                background: var(--cor-superficie);
                color: var(--cor-texto);
                box-shadow: 0 30px 80px rgba(0,0,0,.35);
            }

            .detalhes-agendamento-topo {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 20px;
                margin-bottom: 24px;
            }

            .detalhes-agendamento-topo h2 {
                margin: 6px 0 0;
                font-size: 25px;
                letter-spacing: -.6px;
            }

            .detalhes-agendamento-fechar {
                width: 40px;
                height: 40px;
                flex: 0 0 40px;
                border: 1px solid var(--cor-borda);
                border-radius: 10px;
                background: var(--cor-superficie-2);
                color: var(--cor-texto);
                cursor: pointer;
                font-size: 20px;
            }

            .detalhes-agendamento-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
                margin-bottom: 18px;
            }

            .detalhes-agendamento-item {
                padding: 14px;
                border: 1px solid var(--cor-borda);
                border-radius: 12px;
                background: var(--cor-superficie-2);
            }

            .detalhes-agendamento-item span {
                display: block;
                margin-bottom: 6px;
                color: var(--cor-texto-3);
                font-size: 8px;
                font-weight: 900;
                letter-spacing: .8px;
                text-transform: uppercase;
            }

            .detalhes-agendamento-item strong {
                display: block;
                color: var(--cor-texto);
                font-size: 13px;
                line-height: 1.4;
            }

            .detalhes-agendamento-servicos {
                margin-top: 18px;
                padding: 18px;
                border: 1px solid var(--cor-borda);
                border-radius: 14px;
                background: var(--cor-superficie-2);
            }

            .detalhes-agendamento-servicos h3 {
                margin: 0 0 12px;
                font-size: 15px;
            }

            .detalhes-agendamento-servico {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 16px;
                padding: 11px 0;
                border-bottom: 1px solid var(--cor-borda);
            }

            .detalhes-agendamento-servico:last-child {
                border-bottom: 0;
            }

            .detalhes-agendamento-servico div {
                min-width: 0;
            }

            .detalhes-agendamento-servico strong {
                display: block;
                font-size: 12px;
            }

            .detalhes-agendamento-servico small {
                color: var(--cor-texto-2);
                font-size: 10px;
            }

            .detalhes-agendamento-total {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 20px;
                margin-top: 18px;
                padding-top: 16px;
                border-top: 1px solid var(--cor-borda);
            }

            .detalhes-agendamento-total span {
                color: var(--cor-texto-2);
                font-size: 11px;
            }

            .detalhes-agendamento-total strong {
                font-size: 21px;
            }

            .detalhes-agendamento-status {
                min-height: 20px;
                margin-top: 16px;
                color: var(--cor-texto-2);
                font-size: 11px;
            }

            .detalhes-agendamento-acoes {
                display: flex;
                justify-content: flex-end;
                gap: 10px;
                margin-top: 20px;
            }

            .detalhes-agendamento-editar,
            .detalhes-agendamento-cancelar,
            .detalhes-agendamento-whatsapp,
            .detalhes-agendamento-concluir {
                min-height: 44px;
                padding: 0 17px;
                border-radius: 10px;
                cursor: pointer;
                font-size: 11px;
                font-weight: 800;
            }

            .detalhes-agendamento-editar {
                border: 1px solid rgba(59, 130, 246, .45);
                background: #2563eb;
                color: #fff;
            }

            .detalhes-agendamento-cancelar {
                border: 1px solid rgba(239, 68, 68, .45);
                background: #dc2626;
                color: #fff;
            }

            .detalhes-agendamento-whatsapp {
                border: 1px solid var(--cor-borda);
                background: var(--cor-superficie-2);
                color: var(--cor-texto);
            }

            .detalhes-agendamento-concluir {
                border: 1px solid rgba(34, 197, 94, .45);
                background: #16a34a;
                color: #fff;
            }

            .detalhes-agendamento-editar:disabled,
            .detalhes-agendamento-cancelar:disabled,
            .detalhes-agendamento-whatsapp:disabled,
            .detalhes-agendamento-concluir:disabled {
                opacity: .45;
                cursor: not-allowed;
            }


            .detalhes-confirmacao-box {
                margin-top: 18px;
                padding: 18px;
                border: 1px solid var(--cor-borda);
                border-radius: 14px;
                background: var(--cor-superficie-2);
            }

            .detalhes-confirmacao-topo {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 14px;
            }

            .detalhes-confirmacao-topo span {
                color: var(--cor-texto-3);
                font-size: 8px;
                font-weight: 900;
                letter-spacing: .8px;
                text-transform: uppercase;
            }

            .detalhes-confirmacao-badge {
                display: inline-flex;
                align-items: center;
                min-height: 28px;
                padding: 0 10px;
                border: 1px solid var(--cor-borda);
                border-radius: 999px;
                font-size: 10px;
                font-weight: 800;
            }

            .detalhes-confirmacao-badge.aguardando {
                background: rgba(245, 158, 11, .12);
                color: #f59e0b;
            }

            .detalhes-confirmacao-badge.confirmado {
                background: rgba(34, 197, 94, .12);
                color: #22c55e;
            }

            .detalhes-confirmacao-badge.nao_confirmado {
                background: rgba(239, 68, 68, .12);
                color: #ef4444;
            }

            .detalhes-confirmacao-acoes {
                display: flex;
                gap: 10px;
            }

            .detalhes-confirmacao-acoes button {
                min-height: 40px;
                flex: 1;
                padding: 0 12px;
                border-radius: 10px;
                cursor: pointer;
                font-size: 10px;
                font-weight: 800;
            }

            .detalhes-confirmacao-sim {
                border: 1px solid rgba(34, 197, 94, .35);
                background: rgba(34, 197, 94, .12);
                color: #22c55e;
            }

            .detalhes-confirmacao-nao {
                border: 1px solid rgba(239, 68, 68, .35);
                background: rgba(239, 68, 68, .10);
                color: #ef4444;
            }

            .detalhes-confirmacao-acoes button:disabled {
                opacity: .45;
                cursor: not-allowed;
            }

            @media (max-width: 620px) {

                .detalhes-agendamento-grid {
                    grid-template-columns: 1fr;
                }

                .detalhes-agendamento-acoes {
                    flex-direction: column-reverse;
                }

                .detalhes-agendamento-editar,
                .detalhes-agendamento-cancelar,
                .detalhes-agendamento-whatsapp,
                .detalhes-agendamento-concluir {
                    width: 100%;
                }

            }

        `;


        document.head.appendChild(
            style
        );

    }


    // =====================================================
    // CRIAR MODAL
    // =====================================================

    function criarModal() {

        if (modal) {

            return;

        }


        adicionarEstilos();


        modal =
            document.createElement(
                "div"
            );


        modal.className =
            "modal-detalhes-agendamento-overlay";


        modal.innerHTML = `

            <section
                class="modal-detalhes-agendamento-card"
                role="dialog"
                aria-modal="true"
            >

                <header
                    class="detalhes-agendamento-topo"
                >

                    <div>

                        <span
                            class="admin-etiqueta"
                        >
                            ATENDIMENTO
                        </span>

                        <h2>
                            Detalhes do agendamento
                        </h2>

                    </div>


                    <button
                        class="detalhes-agendamento-fechar"
                        type="button"
                        aria-label="Fechar"
                    >
                        \u00d7
                    </button>

                </header>


                <div
                    id="detalhes-agendamento-conteudo"
                >

                    <p
                        class="texto-secundario-admin"
                    >
                        Carregando informa\u00e7\u00f5es...
                    </p>

                </div>


                <section
                    class="detalhes-confirmacao-box"
                    aria-label="Confirmação do cliente"
                >
                    <div class="detalhes-confirmacao-topo">
                        <span>Confirmação do cliente</span>

                        <strong
                            id="detalhes-confirmacao-badge"
                            class="detalhes-confirmacao-badge aguardando"
                        >
                            Aguardando confirmação
                        </strong>
                    </div>

                    <div class="detalhes-confirmacao-acoes">
                        <button
                            id="detalhes-confirmacao-sim"
                            class="detalhes-confirmacao-sim"
                            type="button"
                        >
                            Confirmar presença
                        </button>

                        <button
                            id="detalhes-confirmacao-nao"
                            class="detalhes-confirmacao-nao"
                            type="button"
                        >
                            Não confirmado
                        </button>
                    </div>
                </section>


                <p
                    id="detalhes-agendamento-status"
                    class="detalhes-agendamento-status"
                    aria-live="polite"
                ></p>


                <footer
                    class="detalhes-agendamento-acoes"
                >

                    <button
                        id="detalhes-agendamento-editar"
                        class="detalhes-agendamento-editar"
                        type="button"
                    >
                        Editar agendamento
                    </button>


                    <button
                        id="detalhes-agendamento-cancelar"
                        class="detalhes-agendamento-cancelar"
                        type="button"
                    >
                        Cancelar agendamento
                    </button>


                    <button
                        id="detalhes-agendamento-whatsapp"
                        class="detalhes-agendamento-whatsapp"
                        type="button"
                    >
                        WhatsApp
                    </button>


                    <button
                        id="detalhes-agendamento-concluir"
                        class="detalhes-agendamento-concluir"
                        type="button"
                    >
                        Concluir atendimento
                    </button>

                </footer>

            </section>

        `;


        document.body.appendChild(
            modal
        );


        modal
            .querySelector(
                ".detalhes-agendamento-fechar"
            )
            .addEventListener(
                "click",
                fecharModal
            );


        modal.addEventListener(
            "click",
            function (event) {

                if (
                    event.target ===
                    modal
                ) {

                    fecharModal();

                }

            }
        );


        modal
            .querySelector(
                "#detalhes-agendamento-concluir"
            )
            .addEventListener(
                "click",
                concluirAgendamento
            );


        modal
            .querySelector(
                "#detalhes-agendamento-whatsapp"
            )
            .addEventListener(
                "click",
                function () {
                    if (
                        agendamentoAtual?.id &&
                        typeof window.enviarLembreteWhatsapp === "function"
                    ) {
                        window.enviarLembreteWhatsapp(agendamentoAtual.id);
                    }
                }
            );


        modal
            .querySelector(
                "#detalhes-confirmacao-sim"
            )
            .addEventListener(
                "click",
                function () {
                    atualizarConfirmacao(
                        "confirmado"
                    );
                }
            );


        modal
            .querySelector(
                "#detalhes-confirmacao-nao"
            )
            .addEventListener(
                "click",
                function () {
                    atualizarConfirmacao(
                        "nao_confirmado"
                    );
                }
            );


        modal
            .querySelector(
                "#detalhes-agendamento-editar"
            )
            .addEventListener(
                "click",
                function () {

                    if (
                        !agendamentoAtual ||
                        !window.adminAgendamentoManual ||
                        typeof window.adminAgendamentoManual.editar !==
                            "function"
                    ) {

                        return;
                    }


                    const dadosEdicao = {
                        id:
                            agendamentoAtual.id,

                        cliente_id:
                            agendamentoAtual.cliente_id,

                        profissional_id:
                            agendamentoAtual.profissional_id,

                        inicio:
                            agendamentoAtual.inicio,

                        fim:
                            agendamentoAtual.fim,

                        valor_total:
                            agendamentoAtual.valor_total,

                        cliente:
                            agendamentoAtual.cliente,

                        servicos:
                            agendamentoAtual.servicos
                    };


                    fecharModal();


                    window.adminAgendamentoManual.editar(
                        dadosEdicao
                    );

                }
            );


        modal
            .querySelector(
                "#detalhes-agendamento-cancelar"
            )
            .addEventListener(
                "click",
                cancelarAgendamento
            );

    }


    function fecharModal() {

        if (!modal) {

            return;

        }


        modal.classList.remove(
            "ativo"
        );


        agendamentoAtual =
            null;

    }


    // =====================================================
    // CARREGAR DETALHES
    // =====================================================

    async function abrirAgendamento(
        agendamentoId
    ) {

        criarModal();


        const conteudo =
            modal.querySelector(
                "#detalhes-agendamento-conteudo"
            );


        const statusMensagem =
            modal.querySelector(
                "#detalhes-agendamento-status"
            );


        const botaoConcluir =
            modal.querySelector(
                "#detalhes-agendamento-concluir"
            );


        const botaoCancelar =
            modal.querySelector(
                "#detalhes-agendamento-cancelar"
            );


        const botaoEditar =
            modal.querySelector(
                "#detalhes-agendamento-editar"
            );


        statusMensagem.textContent =
            "";


        botaoConcluir.disabled =
            true;

        botaoCancelar.disabled =
            true;


        conteudo.innerHTML = `

            <p
                class="texto-secundario-admin"
            >
                Carregando informa\u00e7\u00f5es...
            </p>

        `;


        modal.classList.add(
            "ativo"
        );


        try {

            const {
                data: agendamento,
                error: erroAgendamento
            } =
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
                        confirmacao_status,
                        confirmacao_enviada_em,
                        confirmacao_respondida_em,
                        valor_total,
                        observacoes
                    `)
                    .eq(
                        "barbearia_id",
                        obterBarbeariaId()
                    )
                    .eq(
                        "id",
                        agendamentoId
                    )
                    .single();


            if (erroAgendamento) {

                console.error(
                    "Erro ao carregar agendamento:",
                    erroAgendamento
                );

                throw new Error(
                    "N\u00e3o foi poss\u00edvel carregar o agendamento."
                );

            }


            const [
                resultadoCliente,
                resultadoServicos
            ] =
                await Promise.all([


                    supabaseV2
                        .from(
                            "clientes_v2"
                        )
                        .select(`
                            id,
                            nome,
                            whatsapp
                        `)
                        .eq(
                            "id",
                            agendamento.cliente_id
                        )
                        .single(),


                    supabaseV2
                        .from(
                            "agendamento_servicos"
                        )
                        .select(`
                            id,
                            nome_servico,
                            preco,
                            duracao_minutos,
                            adicional
                        `)
                        .eq(
                            "agendamento_id",
                            agendamento.id
                        )
                        .order(
                            "nome_servico",
                            {
                                ascending:
                                    true
                            }
                        )

                ]);


            if (
                resultadoCliente.error
            ) {

                console.error(
                    "Erro ao carregar cliente:",
                    resultadoCliente.error
                );

            }


            if (
                resultadoServicos.error
            ) {

                console.error(
                    "Erro ao carregar servi\u00e7os do agendamento:",
                    resultadoServicos.error
                );

            }


            const cliente =
                resultadoCliente.data ||
                {
                    nome:
                        "Cliente n\u00e3o encontrado",

                    whatsapp:
                        ""
                };


            const servicos =
                resultadoServicos.data ||
                [];


            agendamentoAtual = {

                ...agendamento,

                cliente,

                servicos

            };


            renderizarDetalhes();


        } catch (erro) {

            console.error(
                "Erro nos detalhes do agendamento:",
                erro
            );


            conteudo.innerHTML = `

                <p
                    class="texto-secundario-admin"
                >
                    ${
                        escaparHtml(
                            erro.message ||
                            "N\u00e3o foi poss\u00edvel carregar os detalhes."
                        )
                    }
                </p>

            `;

        }

    }


    // =====================================================
    // RENDERIZAR
    // =====================================================

    function renderizarDetalhes() {

        if (
            !agendamentoAtual ||
            !modal
        ) {

            return;

        }


        const conteudo =
            modal.querySelector(
                "#detalhes-agendamento-conteudo"
            );


        const botaoConcluir =
            modal.querySelector(
                "#detalhes-agendamento-concluir"
            );


        const botaoCancelar =
            modal.querySelector(
                "#detalhes-agendamento-cancelar"
            );


        const botaoEditar =
            modal.querySelector(
                "#detalhes-agendamento-editar"
            );


        const badgeConfirmacao =
            modal.querySelector(
                "#detalhes-confirmacao-badge"
            );


        const botaoConfirmarPresenca =
            modal.querySelector(
                "#detalhes-confirmacao-sim"
            );


        const botaoNaoConfirmado =
            modal.querySelector(
                "#detalhes-confirmacao-nao"
            );


        const agendamento =
            agendamentoAtual;


        const cliente =
            agendamento.cliente;


        const servicos =
            agendamento.servicos;


        const listaServicos =
            servicos.length

                ? servicos
                    .map(
                        function (
                            servico
                        ) {

                            return `

                                <div
                                    class="detalhes-agendamento-servico"
                                >

                                    <div>

                                        <strong>
                                            ${
                                                escaparHtml(
                                                    servico.nome_servico ||
                                                    "Servi\u00e7o"
                                                )
                                            }
                                        </strong>

                                        <small>
                                            ${
                                                Number(
                                                    servico.duracao_minutos ||
                                                    0
                                                )
                                            } min
                                        </small>

                                    </div>


                                    <strong>
                                        ${
                                            formatarDinheiro(
                                                servico.preco
                                            )
                                        }
                                    </strong>

                                </div>

                            `;

                        }
                    )
                    .join("")

                : `

                    <p
                        class="texto-secundario-admin"
                    >
                        Nenhum servi\u00e7o encontrado.
                    </p>

                `;


        conteudo.innerHTML = `

            <div
                class="detalhes-agendamento-grid"
            >

                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        Cliente
                    </span>

                    <strong>
                        ${
                            escaparHtml(
                                cliente.nome ||
                                "\u2014"
                            )
                        }
                    </strong>
                </div>


                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        WhatsApp
                    </span>

                    <strong>
                        ${
                            escaparHtml(
                                formatarWhatsapp(
                                    cliente.whatsapp
                                )
                            )
                        }
                    </strong>
                </div>


                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        Data
                    </span>

                    <strong>
                        ${
                            formatarDataHora(
                                agendamento.inicio
                            )
                        }
                    </strong>
                </div>


                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        Hor\u00e1rio
                    </span>

                    <strong>
                        ${
                            formatarHora(
                                agendamento.inicio
                            )
                        }
                        at\u00e9
                        ${
                            formatarHora(
                                agendamento.fim
                            )
                        }
                    </strong>
                </div>


                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        Status
                    </span>

                    <strong>
                        ${
                            escaparHtml(
                                formatarStatus(
                                    agendamento.status
                                )
                            )
                        }
                    </strong>
                </div>


                <div
                    class="detalhes-agendamento-item"
                >
                    <span>
                        Valor
                    </span>

                    <strong>
                        ${
                            formatarDinheiro(
                                agendamento.valor_total
                            )
                        }
                    </strong>
                </div>

            </div>


            <section
                class="detalhes-agendamento-servicos"
            >

                <h3>
                    Servi\u00e7os
                </h3>

                ${listaServicos}


                <div
                    class="detalhes-agendamento-total"
                >

                    <span>
                        Total do atendimento
                    </span>

                    <strong>
                        ${
                            formatarDinheiro(
                                agendamento.valor_total
                            )
                        }
                    </strong>

                </div>

            </section>

        `;


        const finalizado =
            agendamento.status ===
                "concluido" ||
            agendamento.status ===
                "cancelado";


        const confirmacaoStatus =
            agendamento.confirmacao_status ||
            "aguardando";


        badgeConfirmacao.textContent =
            formatarConfirmacaoStatus(
                confirmacaoStatus
            );


        badgeConfirmacao.className =
            `detalhes-confirmacao-badge ${confirmacaoStatus}`;


        botaoConfirmarPresenca.disabled =
            finalizado ||
            confirmacaoStatus ===
                "confirmado";


        botaoNaoConfirmado.disabled =
            finalizado ||
            confirmacaoStatus ===
                "nao_confirmado";


        botaoConcluir.disabled =
            finalizado;


        botaoCancelar.disabled =
            finalizado;


        botaoEditar.disabled =
            finalizado;


        if (
            agendamento.status ===
            "concluido"
        ) {

            botaoConcluir.textContent =
                "Atendimento conclu\u00eddo";

        } else {

            botaoConcluir.textContent =
                "Concluir atendimento";

        }


        if (
            agendamento.status ===
            "cancelado"
        ) {

            botaoCancelar.textContent =
                "Agendamento cancelado";

        } else {

            botaoCancelar.textContent =
                "Cancelar agendamento";

        }

    }


    // =====================================================
    // ATUALIZAR M\u00d3DULOS
    // =====================================================

    async function atualizarPainel() {

        const tarefas =
            [];


        if (
            window.adminAgenda &&
            typeof window
                .adminAgenda
                .carregar ===
                "function"
        ) {

            tarefas.push(
                window
                    .adminAgenda
                    .carregar()
            );

        }


        if (
            window.adminFinanceiro &&
            typeof window
                .adminFinanceiro
                .carregar ===
                "function"
        ) {

            tarefas.push(
                window
                    .adminFinanceiro
                    .carregar()
            );

        }


        if (
            window.adminClientes &&
            typeof window
                .adminClientes
                .carregar ===
                "function"
        ) {

            tarefas.push(
                window
                    .adminClientes
                    .carregar()
            );

        }


        if (
            window.adminVisaoGeral &&
            typeof window
                .adminVisaoGeral
                .carregar ===
                "function"
        ) {

            tarefas.push(
                window
                    .adminVisaoGeral
                    .carregar()
            );

        }


        if (
            tarefas.length
        ) {

            await Promise.allSettled(
                tarefas
            );

        }

    }


    // =====================================================
    // CONFIRMAÇÃO DO CLIENTE
    // =====================================================

    async function atualizarConfirmacao(
        novoStatus
    ) {

        if (
            !agendamentoAtual ||
            ![
                "confirmado",
                "nao_confirmado"
            ].includes(
                novoStatus
            )
        ) {
            return;
        }


        if (
            agendamentoAtual.status ===
                "concluido" ||
            agendamentoAtual.status ===
                "cancelado"
        ) {
            return;
        }


        const statusMensagem =
            modal.querySelector(
                "#detalhes-agendamento-status"
            );


        const botaoConfirmar =
            modal.querySelector(
                "#detalhes-confirmacao-sim"
            );


        const botaoNaoConfirmado =
            modal.querySelector(
                "#detalhes-confirmacao-nao"
            );


        botaoConfirmar.disabled =
            true;

        botaoNaoConfirmado.disabled =
            true;


        statusMensagem.textContent =
            "Atualizando confirmação...";


        try {

            const agora =
                new Date()
                    .toISOString();


            const {
                error
            } =
                await supabaseV2
                    .from(
                        "agendamentos_v2"
                    )
                    .update({
                        confirmacao_status:
                            novoStatus,
                        confirmacao_respondida_em:
                            agora
                    })
                    .eq(
                        "barbearia_id",
                        obterBarbeariaId()
                    )
                    .eq(
                        "id",
                        agendamentoAtual.id
                    );


            if (error) {

                console.error(
                    "Erro ao atualizar confirmação:",
                    error
                );

                throw new Error(
                    "Não foi possível atualizar a confirmação."
                );
            }


            agendamentoAtual.confirmacao_status =
                novoStatus;

            agendamentoAtual.confirmacao_respondida_em =
                agora;


            renderizarDetalhes();


            statusMensagem.textContent =
                novoStatus ===
                    "confirmado"
                    ? "Presença confirmada com sucesso."
                    : "Cliente marcado como não confirmado.";


            await atualizarPainel();

        } catch (erro) {

            console.error(
                erro
            );


            statusMensagem.textContent =
                erro.message ||
                "Não foi possível atualizar a confirmação.";


            renderizarDetalhes();
        }

    }


    // =====================================================
    // CONCLUIR
    // =====================================================

    // Aceita reais com até duas casas decimais. Não descarta a vírgula digitada.
    function lerValorFinalizacao(texto) {
        const valor = String(texto ?? '').trim();
        if (!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(valor)) return NaN;
        return Number(valor.replace(',', '.'));
    }

    function abrirFinalizacaoAtendimento() {

        if (!agendamentoAtual) {
            return;
        }

        if (
            agendamentoAtual.status === "concluido" ||
            agendamentoAtual.status === "cancelado"
        ) {
            return;
        }

        const anterior = document.querySelector("#modal-finalizar-atendimento-overlay");
        if (anterior) anterior.remove();

        const valorServicos = Number(agendamentoAtual.valor_total || 0);
        const lojaVenda=obterBarbeariaId(), idVenda=agendamentoAtual.id;
        let valorTotal=valorServicos;
        const overlay = document.createElement("div");
        overlay.id = "modal-finalizar-atendimento-overlay";
        overlay.style.cssText = `
            position: fixed;
            inset: 0;
            z-index: 100000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 24px;
            background: rgba(0, 0, 0, .72);
            backdrop-filter: blur(6px);
        `;

        overlay.innerHTML = `
            <section style="
                width:min(560px,100%);max-height:90vh;overflow:auto;padding:24px;
                border:1px solid var(--cor-borda);border-radius:18px;
                background:var(--cor-card,#111827);color:var(--cor-texto,#fff);
                box-shadow:0 24px 70px rgba(0,0,0,.35);
            ">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
                    <div>
                        <p style="margin:0 0 5px;color:var(--cor-texto-2);font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;">Finalização</p>
                        <h2 style="margin:0;font-size:21px;">Finalizar atendimento</h2>
                    </div>
                    <button id="finalizacao-fechar" type="button" aria-label="Fechar" style="width:38px;height:38px;border:1px solid var(--cor-borda);border-radius:10px;background:var(--cor-superficie-2);color:var(--cor-texto);cursor:pointer;font-size:20px;">×</button>
                </div>

                <div style="margin-top:20px;padding:16px;border:1px solid var(--cor-borda);border-radius:14px;background:var(--cor-superficie-2);">
                    <span style="display:block;color:var(--cor-texto-2);font-size:11px;margin-bottom:5px;">Total da comanda</span>
                    <strong id="eg-total" style="font-size:24px;">${formatarDinheiro(valorTotal)}</strong>
                </div>

                <div style="margin-top:20px;">
                    <div id="eg-venda" hidden style="margin-bottom:18px">
                        <select disabled aria-label="Adicionar produto" style="width:100%;padding:10px;border-radius:10px;background:var(--cor-superficie-2);color:var(--cor-texto)">
                            <option value="">+ Adicionar produto</option>
                        </select>
                        <small role="status">Carregando produtos…</small>
                        <div data-lista></div><strong data-sub></strong>
                    </div>
                    <label for="finalizacao-forma" style="display:block;margin-bottom:8px;font-size:12px;font-weight:800;">Pagamento recebido agora</label>
                    <select id="finalizacao-forma" style="width:100%;min-height:46px;padding:0 12px;border:1px solid var(--cor-borda);border-radius:10px;background:var(--cor-superficie-2);color:var(--cor-texto);font:inherit;">
                        <option value="">Selecione...</option>
                        <option value="nenhum">Não pagou agora (R$ 0,00)</option>
                        <option value="pix">Pix</option>
                        <option value="dinheiro">Dinheiro</option>
                        <option value="debito">Cartão de débito</option>
                        <option value="credito">Cartão de crédito</option>
                        <option value="outro">Outro</option>
                        <option value="dividido">Pagamento dividido</option>
                    </select>
                </div>

                <div id="finalizacao-unico" style="display:none;margin-top:16px;">
                    <label for="finalizacao-valor" style="display:block;margin-bottom:8px;font-size:12px;font-weight:800;">Valor pago</label>
                    <input id="finalizacao-valor" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" style="width:100%;min-height:46px;padding:0 12px;box-sizing:border-box;border:1px solid var(--cor-borda);border-radius:10px;background:var(--cor-superficie-2);color:var(--cor-texto);font:inherit;">
                </div>

                <div id="finalizacao-dividido" style="display:none;margin-top:18px;">
                    <p style="margin:0 0 10px;font-size:12px;font-weight:800;">Dividir pagamento</p>
                    <div id="finalizacao-parcelas"></div>
                    <button id="finalizacao-adicionar-parcela" type="button" style="width:100%;min-height:42px;margin-top:10px;border:1px dashed var(--cor-borda);border-radius:10px;background:transparent;color:var(--cor-texto);cursor:pointer;font-weight:800;">+ Adicionar outra forma</button>
                    <p id="finalizacao-soma" style="margin:10px 0 0;color:var(--cor-texto-2);font-size:11px;"></p>
                </div>

                <div id="finalizacao-previa" style="display:none;margin-top:16px;padding:13px 14px;border:1px solid var(--cor-borda);border-radius:12px;background:var(--cor-superficie-2);font-size:12px;line-height:1.55;"></div>

                <p id="finalizacao-status" aria-live="polite" style="min-height:20px;margin:16px 0 0;color:var(--cor-texto-2);font-size:11px;"></p>

                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;">
                    <button id="finalizacao-cancelar" type="button" style="min-height:44px;padding:0 17px;border:1px solid var(--cor-borda);border-radius:10px;background:var(--cor-superficie-2);color:var(--cor-texto);cursor:pointer;font-weight:800;">Voltar</button>
                    <button id="finalizacao-confirmar" type="button" style="min-height:44px;padding:0 17px;border:1px solid rgba(34,197,94,.45);border-radius:10px;background:#16a34a;color:#fff;cursor:pointer;font-weight:800;">Finalizar atendimento</button>
                </div>
            </section>
        `;

        document.body.appendChild(overlay);

        const forma = overlay.querySelector("#finalizacao-forma");
        const boxUnico = overlay.querySelector("#finalizacao-unico");
        const valorUnico = overlay.querySelector("#finalizacao-valor");
        const boxDividido = overlay.querySelector("#finalizacao-dividido");
        const parcelas = overlay.querySelector("#finalizacao-parcelas");
        const soma = overlay.querySelector("#finalizacao-soma");
        const previa = overlay.querySelector("#finalizacao-previa");

        const produtosVenda = new Map();
        const caixa=overlay.querySelector('#eg-venda');
        const opcoes=caixa.querySelector('select');
        const lista=caixa.querySelector('[data-lista]');
        const aviso=caixa.querySelector('[role=status]');
        const confirmarVenda=overlay.querySelector('#finalizacao-confirmar');
        let manual=false;
        valorUnico.addEventListener('input',()=>{manual=!!valorUnico.value});
        function recalcularVenda(){
            let centavos=0;
            for(const item of produtosVenda.values()){
                centavos+=Number((BigInt(Math.round(item.preco*100))*BigInt(Math.round(item.quantidade*100))+50n)/100n);
            }
            valorTotal=(Math.round(valorServicos*100)+centavos)/100;
            overlay.querySelector('#eg-total').textContent=formatarDinheiro(valorTotal);
            caixa.querySelector('[data-sub]').textContent='Serviços '+formatarDinheiro(valorServicos)+' · Produtos '+formatarDinheiro(centavos/100);
            const invalido=lista.querySelector('input:invalid');
            if(invalido){
                overlay.querySelector('#eg-total').textContent='Confira a quantidade';
                caixa.querySelector('[data-sub]').textContent=invalido.validationMessage;
            }
            if(!manual)valorUnico.value=invalido?'':valorTotal.toFixed(2);
            atualizarSoma();
        }
        async function prepararVenda(){
            if(window.permissoesSaaS?.obterEstado?.()?.papel==='profissional')return;
            caixa.hidden=false;
            try{
                const {data,error}=await supabaseV2.rpc('easygend_produtos_v1',{p_loja:lojaVenda,p_item:null});
                if(error)throw error;
                const ativos=data.itens.filter(p=>p.ativo&&Number(p.estoque)>0);
                for(const p of ativos)opcoes.add(new Option(p.nome+' · '+formatarDinheiro(p.preco_venda)+' · Estoque '+String(p.estoque).replace('.',','),p.id));
                aviso.textContent=ativos.length?'':'Nenhum produto ativo com estoque.';
                opcoes.disabled=!ativos.length;
                opcoes.onchange=()=>{
                    const opt=opcoes.selectedOptions[0];
                    const p=ativos.find(x=>x.id===opcoes.value);
                    if(!p||produtosVenda.has(p.id))return;
                    opcoes.value='';opt.disabled=true;
                    const item={id:p.id,preco:Number(p.preco_venda),quantidade:Math.min(1,Number(p.estoque))};
                    produtosVenda.set(p.id,item);
                    const row=document.createElement('div');
                    row.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0';
                    row.innerHTML='<span style="flex:1;min-width:100px;overflow-wrap:anywhere"></span><label>Qtd. <input type="text" inputmode="decimal" autocomplete="off" required style="width:85px;padding:7px"></label><button type="button" style="padding:7px">Remover</button>';
                    row.querySelector('span').textContent=p.nome+' · '+formatarDinheiro(p.preco_venda)+' · Saldo '+String(p.estoque).replace('.',',');
                    const input=row.querySelector('input');
                    input.value=String(item.quantidade).replace('.',',');
                    function conferirQuantidade(){
                        const valor=lerValorFinalizacao(input.value);
                        const erro=!Number.isFinite(valor)||valor<=0||valor>99999999.99
                            ? 'Use uma quantidade positiva com até duas casas decimais, como 1,25.'
                            : valor>Number(p.estoque)?'Quantidade maior que o estoque disponível.':'';
                        input.setCustomValidity(erro);
                        item.quantidade=erro?0:valor;
                        return !erro;
                    }
                    input.oninput=()=>{conferirQuantidade();recalcularVenda()};
                    conferirQuantidade();
                    row.querySelector('button').onclick=()=>{opt.disabled=false;produtosVenda.delete(p.id);row.remove();recalcularVenda()};
                    lista.append(row);recalcularVenda();
                };
            }catch(e){aviso.textContent='Catálogo indisponível. Você ainda pode fechar apenas os serviços.'}
        }
        prepararVenda();

        function fechar() {
            if(confirmarVenda.disabled && overlay.isConnected)return;
            overlay.remove();
        }

        function totalInformado() {
            if (forma.value === "nenhum" || !forma.value) return 0;
            if (forma.value === "dividido") {
                return Array.from(parcelas.querySelectorAll(".finalizacao-parcela-valor"))
                    .reduce((acc, input) => acc + lerValorFinalizacao(input.value || "0"), 0);
            }
            return lerValorFinalizacao(valorUnico.value || "0");
        }

        function atualizarPrevia() {
            if(lista.querySelector('input:invalid')){
                previa.style.display='none';
                return;
            }
            const totalPago = totalInformado();
            if (!Number.isFinite(totalPago)) {
                previa.style.display='block';
                previa.textContent='Confira os valores. Use até duas casas decimais, como 12,50, sem separador de milhar.';
                return;
            }
            const diferenca = Number((totalPago - valorTotal).toFixed(2));

            if (!forma.value) {
                previa.style.display = "none";
                return;
            }

            previa.style.display = "block";

            if (diferenca < 0) {
                previa.innerHTML = `<strong>Comanda ficará pendente.</strong><br>Pago agora: ${formatarDinheiro(totalPago)}<br>Restará: ${formatarDinheiro(Math.abs(diferenca))}`;
            } else if (diferenca > 0) {
                previa.innerHTML = `<strong>Comanda será fechada.</strong><br>Pago agora: ${formatarDinheiro(totalPago)}<br>Crédito gerado para o cliente: ${formatarDinheiro(diferenca)}`;
            } else {
                previa.innerHTML = `<strong>Comanda será fechada.</strong><br>Pagamento: ${formatarDinheiro(totalPago)}`;
            }
        }

        function criarLinhaParcela(valorInicial = "") {
            const linha = document.createElement("div");
            linha.className = "finalizacao-parcela";
            linha.style.cssText = "display:grid;grid-template-columns:1fr 130px 38px;gap:8px;margin-bottom:8px;";
            linha.innerHTML = `
                <select class="finalizacao-parcela-forma" style="min-height:42px;padding:0 10px;border:1px solid var(--cor-borda);border-radius:9px;background:var(--cor-superficie-2);color:var(--cor-texto);">
                    <option value="">Forma...</option>
                    <option value="pix">Pix</option>
                    <option value="dinheiro">Dinheiro</option>
                    <option value="debito">Débito</option>
                    <option value="credito">Crédito</option>
                    <option value="outro">Outro</option>
                </select>
                <input class="finalizacao-parcela-valor" type="text" inputmode="decimal" autocomplete="off" value="${escaparHtml(valorInicial)}" placeholder="R$" style="min-height:42px;padding:0 10px;border:1px solid var(--cor-borda);border-radius:9px;background:var(--cor-superficie-2);color:var(--cor-texto);">
                <button class="finalizacao-parcela-remover" type="button" aria-label="Remover" style="border:1px solid var(--cor-borda);border-radius:9px;background:var(--cor-superficie-2);color:var(--cor-texto);cursor:pointer;">×</button>
            `;
            parcelas.appendChild(linha);
            linha.querySelector(".finalizacao-parcela-remover").addEventListener("click", function () {
                linha.remove();
                atualizarSoma();
            });
            linha.querySelector(".finalizacao-parcela-valor").addEventListener("input", atualizarSoma);
        }

        function atualizarSoma() {
            if(lista.querySelector('input:invalid')){
                soma.textContent='Confira as quantidades dos produtos.';
                atualizarPrevia();
                return;
            }
            const total = totalInformado();
            soma.textContent = !Number.isFinite(total) ? "Confira os valores das parcelas." : `Total informado: ${formatarDinheiro(total)} | Atendimento: ${formatarDinheiro(valorTotal)}`;
            atualizarPrevia();
        }

        forma.addEventListener("change", function () {
            const dividido = forma.value === "dividido";
            const unico = forma.value && forma.value !== "dividido" && forma.value !== "nenhum";

            boxDividido.style.display = dividido ? "block" : "none";
            boxUnico.style.display = unico ? "block" : "none";

            if (unico && !valorUnico.value) {
                valorUnico.value = valorTotal.toFixed(2);
            }

            if (dividido && parcelas.children.length === 0) {
                criarLinhaParcela();
                criarLinhaParcela();
            }

            atualizarSoma();
        });

        valorUnico.addEventListener("input", atualizarPrevia);

        overlay.querySelector("#finalizacao-adicionar-parcela").addEventListener("click", function () {
            criarLinhaParcela();
            atualizarSoma();
        });

        overlay.querySelector("#finalizacao-fechar").addEventListener("click", fechar);
        overlay.querySelector("#finalizacao-cancelar").addEventListener("click", fechar);
        overlay.addEventListener("click", function (event) {
            if (event.target === overlay) fechar();
        });

        overlay.querySelector("#finalizacao-confirmar").addEventListener("click", async function () {
            const status = overlay.querySelector("#finalizacao-status");
            const botao = overlay.querySelector("#finalizacao-confirmar");
            if(botao.disabled)return;
            if(lojaVenda!==obterBarbeariaId()||idVenda!==agendamentoAtual?.id){status.textContent='Reabra o atendimento.';return}
            for(const input of lista.querySelectorAll('input'))if(!input.reportValidity())return;
            const venda=[...produtosVenda.values()];
            let pagamentos = [];

            if (!forma.value) {
                status.textContent = "Selecione como o pagamento foi feito ou escolha R$ 0,00.";
                return;
            }

            if (forma.value === "dividido") {
                const linhas = Array.from(parcelas.querySelectorAll(".finalizacao-parcela"));

                if (linhas.length < 2) {
                    status.textContent = "Informe pelo menos duas formas no pagamento dividido.";
                    return;
                }

                for (const linha of linhas) {
                    const formaParcela = linha.querySelector(".finalizacao-parcela-forma").value;
                    const valorParcela = lerValorFinalizacao(linha.querySelector(".finalizacao-parcela-valor").value);

                    if (!formaParcela || !Number.isFinite(valorParcela) || valorParcela <= 0) {
                        status.textContent = "Preencha corretamente todas as formas e valores.";
                        return;
                    }

                    pagamentos.push({
                        forma_pagamento: formaParcela,
                        valor: Number(valorParcela.toFixed(2))
                    });
                }
            } else if (forma.value !== "nenhum") {
                const valorPago = lerValorFinalizacao(valorUnico.value || "0");

                if (!Number.isFinite(valorPago) || valorPago <= 0) {
                    status.textContent = "Informe o valor realmente pago pelo cliente.";
                    return;
                }

                pagamentos = [{
                    forma_pagamento: forma.value,
                    valor: Number(valorPago.toFixed(2))
                }];
            }

            caixa.inert=true;
            botao.disabled = true;
            botao.textContent = "Finalizando...";
            status.textContent = "Concluindo atendimento e registrando a comanda...";

            try {
                const { data, error } = await supabaseV2.rpc(
                    venda.length?"eg_venda_v1":"finalizar_atendimento_com_pagamento",
                    {
                        p_barbearia_id: obterBarbeariaId(),
                        p_agendamento_id: agendamentoAtual.id,
                        p_pagamentos: pagamentos,
                        ...(venda.length?{p_produtos:venda,p_servicos:valorServicos}:{})
                    }
                );

                if (error) {
                    console.error("Erro ao finalizar atendimento:", error);
                    throw new Error(error.message || "Não foi possível finalizar o atendimento.");
                }

                if (data?.success === false) {
                    throw new Error(data?.message || "Não foi possível finalizar o atendimento.");
                }

                overlay.remove();
                if(agendamentoAtual?.id!==idVenda||obterBarbeariaId()!==lojaVenda)return;
                agendamentoAtual.status = "concluido";
                renderizarDetalhes();

                const statusPrincipal = modal.querySelector("#detalhes-agendamento-status");
                if (statusPrincipal) {
                    if (data?.status_comanda === "pendente") {
                        statusPrincipal.textContent = `Atendimento concluído. Comanda pendente: ${formatarDinheiro(Number(data?.valor_pendente || 0))}.`;
                    } else if (Number(data?.credito_cliente_gerado || 0) > 0) {
                        statusPrincipal.textContent = `Atendimento concluído. Comanda fechada e ${formatarDinheiro(Number(data.credito_cliente_gerado))} de crédito gerado.`;
                    } else {
                        statusPrincipal.textContent = "Atendimento concluído e comanda fechada com sucesso.";
                    }
                }

                await atualizarPainel();

            } catch (erro) {
                console.error(erro);
                status.textContent = erro.message || "Não foi possível finalizar o atendimento.";
                caixa.inert=false;
                botao.disabled = false;
                botao.textContent = "Finalizar atendimento";
            }
        });
    }


    async function concluirAgendamento() {

        abrirFinalizacaoAtendimento();

    }


    // =====================================================
    // CANCELAR
    // =====================================================

    async function cancelarAgendamento() {

        if (
            !agendamentoAtual
        ) {

            return;

        }


        const confirmou =
            window.confirm(
                "Tem certeza que deseja cancelar este agendamento?"
            );


        if (!confirmou) {

            return;

        }


        const statusMensagem =
            modal.querySelector(
                "#detalhes-agendamento-status"
            );


        const botao =
            modal.querySelector(
                "#detalhes-agendamento-cancelar"
            );


        botao.disabled =
            true;


        botao.textContent =
            "Cancelando...";


        statusMensagem.textContent =
            "Cancelando agendamento...";


        try {

            const {
                error
            } =
                await supabaseV2
                    .from(
                        "agendamentos_v2"
                    )
                    .update({
                        status:
                            "cancelado"
                    })
                    .eq(
                        "barbearia_id",
                        obterBarbeariaId()
                    )
                    .eq(
                        "id",
                        agendamentoAtual.id
                    );


            if (error) {

                console.error(
                    "Erro ao cancelar agendamento:",
                    error
                );

                throw new Error(
                    "N\u00e3o foi poss\u00edvel cancelar o agendamento."
                );

            }


            agendamentoAtual.status =
                "cancelado";


            renderizarDetalhes();


            statusMensagem.textContent =
                "Agendamento cancelado com sucesso.";


            await atualizarPainel();


        } catch (erro) {

            console.error(
                erro
            );


            statusMensagem.textContent =
                erro.message ||
                "N\u00e3o foi poss\u00edvel cancelar o agendamento.";


            botao.disabled =
                false;


            botao.textContent =
                "Cancelar agendamento";

        }

    }


    // =====================================================
    // CAPTURAR CLIQUE DA AGENDA
    // =====================================================

    document.addEventListener(
        "click",
        function (event) {

            const item =
                event.target.closest(
                    ".evento-agenda-visual.agendamento"
                );


            if (!item) {

                return;

            }


            const id =
                item.dataset
                    .agendamentoId;


            if (!id) {

                return;

            }


            /*
             * O agenda.js ainda possui temporariamente
             * aquele alert de teste.
             *
             * Capturamos o clique antes dele chegar
             * ao card para impedir esse alert.
             */

            event.preventDefault();

            event.stopPropagation();

            event.stopImmediatePropagation();


            abrirAgendamento(
                id
            );

        },
        true
    );


    // =====================================================
    // ESC
    // =====================================================

    document.addEventListener(
        "keydown",
        function (event) {

            if (
                event.key ===
                    "Escape" &&
                modal &&
                modal.classList
                    .contains(
                        "ativo"
                    )
            ) {

                fecharModal();

            }

        }
    );


    // =====================================================
    // API
    // =====================================================

    window.adminDetalhesAgendamento = {

        abrir:
            abrirAgendamento

    };


})();
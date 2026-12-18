(function () {

    "use strict";
    const botaoNovoAgendamento =
        document.querySelector(
            "#botao-novo-agendamento"
        );

    const modal =
        document.querySelector(
            "#modal-agendamento-manual"
        );

    const botaoFechar =
        document.querySelector(
            "#fechar-modal-agendamento-manual"
        );

    const botaoCancelar =
        document.querySelector(
            "#cancelar-agendamento-manual"
        );

    const form =
        document.querySelector(
            "#form-agendamento-manual"
        );

    const inputNome =
        document.querySelector(
            "#agendamento-cliente-nome"
        );

    const inputWhatsapp =
        document.querySelector(
            "#agendamento-cliente-whatsapp"
        );

    const inputData =
        document.querySelector(
            "#agendamento-manual-data"
        );

    const inputHora =
        document.querySelector(
            "#agendamento-manual-hora"
        );

    const listaServicos =
        document.querySelector(
            "#agendamento-manual-servicos"
        );

    const resumoTexto =
        document.querySelector(
            "#agendamento-manual-resumo-texto"
        );

    const status =
        document.querySelector(
            "#agendamento-manual-status"
        );

    const botaoSalvar =
        document.querySelector(
            "#salvar-agendamento-manual"
        );


    let servicosDisponiveis = [];
    let clientesDisponiveis = [];
    let clienteSelecionado = null;
    let inputBuscaServico = null;
    let sugestoesCliente = null;
    let avisoCliente = null;

    let profissionaisDisponiveis = [];
    let profissionalSelecionadoId = null;
    let selectProfissional = null;

    let modoEdicao = false;
    let agendamentoEmEdicao = null;

    let blocoRecorrencia = null;
    let checkboxRecorrencia = null;
    let opcoesRecorrencia = null;
    let selectFrequenciaRecorrencia = null;
    let inputQuantidadeRecorrencia = null;


    if (
        !botaoNovoAgendamento ||
        !modal ||
        !form
    ) {
        console.warn(
            "Agendamento manual: elementos do modal não encontrados."
        );
        return;
    }


    function garantirControlesRecorrencia() {

        if (
            document.querySelector(
                "#agendamento-manual-recorrente"
            )
        ) {

            blocoRecorrencia =
                document.querySelector(
                    "#agendamento-manual-bloco-recorrencia"
                );

            checkboxRecorrencia =
                document.querySelector(
                    "#agendamento-manual-recorrente"
                );

            opcoesRecorrencia =
                document.querySelector(
                    "#agendamento-manual-opcoes-recorrencia"
                );

            selectFrequenciaRecorrencia =
                document.querySelector(
                    "#agendamento-manual-frequencia"
                );

            inputQuantidadeRecorrencia =
                document.querySelector(
                    "#agendamento-manual-quantidade"
                );

            return;
        }


        const blocoData =
            inputData?.closest(
                ".campos-duplos"
            );


        if (!blocoData) {
            return;
        }


        blocoRecorrencia =
            document.createElement(
                "div"
            );

        blocoRecorrencia.id =
            "agendamento-manual-bloco-recorrencia";

        blocoRecorrencia.style.marginTop =
            "14px";

        blocoRecorrencia.innerHTML = `
            <label
                style="
                    display:flex;
                    align-items:center;
                    gap:10px;
                    cursor:pointer;
                    font-weight:600;
                "
            >
                <input
                    id="agendamento-manual-recorrente"
                    type="checkbox"
                    style="
                        width:18px;
                        height:18px;
                        margin:0;
                    "
                >

                Repetir agendamento
            </label>

            <div
                id="agendamento-manual-opcoes-recorrencia"
                class="campos-duplos"
                style="
                    display:none;
                    margin-top:12px;
                "
            >
                <div class="campo-admin">
                    <label for="agendamento-manual-frequencia">
                        Frequência
                    </label>

                    <select id="agendamento-manual-frequencia">
                        <option value="7">
                            Toda semana
                        </option>

                        <option value="14">
                            A cada 15 dias
                        </option>

                        <option value="mensal">
                            Todo mês
                        </option>
                    </select>
                </div>

                <div class="campo-admin">
                    <label for="agendamento-manual-quantidade">
                        Quantidade
                    </label>

                    <input
                        id="agendamento-manual-quantidade"
                        type="number"
                        min="2"
                        max="52"
                        value="4"
                        inputmode="numeric"
                    >
                </div>
            </div>

            <p
                id="agendamento-manual-ajuda-recorrencia"
                class="texto-secundario-admin"
                style="
                    display:none;
                    margin:8px 0 0;
                "
            >
                Serão criados agendamentos independentes
                mantendo cliente, profissional, horário e serviços.
            </p>
        `;


        blocoData.insertAdjacentElement(
            "afterend",
            blocoRecorrencia
        );


        checkboxRecorrencia =
            blocoRecorrencia.querySelector(
                "#agendamento-manual-recorrente"
            );

        opcoesRecorrencia =
            blocoRecorrencia.querySelector(
                "#agendamento-manual-opcoes-recorrencia"
            );

        selectFrequenciaRecorrencia =
            blocoRecorrencia.querySelector(
                "#agendamento-manual-frequencia"
            );

        inputQuantidadeRecorrencia =
            blocoRecorrencia.querySelector(
                "#agendamento-manual-quantidade"
            );

        const ajuda =
            blocoRecorrencia.querySelector(
                "#agendamento-manual-ajuda-recorrencia"
            );


        checkboxRecorrencia.addEventListener(
            "change",
            function () {

                const ativo =
                    checkboxRecorrencia.checked;

                opcoesRecorrencia.style.display =
                    ativo
                        ? ""
                        : "none";

                ajuda.style.display =
                    ativo
                        ? ""
                        : "none";
            }
        );
    }


    function resetarControlesRecorrencia() {

        garantirControlesRecorrencia();


        if (checkboxRecorrencia) {
            checkboxRecorrencia.checked =
                false;
        }


        if (opcoesRecorrencia) {
            opcoesRecorrencia.style.display =
                "none";
        }


        if (selectFrequenciaRecorrencia) {
            selectFrequenciaRecorrencia.value =
                "7";
        }


        if (inputQuantidadeRecorrencia) {
            inputQuantidadeRecorrencia.value =
                "4";
        }


        const ajuda =
            document.querySelector(
                "#agendamento-manual-ajuda-recorrencia"
            );


        if (ajuda) {
            ajuda.style.display =
                "none";
        }


        if (blocoRecorrencia) {
            blocoRecorrencia.style.display =
                modoEdicao
                    ? "none"
                    : "";
        }
    }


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


    function obterProfissionalSelecionadoId() {

        return (
            profissionalSelecionadoId ||
            null
        );
    }


    garantirControlesRecorrencia();


    async function carregarProfissionais() {

        const { data, error } =
            await supabaseV2
                .from("profissionais")
                .select(
                    "id, nome, telefone, foto_url, ativo"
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

            console.error(
                "Erro ao carregar profissionais:",
                error
            );

            profissionaisDisponiveis =
                [];

            throw error;
        }


        profissionaisDisponiveis =
            data || [];


        const profissionalAgenda =
            window.adminAgenda &&
            typeof window.adminAgenda.obterProfissionalId ===
                "function"
                ? window.adminAgenda.obterProfissionalId()
                : null;


        const agendaExiste =
            profissionaisDisponiveis.some(
                function (profissional) {

                    return (
                        profissional.id ===
                        profissionalAgenda
                    );
                }
            );


        const atualExiste =
            profissionaisDisponiveis.some(
                function (profissional) {

                    return (
                        profissional.id ===
                        profissionalSelecionadoId
                    );
                }
            );


        if (!atualExiste) {

            profissionalSelecionadoId =
                agendaExiste
                    ? profissionalAgenda
                    : (
                        profissionaisDisponiveis[0]?.id ||
                        null
                    );
        }


        renderizarSeletorProfissional();
    }


    function garantirSeletorProfissional() {

        if (
            document.querySelector(
                "#agendamento-manual-profissional"
            )
        ) {

            selectProfissional =
                document.querySelector(
                    "#agendamento-manual-profissional"
                );

            return;
        }


        const blocoData =
            inputData?.closest(
                ".campos-duplos"
            );


        if (!blocoData) {
            return;
        }


        const campo =
            document.createElement(
                "div"
            );

        campo.className =
            "campo-admin";

        campo.innerHTML = `
            <label for="agendamento-manual-profissional">
                Profissional
            </label>

            <select
                id="agendamento-manual-profissional"
                required
            >
                <option value="">
                    Carregando profissionais...
                </option>
            </select>
        `;


        blocoData.insertAdjacentElement(
            "beforebegin",
            campo
        );


        selectProfissional =
            campo.querySelector(
                "#agendamento-manual-profissional"
            );


        selectProfissional.addEventListener(
            "change",
            async function () {

                profissionalSelecionadoId =
                    selectProfissional.value ||
                    null;


                servicosDisponiveis =
                    [];


                resumoTexto.textContent =
                    "Selecione pelo menos um serviço.";


                if (inputBuscaServico) {

                    inputBuscaServico.value =
                        "";

                }


                await carregarServicos();

            }
        );
    }


    function renderizarSeletorProfissional() {

        garantirSeletorProfissional();


        if (!selectProfissional) {
            return;
        }


        if (!profissionaisDisponiveis.length) {

            selectProfissional.innerHTML = `
                <option value="">
                    Nenhum profissional ativo
                </option>
            `;

            selectProfissional.disabled =
                true;

            profissionalSelecionadoId =
                null;

            return;
        }


        selectProfissional.disabled =
            false;


        selectProfissional.innerHTML =
            profissionaisDisponiveis
                .map(
                    function (profissional) {

                        const selecionado =
                            profissional.id ===
                            profissionalSelecionadoId
                                ? "selected"
                                : "";

                        return `
                            <option
                                value="${escaparHtml(profissional.id)}"
                                ${selecionado}
                            >
                                ${escaparHtml(
                                    profissional.nome
                                )}
                            </option>
                        `;
                    }
                )
                .join("");
    }


    function formatarDataInput(data) {

        const ano = data.getFullYear();

        const mes =
            String(data.getMonth() + 1)
                .padStart(2, "0");

        const dia =
            String(data.getDate())
                .padStart(2, "0");

        return `${ano}-${mes}-${dia}`;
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


    function somenteDigitos(valor) {

        return String(valor || "")
            .replace(/\D/g, "");
    }


    function mascararWhatsapp(valor) {

        const numero =
            somenteDigitos(valor)
                .slice(0, 11);

        if (numero.length <= 2) {

            return numero.length
                ? `(${numero}`
                : "";
        }


        if (numero.length <= 7) {

            return (
                `(${numero.slice(0, 2)}) ` +
                numero.slice(2)
            );
        }


        return (
            `(${numero.slice(0, 2)}) ` +
            `${numero.slice(2, 7)}-` +
            numero.slice(7)
        );
    }


    function minutosParaTexto(minutos) {

        const horas =
            Math.floor(minutos / 60);

        const resto =
            minutos % 60;

        if (!horas) {
            return `${resto} min`;
        }

        if (!resto) {
            return `${horas}h`;
        }

        return `${horas}h ${resto}min`;
    }


    function normalizarTexto(valor) {

        return String(valor || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }


    function escaparHtml(valor) {

        return String(valor ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }


    function prepararMelhoriasModal() {

        if (
            document.querySelector(
                "#estilos-agendamento-inteligente"
            )
        ) {
            return;
        }


        const style =
            document.createElement("style");

        style.id =
            "estilos-agendamento-inteligente";

        style.textContent = `
            #agendamento-manual-profissional {
                width: 100%;
                min-height: 42px;
                padding: 0 12px;
                border: 1px solid rgba(255,255,255,.10);
                border-radius: 10px;
                background: rgba(255,255,255,.04);
                color: inherit;
                outline: none;
                font: inherit;
            }

            #agendamento-manual-profissional:focus {
                border-color: rgba(239,68,68,.65);
            }

            .agendamento-busca-servico {
                width: 100%;
                margin: 8px 0 12px;
                padding: 12px 14px;
                border: 1px solid rgba(255,255,255,.10);
                border-radius: 10px;
                background: rgba(255,255,255,.04);
                color: inherit;
                outline: none;
            }

            .agendamento-busca-servico:focus {
                border-color: rgba(239,68,68,.65);
            }

            .agendamento-sugestoes-cliente {
                display: none;
                margin-top: 10px;
                border: 1px solid rgba(255,255,255,.10);
                border-radius: 12px;
                overflow: hidden;
                background: #1d1e23;
            }

            .agendamento-sugestoes-cliente.ativo {
                display: block;
            }

            .agendamento-sugestao-cliente {
                width: 100%;
                display: flex;
                justify-content: space-between;
                gap: 16px;
                padding: 12px 14px;
                border: 0;
                border-bottom: 1px solid rgba(255,255,255,.07);
                background: transparent;
                color: inherit;
                text-align: left;
                cursor: pointer;
            }

            .agendamento-sugestao-cliente:last-child {
                border-bottom: 0;
            }

            .agendamento-sugestao-cliente:hover {
                background: rgba(255,255,255,.05);
            }

            .agendamento-sugestao-cliente span {
                color: #9ca3af;
                font-size: 12px;
            }

            .agendamento-aviso-cliente {
                min-height: 22px;
                margin: 8px 0 2px;
                font-size: 12px;
                font-weight: 700;
            }

            .agendamento-aviso-cliente.existente {
                color: #4ade80;
            }

            .agendamento-aviso-cliente.novo {
                color: #fbbf24;
            }

            .agendamento-servico-oculto {
                display: none !important;
            }
        `;

        document.head.appendChild(style);


        garantirSeletorProfissional();


        inputBuscaServico =
            document.createElement("input");

        inputBuscaServico.type =
            "search";

        inputBuscaServico.id =
            "agendamento-busca-servico";

        inputBuscaServico.className =
            "agendamento-busca-servico";

        inputBuscaServico.placeholder =
            "Buscar serviço...";

        inputBuscaServico.autocomplete =
            "off";


        listaServicos.parentElement.insertBefore(
            inputBuscaServico,
            listaServicos
        );


        const blocoCliente =
            inputNome.closest(
                ".campos-duplos"
            );


        if (blocoCliente) {

            avisoCliente =
                document.createElement("p");

            avisoCliente.id =
                "agendamento-aviso-cliente";

            avisoCliente.className =
                "agendamento-aviso-cliente";

            avisoCliente.setAttribute(
                "aria-live",
                "polite"
            );


            sugestoesCliente =
                document.createElement("div");

            sugestoesCliente.id =
                "agendamento-sugestoes-cliente";

            sugestoesCliente.className =
                "agendamento-sugestoes-cliente";


            blocoCliente.insertAdjacentElement(
                "afterend",
                avisoCliente
            );

            avisoCliente.insertAdjacentElement(
                "afterend",
                sugestoesCliente
            );
        }


        inputBuscaServico.addEventListener(
            "input",
            filtrarServicos
        );


        inputNome.addEventListener(
            "input",
            function () {

                validarClienteSelecionado();

                atualizarSugestoesCliente(
                    "nome"
                );
            }
        );


        if (sugestoesCliente) {

            sugestoesCliente.addEventListener(
                "click",
                function (event) {

                    const botao =
                        event.target.closest(
                            "[data-cliente-id]"
                        );

                    if (!botao) {
                        return;
                    }


                    const cliente =
                        clientesDisponiveis.find(
                            function (item) {

                                return (
                                    String(item.id) ===
                                    String(
                                        botao.dataset.clienteId
                                    )
                                );
                            }
                        );


                    if (cliente) {
                        selecionarCliente(
                            cliente
                        );
                    }
                }
            );
        }
    }


    function renderizarServicos() {

        if (!servicosDisponiveis.length) {

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Nenhum serviço ativo disponível.
                </p>
            `;

            return;
        }


        listaServicos.innerHTML =
            servicosDisponiveis.map(
                function (servico) {

                    return `
                        <label
                            class="opcao-checkbox"
                            data-servico-nome="${escaparHtml(
                                normalizarTexto(
                                    servico.nome
                                )
                            )}"
                        >

                            <input
                                type="checkbox"
                                value="${escaparHtml(servico.id)}"
                            >

                            <span>
                                <strong>
                                    ${escaparHtml(servico.nome)}
                                </strong>

                                — ${formatarDinheiro(
                                    servico.preco
                                )}

                                • ${Number(
                                    servico.duracao_minutos
                                )} min
                            </span>

                        </label>
                    `;
                }
            ).join("");


        listaServicos
            .querySelectorAll(
                'input[type="checkbox"]'
            )
            .forEach(
                function (input) {

                    input.addEventListener(
                        "change",
                        calcularResumo
                    );
                }
            );


        filtrarServicos();
    }


    function filtrarServicos() {

        if (!inputBuscaServico) {
            return;
        }


        const termo =
            normalizarTexto(
                inputBuscaServico.value
            );


        listaServicos
            .querySelectorAll(
                ".opcao-checkbox"
            )
            .forEach(
                function (opcao) {

                    const nome =
                        opcao.dataset.servicoNome ||
                        "";

                    opcao.classList.toggle(
                        "agendamento-servico-oculto",
                        Boolean(
                            termo &&
                            !nome.includes(
                                termo
                            )
                        )
                    );
                }
            );
    }


    async function carregarClientes() {

        const {
            data,
            error
        } =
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
                .order(
                    "nome",
                    {
                        ascending: true
                    }
                );


        if (error) {

            console.error(
                "Erro ao carregar clientes para pesquisa:",
                error
            );

            clientesDisponiveis =
                [];

            return;
        }


        clientesDisponiveis =
            data || [];
    }


    function validarClienteSelecionado() {

        if (!clienteSelecionado) {
            return;
        }


        const mesmoNome =
            normalizarTexto(
                inputNome.value
            ) ===
            normalizarTexto(
                clienteSelecionado.nome
            );


        const mesmoWhatsapp =
            somenteDigitos(
                inputWhatsapp.value
            ) ===
            somenteDigitos(
                clienteSelecionado.whatsapp
            );


        if (
            !mesmoNome ||
            !mesmoWhatsapp
        ) {
            clienteSelecionado =
                null;
        }
    }


    function selecionarCliente(cliente) {

        clienteSelecionado =
            cliente;


        inputNome.value =
            cliente.nome || "";


        inputWhatsapp.value =
            mascararWhatsapp(
                cliente.whatsapp
            );


        if (sugestoesCliente) {

            sugestoesCliente.classList.remove(
                "ativo"
            );

            sugestoesCliente.innerHTML =
                "";
        }


        atualizarAvisoCliente();
    }


    function atualizarAvisoCliente() {

        if (!avisoCliente) {
            return;
        }


        const whatsapp =
            somenteDigitos(
                inputWhatsapp.value
            );

        const nome =
            normalizarTexto(
                inputNome.value
            );


        const clienteExato =
            (
                clienteSelecionado &&
                normalizarTexto(
                    inputNome.value
                ) ===
                    normalizarTexto(
                        clienteSelecionado.nome
                    ) &&
                somenteDigitos(
                    inputWhatsapp.value
                ) ===
                    somenteDigitos(
                        clienteSelecionado.whatsapp
                    )
            )
                ? clienteSelecionado
                : clientesDisponiveis.find(
                    function (cliente) {

                        return (
                            whatsapp.length >= 10 &&
                            somenteDigitos(
                                cliente.whatsapp
                            ) === whatsapp
                        );
                    }
                );


        avisoCliente.className =
            "agendamento-aviso-cliente";


        if (clienteExato) {

            avisoCliente.classList.add(
                "existente"
            );

            avisoCliente.textContent =
                "✓ Cliente existente encontrado.";

            return;
        }


        if (
            whatsapp.length >= 10 ||
            nome.length >= 3
        ) {

            avisoCliente.classList.add(
                "novo"
            );

            avisoCliente.textContent =
                "Novo cliente — será cadastrado ao salvar o agendamento.";

            return;
        }


        avisoCliente.textContent =
            "";
    }


    function atualizarSugestoesCliente(
        origem
    ) {

        if (!sugestoesCliente) {
            return;
        }


        const termoNome =
            normalizarTexto(
                inputNome.value
            );

        const termoWhatsapp =
            somenteDigitos(
                inputWhatsapp.value
            );


        let encontrados =
            [];


        if (
            origem === "whatsapp" &&
            termoWhatsapp.length >= 2
        ) {

            encontrados =
                clientesDisponiveis.filter(
                    function (cliente) {

                        return somenteDigitos(
                            cliente.whatsapp
                        ).includes(
                            termoWhatsapp
                        );
                    }
                );

        } else if (
            termoNome.length >= 2
        ) {

            encontrados =
                clientesDisponiveis.filter(
                    function (cliente) {

                        return normalizarTexto(
                            cliente.nome
                        ).includes(
                            termoNome
                        );
                    }
                );
        }


        encontrados =
            encontrados.slice(
                0,
                6
            );


        if (!encontrados.length) {

            sugestoesCliente.classList.remove(
                "ativo"
            );

            sugestoesCliente.innerHTML =
                "";

            atualizarAvisoCliente();

            return;
        }


        sugestoesCliente.innerHTML =
            encontrados.map(
                function (cliente) {

                    return `
                        <button
                            class="agendamento-sugestao-cliente"
                            type="button"
                            data-cliente-id="${escaparHtml(cliente.id)}"
                        >
                            <strong>
                                ${escaparHtml(
                                    cliente.nome ||
                                    "Cliente"
                                )}
                            </strong>

                            <span>
                                ${escaparHtml(
                                    mascararWhatsapp(
                                        cliente.whatsapp
                                    )
                                )}
                            </span>
                        </button>
                    `;
                }
            ).join("");


        sugestoesCliente.classList.add(
            "ativo"
        );


        atualizarAvisoCliente();
    }


    function obterServicosSelecionados() {

        const ids =
            Array.from(
                listaServicos.querySelectorAll(
                    'input[type="checkbox"]:checked'
                )
            ).map(
                function (input) {
                    return input.value;
                }
            );


        return servicosDisponiveis.filter(
            function (servico) {

                return ids.includes(
                    String(servico.id)
                );
            }
        );
    }


    function calcularResumo() {

        const selecionados =
            obterServicosSelecionados();


        if (!selecionados.length) {

            resumoTexto.textContent =
                "Selecione pelo menos um serviço.";

            return {
                duracao: 0,
                valor: 0
            };
        }


        const duracao =
            selecionados.reduce(
                function (total, servico) {

                    return (
                        total +
                        Number(
                            servico.duracao_minutos ||
                            0
                        )
                    );
                },
                0
            );


        const valor =
            selecionados.reduce(
                function (total, servico) {

                    return (
                        total +
                        Number(
                            servico.preco ||
                            0
                        )
                    );
                },
                0
            );


        let textoFim = "";


        if (
            inputData.value &&
            inputHora.value
        ) {

            const inicio =
                window.fusoHorarioSaaS.converterInputsParaUtc(
                    inputData.value,
                    inputHora.value
                );

            const fim =
                inicio &&
                new Date(
                    inicio.getTime() +
                    duracao * 60000
                );


            textoFim = fim
                ? ` • termina às ${window.fusoHorarioSaaS.formatarHoraFuso(fim)}`
                : "";
        }


        resumoTexto.textContent =
            `${selecionados.length} serviço(s) • ` +
            `${minutosParaTexto(duracao)} • ` +
            `${formatarDinheiro(valor)}` +
            textoFim;


        return {
            duracao,
            valor
        };
    }


    async function carregarServicos() {

        listaServicos.innerHTML = `
            <p class="texto-secundario-admin">
                Carregando serviços...
            </p>
        `;


        if (!obterProfissionalSelecionadoId()) {

            servicosDisponiveis =
                [];

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Selecione um profissional para ver
                    os serviços disponíveis.
                </p>
            `;

            return;
        }


        const {
            data: vinculos,
            error: erroVinculos
        } =
            await supabaseV2
                .from("profissional_servicos")
                .select("servico_id")
                .eq(
                    "profissional_id",
                    obterProfissionalSelecionadoId()
                )
                .eq(
                    "ativo",
                    true
                );


        if (erroVinculos) {

            console.error(
                "Erro ao carregar vínculos de serviços:",
                erroVinculos
            );
        }


        const idsVinculados =
            (vinculos || [])
                .map(
                    function (item) {
                        return item.servico_id;
                    }
                );


        let consulta =
            supabaseV2
                .from("servicos_v2")
                .select(`
                    id,
                    nome,
                    preco,
                    duracao_minutos,
                    ativo
                `)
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


        if (!idsVinculados.length) {

            servicosDisponiveis =
                [];

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Este profissional não possui
                    serviços vinculados.
                </p>
            `;

            return;
        }


        consulta =
            consulta.in(
                "id",
                idsVinculados
            );


        const {
            data,
            error
        } = await consulta;


        if (error) {

            console.error(
                "Erro ao carregar serviços:",
                error
            );

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Não foi possível carregar os serviços.
                </p>
            `;

            return;
        }


        servicosDisponiveis =
            data || [];


        if (!servicosDisponiveis.length) {

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Nenhum serviço ativo disponível.
                </p>
            `;

            return;
        }


        renderizarServicos();
    }


    function marcarServicosDaEdicao() {

        if (
            !modoEdicao ||
            !agendamentoEmEdicao ||
            !Array.isArray(
                agendamentoEmEdicao.servicos
            )
        ) {
            return;
        }


        const nomesAtuais =
            agendamentoEmEdicao.servicos
                .map(
                    function (servico) {
                        return normalizarTexto(
                            servico.nome_servico ||
                            servico.nome ||
                            ""
                        );
                    }
                )
                .filter(Boolean);


        listaServicos
            .querySelectorAll(
                'input[type="checkbox"]'
            )
            .forEach(
                function (input) {

                    const servico =
                        servicosDisponiveis.find(
                            function (item) {
                                return (
                                    String(item.id) ===
                                    String(input.value)
                                );
                            }
                        );


                    if (!servico) {
                        return;
                    }


                    input.checked =
                        nomesAtuais.includes(
                            normalizarTexto(
                                servico.nome
                            )
                        );
                }
            );


        calcularResumo();
    }


    function obterDataSelecionadaAgenda() {

        const inputAgenda =
            document.querySelector(
                "#data-agenda-admin"
            );


        if (
            inputAgenda &&
            inputAgenda.value
        ) {
            return inputAgenda.value;
        }


        if (
            window.adminAgenda &&
            typeof window.adminAgenda.obterData ===
                "function"
        ) {

            const data =
                window.adminAgenda.obterData();


            if (data instanceof Date) {

                return formatarDataInput(
                    data
                );
            }


            if (
                typeof data === "string" &&
                data
            ) {
                return data.slice(0, 10);
            }
        }


        return window.fusoHorarioSaaS
            .formatarInputsDataHora(
                new Date()
            )
            .data;
    }


    async function abrirModal() {

        modoEdicao =
            false;

        agendamentoEmEdicao =
            null;

        form.reset();

        resetarControlesRecorrencia();


        const tituloModal =
            document.querySelector(
                "#titulo-modal-agendamento-manual"
            );

        if (tituloModal) {
            tituloModal.textContent =
                "Agendar cliente";
        }

        botaoSalvar.textContent =
            "Salvar agendamento";

        status.textContent = "";

        resumoTexto.textContent =
            "Selecione pelo menos um serviço.";

        inputData.value =
            obterDataSelecionadaAgenda();

        modal.classList.add(
            "ativo"
        );

        modal.setAttribute(
            "aria-hidden",
            "false"
        );


        if (inputBuscaServico) {
            inputBuscaServico.value = "";
        }

        clienteSelecionado = null;

        if (avisoCliente) {
            avisoCliente.textContent = "";
            avisoCliente.className =
                "agendamento-aviso-cliente";
        }

        if (sugestoesCliente) {
            sugestoesCliente.innerHTML = "";
            sugestoesCliente.classList.remove(
                "ativo"
            );
        }


        try {

            await carregarProfissionais();

        } catch (erro) {

            status.textContent =
                "Não foi possível carregar os profissionais.";

            return;
        }


        if (!obterProfissionalSelecionadoId()) {

            listaServicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Cadastre ou ative um profissional
                    antes de criar agendamentos.
                </p>
            `;

            status.textContent =
                "Nenhum profissional ativo disponível.";

            return;
        }


        await Promise.all([
            carregarServicos(),
            carregarClientes()
        ]);


        setTimeout(
            function () {
                inputNome.focus();
            },
            20
        );
    }


    async function abrirModalEdicao(
        agendamento
    ) {

        if (
            !agendamento ||
            !agendamento.id
        ) {
            return;
        }


        modoEdicao =
            true;

        agendamentoEmEdicao =
            agendamento;


        form.reset();

        resetarControlesRecorrencia();

        if (blocoRecorrencia) {
            blocoRecorrencia.style.display =
                "none";
        }

        status.textContent =
            "";

        resumoTexto.textContent =
            "Carregando dados do agendamento...";


        const tituloModal =
            document.querySelector(
                "#titulo-modal-agendamento-manual"
            );

        if (tituloModal) {
            tituloModal.textContent =
                "Editar agendamento";
        }


        botaoSalvar.textContent =
            "Salvar alterações";


        inputNome.value =
            agendamento.cliente?.nome ||
            "";

        inputWhatsapp.value =
            mascararWhatsapp(
                agendamento.cliente?.whatsapp ||
                ""
            );


        const inputsPreenchidos =
            window.fusoHorarioSaaS.formatarInputsDataHora(
                agendamento.inicio
            );

        inputData.value = inputsPreenchidos.data;
        inputHora.value = inputsPreenchidos.hora;


        profissionalSelecionadoId =
            agendamento.profissional_id ||
            null;


        clienteSelecionado =
            agendamento.cliente
                ? {
                    id:
                        agendamento.cliente_id,

                    nome:
                        agendamento.cliente.nome,

                    whatsapp:
                        agendamento.cliente.whatsapp
                }
                : null;


        modal.classList.add(
            "ativo"
        );

        modal.setAttribute(
            "aria-hidden",
            "false"
        );


        if (inputBuscaServico) {
            inputBuscaServico.value =
                "";
        }


        if (avisoCliente) {
            avisoCliente.textContent =
                "";

            avisoCliente.className =
                "agendamento-aviso-cliente";
        }


        if (sugestoesCliente) {
            sugestoesCliente.innerHTML =
                "";

            sugestoesCliente.classList.remove(
                "ativo"
            );
        }


        try {

            await carregarProfissionais();


            profissionalSelecionadoId =
                agendamento.profissional_id ||
                profissionalSelecionadoId;


            renderizarSeletorProfissional();


            await Promise.all([
                carregarServicos(),
                carregarClientes()
            ]);


            atualizarAvisoCliente();

            marcarServicosDaEdicao();


            setTimeout(
                function () {
                    inputNome.focus();
                },
                20
            );

        } catch (erro) {

            console.error(
                "Erro ao abrir edição do agendamento:",
                erro
            );

            status.textContent =
                "Não foi possível carregar os dados para edição.";
        }
    }


    function fecharModal() {

        modal.classList.remove(
            "ativo"
        );

        modal.setAttribute(
            "aria-hidden",
            "true"
        );

        status.textContent = "";

        if (sugestoesCliente) {
            sugestoesCliente.classList.remove(
                "ativo"
            );
        }
    }


    async function validarDisponibilidade(
        inicio,
        fim
    ) {

        const partesInicioBarbearia =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(
                    inicio
                );

        const partesFimBarbearia =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(
                    fim
                );

        const [anoLocal, mesLocal, diaLocal] =
            partesInicioBarbearia.data
                .split("-")
                .map(Number);

        const diaSemana =
            new Date(
                Date.UTC(
                    anoLocal,
                    (mesLocal || 1) - 1,
                    diaLocal || 1,
                    12,
                    0,
                    0,
                    0
                )
            ).getUTCDay();


        const {
            data: expedientes,
            error: erroExpediente
        } =
            await supabaseV2
                .from("horarios_profissionais")
                .select(`
                    hora_inicio,
                    hora_fim
                `)
                .eq(
                    "profissional_id",
                    obterProfissionalSelecionadoId()
                )
                .eq(
                    "dia_semana",
                    diaSemana
                )
                .eq(
                    "ativo",
                    true
                );


        if (erroExpediente) {

            console.error(
                "Erro ao validar expediente:",
                erroExpediente
            );

            throw new Error(
                "Não foi possível consultar o expediente."
            );
        }


        if (
            !expedientes ||
            !expedientes.length
        ) {

            throw new Error(
                "O profissional não trabalha nessa data."
            );
        }


        const [horaInicioLocal, minutoInicioLocal] =
            partesInicioBarbearia.hora
                .split(":")
                .map(Number);

        const [horaFimLocal, minutoFimLocal] =
            partesFimBarbearia.hora
                .split(":")
                .map(Number);

        const inicioMinutos =
            (horaInicioLocal || 0) * 60 +
            (minutoInicioLocal || 0);

        const fimMinutos =
            (horaFimLocal || 0) * 60 +
            (minutoFimLocal || 0);


        const cabeNoExpediente =
            expedientes.some(
                function (expediente) {

                    const partesInicio =
                        expediente.hora_inicio
                            .slice(0, 5)
                            .split(":");

                    const partesFim =
                        expediente.hora_fim
                            .slice(0, 5)
                            .split(":");


                    const expedienteInicio =
                        Number(partesInicio[0]) * 60 +
                        Number(partesInicio[1]);

                    const expedienteFim =
                        Number(partesFim[0]) * 60 +
                        Number(partesFim[1]);


                    return (
                        inicioMinutos >=
                            expedienteInicio &&
                        fimMinutos <=
                            expedienteFim
                    );
                }
            );


        if (!cabeNoExpediente) {

            throw new Error(
                "O horário escolhido fica fora do expediente."
            );
        }


        const limitesDia =
            window.fusoHorarioSaaS
                .limitesDoDiaEmUtc(
                    partesInicioBarbearia.data
                );

        const inicioDia =
            limitesDia.inicio;

        const fimDia =
            new Date(
                limitesDia.fimExclusivo.getTime() - 1
            );


        const {
            data: ocupacoes,
            error: erroOcupacoes
        } =
            await supabaseV2.rpc(
                "ocupacoes_agenda",
                {
                    p_profissional_id:
                        obterProfissionalSelecionadoId(),

                    p_inicio_dia:
                        inicioDia.toISOString(),

                    p_fim_dia:
                        fimDia.toISOString()
                }
            );


        if (erroOcupacoes) {

            console.error(
                "Erro ao consultar ocupações:",
                erroOcupacoes
            );

            throw new Error(
                "Não foi possível consultar a disponibilidade."
            );
        }


        const conflito =
            (ocupacoes || []).some(
                function (ocupacao) {

                    if (
                        modoEdicao &&
                        agendamentoEmEdicao &&
                        (
                            String(
                                ocupacao.id || ""
                            ) ===
                                String(
                                    agendamentoEmEdicao.id
                                ) ||
                            String(
                                ocupacao.agendamento_id || ""
                            ) ===
                                String(
                                    agendamentoEmEdicao.id
                                )
                        )
                    ) {

                        return false;
                    }


                    const ocupadoInicio =
                        new Date(
                            ocupacao.inicio
                        );

                    const ocupadoFim =
                        new Date(
                            ocupacao.fim
                        );


                    return (
                        inicio < ocupadoFim &&
                        fim > ocupadoInicio
                    );
                }
            );


        if (conflito) {

            throw new Error(
                "Esse horário já está ocupado ou bloqueado."
            );
        }
    }


    async function resolverClienteParaEdicao(
        nome,
        whatsapp
    ) {

        validarClienteSelecionado();


        if (
            clienteSelecionado &&
            clienteSelecionado.id
        ) {

            return clienteSelecionado.id;
        }


        const existente =
            clientesDisponiveis.find(
                function (cliente) {

                    return (
                        somenteDigitos(
                            cliente.whatsapp
                        ) ===
                        whatsapp
                    );
                }
            );


        if (existente?.id) {
            return existente.id;
        }


        const {
            data,
            error
        } =
            await supabaseV2
                .from(
                    "clientes_v2"
                )
                .insert({
                    barbearia_id:
                        obterBarbeariaId(),

                    nome:
                        nome,

                    whatsapp:
                        whatsapp
                })
                .select(
                    "id"
                )
                .single();


        if (error) {
            throw error;
        }


        return data.id;
    }


    async function salvarEdicaoAgendamento(
        nome,
        whatsapp,
        selecionados,
        resumo,
        inicio,
        fim
    ) {

        if (
            !agendamentoEmEdicao ||
            !agendamentoEmEdicao.id
        ) {

            throw new Error(
                "Agendamento em edição não identificado."
            );
        }


        const profissionalId =
            obterProfissionalSelecionadoId();


        if (!profissionalId) {

            throw new Error(
                "Selecione um profissional."
            );
        }


        const idsServicos =
            selecionados.map(
                function (servico) {
                    return servico.id;
                }
            );


        const {
            data,
            error
        } =
            await supabaseV2.rpc(
                "editar_agendamento_manual",
                {
                    p_barbearia_id:
                        obterBarbeariaId(),

                    p_agendamento_id:
                        agendamentoEmEdicao.id,

                    p_profissional_id:
                        profissionalId,

                    p_nome:
                        nome,

                    p_whatsapp:
                        whatsapp,

                    p_inicio:
                        inicio.toISOString(),

                    p_servicos:
                        idsServicos
                }
            );


        if (error) {

            console.error(
                "Erro ao editar agendamento manual:",
                error
            );

            throw new Error(
                error.message ||
                "Não foi possível atualizar o agendamento."
            );
        }


        console.log(
            "Agendamento manual atualizado:",
            data
        );
    }


    async function atualizarModulosDepoisDeSalvar() {

        const tarefas = [];


        if (
            window.adminAgenda &&
            typeof window.adminAgenda.carregar ===
                "function"
        ) {

            tarefas.push(
                window.adminAgenda.carregar()
            );
        }


        if (
            window.adminClientes &&
            typeof window.adminClientes.carregar ===
                "function"
        ) {

            tarefas.push(
                window.adminClientes.carregar()
            );
        }


        if (
            window.adminFinanceiro &&
            typeof window.adminFinanceiro.carregar ===
                "function"
        ) {

            tarefas.push(
                window.adminFinanceiro.carregar()
            );
        }


        if (
            window.adminVisaoGeral &&
            typeof window.adminVisaoGeral.carregar ===
                "function"
        ) {

            tarefas.push(
                window.adminVisaoGeral.carregar()
            );
        }


        if (tarefas.length) {

            await Promise.allSettled(
                tarefas
            );
        }
    }


    prepararMelhoriasModal();


    inputWhatsapp.addEventListener(
        "input",
        function () {

            validarClienteSelecionado();

            atualizarSugestoesCliente(
                "whatsapp"
            );

            atualizarAvisoCliente();
        }
    );


    inputWhatsapp.addEventListener(
        "input",
        function () {

            inputWhatsapp.value =
                mascararWhatsapp(
                    inputWhatsapp.value
                );

            atualizarAvisoCliente();
        }
    );


    inputData.addEventListener(
        "change",
        calcularResumo
    );


    inputHora.addEventListener(
        "change",
        calcularResumo
    );


    botaoNovoAgendamento.addEventListener(
        "click",
        abrirModal
    );


    botaoFechar.addEventListener(
        "click",
        fecharModal
    );


    botaoCancelar.addEventListener(
        "click",
        fecharModal
    );


    modal.addEventListener(
        "click",
        function (event) {

            if (event.target === modal) {

                fecharModal();
            }
        }
    );


    document.addEventListener(
        "keydown",
        function (event) {

            if (
                event.key === "Escape" &&
                modal.classList.contains(
                    "ativo"
                )
            ) {

                fecharModal();
            }
        }
    );


    form.addEventListener(
        "submit",
        async function (event) {

            event.preventDefault();


            const nome =
                inputNome.value.trim();

            const whatsapp =
                somenteDigitos(
                    inputWhatsapp.value
                );

            const selecionados =
                obterServicosSelecionados();

            const resumo =
                calcularResumo();


            status.textContent = "";


            if (!nome) {

                status.textContent =
                    "Informe o nome do cliente.";

                inputNome.focus();

                return;
            }


            if (
                whatsapp.length < 10 ||
                whatsapp.length > 11
            ) {

                status.textContent =
                    "Informe um WhatsApp válido.";

                inputWhatsapp.focus();

                return;
            }


            if (
                !inputData.value ||
                !inputHora.value
            ) {

                status.textContent =
                    "Informe a data e o horário.";

                return;
            }


            if (!obterProfissionalSelecionadoId()) {

                status.textContent =
                    "Selecione um profissional.";

                if (selectProfissional) {
                    selectProfissional.focus();
                }

                return;
            }


            if (!selecionados.length) {

                status.textContent =
                    "Selecione pelo menos um serviço.";

                return;
            }


            const inicio =
                window.fusoHorarioSaaS.converterInputsParaUtc(
                    inputData.value,
                    inputHora.value
                );

            if (!inicio) {

                status.textContent =
                    "Data ou horário inválidos.";

                return;
            }


            const fim =
                new Date(
                    inicio.getTime() +
                    resumo.duracao * 60000
                );


            if (
                inicio.getTime() <=
                Date.now()
            ) {

                status.textContent =
                    "Escolha uma data e um horário futuros.";

                inputData.focus();

                return;
            }


            botaoSalvar.disabled = true;

            botaoSalvar.textContent =
                "Salvando...";

            status.textContent =
                "Verificando disponibilidade...";


            try {

                if (modoEdicao) {

                    status.textContent =
                        "Salvando alterações...";


                    await salvarEdicaoAgendamento(
                        nome,
                        whatsapp,
                        selecionados,
                        resumo,
                        inicio,
                        fim
                    );


                    const inputAgenda =
                        document.querySelector(
                            "#data-agenda-admin"
                        );


                    if (inputAgenda) {

                        inputAgenda.value =
                            inputData.value;

                        inputAgenda.dispatchEvent(
                            new Event(
                                "change",
                                {
                                    bubbles: true
                                }
                            )
                        );
                    }


                    fecharModal();


                    await atualizarModulosDepoisDeSalvar();


                    alert(
                        "Agendamento atualizado com sucesso."
                    );


                    modoEdicao =
                        false;

                    agendamentoEmEdicao =
                        null;


                    return;
                }


                const recorrente =
                    Boolean(
                        checkboxRecorrencia &&
                        checkboxRecorrencia.checked
                    );


                if (!recorrente) {

                    await validarDisponibilidade(
                        inicio,
                        fim
                    );
                }


                status.textContent =
                    recorrente
                        ? "Validando e criando recorrência..."
                        : "Registrando agendamento...";


                const idsServicos =
                    selecionados.map(
                        function (servico) {
                            return servico.id;
                        }
                    );


                let nomeFuncao =
                    "criar_agendamento_manual";

                let parametrosRpc = {
                    p_barbearia_id:
                        obterBarbeariaId(),

                    p_profissional_id:
                        obterProfissionalSelecionadoId(),

                    p_nome:
                        nome,

                    p_whatsapp:
                        whatsapp,

                    p_inicio:
                        inicio.toISOString(),

                    p_servicos:
                        idsServicos
                };


                let quantidadeRecorrencia =
                    1;


                if (recorrente) {

                    quantidadeRecorrencia =
                        Number(
                            inputQuantidadeRecorrencia?.value
                        );


                    if (
                        !Number.isInteger(
                            quantidadeRecorrencia
                        ) ||
                        quantidadeRecorrencia < 2 ||
                        quantidadeRecorrencia > 52
                    ) {

                        throw new Error(
                            "Informe uma quantidade entre 2 e 52 agendamentos."
                        );
                    }


                    const frequenciaSelecionada =
                        selectFrequenciaRecorrencia?.value;


                    const mapaFrequencias = {
                        "7": "semanal",
                        "14": "quinzenal",
                        "mensal": "mensal"
                    };


                    const frequenciaRpc =
                        mapaFrequencias[
                            frequenciaSelecionada
                        ];


                    if (!frequenciaRpc) {

                        throw new Error(
                            "Selecione uma frequência válida."
                        );
                    }


                    nomeFuncao =
                        "criar_agendamentos_recorrentes";


                    parametrosRpc = {
                        ...parametrosRpc,

                        p_frequencia:
                            frequenciaRpc,

                        p_quantidade:
                            quantidadeRecorrencia
                    };
                }


                const {
                    data,
                    error
                } =
                    await supabaseV2.rpc(
                        nomeFuncao,
                        parametrosRpc
                    );


                if (error) {

                    console.error(
                        "Erro ao criar agendamento manual:",
                        error
                    );

                    throw new Error(
                        "Não foi possível salvar o agendamento."
                    );
                }


                console.log(
                    recorrente
                        ? "Agendamentos recorrentes criados:"
                        : "Agendamento manual criado:",
                    data
                );


                const novaData =
                    new Date(
                        `${inputData.value}T12:00:00`
                    );


                const inputAgenda =
                    document.querySelector(
                        "#data-agenda-admin"
                    );


                if (inputAgenda) {

                    inputAgenda.value =
                        inputData.value;

                    inputAgenda.dispatchEvent(
                        new Event(
                            "change",
                            {
                                bubbles: true
                            }
                        )
                    );
                }


                fecharModal();


                await atualizarModulosDepoisDeSalvar();


                alert(
                    recorrente
                        ? `${quantidadeRecorrencia} agendamentos recorrentes criados com sucesso.`
                        : "Agendamento criado com sucesso."
                );

            } catch (erro) {

                console.error(
                    "Falha no agendamento manual:",
                    erro
                );

                status.textContent =
                    erro.message ||
                    "Não foi possível criar o agendamento.";

            } finally {

                botaoSalvar.disabled = false;

                botaoSalvar.textContent =
                    modoEdicao
                        ? "Salvar alterações"
                        : "Salvar agendamento";
            }
        }
    );


    document.addEventListener(
        "admin:profissionais-atualizados",
        async function () {

            try {

                await carregarProfissionais();

                if (
                    modal.classList.contains(
                        "ativo"
                    )
                ) {

                    await carregarServicos();

                }

            } catch (erro) {

                console.error(
                    "Erro ao atualizar profissionais do agendamento manual:",
                    erro
                );

            }

        }
    );


    window.adminAgendamentoManual = {

        abrir:
            abrirModal,

        editar:
            abrirModalEdicao,

        definirProfissional:
            function (profissionalId) {

                profissionalSelecionadoId =
                    profissionalId ||
                    null;

                renderizarSeletorProfissional();

            },

        obterProfissionalId:
            function () {

                return obterProfissionalSelecionadoId();

            },

        recarregarProfissionais:
            async function () {

                await carregarProfissionais();

                if (
                    modal.classList.contains(
                        "ativo"
                    )
                ) {

                    await carregarServicos();

                }

            }

    };

})();
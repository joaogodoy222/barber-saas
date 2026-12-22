(function () {

    "use strict";


    // =====================================================
    // CONFIGURA\u00c7\u00c3O
    // =====================================================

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


    // =====================================================
    // SEGURANÇA DE SAÍDA HTML
    // =====================================================

    function escaparHtml(valor) {

        return String(
            valor ?? ""
        )
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");

    }


    // =====================================================
    // ESTADO
    // =====================================================

    let servicosCarregados = [];

    let eventosConfigurados = false;

    let carregandoServicos = false;

    let primeiraConfiguracao = false;


    // =====================================================
    // ELEMENTOS
    // =====================================================

    let listaServicosAdmin;

    let totalServicos;
    let totalServicosAtivos;
    let totalServicosOnline;

    let buscaServico;

    let modalServico;
    let botaoNovoServico;
    let fecharModalServico;
    let cancelarServico;

    let formServico;
    let tituloModalServico;

    let servicoId;
    let servicoNome;
    let servicoDescricao;
    let servicoPreco;
    let servicoDuracao;
    let servicoCategoria;
    let servicoAtivo;
    let servicoOnline;

    let botaoSalvarServico;
    let usoPlano = null;
    let novoCadastro = null;


    // =====================================================
    // PLANO / LIMITES
    // =====================================================
    function mensagemLimitePlano(erro) {

        const mensagem =
            String(
                erro?.message ||
                erro?.details ||
                ""
            );

        if (
            !mensagem.includes(
                "LIMITE_PLANO_SERVICOS"
            )
        ) {
            return null;
        }

        /*
         * O banco continua sendo a autoridade do limite,
         * mas não exibimos texto bruto do Postgres/Supabase
         * diretamente ao usuário.
         */
        return (
            "O limite de serviços do seu plano foi atingido. " +
            "Para adicionar ou reativar outro serviço, altere o plano."
        );

    }

    async function carregarUsoPlano() {
        const barbeariaId = obterBarbeariaId();
        const [permissoesResp, usoResp] = await Promise.all([
            supabaseV2.rpc("obter_permissoes_saas", { p_barbearia_id: barbeariaId }),
            supabaseV2.rpc("obter_uso_plano", { p_barbearia_id: barbeariaId })
        ]);
        if (permissoesResp.error) throw permissoesResp.error;
        if (usoResp.error) throw usoResp.error;
        const permissoes = permissoesResp.data || {};
        const usoOriginal = usoResp.data || {};
        usoPlano = {
            ...usoOriginal,
            plano: { ...(usoOriginal.plano || {}), nome: permissoes.teste?.em_teste ? "Teste gr\u00e1tis" : (permissoes.plano?.nome || usoOriginal.plano?.nome) },
            servicos: {
                ...(usoOriginal.servicos || {}),
                limite: permissoes?.limites?.servicos ?? null
            }
        };
        atualizarInterfacePlano();
        return usoPlano;
    }

    function limitePlanoAtingido() {
        const usados = Number(usoPlano?.servicos?.usados ?? 0);
        const limite = usoPlano?.servicos?.limite;
        return limite != null && usados >= Number(limite);
    }

    function atualizarInterfacePlano() {
        if (!botaoNovoServico || !usoPlano) return;

        let aviso = document.querySelector("#aviso-plano-servicos");
        if (!aviso) {
            aviso = document.createElement("p");
            aviso.id = "aviso-plano-servicos";
            aviso.className = "texto-secundario-admin";
            aviso.style.marginTop = "8px";
            botaoNovoServico.insertAdjacentElement("afterend", aviso);
        }

        const usados = Number(usoPlano.servicos?.usados ?? 0);
        const limite = usoPlano.servicos?.limite;
        const plano = usoPlano.plano?.nome || "Plano atual";

        if (limite == null) {
            botaoNovoServico.disabled = false;
            aviso.textContent = `${usados} servi\u00e7o(s) ativo(s) \u00b7 ${plano} sem limite`;
            return;
        }

        const atingido = usados >= Number(limite);
        botaoNovoServico.disabled = atingido;
        botaoNovoServico.title = atingido
            ? `Limite de ${limite} servi\u00e7o(s) atingido no plano ${plano}.`
            : "";
        aviso.textContent = atingido
            ? `${usados} de ${limite} servi\u00e7o(s) utilizados \u00b7 limite do ${plano} atingido`
            : `${usados} de ${limite} servi\u00e7o(s) utilizados \u00b7 ${plano}`;
    }


    // =====================================================
    // BUSCAR ELEMENTOS
    // =====================================================

    function buscarElementos() {

        listaServicosAdmin =
            document.querySelector(
                "#lista-servicos-admin"
            );

        totalServicos =
            document.querySelector(
                "#total-servicos"
            );

        totalServicosAtivos =
            document.querySelector(
                "#total-servicos-ativos"
            );

        totalServicosOnline =
            document.querySelector(
                "#total-servicos-online"
            );

        buscaServico =
            document.querySelector(
                "#busca-servico"
            );


        modalServico =
            document.querySelector(
                "#modal-servico"
            );

        botaoNovoServico =
            document.querySelector(
                "#botao-novo-servico"
            );

        fecharModalServico =
            document.querySelector(
                "#fechar-modal-servico"
            );

        cancelarServico =
            document.querySelector(
                "#cancelar-servico"
            );


        formServico =
            document.querySelector(
                "#form-servico"
            );

        tituloModalServico =
            document.querySelector(
                "#titulo-modal-servico"
            );


        servicoId =
            document.querySelector(
                "#servico-id"
            );

        servicoNome =
            document.querySelector(
                "#servico-nome"
            );

        servicoDescricao =
            document.querySelector(
                "#servico-descricao"
            );

        servicoPreco =
            document.querySelector(
                "#servico-preco"
            );
        // Um campo numérico nativo pode descartar a vírgula antes da leitura.
        if (servicoPreco) {
            servicoPreco.type = "text";
            servicoPreco.inputMode = "decimal";
            servicoPreco.autocomplete = "off";
            servicoPreco.removeAttribute("min");
            servicoPreco.removeAttribute("step");
        }

        servicoDuracao =
            document.querySelector(
                "#servico-duracao"
            );

        servicoCategoria =
            document.querySelector(
                "#servico-categoria"
            );

        servicoAtivo =
            document.querySelector(
                "#servico-ativo"
            );

        servicoOnline =
            document.querySelector(
                "#servico-online"
            );


        botaoSalvarServico =
            document.querySelector(
                "#salvar-servico"
            );

    }


    // =====================================================
    // FORMATADOR
    // =====================================================

    function formatarPrecoServico(
        valor
    ) {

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


    // =====================================================
    // CARREGAR SERVI\u00c7OS
    // =====================================================

    async function carregarServicos() {

        if (
            carregandoServicos ||
            !listaServicosAdmin
        ) {
            return;
        }


        carregandoServicos =
            true;


        listaServicosAdmin.innerHTML = `
            <div class="estado-carregando-admin">
                Carregando servi\u00e7os...
            </div>
        `;


        try {

            const {
                data,
                error
            } =
                await supabaseV2
                    .from(
                        "servicos_v2"
                    )
                    .select(
                        `
                        id,
                        nome,
                        descricao,
                        preco,
                        duracao_minutos,
                        categoria,
                        ativo,
                        permite_agendamento_online
                        `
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
                    "Erro ao carregar servi\u00e7os:",
                    error
                );


                listaServicosAdmin.innerHTML = `
                    <div class="estado-carregando-admin">
                        N\u00e3o foi poss\u00edvel carregar os servi\u00e7os.
                    </div>
                `;

                return;

            }


            servicosCarregados =
                data || [];


            atualizarResumo();


            renderizarServicos(
                servicosCarregados
            );

            await carregarUsoPlano();


        } catch (erro) {

            console.error(
                "Erro inesperado ao carregar servi\u00e7os:",
                erro
            );


            listaServicosAdmin.innerHTML = `
                <div class="estado-carregando-admin">
                    N\u00e3o foi poss\u00edvel carregar os servi\u00e7os.
                </div>
            `;


        } finally {

            carregandoServicos =
                false;

        }

    }


    // =====================================================
    // RESUMO
    // =====================================================

    function atualizarResumo() {

        const ativos =
            servicosCarregados.filter(
                function (servico) {

                    return (
                        servico.ativo ===
                        true
                    );

                }
            );


        const online =
            servicosCarregados.filter(
                function (servico) {

                    return (
                        servico.ativo ===
                            true &&
                        servico.permite_agendamento_online ===
                            true
                    );

                }
            );


        totalServicos.textContent =
            servicosCarregados.length;


        totalServicosAtivos.textContent =
            ativos.length;


        totalServicosOnline.textContent =
            online.length;

    }


    // =====================================================
    // RENDERIZAR
    // =====================================================

    function renderizarServicos(
        servicos
    ) {

        if (!listaServicosAdmin) {
            return;
        }


        listaServicosAdmin.innerHTML =
            "";


        if (!servicos.length) {

            primeiraConfiguracao = true;

            listaServicosAdmin.innerHTML = `
                <div class="estado-carregando-admin">
                    <strong>Cadastre seu primeiro servi\u00e7o</strong>
                    <br>
                    Informe nome, pre\u00e7o e dura\u00e7\u00e3o para come\u00e7ar
                    a montar o agendamento online da barbearia.
                </div>
            `;

            return;

        }

        primeiraConfiguracao = false;


        servicos.forEach(
            function (servico) {

                const card =
                    document.createElement(
                        "article"
                    );


                card.className =
                    "servico-admin-card";


                card.innerHTML = `

                    <div class="servico-admin-info">

                        <strong>
                            ${
                                escaparHtml(
                                    servico.nome ||
                                    "Serviço"
                                )
                            }
                        </strong>

                        <p>
                            ${
                                escaparHtml(
                                    servico.descricao ||
                                    "Sem descrição"
                                )
                            }
                        </p>

                        ${
                            servico.categoria
                                ? `
                                    <span class="servico-categoria">
                                        ${
                                            escaparHtml(
                                                servico.categoria
                                            )
                                        }
                                    </span>
                                `
                                : ""
                        }

                    </div>


                    <div class="servico-admin-dado">

                        <span>
                            Pre\u00e7o
                        </span>

                        <strong>
                            ${formatarPrecoServico(
                                servico.preco
                            )}
                        </strong>

                    </div>


                    <div class="servico-admin-dado">

                        <span>
                            Dura\u00e7\u00e3o
                        </span>

                        <strong>
                            ${servico.duracao_minutos} min
                        </strong>

                    </div>


                    <div>

                        <button
                            class="status-servico botao-status-servico ${
                                servico.ativo
                                    ? "ativo"
                                    : "inativo"
                            }"
                            type="button"
                            data-id="${escaparHtml(servico.id)}"
                            data-ativo="${servico.ativo}"
                        >
                            ${
                                servico.ativo
                                    ? "Ativo"
                                    : "Inativo"
                            }
                        </button>

                    </div>


                    <button
                        class="botao-editar-servico"
                        type="button"
                        data-id="${escaparHtml(servico.id)}"
                    >
                        Editar
                    </button>

                `;


                listaServicosAdmin.appendChild(
                    card
                );

            }
        );

    }


    // =====================================================
    // FILTRAR
    // =====================================================

    function filtrarServicos() {

        const termo =
            buscaServico
                .value
                .trim()
                .toLowerCase();


        if (!termo) {

            renderizarServicos(
                servicosCarregados
            );

            return;

        }


        const filtrados =
            servicosCarregados.filter(
                function (servico) {

                    const nome =
                        String(
                            servico.nome ||
                            ""
                        ).toLowerCase();


                    const descricao =
                        String(
                            servico.descricao ||
                            ""
                        ).toLowerCase();


                    const categoria =
                        String(
                            servico.categoria ||
                            ""
                        ).toLowerCase();


                    return (
                        nome.includes(
                            termo
                        ) ||
                        descricao.includes(
                            termo
                        ) ||
                        categoria.includes(
                            termo
                        )
                    );

                }
            );


        renderizarServicos(
            filtrados
        );

    }


    // =====================================================
    // ABRIR NOVO
    // =====================================================

    async function abrirNovoServico() {
        const loja = obterBarbeariaId();
        if (botaoSalvarServico.disabled || modalServico.classList.contains("ativo")) return;

        try {
            await carregarUsoPlano();
        } catch (erro) {
            console.error("Erro ao consultar plano:", erro);
        }

        if (limitePlanoAtingido()) {
            const limite = usoPlano?.servicos?.limite;
            const plano = usoPlano?.plano?.nome || "atual";
            alert(
                `Voc\u00ea j\u00e1 utiliza ${limite} de ${limite} servi\u00e7o(s), limite do plano ${plano}. Para adicionar outro servi\u00e7o, ser\u00e1 necess\u00e1rio mudar de plano.`
            );
            return;
        }

        if (loja !== obterBarbeariaId() || modalServico.classList.contains("ativo")) return;
        novoCadastro = { loja, id: window.crypto.randomUUID() };
        formServico.reset();


        servicoId.value =
            "";


        servicoAtivo.checked =
            true;


        servicoOnline.checked =
            true;


        tituloModalServico.textContent =
            "Novo servi\u00e7o";


        modalServico.classList.add(
            "ativo"
        );


        modalServico.setAttribute(
            "aria-hidden",
            "false"
        );

    }


    // =====================================================
    // ABRIR EDI\u00c7\u00c3O
    // =====================================================

    function abrirEdicaoServico(id) {
        if (botaoSalvarServico.disabled) return;
        novoCadastro = null;

        const servico =
            servicosCarregados.find(
                function (item) {

                    return (
                        String(
                            item.id
                        ) ===
                        String(
                            id
                        )
                    );

                }
            );


        if (!servico) {

            console.error(
                "Servi\u00e7o n\u00e3o encontrado:",
                id
            );

            return;

        }


        servicoId.value =
            servico.id;


        servicoNome.value =
            servico.nome || "";


        servicoDescricao.value =
            servico.descricao || "";


        servicoPreco.value = String(servico.preco ?? 0).replace(".", ",");


        servicoDuracao.value =
            servico.duracao_minutos || "";


        servicoCategoria.value =
            servico.categoria || "";


        servicoAtivo.checked =
            servico.ativo === true;


        servicoOnline.checked =
            servico.permite_agendamento_online ===
            true;


        tituloModalServico.textContent =
            "Editar servi\u00e7o";


        modalServico.classList.add(
            "ativo"
        );


        modalServico.setAttribute(
            "aria-hidden",
            "false"
        );

    }


    // =====================================================
    // FECHAR MODAL
    // =====================================================

    function fecharModal() {
        if (botaoSalvarServico.disabled) return;
        novoCadastro = null;

        if (!modalServico) {
            return;
        }


        modalServico.classList.remove(
            "ativo"
        );


        modalServico.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    // =====================================================
    // ALTERAR STATUS
    // =====================================================

    async function alterarStatusServico(
        botao
    ) {

        const id =
            botao.dataset.id;


        const estaAtivo =
            botao.dataset.ativo ===
            "true";


        const novoStatus =
            !estaAtivo;


        botao.disabled =
            true;


        try {

            const {
                error
            } =
                await supabaseV2
                    .from(
                        "servicos_v2"
                    )
                    .update({
                        ativo:
                            novoStatus
                    })
                    .eq(
                        "id",
                        id
                    )
                    .eq(
                        "barbearia_id",
                        obterBarbeariaId()
                    );


            if (error) {

                console.error(
                    "Erro ao alterar status:",
                    error
                );

                const mensagemLimite = mensagemLimitePlano(error);

                alert(
                    mensagemLimite ||
                    "N\u00e3o foi poss\u00edvel alterar o status."
                );

                if (mensagemLimite) {
                    await carregarUsoPlano();
                }

                return;

            }


            await carregarServicos();


            document.dispatchEvent(
                new CustomEvent(
                    "admin:servicos-atualizados",
                    {
                        detail: {
                            barbeariaId:
                                obterBarbeariaId(),
                            servicoId:
                                id,
                            statusAlterado:
                                true
                        }
                    }
                )
            );


        } catch (erro) {

            console.error(
                "Erro inesperado ao alterar status:",
                erro
            );

            alert(
                "N\u00e3o foi poss\u00edvel alterar o status."
            );


        } finally {

            botao.disabled =
                false;

        }

    }


    // =====================================================
    // SALVAR SERVI\u00c7O
    // =====================================================

    async function salvarServico(
        event
    ) {

        event.preventDefault();

        const nome =
            servicoNome.value.trim();


        const descricao =
            servicoDescricao.value.trim();


        const textoPreco = servicoPreco.value.trim();
        const preco = /^\d{1,8}(?:[.,]\d{1,2})?$/.test(textoPreco)
            ? Number(textoPreco.replace(",", "."))
            : NaN;


        const duracao =
            Number(
                servicoDuracao.value
            );


        const categoria =
            servicoCategoria.value.trim();


        const ativo =
            servicoAtivo.checked;


        const online =
            servicoOnline.checked;


        if (!nome) {

            alert(
                "Informe o nome do servi\u00e7o."
            );

            return;

        }


        if (
            Number.isNaN(preco) ||
            preco < 0
        ) {

            alert(
                "Informe um preço de 0 a 99999999,99. Use até duas casas decimais, sem separador de milhar."
            );

            return;

        }


        if (
            Number.isNaN(duracao) ||
            duracao < 5
        ) {

            alert(
                "Informe uma dura\u00e7\u00e3o v\u00e1lida."
            );

            return;

        }


        const dadosServico = {

            barbearia_id:
                obterBarbeariaId(),

            nome:
                nome,

            descricao:
                descricao || null,

            preco:
                preco,

            duracao_minutos:
                duracao,

            categoria:
                categoria || null,

            ativo:
                ativo,

            permite_agendamento_online:
                online

        };


        if (botaoSalvarServico.disabled) return;
        const cadastro = novoCadastro;
        const editando = Boolean(servicoId.value);
        if (!editando && (!cadastro || cadastro.loja !== dadosServico.barbearia_id)) {
            alert("A empresa mudou. Atualize a página antes de cadastrar o serviço.");
            return;
        }
        botaoSalvarServico.disabled = true;


        botaoSalvarServico.textContent =
            "Salvando...";


        try {

            let resultado;

            let servicoCriadoId = null;

            if (editando) {

                resultado =
                    await supabaseV2
                        .from(
                            "servicos_v2"
                        )
                        .update(
                            dadosServico
                        )
                        .eq(
                            "id",
                            servicoId.value
                        )
                        .eq(
                            "barbearia_id",
                            obterBarbeariaId()
                        )
                        .select("id")
                        .single();

            } else {

                resultado = await supabaseV2.rpc("eg_criar_servico_v1", {
                    p_loja: cadastro.loja,
                    p_id: cadastro.id,
                    p_nome: nome,
                    p_descricao: dadosServico.descricao,
                    p_preco: preco,
                    p_duracao: duracao,
                    p_categoria: dadosServico.categoria,
                    p_ativo: ativo,
                    p_online: online
                });
                if (resultado.error) throw resultado.error;
                if (resultado.data?.id !== cadastro.id ||
                    typeof resultado.data.vinculado !== "boolean") throw new Error("EG_CONFERIR_SERVICO");
            }
            if (dadosServico.barbearia_id !== obterBarbeariaId()) return;

            if (resultado.error) {

                console.error(
                    "Erro ao salvar servi\u00e7o:",
                    resultado.error
                );


                const mensagemLimite = mensagemLimitePlano(resultado.error);

                alert(
                    mensagemLimite ||
                    "N\u00e3o foi poss\u00edvel salvar o servi\u00e7o."
                );

                if (mensagemLimite) {
                    await carregarUsoPlano();
                }

                return;

            }


            servicoCriadoId =
                resultado.data?.id ||
                servicoId.value ||
                null;


            novoCadastro = null;
            modalServico.classList.remove("ativo");
            modalServico.setAttribute("aria-hidden", "true");
            if (!editando && !resultado.data.vinculado) {
                alert("Serviço salvo. Para receber agendamentos, abra Profissionais, edite quem atende e marque este serviço.");
            }
            await carregarServicos();


            document.dispatchEvent(
                new CustomEvent(
                    "admin:servicos-atualizados",
                    {
                        detail: {
                            barbeariaId:
                                obterBarbeariaId(),

                            servicoId:
                                servicoCriadoId,

                            novo:
                                !editando,

                            primeiraConfiguracao:
                                primeiraConfiguracao
                        }
                    }
                )
            );


        } catch (erro) {

            if (!editando) {
                if (dadosServico.barbearia_id !== obterBarbeariaId()) return;
                const limite = mensagemLimitePlano(erro);
                const msg = String(erro?.message || "");
                alert(limite ||
                    (erro?.code === "PGRST202" ? "O cadastro de serviços precisa da atualização 88 no Supabase." :
                    erro?.code === "23505" || msg.includes("EG_CONFERIR_SERVICO") ? "Esse cadastro pode já ter sido salvo. Atualize a página e confira a lista antes de repetir." :
                    msg.includes("ASSINATURA_INATIVA") ? "Confira a assinatura da empresa antes de salvar." :
                    erro?.code === "42501" ? "Confira a permissão de administrador desta empresa." :
                    "Não foi possível confirmar a gravação. Confira a lista antes de iniciar um novo cadastro."));
                if (limite) await carregarUsoPlano().catch(() => {});
                return;
            }

            console.error(
                "Erro inesperado ao salvar servi\u00e7o:",
                erro
            );


            const mensagemLimite = mensagemLimitePlano(erro);

            alert(
                mensagemLimite ||
                "N\u00e3o foi poss\u00edvel salvar o servi\u00e7o."
            );

            if (mensagemLimite) {
                await carregarUsoPlano();
            }


        } finally {

            botaoSalvarServico.disabled =
                false;


            botaoSalvarServico.textContent =
                "Salvar servi\u00e7o";

        }

    }


    // =====================================================
    // EVENTOS
    // =====================================================

    function configurarEventos() {

        if (eventosConfigurados) {
            return;
        }


        eventosConfigurados =
            true;


        if (buscaServico) {

            buscaServico.addEventListener(
                "input",
                filtrarServicos
            );

        }


        if (botaoNovoServico) {

            botaoNovoServico.addEventListener(
                "click",
                abrirNovoServico
            );

        }


        if (fecharModalServico) {

            fecharModalServico.addEventListener(
                "click",
                fecharModal
            );

        }


        if (cancelarServico) {

            cancelarServico.addEventListener(
                "click",
                fecharModal
            );

        }


        if (modalServico) {

            modalServico.addEventListener(
                "click",
                function (event) {

                    if (
                        event.target ===
                        modalServico
                    ) {

                        fecharModal();

                    }

                }
            );

        }


        if (formServico) {

            formServico.addEventListener(
                "submit",
                salvarServico
            );

        }


        if (listaServicosAdmin) {

            listaServicosAdmin.addEventListener(
                "click",
                async function (event) {

                    const botaoStatus =
                        event.target.closest(
                            ".botao-status-servico"
                        );


                    if (botaoStatus) {

                        await alterarStatusServico(
                            botaoStatus
                        );

                        return;

                    }


                    const botaoEditar =
                        event.target.closest(
                            ".botao-editar-servico"
                        );


                    if (!botaoEditar) {
                        return;
                    }


                    abrirEdicaoServico(
                        botaoEditar.dataset.id
                    );

                }
            );

        }


        document.addEventListener(
            "keydown",
            function (event) {

                if (
                    event.key ===
                    "Escape"
                ) {

                    fecharModal();

                }

            }
        );

    }


    // =====================================================
    // INICIALIZAR
    // =====================================================

    function iniciarServicos() {

        buscarElementos();

        configurarEventos();

    }


    // =====================================================
    // EVENTO DO PAINEL
    // =====================================================

    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "servicos"
            ) {
                return;
            }


            iniciarServicos();


            await carregarServicos();

        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-servicos"
                );

            if (
                pagina &&
                pagina.classList.contains("ativa")
            ) {

                iniciarServicos();
                await carregarServicos();

            }

        }
    );


    // =====================================================
    // API
    // =====================================================

    window.adminServicos = {

        carregar:
            carregarServicos,

        carregarUsoPlano:
            carregarUsoPlano,

        obterUsoPlano:
            function () {
                return usoPlano;
            },

        obterServicos:
            function () {

                return [
                    ...servicosCarregados
                ];

            },

        estaNaPrimeiraConfiguracao:
            function () {

                return (
                    servicosCarregados.length ===
                    0
                );

            }

    };


    // =====================================================
    // PREPARA\u00c7\u00c3O
    // =====================================================

    if (
        document.readyState ===
        "loading"
    ) {

        document.addEventListener(
            "DOMContentLoaded",
            iniciarServicos
        );

    } else {

        iniciarServicos();

    }

})();
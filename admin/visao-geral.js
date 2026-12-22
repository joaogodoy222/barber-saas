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


    function obterInicioFimHoje() {

        const hojeBarbearia =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(
                    new Date()
                )
                .data;

        const limites =
            window.fusoHorarioSaaS
                .limitesDoDiaEmUtc(
                    hojeBarbearia
                );

        return {
            inicio: limites.inicio.toISOString(),
            fim: limites.fimExclusivo.toISOString()
        };
    }


    function formatarDinheiro(valor) {

        return Number(valor || 0).toLocaleString(
            "pt-BR",
            {
                style: "currency",
                currency: "BRL"
            }
        );
    }


    function formatarHora(data) {

        if (!data) {
            return "--:--";
        }

        return window.fusoHorarioSaaS
            .formatarHoraFuso(
                data
            );
    }


    function definirTexto(seletor, texto) {

        const elemento =
            document.querySelector(seletor);

        if (elemento) {
            elemento.textContent = texto;
        }
    }


    async function buscarAgendamentosHoje() {

        const periodo =
            obterInicioFimHoje();

        const loja = obterBarbeariaId();
        const linhas = [];
        for (;;) {
            const {data,error}=await supabaseV2.from("agendamentos_v2")
                .select("id,inicio,fim,status,valor_total,cliente_id,profissional_id")
                .eq("barbearia_id",loja).gte("inicio",periodo.inicio).lt("inicio",periodo.fim)
                .neq("status","cancelado").order("inicio").order("id")
                .range(linhas.length,linhas.length+499);
            if (error) throw error;
            if (loja!==obterBarbeariaId()) throw Error("Empresa alterada");
            if (!data?.length) break;
            linhas.push(...data);
        }
        if (linhas.some(a=>a.status==="concluido")) {
            const vendas=await window.financeiroDatasSaaS.listarPeriodo(loja,periodo);
            const valores=new Map(vendas.filter(a=>a.status==="concluido").map(a=>[a.id,a.valor_total]));
            for(const a of linhas) if(valores.has(a.id)) a.valor_total=valores.get(a.id);
        }
        return linhas;
    }

    async function buscarClientes() {

        const { count, error } =
            await supabaseV2
                .from("clientes_v2")
                .select(
                    "id",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                );

        if (error) {
            throw error;
        }

        return count || 0;
    }


    async function buscarServicosAtivos() {

        const { count, error } =
            await supabaseV2
                .from("servicos_v2")
                .select(
                    "id",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "barbearia_id",
                    obterBarbeariaId()
                )
                .eq(
                    "ativo",
                    true
                );

        if (error) {
            throw error;
        }

        return count || 0;
    }


    async function buscarClientesDosAgendamentos(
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
                .from("clientes_v2")
                .select(
                    "id, nome, whatsapp"
                )
                .in(
                    "id",
                    ids
                );

        if (error) {
            throw error;
        }

        const clientesPorId = {};

        (data || []).forEach(
            function (cliente) {

                clientesPorId[
                    cliente.id
                ] = cliente;

            }
        );

        return clientesPorId;
    }


    async function buscarProfissionaisDosAgendamentos(
        agendamentos
    ) {

        const ids = [
            ...new Set(
                agendamentos
                    .map(
                        agendamento =>
                            agendamento.profissional_id
                    )
                    .filter(Boolean)
            )
        ];


        if (!ids.length) {
            return {};
        }


        const { data, error } =
            await supabaseV2
                .from("profissionais")
                .select("id, nome")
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


        const profissionaisPorId =
            {};


        (data || []).forEach(
            function (profissional) {

                profissionaisPorId[
                    profissional.id
                ] = profissional;

            }
        );


        return profissionaisPorId;
    }


    async function buscarExpedienteHoje() {

        const hoje =
            new Date().getDay();


        const {
            data: profissionais,
            error: erroProfissionais
        } =
            await supabaseV2
                .from("profissionais")
                .select("id, nome")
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


        if (erroProfissionais) {
            throw erroProfissionais;
        }


        if (!profissionais?.length) {
            return [];
        }


        const ids =
            profissionais.map(
                profissional =>
                    profissional.id
            );


        const {
            data: horarios,
            error: erroHorarios
        } =
            await supabaseV2
                .from(
                    "horarios_profissionais"
                )
                .select(`
                    profissional_id,
                    dia_semana,
                    hora_inicio,
                    hora_fim,
                    ativo
                `)
                .in(
                    "profissional_id",
                    ids
                )
                .eq(
                    "dia_semana",
                    hoje
                )
                .eq(
                    "ativo",
                    true
                );


        if (erroHorarios) {
            throw erroHorarios;
        }


        const horariosPorProfissional =
            {};

        (horarios || []).forEach(
            function (horario) {

                horariosPorProfissional[
                    horario.profissional_id
                ] = horario;

            }
        );


        return profissionais.map(
            function (profissional) {

                return {
                    ...profissional,
                    horario:
                        horariosPorProfissional[
                            profissional.id
                        ] || null
                };

            }
        );
    }


    function preencherIndicadores(
        agendamentos,
        totalClientes,
        totalServicos
    ) {

        const faturamento =
            agendamentos.reduce(
                function (
                    total,
                    agendamento
                ) {

                    return total +
                        Number(
                            agendamento.valor_total ||
                            0
                        );

                },
                0
            );


        definirTexto(
            "#dashboard-agendamentos-hoje",
            String(
                agendamentos.length
            )
        );


        definirTexto(
            "#dashboard-faturamento-hoje",
            formatarDinheiro(
                faturamento
            )
        );


        definirTexto(
            "#dashboard-total-clientes",
            String(
                totalClientes
            )
        );


        definirTexto(
            "#dashboard-servicos-ativos",
            String(
                totalServicos
            )
        );
    }


    function preencherProximosAtendimentos(
        agendamentos,
        clientesPorId,
        profissionaisPorId
    ) {

        const container =
            document.querySelector(
                "#dashboard-proximos-agendamentos"
            );

        if (!container) {
            return;
        }


        const agora =
            new Date();


        const proximos =
            agendamentos
                .filter(
                    function (
                        agendamento
                    ) {

                        return agendamento.status !== "concluido" && new Date(
                            agendamento.fim
                        ) >= agora;
                    }
                )
                .slice(
                    0,
                    5
                );


        if (!proximos.length) {

            container.innerHTML = `
                <div class="dashboard-vazio">
                    Nenhum atendimento restante para hoje.
                </div>
            `;

            return;
        }


        container.innerHTML =
            proximos
                .map(
                    function (
                        agendamento
                    ) {

                        const cliente =
                            clientesPorId[
                                agendamento.cliente_id
                            ];

                        const nome =
                            cliente?.nome ||
                            "Cliente";

                        const profissional =
                            profissionaisPorId[
                                agendamento.profissional_id
                            ];

                        const nomeProfissional =
                            profissional?.nome ||
                            "Profissional";

                        return `
                            <div class="dashboard-atendimento">

                                <div class="dashboard-atendimento-hora">
                                    ${formatarHora(
                                        agendamento.inicio
                                    )}
                                </div>

                                <div class="dashboard-atendimento-info">

                                    <strong>
                                        ${escaparHtml(nome)}
                                    </strong>

                                    <span>
                                        ${nomeProfissional} \u2022
                                        ${escaparHtml(agendamento.status)}
                                    </span>

                                </div>

                                <div class="dashboard-atendimento-valor">
                                    ${formatarDinheiro(
                                        agendamento.valor_total
                                    )}
                                </div>

                            </div>
                        `;
                    }
                )
                .join("");
    }
        function preencherExpedienteHoje(
        profissionais
    ) {

        const container =
            document.querySelector(
                "#dashboard-expediente-hoje"
            );

        if (!container) {
            return;
        }


        if (!profissionais.length) {

            container.innerHTML = `
                <div class="dashboard-vazio">
                    Nenhum profissional ativo cadastrado.
                </div>
            `;

            return;
        }


        container.innerHTML =
            profissionais
                .map(
                    function (profissional) {

                        const horario =
                            profissional.horario;

                        let textoHorario =
                            "Sem expediente hoje";


                        if (
                            horario?.hora_inicio &&
                            horario?.hora_fim
                        ) {

                            textoHorario =
                                `${String(
                                    horario.hora_inicio
                                ).slice(0, 5)}
                                às
                                ${String(
                                    horario.hora_fim
                                ).slice(0, 5)}`;
                        }


                        return `
                            <div class="dashboard-expediente-item">

                                <strong>
                                    ${escaparHtml(profissional.nome)}
                                </strong>

                                <span>
                                    ${textoHorario}
                                </span>

                            </div>
                        `;
                    }
                )
                .join("");
    }


    function formatarDataCompleta(data) {

        if (!data) {
            return "";
        }


        return window.fusoHorarioSaaS
            .formatarDataFuso(
                data
            );
    }


    function calcularDiasRestantes(
        dataFim
    ) {

        if (!dataFim) {
            return 0;
        }


        const agora =
            new Date();

        const fim =
            new Date(dataFim);


        const diferenca =
            fim.getTime() -
            agora.getTime();


        if (diferenca <= 0) {
            return 0;
        }


        return Math.max(
            1,
            Math.ceil(
                diferenca /
                (
                    1000 *
                    60 *
                    60 *
                    24
                )
            )
        );
    }


    function obterEstadoTeste(
        permissoes
    ) {

        const teste =
            permissoes?.teste ||
            {};


        const emTeste =
            teste.em_teste === true ||
            teste.ativo === true ||
            permissoes?.em_teste === true;


        const inicio =
            teste.teste_inicia_em ||
            teste.inicia_em ||
            permissoes?.teste_inicia_em ||
            null;


        const fim =
            teste.teste_termina_em ||
            teste.termina_em ||
            permissoes?.teste_termina_em ||
            null;


        const expirado = teste.expirado === true ||
            (emTeste && permissoes?.acesso_bloqueado === true);

        return {
            emTeste,
            inicio,
            fim,
            expirado,
            ativo:
                emTeste &&
                !expirado
        };
    }


    function obterLimitesTeste(
        permissoes
    ) {

        return {
            profissionais:
                Number(
                    permissoes
                        ?.limites
                        ?.profissionais ??
                    3
                ),

            servicos:
                Number(
                    permissoes
                        ?.limites
                        ?.servicos ??
                    15
                ),

            whatsapp:
                Number(
                    permissoes
                        ?.limites
                        ?.whatsapp ??
                    100
                )
        };
    }


    async function obterPermissoesVisaoGeral() {

        try {

            if (
                window.permissoesSaaS
                    ?.carregar
            ) {

                const estado =
                    await window
                        .permissoesSaaS
                        .carregar();

                if (estado) {
                    return estado;
                }
            }


            const barbeariaId =
                obterBarbeariaId();


            const {
                data,
                error
            } =
                await supabaseV2.rpc(
                    "obter_permissoes_saas",
                    {
                        p_barbearia_id:
                            barbeariaId
                    }
                );


            if (error) {
                throw error;
            }


            return data || null;

        } catch (erro) {

            console.error(
                "Erro ao carregar permissões na Visão Geral:",
                erro
            );

            return null;
        }
    }


    async function obterUsoPlanoVisaoGeral() {

        try {

            const {
                data,
                error
            } =
                await supabaseV2.rpc(
                    "obter_uso_plano",
                    {
                        p_barbearia_id:
                            obterBarbeariaId()
                    }
                );


            if (error) {
                throw error;
            }


            return data || null;

        } catch (erro) {

            console.error(
                "Erro ao carregar uso do plano:",
                erro
            );

            return null;
        }
    }


    function garantirCardPlano() {

        let card =
            document.querySelector(
                "#dashboard-card-plano"
            );


        if (card) {
            return card;
        }


        /*
         * Compatibilidade com a estrutura
         * antiga da Visão Geral.
         */

        const candidatos = [
            ".dashboard-plano-card",
            ".card-plano-dashboard",
            "[data-dashboard-plano]",
            ".visao-geral-plano"
        ];


        for (
            const seletor
            of candidatos
        ) {

            card =
                document.querySelector(
                    seletor
                );


            if (card) {

                card.id =
                    "dashboard-card-plano";

                return card;
            }
        }


        return null;
    }


    function textoLimiteUso(
        usados,
        limite
    ) {

        const quantidade =
            Number(
                usados || 0
            );


        if (
            limite === null ||
            limite === undefined
        ) {

            return `${quantidade} cadastrados`;
        }


        return `${quantidade} de ${limite}`;
    }


    function renderizarCardPlano(
        permissoes,
        usoPlano
    ) {

        const card =
            garantirCardPlano();


        if (!card) {
            return;
        }


        const teste =
            obterEstadoTeste(
                permissoes
            );


        /*
         * =================================================
         * TESTE GRÁTIS
         * =================================================
         *
         * O plano_id interno pode apontar para Essencial,
         * mas isso NÃO significa que o cliente assinou
         * o Essencial.
         *
         * Enquanto em_teste estiver ativo, a interface
         * apresenta exclusivamente "Teste Grátis".
         */


        if (teste.ativo) {

            const limites =
                obterLimitesTeste(
                    permissoes
                );


            const diasRestantes =
                calcularDiasRestantes(
                    teste.fim
                );


            const profissionaisUsados =
                Number(
                    usoPlano
                        ?.profissionais
                        ?.usados ??
                    usoPlano
                        ?.profissionais
                        ?.quantidade ??
                    0
                );


            const servicosUsados =
                Number(
                    usoPlano
                        ?.servicos
                        ?.usados ??
                    usoPlano
                        ?.servicos
                        ?.quantidade ??
                    0
                );


            card.innerHTML = `
                <div class="dashboard-plano-conteudo">

                    <span class="card-admin-etiqueta">
                        SEU PLANO
                    </span>


                    <h2>
                        Teste Grátis — 7 dias
                    </h2>


                    <p class="dashboard-plano-status">
                        ${diasRestantes}
                        ${
                            diasRestantes === 1
                                ? "dia restante"
                                : "dias restantes"
                        }
                        ${
                            teste.fim
                                ? ` • termina em ${formatarDataCompleta(
                                    teste.fim
                                )}`
                                : ""
                        }
                    </p>


                    <div class="dashboard-plano-limites">

                        <div>
                            <strong>
                                Profissionais
                            </strong>

                            <span>
                                ${textoLimiteUso(
                                    profissionaisUsados,
                                    limites.profissionais
                                )}
                            </span>
                        </div>


                        <div>
                            <strong>
                                Serviços
                            </strong>

                            <span>
                                ${textoLimiteUso(
                                    servicosUsados,
                                    limites.servicos
                                )}
                            </span>
                        </div>


                        <div>
                            <strong>
                                WhatsApp manual</strong><span>Sem consumo de franquia</span>
                        </div>

                    </div>


                    <div class="dashboard-plano-recursos">

                        <span>
                            Relatórios avançados:
                            <strong>
                                não incluídos
                            </strong>
                        </span>


                        <span>
                            Recursos premium:
                            <strong>
                                não incluídos
                            </strong>
                        </span>

                    </div>

                </div>
            `;


            return;
        }


        /*
         * =================================================
         * TESTE EXPIRADO
         * =================================================
         */


        if (
            teste.emTeste &&
            teste.expirado
        ) {

            card.innerHTML = `
                <div class="dashboard-plano-conteudo">

                    <span class="card-admin-etiqueta">
                        SEU PLANO
                    </span>


                    <h2>
                        Teste grátis encerrado
                    </h2>


                    <p class="dashboard-plano-status">
                        Seu período de teste terminou.
                        Escolha um plano para continuar
                        utilizando o EasyGend.
                    </p>


                    <button
                        type="button"
                        class="botao-primario"
                        data-dashboard-ver-planos
                    >
                        Escolher meu plano
                    </button>

                </div>
            `;


            card
                .querySelector(
                    "[data-dashboard-ver-planos]"
                )
                ?.addEventListener(
                    "click",
                    function () {

                        window
                            .permissoesSaaS
                            ?.abrirPlanos?.();
                    }
                );


            return;
        }
                /*
         * =================================================
         * PLANO PAGO
         * =================================================
         */

        const plano =
            usoPlano?.plano ||
            {};


        const profissionais =
            usoPlano?.profissionais ||
            {};


        const servicos =
            usoPlano?.servicos ||
            {};


        const recursos =
            permissoes?.recursos ||
            usoPlano?.recursos ||
            {};


        const nomePlano =
            plano.nome ||
            permissoes?.plano?.nome ||
            "Plano";


        const precoPlano =
            Number(
                plano.preco_mensal ??
                permissoes?.plano?.preco_mensal ??
                0
            );


        card.innerHTML = `
            <div class="dashboard-plano-conteudo">

                <span class="card-admin-etiqueta">
                    SEU PLANO
                </span>


                <h2>
                    ${escaparHtml(nomePlano)}
                </h2>


                <p class="dashboard-plano-status">
                    ${formatarDinheiro(
                        precoPlano
                    )} / mês
                    · assinatura ${escaparHtml(
                        plano.status ||
                        "ativa"
                    )}
                </p>


                <div class="dashboard-plano-limites">

                    <div>
                        <strong>
                            Profissionais
                        </strong>

                        <span>
                            ${textoLimiteUso(
                                profissionais.usados,
                                profissionais.limite
                            )}
                        </span>
                    </div>


                    <div>
                        <strong>
                            Serviços
                        </strong>

                        <span>
                            ${textoLimiteUso(
                                servicos.usados,
                                servicos.limite
                            )}
                        </span>
                    </div>


                    <div>
                        <strong>
                            WhatsApp manual</strong><span>Sem consumo de franquia</span>
                    </div>

                </div>


                <div class="dashboard-plano-recursos">

                    <span>
                        Relatórios avançados:
                        <strong>
                            ${
                                recursos
                                    .relatorios_avancados ===
                                true
                                    ? "incluídos"
                                    : "não incluídos"
                            }
                        </strong>
                    </span>


                    <span>
                        Recursos premium:
                        <strong>
                            ${
                                recursos.premium ===
                                true
                                    ? "incluídos"
                                    : "não incluídos"
                            }
                        </strong>
                    </span>

                </div>

            </div>
        `;
    }


    async function carregarCardPlano() {

        try {

            const [
                permissoes,
                usoPlano
            ] =
                await Promise.all([
                    obterPermissoesVisaoGeral(),
                    obterUsoPlanoVisaoGeral(),
                    
                ]);


            /*
             * O estado centralizado das permissões
             * é quem decide se estamos em trial.
             *
             * Não usamos mais o plano-base
             * para decidir o nome mostrado.
             */

            renderizarCardPlano(
                permissoes,
                usoPlano
            );


        } catch (erro) {

            console.error(
                "Erro ao carregar card do plano:",
                erro
            );

        }
    }


    async function carregarVisaoGeral() {

        try {

            const [
                agendamentos,
                totalClientes,
                totalServicos,
                expediente
            ] =
                await Promise.all([
                    buscarAgendamentosHoje(),
                    buscarClientes(),
                    buscarServicosAtivos(),
                    buscarExpedienteHoje()
                ]);


            const [
                clientesPorId,
                profissionaisPorId
            ] =
                await Promise.all([
                    buscarClientesDosAgendamentos(
                        agendamentos
                    ),

                    buscarProfissionaisDosAgendamentos(
                        agendamentos
                    )
                ]);


            preencherIndicadores(
                agendamentos,
                totalClientes,
                totalServicos
            );


            preencherProximosAtendimentos(
                agendamentos,
                clientesPorId,
                profissionaisPorId
            );


            preencherExpedienteHoje(
                expediente
            );


            /*
             * O plano é carregado separadamente
             * para que um erro no card não
             * impeça o restante da Visão Geral.
             */

            await carregarCardPlano();


        } catch (erro) {

            console.error(
                "Erro ao carregar Visão Geral:",
                erro
            );

        }
    }


    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "visao-geral"
            ) {
                return;
            }

            await carregarVisaoGeral();

        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-visao-geral"
                );


            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarVisaoGeral();

            }

        }
    );


    document.addEventListener(
        "admin:profissionais-atualizados",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-visao-geral"
                );


            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarVisaoGeral();

            }

        }
    );


    document.addEventListener(
        "admin:servicos-atualizados",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-visao-geral"
                );


            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarVisaoGeral();

            }

        }
    );


    /*
     * Se o usuário fizer upgrade,
     * pagamento ou as permissões forem
     * atualizadas, o card também muda
     * sem depender de recarregar a página.
     */

    window.addEventListener(
        "permissoes:atualizadas",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-visao-geral"
                );


            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                await carregarCardPlano();

            }

        }
    );


    window.adminVisaoGeral = {
        carregar:
            carregarVisaoGeral
    };


})();
/*
 * =========================================================
 * CONFIGURAÇÃO INICIAL DA BARBEARIA
 * =========================================================
 *
 * Mantém o acompanhamento da configuração inicial:
 * - serviço
 * - profissional
 * - expediente
 *
 * Este bloco é independente do card do plano.
 */


(function () {

    "use strict";


    function obterBarbeariaIdConfiguracao() {

        return window
            .contextoSaaS
            ?.obterBarbeariaId?.() ||
            null;
    }


    async function verificarServicoConfigurado(
        barbeariaId
    ) {

        try {

            const {
                count,
                error
            } =
                await supabaseV2
                    .from(
                        "servicos_v2"
                    )
                    .select(
                        "id",
                        {
                            count: "exact",
                            head: true
                        }
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .eq(
                        "ativo",
                        true
                    );


            if (error) {
                throw error;
            }


            return Number(
                count || 0
            ) > 0;


        } catch (erro) {

            console.error(
                "Erro ao verificar serviços da configuração inicial:",
                erro
            );

            return false;
        }
    }


    async function verificarProfissionalConfigurado(
        barbeariaId
    ) {

        try {

            const {
                count,
                error
            } =
                await supabaseV2
                    .from(
                        "profissionais"
                    )
                    .select(
                        "id",
                        {
                            count: "exact",
                            head: true
                        }
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .eq(
                        "ativo",
                        true
                    );


            if (error) {
                throw error;
            }


            return Number(
                count || 0
            ) > 0;


        } catch (erro) {

            console.error(
                "Erro ao verificar profissionais da configuração inicial:",
                erro
            );

            return false;
        }
    }


    async function verificarExpedienteConfigurado(
        barbeariaId
    ) {

        try {

            const {
                data: profissionais,
                error: erroProfissionais
            } =
                await supabaseV2
                    .from(
                        "profissionais"
                    )
                    .select("id")
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .eq(
                        "ativo",
                        true
                    );


            if (erroProfissionais) {
                throw erroProfissionais;
            }


            const ids =
                (profissionais || [])
                    .map(
                        profissional =>
                            profissional.id
                    )
                    .filter(Boolean);


            if (!ids.length) {
                return false;
            }


            const {
                count,
                error
            } =
                await supabaseV2
                    .from(
                        "horarios_profissionais"
                    )
                    .select(
                        "profissional_id",
                        {
                            count: "exact",
                            head: true
                        }
                    )
                    .in(
                        "profissional_id",
                        ids
                    )
                    .eq(
                        "ativo",
                        true
                    );


            if (error) {
                throw error;
            }


            return Number(
                count || 0
            ) > 0;


        } catch (erro) {

            console.error(
                "Erro ao verificar expediente da configuração inicial:",
                erro
            );

            return false;
        }
    }


    function atualizarItemConfiguracao(
        seletor,
        concluido
    ) {

        const item =
            document.querySelector(
                seletor
            );


        if (!item) {
            return;
        }


        item.classList.toggle(
            "concluido",
            concluido
        );


        item.classList.toggle(
            "pendente",
            !concluido
        );


        const status =
            item.querySelector(
                ".configuracao-status"
            );


        if (status) {

            status.textContent =
                concluido
                    ? "Concluído"
                    : "Pendente";
        }


        const icone =
            item.querySelector(
                ".configuracao-icone"
            );


        if (icone) {

            icone.textContent =
                concluido
                    ? "✓"
                    : "•";
        }
    }


    function atualizarProgressoConfiguracao(
        estado
    ) {

        const itens = [
            estado.servico,
            estado.profissional,
            estado.expediente
        ];


        const concluidos =
            itens.filter(
                Boolean
            ).length;


        const percentual =
            Math.round(
                (
                    concluidos /
                    itens.length
                ) * 100
            );


        const progresso = document.getElementById("configuracao-progresso-texto");
        if (progresso) progresso.textContent = `${concluidos} de ${itens.length} concluídos`;

        const barra =
            document.querySelector(
                "#configuracao-progresso-barra"
            );


        if (barra) {

            barra.style.width =
                `${percentual}%`;
        }


        const percentualElemento =
            document.querySelector(
                "#configuracao-progresso-percentual"
            );


        if (percentualElemento) {

            percentualElemento.textContent =
                `${percentual}%`;
        }
    }


    async function carregarConfiguracaoInicial() {

        const barbeariaId =
            obterBarbeariaIdConfiguracao();


        if (
            !barbeariaId ||
            typeof supabaseV2 === "undefined" || !supabaseV2 ||
            window.contextoSaaS?.obterPapel?.() !== "admin"
        ) {
            return;
        }


        try {

            const [
                servico,
                profissional,
                expediente
            ] =
                await Promise.all([
                    verificarServicoConfigurado(
                        barbeariaId
                    ),

                    verificarProfissionalConfigurado(
                        barbeariaId
                    ),

                    verificarExpedienteConfigurado(
                        barbeariaId
                    )
                ]);


            const estado = {
                servico,
                profissional,
                expediente
            };


            atualizarItemConfiguracao(
                "[data-configuracao='servico']",
                servico
            );


            atualizarItemConfiguracao(
                "[data-configuracao='profissional']",
                profissional
            );


            atualizarItemConfiguracao(
                "[data-configuracao='expediente']",
                expediente
            );


            atualizarProgressoConfiguracao(
                estado
            );


        } catch (erro) {

            console.error(
                "Erro ao carregar configuração inicial:",
                erro
            );
        }
    }


    /*
     * Abre a página correspondente
     * quando o usuário clica em um
     * item da configuração inicial.
     */

    function configurarAtalhos() {

        document
            .querySelectorAll(
                "[data-configuracao-pagina]"
            )
            .forEach(
                function (elemento) {

                    if (
                        elemento.dataset
                            .configuracaoEvento ===
                        "1"
                    ) {
                        return;
                    }


                    elemento.dataset
                        .configuracaoEvento =
                        "1";


                    elemento.addEventListener(
                        "click",
                        function () {

                            const pagina =
                                elemento.dataset
                                    .configuracaoPagina;


                            if (!pagina) {
                                return;
                            }


                            const botao =
                                document.querySelector(
                                    `.admin-menu-item[data-pagina="${pagina}"]`
                                );


                            botao?.click();
                        }
                    );
                }
            );
    }


    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "visao-geral"
            ) {
                return;
            }


            configurarAtalhos();

            await carregarConfiguracaoInicial();
        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-visao-geral"
                );


            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                configurarAtalhos();

                await carregarConfiguracaoInicial();
            }
        }
    );


    document.addEventListener(
        "admin:servicos-atualizados",
        async function () {

            await carregarConfiguracaoInicial();
        }
    );


    document.addEventListener(
        "admin:profissionais-atualizados",
        async function () {

            await carregarConfiguracaoInicial();
        }
    );


    document.addEventListener(
        "admin:expediente-atualizado",
        async function () {

            await carregarConfiguracaoInicial();
        }
    );


    window.configuracaoInicialSaaS = {
        carregar:
            carregarConfiguracaoInicial
    };


})();
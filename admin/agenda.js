(function () {

    "use strict";


    // =====================================================
    // CONFIGURA\u00c7\u00d5ES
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
    // Helper disponível para TODA a agenda.
    // Havia outra função esc() dentro do módulo da lista de espera,
    // mas ela não era visível para o seletor/timeline principal.
    function esc(valor) {
        const div = document.createElement("div");
        div.textContent = String(valor ?? "");
        return div.innerHTML;
    }


    // =====================================================
    // ESTADO
    // =====================================================

    let dataSelecionada =
        dataHojeBarbearia();

    let eventosConfigurados =
        false;

    let carregandoAgenda =
        false;

    // Se o usuário trocar a data enquanto uma carga ainda está em andamento,
    // agenda uma nova carga assim que a atual terminar.
    let recarregarAgendaPendente =
        false;


    let profissionaisAgenda =
        [];

    let profissionalSelecionadoId =
        null;

    let seletorProfissionalAgenda =
        null;

    let clientesAgendaPorId =
        {};

    let agendamentosAgendaPorId =
        {};

    // =====================================================
    // PERMISSOES DE EQUIPE
    // =====================================================

    function obterPapelUsuarioAgenda() {

        return (
            window.contextoSaaS?.obterPapel?.() ||
            ""
        )
            .toString()
            .trim()
            .toLowerCase();

    }


    function usuarioAgendaEhProfissional() {

        return (
            obterPapelUsuarioAgenda() ===
            "profissional"
        );

    }


    // =====================================================
    // MULTIPLOS PROFISSIONAIS
    // =====================================================

    function obterProfissionalSelecionadoId() {

        return profissionalSelecionadoId;

    }


    function obterProfissionalSelecionado() {

        return (
            profissionaisAgenda.find(
                function (profissional) {

                    return (
                        profissional.id ===
                        profissionalSelecionadoId
                    );

                }
            ) ||
            null
        );

    }


    async function carregarProfissionaisAgenda() {

        const barbeariaId =
            obterBarbeariaId();


        const {
            data,
            error
        } =
            await supabaseV2
                .from(
                    "profissionais"
                )
                .select(
                    "id, nome, telefone, foto_url, ativo"
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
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
                "Erro ao carregar profissionais da agenda:",
                error
            );

            throw error;

        }


        profissionaisAgenda =
            data ||
            [];


        if (!profissionaisAgenda.length) {

            profissionalSelecionadoId =
                null;

            renderizarSeletorProfissional();

            return;

        }


        const selecionadoAindaExiste =
            profissionaisAgenda.some(
                function (profissional) {

                    return (
                        profissional.id ===
                        profissionalSelecionadoId
                    );

                }
            );


        if (usuarioAgendaEhProfissional()) {

            // O RLS de profissionais entrega ao papel profissional
            // somente o cadastro vinculado ao proprio auth_user_id.
            // Portanto a agenda fica obrigatoriamente presa a esse ID.
            profissionalSelecionadoId =
                profissionaisAgenda[0].id;

        } else if (
            !selecionadoAindaExiste &&
            profissionalSelecionadoId !== "__todos__"
        ) {

            profissionalSelecionadoId =
                "__todos__";

        }


        if (
            window.adminAgendamentoManual &&
            typeof window.adminAgendamentoManual.definirProfissional ===
                "function"
        ) {

            window.adminAgendamentoManual.definirProfissional(
                profissionalSelecionadoId
            );

        }


        renderizarSeletorProfissional();

    }


    function garantirSeletorProfissional() {

        const paginaAgenda =
            document.querySelector(
                "#pagina-agenda"
            );

        if (!paginaAgenda) {
            return;
        }


        seletorProfissionalAgenda =
            document.querySelector(
                "#seletor-profissional-agenda"
            );


        if (seletorProfissionalAgenda) {
            return;
        }


        const referencia =
            document.querySelector(
                "#pagina-agenda .agenda-cabecalho"
            );


        const container =
            document.createElement(
                "div"
            );

        container.id =
            "seletor-profissional-agenda";

        container.className =
            "seletor-profissional-agenda";

        container.innerHTML = `
            <label for="profissional-agenda-admin">
                Profissional
            </label>

            <select id="profissional-agenda-admin">
                <option value="">
                    Carregando profissionais...
                </option>
            </select>
        `;


        if (referencia) {

            referencia.insertBefore(
                container,
                referencia.firstChild
            );

        } else {

            paginaAgenda.insertBefore(
                container,
                paginaAgenda.firstChild
            );

        }


        seletorProfissionalAgenda =
            container;


        const select =
            container.querySelector(
                "#profissional-agenda-admin"
            );


        if (select) {

            select.addEventListener(
                "change",
                async function () {

                    profissionalSelecionadoId =
                        select.value ||
                        null;


                    if (
                        window.adminAgendamentoManual &&
                        typeof window.adminAgendamentoManual.definirProfissional ===
                            "function"
                    ) {

                        window.adminAgendamentoManual.definirProfissional(
                            profissionalSelecionadoId
                        );

                    }


                    await carregarAgenda();

                }
            );

        }

    }


    function renderizarSeletorProfissional() {

        garantirSeletorProfissional();


        if (!seletorProfissionalAgenda) {
            return;
        }


        const select =
            seletorProfissionalAgenda.querySelector(
                "#profissional-agenda-admin"
            );


        if (!select) {
            return;
        }


        if (!profissionaisAgenda.length) {

            select.innerHTML = `
                <option value="">
                    Nenhum profissional ativo
                </option>
            `;

            select.disabled =
                true;

            return;

        }


        if (usuarioAgendaEhProfissional()) {

            profissionalSelecionadoId =
                profissionaisAgenda[0].id;

            select.innerHTML =
                profissionaisAgenda
                    .map(
                        function (profissional) {

                            return `
                                <option
                                    value="${esc(profissional.id)}"
                                    ${profissional.id === profissionalSelecionadoId ? "selected" : ""}
                                >
                                    ${esc(profissional.nome)}
                                </option>
                            `;

                        }
                    )
                    .join("");

            select.disabled =
                true;

            return;

        }


        select.disabled =
            false;


        const opcaoTodos = `
            <option value="__todos__" ${profissionalSelecionadoId === "__todos__" ? "selected" : ""}>
                Todos os profissionais
            </option>
        `;

        select.innerHTML =
            opcaoTodos +
            profissionaisAgenda
                .map(
                    function (profissional) {

                        const selecionado =
                            profissional.id ===
                            profissionalSelecionadoId
                                ? "selected"
                                : "";

                        return `
                            <option
                                value="${esc(profissional.id)}"
                                ${selecionado}
                            >
                                ${esc(profissional.nome)}
                            </option>
                        `;

                    }
                )
                .join("");

    }


    function garantirEstilosSeletorProfissional() {

        if (
            document.querySelector(
                "#estilos-seletor-profissional-agenda"
            )
        ) {
            return;
        }


        const style =
            document.createElement(
                "style"
            );

        style.id =
            "estilos-seletor-profissional-agenda";

        style.textContent = `
            .seletor-profissional-agenda {
                display: flex;
                flex-direction: column;
                gap: 6px;
                min-width: 220px;
                margin-bottom: 14px;
            }

            .seletor-profissional-agenda label {
                font-size: 12px;
                font-weight: 700;
                opacity: 0.72;
            }

            .seletor-profissional-agenda select {
                width: 100%;
                min-height: 42px;
                padding: 0 12px;
                border: 1px solid rgba(148, 163, 184, 0.22);
                border-radius: 10px;
                background: rgba(15, 23, 42, 0.75);
                color: inherit;
                outline: none;
            }

            .seletor-profissional-agenda select:focus {
                border-color: rgba(59, 130, 246, 0.75);
            }
        `;


        document.head.appendChild(
            style
        );

    }


    // =====================================================
    // ELEMENTOS
    // =====================================================

    let timelineAgenda;
    let dataSelecionadaTexto;
    let dataAgendaAdmin;
    let resumoAgendaDia;

    let totalAgendamentosDia;
    let totalAgendadosDia;
    let totalConcluidosDia;
    let totalCanceladosDia;
    let faturamentoPrevistoDia;
    let faturamentoRealizadoDia;

    let expedienteDia;

    let botaoHoje;
    let dataAnterior;
    let dataProxima;

    let botaoNovoBloqueio;

    let modalBloqueio;
    let fecharModalBloqueio;
    let formBloqueio;

    let bloqueioData;
    let bloqueioInicio;
    let bloqueioFim;
    let bloqueioMotivo;

    let blocoRecorrenciaBloqueio;
    let checkboxRecorrenciaBloqueio;
    let opcoesRecorrenciaBloqueio;
    let frequenciaRecorrenciaBloqueio;
    let quantidadeRecorrenciaBloqueio;


    // =====================================================
    // BUSCAR ELEMENTOS
    // =====================================================

    function buscarElementos() {

        timelineAgenda =
            document.querySelector(
                "#timeline-agenda"
            );

        dataSelecionadaTexto =
            document.querySelector(
                "#data-selecionada-texto"
            );

        dataAgendaAdmin =
            document.querySelector(
                "#data-agenda-admin"
            );

        resumoAgendaDia =
            document.querySelector(
                "#resumo-agenda-dia"
            );


        const metricasAgenda =
            document.querySelector(
                ".metricas-agenda"
            );

        if (metricasAgenda) {

            metricasAgenda.innerHTML = `
                <div class="metrica-status-agenda metrica-status-agendado">
                    <span>Agendados</span>
                    <strong id="total-agendados-dia">0</strong>
                </div>

                <div class="metrica-status-agenda metrica-status-concluido">
                    <span>Conclu\u00eddos</span>
                    <strong id="total-concluidos-dia">0</strong>
                </div>

                <div class="metrica-status-agenda metrica-status-cancelado">
                    <span>Cancelados</span>
                    <strong id="total-cancelados-dia">0</strong>
                </div>

                <div>
                    <span>Faturamento previsto</span>
                    <strong id="faturamento-previsto-dia">R$ 0,00</strong>
                </div>

                <div>
                    <span>Faturamento realizado</span>
                    <strong id="faturamento-realizado-dia">R$ 0,00</strong>
                </div>
            `;

        }

        totalAgendadosDia =
            document.querySelector(
                "#total-agendados-dia"
            );

        totalConcluidosDia =
            document.querySelector(
                "#total-concluidos-dia"
            );

        totalCanceladosDia =
            document.querySelector(
                "#total-cancelados-dia"
            );

        faturamentoPrevistoDia =
            document.querySelector(
                "#faturamento-previsto-dia"
            );

        faturamentoRealizadoDia =
            document.querySelector(
                "#faturamento-realizado-dia"
            );


        expedienteDia =
            document.querySelector(
                "#expediente-dia"
            );


        botaoHoje =
            document.querySelector(
                "#botao-hoje"
            );

        dataAnterior =
            document.querySelector(
                "#data-anterior"
            );

        dataProxima =
            document.querySelector(
                "#data-proxima"
            );


        botaoNovoBloqueio =
            document.querySelector(
                "#botao-novo-bloqueio"
            );


        modalBloqueio =
            document.querySelector(
                "#modal-bloqueio"
            );

        fecharModalBloqueio =
            document.querySelector(
                "#fechar-modal-bloqueio"
            );

        formBloqueio =
            document.querySelector(
                "#form-bloqueio"
            );


        bloqueioData =
            document.querySelector(
                "#bloqueio-data"
            );

        bloqueioInicio =
            document.querySelector(
                "#bloqueio-inicio"
            );

        bloqueioFim =
            document.querySelector(
                "#bloqueio-fim"
            );

        bloqueioMotivo =
            document.querySelector(
                "#bloqueio-motivo"
            );


        garantirControlesRecorrenciaBloqueio();

    }


    // =====================================================
    // RECORRÊNCIA DE BLOQUEIOS
    // =====================================================

    function garantirControlesRecorrenciaBloqueio() {

        if (!formBloqueio) {
            return;
        }


        blocoRecorrenciaBloqueio =
            formBloqueio.querySelector(
                "#bloco-recorrencia-bloqueio"
            );


        if (!blocoRecorrenciaBloqueio) {

            blocoRecorrenciaBloqueio =
                document.createElement(
                    "div"
                );

            blocoRecorrenciaBloqueio.id =
                "bloco-recorrencia-bloqueio";

            blocoRecorrenciaBloqueio.style.marginTop =
                "18px";

            blocoRecorrenciaBloqueio.innerHTML = `
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:14px;">
                    <input
                        type="checkbox"
                        id="repetir-bloqueio"
                    >
                    <strong>Repetir bloqueio</strong>
                </label>

                <div
                    id="opcoes-recorrencia-bloqueio"
                    style="display:none;gap:14px;grid-template-columns:1fr 1fr;margin-bottom:10px;"
                >
                    <label>
                        <span>Frequência</span>
                        <select id="frequencia-recorrencia-bloqueio">
                            <option value="semanal">Toda semana</option>
                            <option value="quinzenal">A cada 15 dias</option>
                            <option value="mensal">Todo mês</option>
                        </select>
                    </label>

                    <label>
                        <span>Quantidade</span>
                        <input
                            type="number"
                            id="quantidade-recorrencia-bloqueio"
                            min="2"
                            max="52"
                            value="4"
                        >
                    </label>
                </div>

                <small id="ajuda-recorrencia-bloqueio" style="display:none;opacity:.72;">
                    Serão criados bloqueios independentes mantendo profissional, horário e motivo.
                </small>
            `;


            const botaoSubmit =
                formBloqueio.querySelector(
                    'button[type="submit"]'
                );


            if (botaoSubmit) {
                formBloqueio.insertBefore(
                    blocoRecorrenciaBloqueio,
                    botaoSubmit
                );
            } else {
                formBloqueio.appendChild(
                    blocoRecorrenciaBloqueio
                );
            }
        }


        checkboxRecorrenciaBloqueio =
            formBloqueio.querySelector(
                "#repetir-bloqueio"
            );

        opcoesRecorrenciaBloqueio =
            formBloqueio.querySelector(
                "#opcoes-recorrencia-bloqueio"
            );

        frequenciaRecorrenciaBloqueio =
            formBloqueio.querySelector(
                "#frequencia-recorrencia-bloqueio"
            );

        quantidadeRecorrenciaBloqueio =
            formBloqueio.querySelector(
                "#quantidade-recorrencia-bloqueio"
            );


        const ajuda =
            formBloqueio.querySelector(
                "#ajuda-recorrencia-bloqueio"
            );


        if (
            checkboxRecorrenciaBloqueio &&
            !checkboxRecorrenciaBloqueio.dataset.configurado
        ) {

            checkboxRecorrenciaBloqueio.dataset.configurado =
                "true";

            checkboxRecorrenciaBloqueio.addEventListener(
                "change",
                function () {

                    const ativo =
                        checkboxRecorrenciaBloqueio.checked;

                    if (opcoesRecorrenciaBloqueio) {
                        opcoesRecorrenciaBloqueio.style.display =
                            ativo
                                ? "grid"
                                : "none";
                    }

                    if (ajuda) {
                        ajuda.style.display =
                            ativo
                                ? "block"
                                : "none";
                    }
                }
            );
        }
    }


    function resetarRecorrenciaBloqueio() {

        if (checkboxRecorrenciaBloqueio) {
            checkboxRecorrenciaBloqueio.checked =
                false;
        }

        if (frequenciaRecorrenciaBloqueio) {
            frequenciaRecorrenciaBloqueio.value =
                "semanal";
        }

        if (quantidadeRecorrenciaBloqueio) {
            quantidadeRecorrenciaBloqueio.value =
                "4";
        }

        if (opcoesRecorrenciaBloqueio) {
            opcoesRecorrenciaBloqueio.style.display =
                "none";
        }

        const ajuda =
            formBloqueio?.querySelector(
                "#ajuda-recorrencia-bloqueio"
            );

        if (ajuda) {
            ajuda.style.display =
                "none";
        }
    }


    // =====================================================
    // FORMATADORES
    // =====================================================

    function dataHojeBarbearia() {

        const dataISO =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(
                    new Date()
                )
                .data;

        return dataCalendarioDeISO(
            dataISO
        );
    }


    function dataCalendarioDeISO(dataISO) {

        const [ano, mes, dia] =
            String(dataISO)
                .split("-")
                .map(Number);

        // Date usada somente como representação de uma data de calendário.
        // Meio-dia evita mudanças acidentais de dia em operações locais.
        return new Date(
            ano,
            (mes || 1) - 1,
            dia || 1,
            12,
            0,
            0,
            0
        );
    }


    function formatarDataInput(data) {

        const ano =
            data.getFullYear();

        const mes =
            String(
                data.getMonth() + 1
            ).padStart(
                2,
                "0"
            );

        const dia =
            String(
                data.getDate()
            ).padStart(
                2,
                "0"
            );

        return `${ano}-${mes}-${dia}`;

    }


    function formatarDataTexto(data) {

        return data.toLocaleDateString(
            "pt-BR",
            {
                day: "2-digit",
                month: "long",
                year: "numeric"
            }
        );

    }


    function formatarHora(dataString) {

        return window.fusoHorarioSaaS.formatarHoraFuso(
            dataString
        );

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


    function formatarStatus(status) {

        const nomes = {
            agendado: "Agendado",
            confirmado: "Confirmado",
            concluido: "Conclu\u00eddo",
            cancelado: "Cancelado"
        };

        return nomes[status] || status || "";

    }


    function formatarConfirmacaoStatus(status) {

        const nomes = {
            aguardando: "Aguardando confirmação",
            confirmado: "Confirmação confirmada",
            nao_confirmado: "Não confirmado"
        };

        return nomes[status] || "Aguardando confirmação";

    }


    function somenteDigitos(valor) {

        return String(valor || "")
            .replace(/\D/g, "");

    }


    function normalizarWhatsappBrasil(valor) {

        const numero =
            somenteDigitos(valor);

        if (!numero) {
            return "";
        }

        if (
            numero.startsWith("55") &&
            (numero.length === 12 || numero.length === 13)
        ) {
            return numero;
        }

        if (numero.length === 10 || numero.length === 11) {
            return `55${numero}`;
        }

        return "";

    }


    function formatarDataLembrete(dataString) {

        return window.fusoHorarioSaaS.formatarDataFuso(
            dataString
        );

    }


    async function buscarClientesDosAgendamentos(agendamentos) {

        const ids = [
            ...new Set(
                (agendamentos || [])
                    .map(function (agendamento) {
                        return agendamento.cliente_id;
                    })
                    .filter(Boolean)
            )
        ];

        if (!ids.length) {
            return {};
        }

        const {
            data,
            error
        } = await supabaseV2
            .from("clientes_v2")
            .select("id, nome, whatsapp")
            .eq("barbearia_id", obterBarbeariaId())
            .in("id", ids);

        if (error) {
            throw error;
        }

        const clientes = {};

        (data || []).forEach(
            function (cliente) {
                clientes[cliente.id] =
                    cliente;
            }
        );

        return clientes;

    }


    let preparandoLembrete = false;
    async function enviarLembreteWhatsapp(agendamentoId) {
        if(preparandoLembrete)return;
        if(obterPapelUsuarioAgenda()!=="admin")return alert("O lembrete está disponível para administradores.");
        const a=agendamentosAgendaPorId[agendamentoId];
        if(!a)return alert("Reabra o atendimento na agenda.");
        if(!["agendado","confirmado"].includes(a.status)||!(Date.parse(a.inicio)>Date.now()))
            return alert("O lembrete é para agendamentos futuros, agendados ou confirmados.");
        const cliente=clientesAgendaPorId[a.cliente_id];
        const numero=normalizarWhatsappBrasil(cliente?.whatsapp);
        if(!/^55[1-9][0-9][2-9][0-9]{7,8}$/.test(numero)||String(cliente.whatsapp).startsWith("anonimizado-"))
            return alert("Confira o WhatsApp do cliente, incluindo o DDD.");
        const loja=obterBarbeariaId();
        const prof=profissionaisAgenda.find(p=>p.id===a.profissional_id);
        const texto="Olá, "+(cliente.nome||"cliente")+"! Passando para lembrar do seu agendamento no dia "+
            formatarDataLembrete(a.inicio)+", às "+formatarHora(a.inicio)+(prof?.nome?", com "+prof.nome:"")+
            ". Se precisar remarcar, fale com a gente por aqui.";
        preparandoLembrete=true;
        let aba,abriu=false;
        try{
            if(!confirm(texto+"\n\nAbrir conversa com o número final "+numero.slice(-4)+"? Lembrete manual, sem consumir a franquia. Toque em Enviar no WhatsApp."))return;
            aba=window.open("about:blank","_blank");
            if(!aba||aba.closed)return alert("Permita a abertura de janelas para este site.");
            aba.opener=null;
            aba.document.body.textContent="Preparando conversa…";

            const {data:estado,error}=await supabaseV2.rpc("obter_permissoes_saas",{p_barbearia_id:loja});
            if(aba.closed||loja!==obterBarbeariaId())return;
            if(error||estado?.ok!==true||estado.acesso_bloqueado!==false||estado.papel!=="admin")
                return alert("É necessário acesso administrativo ativo para abrir o lembrete.");
            if(!(Date.parse(a.inicio)>Date.now())||agendamentosAgendaPorId[agendamentoId]!==a)
                return alert("A agenda mudou. Reabra a ficha.");
            aba.location.replace("https://wa.me/"+numero+"?text="+encodeURIComponent(texto));
            abriu=true;
        }catch(erro){
            alert("Não foi possível abrir a conversa. Confira sua conexão e tente novamente.");
        }finally{
            preparandoLembrete=false;
            if(!abriu&&aba&&!aba.closed)aba.close();
        }
    }

    window.enviarLembreteWhatsapp = enviarLembreteWhatsapp;


    // =====================================================
    // CORES DOS STATUS NA AGENDA
    // =====================================================

    function garantirEstilosStatusAgenda() {

        if (
            document.querySelector(
                "#estilos-status-agenda"
            )
        ) {
            return;
        }


        const style =
            document.createElement(
                "style"
            );


        style.id =
            "estilos-status-agenda";


        style.textContent = `

            .evento-agenda-visual.agendamento.status-agendado,
            .evento-agenda-visual.agendamento.status-confirmado {
                background: rgba(37, 99, 235, 0.16) !important;
                border: 1px solid rgba(59, 130, 246, 0.42) !important;
                border-left: 4px solid #3b82f6 !important;
            }

            .evento-agenda-visual.agendamento.status-agendado
            .evento-visual-conteudo span,
            .evento-agenda-visual.agendamento.status-confirmado
            .evento-visual-conteudo span {
                color: #60a5fa !important;
                font-weight: 700;
            }


            /* Confirmação do cliente: cor independente do status operacional */
            .evento-agenda-visual.agendamento.confirmacao-confirmado {
                background: rgba(30, 64, 175, 0.28) !important;
                border: 1px solid rgba(37, 99, 235, 0.68) !important;
                border-left: 4px solid #1d4ed8 !important;
            }

            .evento-agenda-visual.agendamento.confirmacao-confirmado
            .evento-visual-conteudo span {
                color: #60a5fa !important;
                font-weight: 700;
            }

            .evento-agenda-visual.agendamento.confirmacao-aguardando {
                background: rgba(245, 158, 11, 0.16) !important;
                border: 1px solid rgba(245, 158, 11, 0.48) !important;
                border-left: 4px solid #f59e0b !important;
            }

            .evento-agenda-visual.agendamento.confirmacao-aguardando
            .evento-visual-conteudo span {
                color: #fbbf24 !important;
                font-weight: 700;
            }

            .evento-agenda-visual.agendamento.confirmacao-nao_confirmado {
                background: rgba(220, 38, 38, 0.16) !important;
                border: 1px solid rgba(239, 68, 68, 0.48) !important;
                border-left: 4px solid #ef4444 !important;
            }

            .evento-agenda-visual.agendamento.confirmacao-nao_confirmado
            .evento-visual-conteudo span {
                color: #f87171 !important;
                font-weight: 700;
            }


            .evento-agenda-visual.agendamento.status-concluido {
                background: rgba(22, 163, 74, 0.16) !important;
                border: 1px solid rgba(34, 197, 94, 0.42) !important;
                border-left: 4px solid #22c55e !important;
            }

            .evento-agenda-visual.agendamento.status-concluido
            .evento-visual-conteudo span {
                color: #4ade80 !important;
                font-weight: 700;
            }


            .evento-agenda-visual.agendamento.status-cancelado {
                background: rgba(220, 38, 38, 0.14) !important;
                border: 1px solid rgba(239, 68, 68, 0.42) !important;
                border-left: 4px solid #ef4444 !important;
            }

            .evento-agenda-visual.agendamento.status-cancelado
            .evento-visual-conteudo span {
                color: #f87171 !important;
                font-weight: 700;
            }

            .metrica-status-agenda {
                border-left: 3px solid transparent;
                padding-left: 12px;
            }

            .metrica-status-agenda.metrica-status-agendado {
                border-left-color: #3b82f6;
            }

            .metrica-status-agenda.metrica-status-agendado strong {
                color: #60a5fa;
            }

            .metrica-status-agenda.metrica-status-concluido {
                border-left-color: #22c55e;
            }

            .metrica-status-agenda.metrica-status-concluido strong {
                color: #4ade80;
            }

            .metrica-status-agenda.metrica-status-cancelado {
                border-left-color: #ef4444;
            }

            .metrica-status-agenda.metrica-status-cancelado strong {
                color: #f87171;
            }

            .botao-lembrete-whatsapp {
                margin-left: auto;
                align-self: center;
                min-height: 32px;
                padding: 0 10px;
                border: 1px solid rgba(34, 197, 94, 0.38);
                border-radius: 8px;
                background: rgba(34, 197, 94, 0.14);
                color: #4ade80;
                font-size: 12px;
                font-weight: 800;
                cursor: pointer;
                white-space: nowrap;
            }

            .botao-lembrete-whatsapp:hover {
                background: rgba(34, 197, 94, 0.22);
            }

        `;


        document.head.appendChild(
            style
        );

    }


    // =====================================================
    // DATA DE CALENDÁRIO / DIA DA SEMANA
    // Usa UTC de propósito para não depender do fuso do aparelho.
    // =====================================================
    function dataLocalDeISOAgenda(dataISO) {
        const [ano, mes, dia] = String(dataISO)
            .split("-")
            .map(Number);

        return new Date(
            Date.UTC(
                ano,
                (mes || 1) - 1,
                dia || 1,
                12,
                0,
                0,
                0
            )
        );
    }

    function diaSemanaDeDataISO(dataISO) {
        return dataLocalDeISOAgenda(dataISO).getUTCDay();
    }

    function minutosDoTimestamp(valor) {
        const partes =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(valor);

        const [hora, minuto] =
            String(partes.hora || "00:00")
                .split(":")
                .map(Number);

        return (hora || 0) * 60 + (minuto || 0);
    }


    // =====================================================
    async function carregarAgendaTodosProfissionais() {

        if (carregandoAgenda) {
            recarregarAgendaPendente = true;
            return;
        }

        carregandoAgenda = true;

        try {

            dataSelecionadaTexto.textContent =
                formatarDataTexto(dataSelecionada);

            dataAgendaAdmin.value =
                formatarDataInput(dataSelecionada);

            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    Carregando agenda da equipe...
                </div>
            `;

            const dataISOSelecionada =
                formatarDataInput(dataSelecionada);

            if (
                !window.fusoHorarioSaaS ||
                typeof window.fusoHorarioSaaS.limitesDoDiaEmUtc !== "function"
            ) {
                throw new Error(
                    "Utilitário de fuso horário ainda não está disponível."
                );
            }

            const limitesDia =
                window.fusoHorarioSaaS.limitesDoDiaEmUtc(
                    dataISOSelecionada
                );

            const inicioDia =
                limitesDia.inicio;

            const fimDiaExclusivo =
                limitesDia.fimExclusivo;

            const diaSemana =
                diaSemanaDeDataISO(dataISOSelecionada);

            const ids =
                profissionaisAgenda.map(
                    function (p) {
                        return p.id;
                    }
                );

            const [
                resultadoExpediente,
                resultadoAgendamentos,
                resultadoBloqueios
            ] =
                await Promise.all([
                    supabaseV2
                        .from("horarios_profissionais")
                        .select("profissional_id, hora_inicio, hora_fim")
                        .in("profissional_id", ids)
                        .eq("dia_semana", diaSemana)
                        .eq("ativo", true),

                    supabaseV2
                        .from("agendamentos_v2")
                        .select("id, cliente_id, profissional_id, inicio, fim, status, confirmacao_status, valor_total")
                        .eq("barbearia_id", obterBarbeariaId())
                        .in("profissional_id", ids)
                        .gte("inicio", inicioDia.toISOString())
                        .lt("inicio", fimDiaExclusivo.toISOString())
                        .order("inicio", { ascending: true }),

                    supabaseV2
                        .from("bloqueios_agenda")
                        .select("id, profissional_id, inicio, fim, motivo")
                        .in("profissional_id", ids)
                        .lt("inicio", fimDiaExclusivo.toISOString())
                        .gt("fim", inicioDia.toISOString())
                        .order("inicio", { ascending: true })
                ]);

            if (
                resultadoExpediente.error ||
                resultadoAgendamentos.error ||
                resultadoBloqueios.error
            ) {
                console.error(
                    "Erro ao carregar agenda da equipe:",
                    {
                        expediente: resultadoExpediente.error,
                        agendamentos: resultadoAgendamentos.error,
                        bloqueios: resultadoBloqueios.error
                    }
                );

                timelineAgenda.innerHTML = `
                    <div class="estado-carregando-admin">
                        Não foi possível carregar a agenda da equipe.
                    </div>
                `;

                return;
            }

            const expediente =
                resultadoExpediente.data || [];

            const agendamentos =
                resultadoAgendamentos.data || [];

            const bloqueios =
                resultadoBloqueios.data || [];

            const clientes =
                await buscarClientesDosAgendamentos(
                    agendamentos
                );



            clientesAgendaPorId =
                clientes;

            agendamentosAgendaPorId =
                {};

            agendamentos.forEach(
                function (a) {
                    agendamentosAgendaPorId[a.id] = a;
                }
            );

            if (expedienteDia) {
                expedienteDia.innerHTML = `
                    <p><strong>Visão da equipe</strong></p>
                    <p>${profissionaisAgenda.length} profissional(is) ativo(s) exibidos.</p>
                `;
            }

            renderizarResumo(
                agendamentos,
                bloqueios
            );

            renderizarTimelineEquipe(
                expediente,
                agendamentos,
                bloqueios,
                clientes
            );

        } catch (erro) {

            console.error(
                "Erro inesperado ao carregar agenda da equipe:",
                erro
            );

            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    Erro ao carregar a agenda da equipe.
                </div>
            `;

        } finally {

            carregandoAgenda = false;

            if (recarregarAgendaPendente) {

                recarregarAgendaPendente = false;

                Promise.resolve()
                    .then(function () {
                        return carregarAgenda();
                    })
                    .catch(function (erro) {
                        console.error(
                            "Erro ao recarregar agenda pendente:",
                            erro
                        );
                    });
            }
        }
    }

    function calcularLayoutSobreposicoes(eventos) {
        const normalizados = eventos
            .map(function (evento, indiceOriginal) {
                const inicio = new Date(evento.inicio);
                const fim = new Date(evento.fim);

                return {
                    evento: evento,
                    indiceOriginal: indiceOriginal,
                    inicioMs: inicio.getTime(),
                    fimMs: fim.getTime(),
                    coluna: 0,
                    totalColunas: 1
                };
            })
            .filter(function (item) {
                return Number.isFinite(item.inicioMs) &&
                    Number.isFinite(item.fimMs) &&
                    item.fimMs > item.inicioMs;
            })
            .sort(function (a, b) {
                if (a.inicioMs !== b.inicioMs) {
                    return a.inicioMs - b.inicioMs;
                }

                return b.fimMs - a.fimMs;
            });

        const resultado = eventos.map(function (evento) {
            return Object.assign({}, evento, {
                _layoutColuna: 0,
                _layoutTotalColunas: 1
            });
        });

        let grupo = [];
        let fimGrupo = -Infinity;

        function finalizarGrupo() {
            if (!grupo.length) {
                return;
            }

            const fimPorColuna = [];
            let maiorQuantidadeColunas = 1;

            grupo.forEach(function (item) {
                let colunaLivre = fimPorColuna.findIndex(function (fimColuna) {
                    return fimColuna <= item.inicioMs;
                });

                if (colunaLivre === -1) {
                    colunaLivre = fimPorColuna.length;
                    fimPorColuna.push(item.fimMs);
                } else {
                    fimPorColuna[colunaLivre] = item.fimMs;
                }

                item.coluna = colunaLivre;
                maiorQuantidadeColunas = Math.max(
                    maiorQuantidadeColunas,
                    fimPorColuna.length
                );
            });

            grupo.forEach(function (item) {
                resultado[item.indiceOriginal]._layoutColuna = item.coluna;
                resultado[item.indiceOriginal]._layoutTotalColunas = maiorQuantidadeColunas;
            });

            grupo = [];
            fimGrupo = -Infinity;
        }

        normalizados.forEach(function (item) {
            if (grupo.length && item.inicioMs >= fimGrupo) {
                finalizarGrupo();
            }

            grupo.push(item);
            fimGrupo = Math.max(fimGrupo, item.fimMs);
        });

        finalizarGrupo();

        return resultado;
    }


    function aplicarLayoutHorizontalEvento(item, evento, margemPx) {
        const totalColunas = Math.max(1, Number(evento._layoutTotalColunas) || 1);
        const coluna = Math.max(0, Number(evento._layoutColuna) || 0);
        const margem = Math.max(0, Number(margemPx) || 0);
        const espacoEntreCards = totalColunas > 1 ? 4 : 0;

        if (totalColunas === 1) {
            item.style.setProperty("left", `${margem}px`, "important");
            item.style.setProperty("right", `${margem}px`, "important");
            item.style.removeProperty("width");
            return;
        }

        const larguraPercentual = 100 / totalColunas;
        const esquerdaPercentual = coluna * larguraPercentual;

        item.classList.add("evento-agenda-colidido");
        item.style.setProperty(
            "left",
            `calc(${esquerdaPercentual}% + ${margem + coluna * espacoEntreCards}px)`,
            "important"
        );
        item.style.setProperty("right", "auto", "important");
        item.style.setProperty(
            "width",
            `calc(${larguraPercentual}% - ${
                (margem * 2) / totalColunas +
                ((totalColunas - 1) * espacoEntreCards) / totalColunas
            }px)`,
            "important"
        );
    }


    function renderizarTimelineEquipe(expediente, agendamentos, bloqueios, clientes) {
        timelineAgenda.innerHTML = "";

        if (!expediente.length) {
            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">Sem expediente para este dia.</div>
            `;
            return;
        }

        const inicios = expediente.map(function (i) { return horaParaMinutos(i.hora_inicio); });
        const fins = expediente.map(function (i) { return horaParaMinutos(i.hora_fim); });
        let minutoInicio = Math.floor(Math.min(...inicios) / 60) * 60;
        let minutoFim = Math.ceil(Math.max(...fins) / 60) * 60;
        const pixelsPorMinuto = 80 / 60;
        const alturaAgenda = (minutoFim - minutoInicio) * pixelsPorMinuto;

        const wrapper = document.createElement("div");
        wrapper.className = "agenda-equipe-scroll";

        const quadro = document.createElement("div");
        quadro.className = "agenda-equipe";
        quadro.style.setProperty("--qtd-profissionais", profissionaisAgenda.length);

        const canto = document.createElement("div");
        canto.className = "agenda-equipe-canto";
        canto.textContent = "Hor\u00e1rio";
        quadro.appendChild(canto);

        profissionaisAgenda.forEach(function (profissional) {
            const cab = document.createElement("div");
            cab.className = "agenda-equipe-profissional";
            const iniciais = (profissional.nome || "P")
                .split(/\s+/).slice(0, 2).map(function (n) { return n.charAt(0); }).join("").toUpperCase();
            cab.innerHTML = `<span class="agenda-profissional-avatar">${esc(iniciais)}</span><strong>${esc(profissional.nome)}</strong>`;
            quadro.appendChild(cab);
        });

        const horas = document.createElement("div");
        horas.className = "agenda-equipe-horas";
        horas.style.height = `${alturaAgenda}px`;
        for (let minuto = minutoInicio; minuto <= minutoFim; minuto += 60) {
            const marcador = document.createElement("div");
            marcador.className = "agenda-marcador-hora";
            marcador.style.top = `${(minuto - minutoInicio) * pixelsPorMinuto}px`;
            marcador.textContent = `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`;
            horas.appendChild(marcador);
        }
        quadro.appendChild(horas);

        profissionaisAgenda.forEach(function (profissional) {
            const coluna = document.createElement("div");
            coluna.className = "agenda-equipe-coluna";
            coluna.dataset.profissionalId = profissional.id;
            coluna.style.height = `${alturaAgenda}px`;

            for (let minuto = minutoInicio; minuto <= minutoFim; minuto += 60) {
                const linha = document.createElement("div");
                linha.className = "agenda-linha-hora";
                linha.style.top = `${(minuto - minutoInicio) * pixelsPorMinuto}px`;
                coluna.appendChild(linha);
            }
            for (let minuto = minutoInicio + 30; minuto < minutoFim; minuto += 60) {
                const linha = document.createElement("div");
                linha.className = "agenda-linha-meia-hora";
                linha.style.top = `${(minuto - minutoInicio) * pixelsPorMinuto}px`;
                coluna.appendChild(linha);
            }

            const eventos = [];
            agendamentos.filter(function (a) { return a.profissional_id === profissional.id; }).forEach(function (a) {
                const cliente = clientes?.[a.cliente_id] || null;
                eventos.push({ tipo: "agendamento", id: a.id, inicio: a.inicio, fim: a.fim,
                    titulo: cliente?.nome || "Agendamento",
                    detalhe: `${formatarStatus(a.status)} • ${formatarConfirmacaoStatus(a.confirmacao_status)}`,
                    status: a.status,
                    confirmacaoStatus: a.confirmacao_status || "aguardando" });
            });
            bloqueios.filter(function (b) { return b.profissional_id === profissional.id; }).forEach(function (b) {
                eventos.push({ tipo: "bloqueio", id: b.id, inicio: b.inicio, fim: b.fim,
                    titulo: b.motivo || "Hor\u00e1rio bloqueado", detalhe: "Bloqueio" });
            });

            const eventosComLayout = calcularLayoutSobreposicoes(eventos);

            eventosComLayout.forEach(function (evento) {
                const mi = minutosDoTimestamp(evento.inicio);
                const mf = minutosDoTimestamp(evento.fim);
                const item = document.createElement("article");
                item.className = `evento-agenda-visual evento-agenda-equipe ${evento.tipo}`;
                if (evento.tipo === "agendamento") {
                    item.dataset.agendamentoId = evento.id;
                    item.style.cursor = "pointer";
                    item.classList.add(`status-${evento.status || "agendado"}`);
                    if (evento.status !== "concluido" && evento.status !== "cancelado") {
                        item.classList.add(`confirmacao-${evento.confirmacaoStatus || "aguardando"}`);
                    }
                } else if (evento.tipo === "bloqueio") {
                    item.dataset.bloqueioId = evento.id;
                    item.style.cursor = "pointer";
                    item.title = "Clique para remover este bloqueio";
                }
                item.style.top = `${(mi - minutoInicio) * pixelsPorMinuto}px`;
                item.style.height = `${Math.max((mf - mi) * pixelsPorMinuto, 44)}px`;
                aplicarLayoutHorizontalEvento(item, evento, 6);
                item.innerHTML = `
                    <div class="evento-visual-horario">${formatarHora(evento.inicio)}<span>${formatarHora(evento.fim)}</span></div>
                    <div class="evento-visual-conteudo"><strong>${esc(evento.titulo)}</strong><span>${esc(evento.detalhe || "")}</span></div>
                    ${evento.tipo === "bloqueio" ? `<button class="botao-remover-bloqueio" data-id="${esc(evento.id)}" type="button">Remover</button>` : ""}
                `;
                coluna.appendChild(item);
            });

            quadro.appendChild(coluna);
        });

        wrapper.appendChild(quadro);
        timelineAgenda.appendChild(wrapper);
    }


    // CARREGAMENTO
    // =====================================================

    async function carregarAgenda() {

        garantirEstilosStatusAgenda();
        garantirEstilosSeletorProfissional();
        garantirSeletorProfissional();


        if (!timelineAgenda) {
            return;
        }


        if (!profissionaisAgenda.length) {

            try {

                await carregarProfissionaisAgenda();

            } catch (erro) {

                timelineAgenda.innerHTML = `
                    <div class="estado-carregando-admin">
                        N\u00e3o foi poss\u00edvel carregar os profissionais.
                    </div>
                `;

                return;

            }

        }


        if (obterProfissionalSelecionadoId() === "__todos__") {
            await carregarAgendaTodosProfissionais();
            return;
        }


        if (!obterProfissionalSelecionadoId()) {

            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    Cadastre ou ative um profissional para visualizar a agenda.
                </div>
            `;

            if (expedienteDia) {

                expedienteDia.innerHTML = `
                    <p>
                        Nenhum profissional ativo.
                    </p>
                `;

            }

            return;

        }


        if (carregandoAgenda) {
            recarregarAgendaPendente = true;
            return;
        }


        carregandoAgenda = true;


        try {

            dataSelecionadaTexto.textContent =
                formatarDataTexto(
                    dataSelecionada
                );

            dataAgendaAdmin.value =
                formatarDataInput(
                    dataSelecionada
                );


            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    Carregando agenda...
                </div>
            `;


            const dataISOSelecionada =
                formatarDataInput(
                    dataSelecionada
                );

            if (
                !window.fusoHorarioSaaS ||
                typeof window.fusoHorarioSaaS.limitesDoDiaEmUtc !== "function"
            ) {
                throw new Error(
                    "Utilitário de fuso horário ainda não está disponível."
                );
            }

            const limitesDia =
                window.fusoHorarioSaaS.limitesDoDiaEmUtc(
                    dataISOSelecionada
                );

            const inicioDia =
                limitesDia.inicio;

            const fimDiaExclusivo =
                limitesDia.fimExclusivo;

            const diaSemana =
                diaSemanaDeDataISO(
                    dataISOSelecionada
                );


            const [
                resultadoExpediente,
                resultadoAgendamentos,
                resultadoBloqueios
            ] =
                await Promise.all([


                    // EXPEDIENTE

                    supabaseV2
                        .from(
                            "horarios_profissionais"
                        )
                        .select(
                            "hora_inicio, hora_fim"
                        )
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
                        ),


                    // AGENDAMENTOS

                    supabaseV2
                        .from(
                            "agendamentos_v2"
                        )
                        .select(
                            `
                            id,
                            cliente_id,
                            profissional_id,
                            inicio,
                            fim,
                            status,
                            confirmacao_status,
                            valor_total
                            `
                        )
                        .eq(
                            "barbearia_id",
                            obterBarbeariaId()
                        )
                        .eq(
                            "profissional_id",
                            obterProfissionalSelecionadoId()
                        )
                        .gte(
                            "inicio",
                            inicioDia.toISOString()
                        )
                        .lt(
                            "inicio",
                            fimDiaExclusivo.toISOString()
                        )
                        .order(
                            "inicio",
                            {
                                ascending: true
                            }
                        ),


                    // BLOQUEIOS

                    supabaseV2
                        .from(
                            "bloqueios_agenda"
                        )
                        .select(
                            `
                            id,
                            inicio,
                            fim,
                            motivo
                            `
                        )
                        .eq(
                            "profissional_id",
                            obterProfissionalSelecionadoId()
                        )
                        .lt(
                            "inicio",
                            fimDiaExclusivo.toISOString()
                        )
                        .gt(
                            "fim",
                            inicioDia.toISOString()
                        )
                        .order(
                            "inicio",
                            {
                                ascending: true
                            }
                        )

                ]);


            if (
                resultadoExpediente.error ||
                resultadoAgendamentos.error ||
                resultadoBloqueios.error
            ) {

                console.error(
                    "Erro ao carregar agenda:",
                    {
                        expediente:
                            resultadoExpediente.error,

                        agendamentos:
                            resultadoAgendamentos.error,

                        bloqueios:
                            resultadoBloqueios.error
                    }
                );


                timelineAgenda.innerHTML = `
                    <div class="estado-carregando-admin">
                        N\u00e3o foi poss\u00edvel carregar a agenda.
                    </div>
                `;

                return;

            }


            const expediente =
                resultadoExpediente.data ||
                [];

            const agendamentos =
                resultadoAgendamentos.data ||
                [];

            const bloqueios =
                resultadoBloqueios.data ||
                [];


            const clientes =
                await buscarClientesDosAgendamentos(
                    agendamentos
                );



            clientesAgendaPorId =
                clientes;

            agendamentosAgendaPorId =
                {};

            agendamentos.forEach(
                function (agendamento) {
                    agendamentosAgendaPorId[agendamento.id] =
                        agendamento;
                }
            );


            renderizarExpediente(
                expediente
            );

            renderizarResumo(
                agendamentos,
                bloqueios
            );

            renderizarTimeline(
                expediente,
                agendamentos,
                bloqueios,
                clientes
            );


        } catch (erro) {

            console.error(
                "Erro inesperado ao carregar agenda:",
                erro
            );


            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    N\u00e3o foi poss\u00edvel carregar a agenda.
                </div>
            `;

        } finally {

            carregandoAgenda =
                false;

            if (recarregarAgendaPendente) {

                recarregarAgendaPendente = false;

                Promise.resolve()
                    .then(function () {
                        return carregarAgenda();
                    })
                    .catch(function (erro) {
                        console.error(
                            "Erro ao recarregar agenda pendente:",
                            erro
                        );
                    });

            }

        }

    }


    // =====================================================
    // EXPEDIENTE DO DIA
    // =====================================================

    function renderizarExpediente(
        expediente
    ) {

        if (!expedienteDia) {
            return;
        }


        if (!expediente.length) {

            expedienteDia.innerHTML = `
                <p>
                    Sem expediente configurado.
                </p>
            `;

            return;

        }


        expedienteDia.innerHTML =
            expediente
                .map(
                    function (item) {

                        return `
                            <p>
                                <strong>
                                    ${item.hora_inicio.slice(0, 5)}
                                </strong>

                                at\u00e9

                                <strong>
                                    ${item.hora_fim.slice(0, 5)}
                                </strong>
                            </p>
                        `;

                    }
                )
                .join("");

    }


    // =====================================================
    // RESUMO
    // =====================================================

    function renderizarResumo(
        agendamentos,
        bloqueios
    ) {

        const agendados =
            agendamentos.filter(
                function (item) {

                    return (
                        item.status !== "cancelado" &&
                        item.status !== "concluido"
                    );

                }
            );


        const concluidos =
            agendamentos.filter(
                function (item) {

                    return (
                        item.status === "concluido"
                    );

                }
            );


        const cancelados =
            agendamentos.filter(
                function (item) {

                    return (
                        item.status === "cancelado"
                    );

                }
            );


        const faturamentoPrevisto =
            agendados.reduce(
                function (total, item) {

                    return (
                        total +
                        Number(
                            item.valor_total || 0
                        )
                    );

                },
                0
            );


        const faturamentoRealizado =
            concluidos.reduce(
                function (total, item) {

                    return (
                        total +
                        Number(
                            item.valor_total || 0
                        )
                    );

                },
                0
            );


        if (totalAgendadosDia) {
            totalAgendadosDia.textContent =
                agendados.length;
        }

        if (totalConcluidosDia) {
            totalConcluidosDia.textContent =
                concluidos.length;
        }

        if (totalCanceladosDia) {
            totalCanceladosDia.textContent =
                cancelados.length;
        }

        if (faturamentoPrevistoDia) {
            faturamentoPrevistoDia.textContent =
                formatarDinheiro(
                    faturamentoPrevisto
                );
        }

        if (faturamentoRealizadoDia) {
            faturamentoRealizadoDia.textContent =
                formatarDinheiro(
                    faturamentoRealizado
                );
        }


        if (resumoAgendaDia) {
            resumoAgendaDia.textContent =
                `${agendados.length} agendado(s), ${concluidos.length} conclu\u00eddo(s) e ${cancelados.length} cancelado(s)`;
        }

    }


    // =====================================================
    // CONVERTER HORA EM MINUTOS
    // =====================================================

    function horaParaMinutos(hora) {

        const partes =
            hora
                .slice(
                    0,
                    5
                )
                .split(":");


        return (
            Number(
                partes[0]
            ) * 60 +
            Number(
                partes[1]
            )
        );

    }


    // =====================================================
    // TIMELINE
    // =====================================================

    function renderizarTimeline(
        expediente,
        agendamentos,
        bloqueios,
        clientes
    ) {

        timelineAgenda.innerHTML =
            "";


        if (!expediente.length) {

            timelineAgenda.innerHTML = `
                <div class="estado-carregando-admin">
                    Sem expediente para este dia.
                </div>
            `;

            return;

        }


        // =================================================
        // IN\u00cdCIO E FIM DO EXPEDIENTE
        // =================================================

        const iniciosExpediente =
            expediente.map(
                function (item) {

                    return horaParaMinutos(
                        item.hora_inicio
                    );

                }
            );


        const finsExpediente =
            expediente.map(
                function (item) {

                    return horaParaMinutos(
                        item.hora_fim
                    );

                }
            );


        let minutoInicio =
            Math.min(
                ...iniciosExpediente
            );

        let minutoFim =
            Math.max(
                ...finsExpediente
            );


        minutoInicio =
            Math.floor(
                minutoInicio / 60
            ) * 60;


        minutoFim =
            Math.ceil(
                minutoFim / 60
            ) * 60;


        const totalMinutos =
            minutoFim -
            minutoInicio;


        const pixelsPorMinuto =
            80 / 60;


        const alturaAgenda =
            totalMinutos *
            pixelsPorMinuto;


        // =================================================
        // EVENTOS
        // =================================================

        const eventos =
            [];


        agendamentos.forEach(
            function (item) {

                const cliente =
                    clientes?.[item.cliente_id] ||
                    null;

                eventos.push({

                    tipo:
                        "agendamento",

                    id:
                        item.id,

                    clienteId:
                        item.cliente_id ||
                        null,

                    inicio:
                        item.inicio,

                    fim:
                        item.fim,

                    titulo:
                        cliente?.nome ||
                        "Agendamento",

                    detalhe:
                        `${formatarStatus(item.status)} • ${formatarConfirmacaoStatus(item.confirmacao_status)}`,

                    status:
                        item.status,

                    confirmacaoStatus:
                        item.confirmacao_status ||
                        "aguardando",

                    whatsapp:
                        cliente?.whatsapp ||
                        ""

                });

            }
        );


        bloqueios.forEach(
            function (item) {

                eventos.push({

                    tipo:
                        "bloqueio",

                    id:
                        item.id,

                    inicio:
                        item.inicio,

                    fim:
                        item.fim,

                    titulo:
                        item.motivo ||
                        "Hor\u00e1rio bloqueado",

                    detalhe:
                        "Bloqueio"

                });

            }
        );


        eventos.sort(
            function (
                a,
                b
            ) {

                return (
                    new Date(
                        a.inicio
                    ) -
                    new Date(
                        b.inicio
                    )
                );

            }
        );


        // =================================================
        // ESTRUTURA
        // =================================================

        const agendaVisual =
            document.createElement(
                "div"
            );

        agendaVisual.className =
            "agenda-visual";


        const colunaHoras =
            document.createElement(
                "div"
            );

        colunaHoras.className =
            "agenda-coluna-horas";


        const grade =
            document.createElement(
                "div"
            );

        grade.className =
            "agenda-grade";

        grade.style.height =
            `${alturaAgenda}px`;


        // =================================================
        // LINHAS DE HORA
        // =================================================

        for (
            let minuto =
                minutoInicio;

            minuto <=
                minutoFim;

            minuto += 60
        ) {

            const hora =
                Math.floor(
                    minuto / 60
                );

            const minutos =
                minuto % 60;


            const textoHora =
                `${String(hora).padStart(2, "0")}:${String(minutos).padStart(2, "0")}`;


            const posicao =
                (
                    minuto -
                    minutoInicio
                ) *
                pixelsPorMinuto;


            const marcador =
                document.createElement(
                    "div"
                );

            marcador.className =
                "agenda-marcador-hora";

            marcador.style.top =
                `${posicao}px`;

            marcador.textContent =
                textoHora;


            colunaHoras.appendChild(
                marcador
            );


            if (
                minuto <
                minutoFim
            ) {

                const linha =
                    document.createElement(
                        "div"
                    );

                linha.className =
                    "agenda-linha-hora";

                linha.style.top =
                    `${posicao}px`;


                grade.appendChild(
                    linha
                );

            }

        }


        // =================================================
        // LINHAS DE 30 MINUTOS
        // =================================================

        for (
            let minuto =
                minutoInicio + 30;

            minuto <
                minutoFim;

            minuto += 60
        ) {

            const posicao =
                (
                    minuto -
                    minutoInicio
                ) *
                pixelsPorMinuto;


            const linha =
                document.createElement(
                    "div"
                );

            linha.className =
                "agenda-linha-meia-hora";

            linha.style.top =
                `${posicao}px`;


            grade.appendChild(
                linha
            );

        }


        // =================================================
        // EVENTOS NA GRADE
        // =================================================

        const eventosComLayout =
            calcularLayoutSobreposicoes(eventos);

        eventosComLayout.forEach(
            function (evento) {

                const minutoEventoInicio =
                    minutosDoTimestamp(
                        evento.inicio
                    );


                const minutoEventoFim =
                    minutosDoTimestamp(
                        evento.fim
                    );


                const topo =
                    (
                        minutoEventoInicio -
                        minutoInicio
                    ) *
                    pixelsPorMinuto;


                const duracao =
                    minutoEventoFim -
                    minutoEventoInicio;


                const altura =
                    Math.max(
                        duracao *
                        pixelsPorMinuto,
                        44
                    );


                const item =
                    document.createElement(
                        "article"
                    );


                item.className =
                    `evento-agenda-visual ${evento.tipo}`;

                if (
                    evento.tipo ===
                    "agendamento"
                ) {

                    item.dataset.agendamentoId =
                        evento.id;

                    item.style.cursor =
                        "pointer";

                    item.classList.add(
                        `status-${evento.status || "agendado"}`
                    );

                    if (
                        evento.status !== "concluido" &&
                        evento.status !== "cancelado"
                    ) {
                        item.classList.add(
                            `confirmacao-${evento.confirmacaoStatus || "aguardando"}`
                        );
                    }

                } else if (
                    evento.tipo ===
                    "bloqueio"
                ) {

                    item.dataset.bloqueioId =
                        evento.id;

                    item.style.cursor =
                        "pointer";

                    item.title =
                        "Clique para remover este bloqueio";

                }

                item.style.top =
                    `${topo}px`;

                item.style.height =
                    `${altura}px`;

                aplicarLayoutHorizontalEvento(
                    item,
                    evento,
                    9
                );


                item.innerHTML = `

                    <div class="evento-visual-horario">

                        ${formatarHora(evento.inicio)}

                        <span>
                            ${formatarHora(evento.fim)}
                        </span>

                    </div>


                    <div class="evento-visual-conteudo">

                        <strong>
                            ${esc(evento.titulo)}
                        </strong>

                        ${
                            evento.detalhe
                                ? `
                                    <span>
                                        ${esc(evento.detalhe)}
                                    </span>
                                `
                                : ""
                        }

                    </div>


                    ${
                        evento.tipo ===
                        "bloqueio"

                            ? `
                                <button
                                    class="botao-remover-bloqueio"
                                    data-id="${esc(evento.id)}"
                                    type="button"
                                >
                                    Remover
                                </button>
                            `

                            : ""
                    }

                `;


                grade.appendChild(
                    item
                );

            }
        );


        // =================================================
        // DIA VAZIO
        // =================================================

        if (!eventos.length) {

            const vazio =
                document.createElement(
                    "div"
                );

            vazio.className =
                "agenda-dia-vazio";

            vazio.textContent =
                "Nenhum compromisso neste dia.";


            grade.appendChild(
                vazio
            );

        }


        agendaVisual.appendChild(
            colunaHoras
        );

        agendaVisual.appendChild(
            grade
        );

        timelineAgenda.appendChild(
            agendaVisual
        );

    }


    // =====================================================
    // REMOVER BLOQUEIO
    // =====================================================

    async function removerBloqueio(id) {

        if (!id) {
            return;
        }


        const confirmou =
            window.confirm(
                "Deseja remover este bloqueio?"
            );


        if (!confirmou) {
            return;
        }


        try {

            const {
                error
            } =
                await supabaseV2.rpc(
                    "remover_bloqueio_agenda",
                    {
                        p_barbearia_id:
                            obterBarbeariaId(),

                        p_bloqueio_id:
                            id
                    }
                );


            if (error) {

                console.error(
                    "Erro ao remover bloqueio:",
                    error
                );

                alert(
                    "N\u00e3o foi poss\u00edvel remover o bloqueio."
                );

                return;

            }


            await carregarAgenda();


        } catch (erro) {

            console.error(
                "Erro inesperado ao remover bloqueio:",
                erro
            );

            alert(
                "N\u00e3o foi poss\u00edvel remover o bloqueio."
            );

        }

    }


    // =====================================================
    // MODAL BLOQUEIO
    // =====================================================

    function abrirModalBloqueio() {

        if (!modalBloqueio) {
            return;
        }


        const profissionalId =
            obterProfissionalSelecionadoId();


        if (
            !profissionalId ||
            profissionalId === "__todos__"
        ) {

            alert(
                "Selecione um profissional específico antes de criar um bloqueio."
            );

            return;
        }


        bloqueioData.value =
            formatarDataInput(
                dataSelecionada
            );

        bloqueioInicio.value =
            "";

        bloqueioFim.value =
            "";

        bloqueioMotivo.value =
            "";


        resetarRecorrenciaBloqueio();


        modalBloqueio.classList.add(
            "ativo"
        );

        modalBloqueio.setAttribute(
            "aria-hidden",
            "false"
        );

    }


    function fecharModal() {

        if (!modalBloqueio) {
            return;
        }


        modalBloqueio.classList.remove(
            "ativo"
        );

        modalBloqueio.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    // =====================================================
    // SALVAR BLOQUEIO
    // =====================================================

    async function salvarBloqueio(
        event
    ) {

        event.preventDefault();


        const profissionalId =
            obterProfissionalSelecionadoId();


        if (
            !profissionalId ||
            profissionalId === "__todos__"
        ) {

            alert(
                "Selecione um profissional específico antes de criar um bloqueio."
            );

            return;
        }


        if (
            !bloqueioData.value ||
            !bloqueioInicio.value ||
            !bloqueioFim.value
        ) {

            alert(
                "Preencha data, in\u00edcio e fim."
            );

            return;

        }


        if (
            bloqueioFim.value <=
            bloqueioInicio.value
        ) {

            alert(
                "O hor\u00e1rio final precisa ser maior que o inicial."
            );

            return;

        }


        const inicio =
            window.fusoHorarioSaaS.converterInputsParaUtc(
                bloqueioData.value,
                bloqueioInicio.value
            );


        const fim =
            window.fusoHorarioSaaS.converterInputsParaUtc(
                bloqueioData.value,
                bloqueioFim.value
            );


        if (!inicio || !fim) {

            alert(
                "Data ou hor\u00e1rio inv\u00e1lidos."
            );

            return;
        }


        const botaoSalvar =
            formBloqueio.querySelector(
                'button[type="submit"]'
            );


        if (botaoSalvar) {

            botaoSalvar.disabled =
                true;

            botaoSalvar.textContent =
                "Salvando...";

        }


        try {

            const recorrente =
                Boolean(
                    checkboxRecorrenciaBloqueio &&
                    checkboxRecorrenciaBloqueio.checked
                );


            if (recorrente) {

                const quantidade =
                    Number(
                        quantidadeRecorrenciaBloqueio?.value
                    );

                const frequencia =
                    frequenciaRecorrenciaBloqueio?.value;


                if (
                    !Number.isInteger(quantidade) ||
                    quantidade < 2 ||
                    quantidade > 52
                ) {
                    alert(
                        "Informe uma quantidade entre 2 e 52 bloqueios."
                    );
                    return;
                }


                if (
                    ![
                        "semanal",
                        "quinzenal",
                        "mensal"
                    ].includes(frequencia)
                ) {
                    alert(
                        "Selecione uma frequência válida."
                    );
                    return;
                }


                if (botaoSalvar) {
                    botaoSalvar.textContent =
                        "Criando recorrência...";
                }


                const {
                    data,
                    error
                } =
                    await supabaseV2.rpc(
                        "criar_bloqueios_recorrentes",
                        {
                            p_barbearia_id:
                                obterBarbeariaId(),

                            p_profissional_id:
                                profissionalId,

                            p_inicio:
                                inicio.toISOString(),

                            p_fim:
                                fim.toISOString(),

                            p_motivo:
                                bloqueioMotivo.value.trim() ||
                                null,

                            p_frequencia:
                                frequencia,

                            p_quantidade:
                                quantidade
                        }
                    );


                if (error) {
                    console.error(
                        "Erro ao criar bloqueios recorrentes:",
                        error
                    );

                    alert(
                        error.message ||
                        "Não foi possível criar os bloqueios recorrentes."
                    );

                    return;
                }


                console.log(
                    "Bloqueios recorrentes criados:",
                    data
                );


                dataSelecionada =
                    new Date(
                        `${bloqueioData.value}T12:00:00`
                    );

                fecharModal();

                await carregarAgenda();

                alert(
                    `${quantidade} bloqueios recorrentes criados com sucesso.`
                );

                return;
            }


            // =================================================
            // SALVAR BLOQUEIO DE FORMA ATÔMICA NO BANCO
            // A RPC valida conflitos com agendamentos/bloqueios
            // usando a mesma trava de concorrência da agenda.
            // =================================================

            const {
                data,
                error
            } =
                await supabaseV2.rpc(
                    "criar_bloqueio_agenda",
                    {
                        p_barbearia_id:
                            obterBarbeariaId(),

                        p_profissional_id:
                            profissionalId,

                        p_inicio:
                            inicio.toISOString(),

                        p_fim:
                            fim.toISOString(),

                        p_motivo:
                            bloqueioMotivo
                                .value
                                .trim() ||
                            null
                    }
                );


            if (error) {

                console.error(
                    "Erro ao salvar bloqueio:",
                    error
                );

                alert(
                    error.message ||
                    "Não foi possível salvar o bloqueio."
                );

                return;

            }


            console.log(
                "Bloqueio criado:",
                data
            );


            dataSelecionada =
                new Date(
                    `${bloqueioData.value}T12:00:00`
                );


            fecharModal();


            await carregarAgenda();


        } catch (erro) {

            console.error(
                "Erro inesperado ao salvar bloqueio:",
                erro
            );

            alert(
                "N\u00e3o foi poss\u00edvel salvar o bloqueio."
            );


        } finally {

            if (botaoSalvar) {

                botaoSalvar.disabled =
                    false;

                botaoSalvar.textContent =
                    "Salvar bloqueio";

            }

        }

    }


    // =====================================================
    // CONFIGURAR EVENTOS
    // =====================================================

    function configurarEventos() {

        if (eventosConfigurados) {
            return;
        }


        eventosConfigurados =
            true;


        if (botaoNovoBloqueio) {

            botaoNovoBloqueio
                .addEventListener(
                    "click",
                    abrirModalBloqueio
                );

        }


        if (fecharModalBloqueio) {

            fecharModalBloqueio
                .addEventListener(
                    "click",
                    fecharModal
                );

        }


        if (modalBloqueio) {

            modalBloqueio
                .addEventListener(
                    "click",
                    function (event) {

                        if (
                            event.target ===
                            modalBloqueio
                        ) {

                            fecharModal();

                        }

                    }
                );

        }


        if (formBloqueio) {

            formBloqueio
                .addEventListener(
                    "submit",
                    salvarBloqueio
                );

        }


        if (dataAnterior) {

            dataAnterior
                .addEventListener(
                    "click",
                    async function () {

                        const novaData =
                            new Date(
                                dataSelecionada
                            );

                        novaData.setDate(
                            novaData.getDate() -
                            1
                        );

                        dataSelecionada =
                            novaData;


                        await carregarAgenda();

                    }
                );

        }


        if (dataProxima) {

            dataProxima
                .addEventListener(
                    "click",
                    async function () {

                        const novaData =
                            new Date(
                                dataSelecionada
                            );

                        novaData.setDate(
                            novaData.getDate() +
                            1
                        );

                        dataSelecionada =
                            novaData;


                        await carregarAgenda();

                    }
                );

        }


        if (botaoHoje) {

            botaoHoje
                .addEventListener(
                    "click",
                    async function () {

                        dataSelecionada =
                            dataHojeBarbearia();


                        await carregarAgenda();

                    }
                );

        }


        if (dataAgendaAdmin) {

            dataAgendaAdmin
                .addEventListener(
                    "change",
                    async function () {

                        if (
                            !dataAgendaAdmin.value
                        ) {
                            return;
                        }


                        dataSelecionada =
                            new Date(
                                `${dataAgendaAdmin.value}T12:00:00`
                            );


                        await carregarAgenda();

                    }
                );

        }


        if (timelineAgenda) {

            timelineAgenda
                .addEventListener(
                    "click",
                    async function (event) {

                        const botao =
                            event.target.closest(
                                ".botao-remover-bloqueio"
                            );


                        if (botao) {

                            event.stopPropagation();

                            await removerBloqueio(
                                botao.dataset.id
                            );

                            return;

                        }


                        const cardBloqueio =
                            event.target.closest(
                                "[data-bloqueio-id]"
                            );


                        if (!cardBloqueio) {
                            return;
                        }


                        await removerBloqueio(
                            cardBloqueio.dataset.bloqueioId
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
    // INICIALIZAR M\u00d3DULO
    // =====================================================

    function organizarLayoutAgenda() {

        const paginaAgenda =
            document.querySelector(
                "#pagina-agenda"
            );

        if (!paginaAgenda) {
            return;
        }

        const controlesData =
            paginaAgenda.querySelector(
                ".agenda-controles"
            );

        const layout =
            paginaAgenda.querySelector(
                ".agenda-layout"
            );

        if (controlesData && layout) {
            layout.insertAdjacentElement(
                "afterend",
                controlesData
            );
            controlesData.classList.add(
                "agenda-controles-rodape"
            );
        }

        const topo =
            paginaAgenda.querySelector(
                ".admin-topo"
            );

        if (topo) {
            topo.classList.add(
                "agenda-topo-compacto"
            );
        }

    }


    function iniciarAgenda() {

        buscarElementos();

        garantirEstilosSeletorProfissional();

        garantirSeletorProfissional();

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
                "agenda"
            ) {
                return;
            }


            iniciarAgenda();


            try {

                await carregarProfissionaisAgenda();

            } catch (erro) {

                console.error(
                    "Erro ao preparar profissionais da agenda:",
                    erro
                );

            }


            await carregarAgenda();

        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-agenda"
                );

            if (
                pagina &&
                pagina.classList.contains("ativa")
            ) {

                iniciarAgenda();

                try {

                    await carregarProfissionaisAgenda();

                } catch (erro) {

                    console.error(
                        "Erro ao preparar profissionais da agenda:",
                        erro
                    );

                }

                await carregarAgenda();

            }

        }
    );


    document.addEventListener(
        "admin:profissionais-atualizados",
        async function () {

            try {

                await carregarProfissionaisAgenda();
                await carregarAgenda();

            } catch (erro) {

                console.error(
                    "Erro ao atualizar profissionais da agenda:",
                    erro
                );

            }

        }
    );


    // =====================================================
    // API DA AGENDA
    // =====================================================

    window.adminAgenda = {

        carregar:
            carregarAgenda,

        irParaHoje:
            async function () {

                dataSelecionada =
                    dataHojeBarbearia();

                await carregarAgenda();

            },

        obterData:
            function () {

                return new Date(
                    dataSelecionada
                );

            },

        obterProfissionalId:
            function () {

                return obterProfissionalSelecionadoId();

            },

        obterProfissional:
            function () {

                return obterProfissionalSelecionado();

            },

        recarregarProfissionais:
            async function () {

                await carregarProfissionaisAgenda();
                await carregarAgenda();

            }

    };


    // =====================================================
    // PREPARA\u00c7\u00c3O INICIAL
    // =====================================================

    if (
        document.readyState ===
        "loading"
    ) {

        document.addEventListener(
            "DOMContentLoaded",
            iniciarAgenda
        );

    } else {

        iniciarAgenda();

    }

})();
/* =========================================================
   LISTA DE ESPERA INTELIGENTE + ENCAIXE INTELIGENTE
   EXCLUSIVO — BARBEARIA PRO
   ========================================================= */
(function () {
    "use strict";

    const ID = "lista-espera-inteligente-agenda";

    let ultimaAnaliseEncaixes = new Map();

    function barbeariaId() {
        return window.contextoSaaS?.obterBarbeariaId?.() || null;
    }

    function estadoPermissoes() {
        return window.permissoesSaaS?.obterEstado?.() || null;
    }

    function usuarioListaEsperaEhProfissional() {
        return String(
            window.contextoSaaS?.obterPapel?.() || ""
        )
            .trim()
            .toLowerCase() === "profissional";
    }

    function removerListaEsperaDaAgenda() {
        document.getElementById(ID)?.remove();
    }

    function ehPro(){
        const e=estadoPermissoes();
        return !usuarioListaEsperaEhProfissional() && e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.premium===true;
    }
    function podeEncaixeInteligente(){
        const e=estadoPermissoes();
        return !usuarioListaEsperaEhProfissional() && e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.encaixe_inteligente===true;
    }
    async function confirmarPlanoProListaEspera(){
        if(!estadoPermissoes()) await window.permissoesSaaS?.carregar?.();
        return ehPro();
    }

    function paginaAgenda() {
        return document.querySelector("#pagina-agenda");
    }

    function irPlanos() {
        if (window.permissoesSaaS?.abrirPlanos) {
            window.permissoesSaaS.abrirPlanos();
        } else {
            window.location.href = "admin.html?pagina=planos";
        }
    }

    function esc(v) {
        const d = document.createElement("div");
        d.textContent = String(v ?? "");
        return d.innerHTML;
    }

    function somenteDigitos(valor) {
        return String(valor || "").replace(/\D/g, "");
    }

    function formatarWhatsappLink(valor) {
        let numero = somenteDigitos(valor);

        if (!numero) {
            return "";
        }

        if (!numero.startsWith("55")) {
            numero = "55" + numero;
        }

        return numero;
    }

    function estilos() {
        if (document.querySelector("#estilos-lista-espera-inteligente")) {
            return;
        }

        const s = document.createElement("style");
        s.id = "estilos-lista-espera-inteligente";

        s.textContent = `
        .lista-espera-card{margin-top:22px;border:1px solid rgba(148,163,184,.18);border-radius:18px;background:rgba(17,24,39,.55);overflow:hidden;position:relative}
        .lista-espera-topo{padding:22px 24px;border-bottom:1px solid rgba(148,163,184,.14);display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
        .lista-espera-topo-acoes{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        .lista-espera-kicker{font-size:11px;font-weight:900;letter-spacing:.13em;color:#ef233c;text-transform:uppercase}
        .lista-espera-topo h3{margin:6px 0 4px;font-size:22px}
        .lista-espera-topo p{margin:0;opacity:.68;font-size:13px}
        .lista-espera-btn{border:0;border-radius:10px;background:#ef233c;color:white;font-weight:800;padding:12px 16px;cursor:pointer}
        .lista-espera-btn:disabled{opacity:.55;cursor:not-allowed}
        .lista-espera-btn-sec{border:1px solid rgba(148,163,184,.22);border-radius:10px;background:transparent;color:inherit;font-weight:800;padding:11px 14px;cursor:pointer}
        .lista-espera-corpo{padding:18px 24px 24px}
        .lista-espera-vazio{padding:22px;text-align:center;opacity:.65}
        .lista-espera-item{display:grid;grid-template-columns:minmax(160px,1.3fr) minmax(130px,1fr) minmax(130px,1fr) minmax(180px,1.2fr) auto;gap:14px;align-items:center;padding:14px 0;border-bottom:1px solid rgba(148,163,184,.12)}
        .lista-espera-item:last-child{border-bottom:0}
        .lista-espera-item small{display:block;opacity:.58;margin-top:3px}
        .lista-espera-acoes{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
        .lista-espera-sec{border:1px solid rgba(148,163,184,.22);background:transparent;color:inherit;border-radius:9px;padding:9px 11px;cursor:pointer;font-weight:700}
        .lista-espera-bloqueio{padding:38px 24px;text-align:center}
        .lista-espera-bloqueio strong{display:block;font-size:20px;margin:8px 0}
        .lista-espera-bloqueio p{max-width:560px;margin:0 auto 18px;opacity:.68;line-height:1.55}
        .lista-espera-modal{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.68);display:none;align-items:center;justify-content:center;padding:20px}
        .lista-espera-modal.ativo{display:flex}
        .lista-espera-dialog{width:min(620px,100%);max-height:90vh;overflow:auto;background:#111827;border:1px solid rgba(148,163,184,.2);border-radius:18px;padding:22px;color:#f8fafc}
        .lista-espera-dialog h3{margin:0 0 18px}
        .lista-espera-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
        .lista-espera-campo{display:flex;flex-direction:column;gap:6px}
        .lista-espera-campo.full{grid-column:1/-1}
        .lista-espera-campo label{font-size:12px;font-weight:800;opacity:.72}
        .lista-espera-campo input,.lista-espera-campo select,.lista-espera-campo textarea{border:1px solid rgba(148,163,184,.22);border-radius:10px;background:#0b1220;color:#f8fafc;padding:11px 12px;outline:none}
        .lista-espera-campo textarea{min-height:80px;resize:vertical}
        .lista-espera-modal-acoes{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}

        .encaixes-painel{margin:0 24px 4px;padding:18px;border:1px solid rgba(34,197,94,.26);background:rgba(34,197,94,.07);border-radius:14px}
        .encaixes-painel-topo{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:12px}
        .encaixes-painel-topo strong{font-size:16px}
        .encaixes-painel-topo p{margin:4px 0 0;font-size:12px;opacity:.65}
        .encaixes-contador{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;padding:0 9px;border-radius:999px;background:rgba(34,197,94,.16);color:#4ade80;font-weight:900}
        .encaixes-lista{display:grid;gap:9px}
        .encaixe-card{display:grid;grid-template-columns:minmax(120px,1fr) minmax(140px,1.2fr) auto;gap:12px;align-items:center;padding:11px 12px;border:1px solid rgba(148,163,184,.13);border-radius:11px;background:rgba(2,6,23,.25)}
        .encaixe-card small{display:block;opacity:.58;margin-top:2px}
        .encaixe-hora{font-weight:900;color:#4ade80}
        .encaixe-badge{display:inline-flex;align-items:center;gap:6px;width:max-content;margin-top:5px;padding:5px 8px;border-radius:999px;background:rgba(34,197,94,.12);color:#4ade80;font-size:11px;font-weight:900}
        .encaixe-item-coluna{min-width:0}
        .lista-espera-sem-encaixe{font-size:12px;opacity:.52}
        .lista-espera-com-encaixe{font-size:12px;color:#4ade80;font-weight:800}
        .lista-espera-ver-encaixe{border:1px solid rgba(34,197,94,.3);background:rgba(34,197,94,.09);color:#4ade80;border-radius:8px;padding:8px 10px;cursor:pointer;font-weight:800}
        .lista-espera-confirmar-encaixe{border:0;background:#22c55e;color:#052e16;border-radius:8px;padding:9px 11px;cursor:pointer;font-weight:900}
        .lista-espera-confirmar-encaixe:disabled{opacity:.55;cursor:not-allowed}
        .lista-espera-status-encaixe{min-width:170px}
        .lista-espera-analisando{opacity:.68;font-size:12px}
        .lista-espera-data-contexto{font-size:11px;opacity:.48;margin-top:4px}

        @media(max-width:900px){
            .lista-espera-item{grid-template-columns:1fr 1fr}
            .lista-espera-acoes{justify-content:flex-start}
            .encaixe-card{grid-template-columns:1fr}
        }
        @media(max-width:760px){
            .lista-espera-item{grid-template-columns:1fr}
            .lista-espera-grid{grid-template-columns:1fr}
            .lista-espera-campo.full{grid-column:auto}
            .lista-espera-acoes{justify-content:flex-start}
            .encaixes-painel{margin-left:14px;margin-right:14px}
        }
        `;

        document.head.appendChild(s);
    }

    function garantirEstrutura() {
        const pagina = paginaAgenda();

        if (!pagina) {
            return null;
        }

        let card = document.querySelector("#" + ID);

        if (card) {
            return card;
        }

        card = document.createElement("section");
        card.id = ID;
        card.className = "lista-espera-card";
        pagina.appendChild(card);

        return card;
    }

    async function profissionais() {
        const id = barbeariaId();

        if (!id) {
            return [];
        }

        const { data, error } = await supabaseV2
            .from("profissionais")
            .select("id,nome")
            .eq("barbearia_id", id)
            .eq("ativo", true)
            .order("nome");

        if (error) {
            throw error;
        }

        return data || [];
    }

    async function servicos() {
        const id = barbeariaId();

        if (!id) {
            return [];
        }

        const { data, error } = await supabaseV2
            .from("servicos_v2")
            .select("id,nome,duracao_minutos")
            .eq("barbearia_id", id)
            .eq("ativo", true)
            .order("nome");

        if (error) {
            throw error;
        }

        return data || [];
    }

    async function registros() {
        const id = barbeariaId();

        if (!id) {
            return [];
        }

        const { data, error } = await supabaseV2
            .from("lista_espera")
            .select("id,cliente_nome,whatsapp,servico_id,servico_nome,profissional_id,profissional_nome,data_preferida,periodo_preferido,horario_preferido,observacoes,status,criado_em")
            .eq("barbearia_id", id)
            .eq("status", "aguardando")
            .order("criado_em", { ascending: true });

        if (error) {
            throw error;
        }

        return data || [];
    }

    function fmtData(v) {
        if (!v) {
            return "Qualquer dia";
        }

        const [a, m, d] = String(v).split("-");
        return d && m && a ? `${d}/${m}/${a}` : v;
    }

    function fmtPeriodo(v) {
        return ({
            manha: "Manhã",
            tarde: "Tarde",
            noite: "Noite",
            qualquer: "Qualquer horário"
        })[v] || "Qualquer horário";
    }

    function fmtHorarioPreferido(v) {
        if (!v) {
            return "";
        }

        return String(v).slice(0, 5);
    }

    function fmtHoraMinutos(minutos) {
        const h = Math.floor(minutos / 60);
        const m = minutos % 60;

        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }

    function horaParaMinutosLocal(hora) {
        const partes = String(hora || "00:00")
            .slice(0, 5)
            .split(":");

        return Number(partes[0] || 0) * 60 +
            Number(partes[1] || 0);
    }

    function dataSelecionadaAgendaISO() {
        const d = window.adminAgenda?.obterData?.();

        if (d instanceof Date && !Number.isNaN(d.getTime())) {
            return formatarDataInput(d);
        }

        return window.fusoHorarioSaaS
            .formatarInputsDataHora(new Date())
            .data;
    }

    function dataLocalDeISO(dataISO) {
        const [ano, mes, dia] = String(dataISO).split("-").map(Number);

        // Esta Date representa apenas uma data de calendário para cálculos
        // como dia da semana. Usamos UTC para não depender do fuso do aparelho.
        return new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1, 12, 0, 0, 0));
    }

    function diaSemanaDeDataISO(dataISO) {
        return dataLocalDeISO(dataISO).getUTCDay();
    }

    function inicioFimDiaISO(dataISO) {
        const limites =
            window.fusoHorarioSaaS.limitesDoDiaEmUtc(
                dataISO
            );

        return {
            inicio: limites.inicio,
            fim: new Date(
                limites.fimExclusivo.getTime() - 1
            ),
            fimExclusivo: limites.fimExclusivo
        };
    }

    function minutosDoTimestamp(valor) {
        const partes =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(valor);

        const [hora, minuto] =
            String(partes.hora || "00:00")
                .split(":")
                .map(Number);

        return (hora || 0) * 60 + (minuto || 0);
    }

    function faixaPeriodo(periodo) {
        switch (periodo) {
            case "manha":
                return { inicio: 6 * 60, fim: 12 * 60 };
            case "tarde":
                return { inicio: 12 * 60, fim: 18 * 60 };
            case "noite":
                return { inicio: 18 * 60, fim: 24 * 60 };
            default:
                return { inicio: 0, fim: 24 * 60 };
        }
    }

    function arredondarParaCinco(minutos) {
        return Math.ceil(minutos / 5) * 5;
    }

    function inicioMinimoParaHoje(dataISO) {
        const agoraBarbearia =
            window.fusoHorarioSaaS
                .formatarInputsDataHora(
                    new Date()
                );

        if (dataISO !== agoraBarbearia.data) {
            return 0;
        }

        return arredondarParaCinco(
            horaParaMinutosLocal(
                agoraBarbearia.hora
            )
        );
    }

    function unirIntervalos(intervalos) {
        const validos = (intervalos || [])
            .filter(function (item) {
                return Number.isFinite(item.inicio) &&
                    Number.isFinite(item.fim) &&
                    item.fim > item.inicio;
            })
            .sort(function (a, b) {
                return a.inicio - b.inicio;
            });

        const unidos = [];

        validos.forEach(function (item) {
            const ultimo = unidos[unidos.length - 1];

            if (!ultimo || item.inicio > ultimo.fim) {
                unidos.push({
                    inicio: item.inicio,
                    fim: item.fim
                });
                return;
            }

            ultimo.fim = Math.max(
                ultimo.fim,
                item.fim
            );
        });

        return unidos;
    }

    function horarioExatoEstaLivre(
        inicioDesejado,
        expedienteInicio,
        expedienteFim,
        ocupados,
        duracao,
        minimoDia
    ) {
        if (
            inicioDesejado < expedienteInicio ||
            inicioDesejado < minimoDia ||
            inicioDesejado + duracao > expedienteFim
        ) {
            return false;
        }

        return !unirIntervalos(ocupados).some(
            function (ocupado) {
                return (
                    inicioDesejado < ocupado.fim &&
                    inicioDesejado + duracao > ocupado.inicio
                );
            }
        );
    }

    function encontrarPrimeiroHorarioLivre(
        expedienteInicio,
        expedienteFim,
        ocupados,
        duracao,
        periodo,
        minimoDia
    ) {
        const faixa = faixaPeriodo(periodo);

        const inicioPermitido = Math.max(
            expedienteInicio,
            faixa.inicio,
            minimoDia
        );

        const fimPermitido = Math.min(
            expedienteFim,
            faixa.fim
        );

        if (fimPermitido - inicioPermitido < duracao) {
            return null;
        }

        let cursor = arredondarParaCinco(inicioPermitido);

        const dentroExpediente = unirIntervalos(
            ocupados
                .map(function (item) {
                    return {
                        inicio: Math.max(
                            expedienteInicio,
                            item.inicio
                        ),
                        fim: Math.min(
                            expedienteFim,
                            item.fim
                        )
                    };
                })
                .filter(function (item) {
                    return item.fim > item.inicio;
                })
        );

        for (const ocupado of dentroExpediente) {
            if (ocupado.fim <= cursor) {
                continue;
            }

            if (
                ocupado.inicio >= cursor + duracao &&
                cursor + duracao <= fimPermitido
            ) {
                return cursor;
            }

            cursor = arredondarParaCinco(
                Math.max(
                    cursor,
                    ocupado.fim
                )
            );

            if (cursor + duracao > fimPermitido) {
                return null;
            }
        }

        if (cursor + duracao <= fimPermitido) {
            return cursor;
        }

        return null;
    }

    async function dadosOperacionaisDoDia(dataISO) {
        const id = barbeariaId();
        const { inicio, fim } = inicioFimDiaISO(dataISO);
        const diaSemana = diaSemanaDeDataISO(dataISO);

        const [
            resultadoProfissionais,
            resultadoServicos,
            resultadoVinculos,
            resultadoExpedientes,
            resultadoAgendamentos,
            resultadoBloqueios
        ] = await Promise.all([
            supabaseV2
                .from("profissionais")
                .select("id,nome")
                .eq("barbearia_id", id)
                .eq("ativo", true),

            supabaseV2
                .from("servicos_v2")
                .select("id,nome,duracao_minutos")
                .eq("barbearia_id", id)
                .eq("ativo", true),

            supabaseV2
                .from("profissional_servicos")
                .select("profissional_id,servico_id,ativo")
                .eq("ativo", true),

            supabaseV2
                .from("horarios_profissionais")
                .select("profissional_id,hora_inicio,hora_fim,ativo")
                .eq("dia_semana", diaSemana)
                .eq("ativo", true),

            supabaseV2
                .from("agendamentos_v2")
                .select("id,profissional_id,inicio,fim,status")
                .eq("barbearia_id", id)
                .gte("inicio", inicio.toISOString())
                .lte("inicio", fim.toISOString()),

            supabaseV2
                .from("bloqueios_agenda")
                .select("id,profissional_id,inicio,fim")
                .lt("inicio", fim.toISOString())
                .gt("fim", inicio.toISOString())
        ]);

        const resultados = [
            resultadoProfissionais,
            resultadoServicos,
            resultadoVinculos,
            resultadoExpedientes,
            resultadoAgendamentos,
            resultadoBloqueios
        ];

        const erro = resultados.find(function (r) {
            return r.error;
        })?.error;

        if (erro) {
            throw erro;
        }

        const profissionaisAtivos =
            resultadoProfissionais.data || [];

        const idsProfissionais = new Set(
            profissionaisAtivos.map(function (p) {
                return p.id;
            })
        );

        return {
            dataISO,
            profissionais:
                profissionaisAtivos,

            servicos:
                resultadoServicos.data || [],

            vinculos:
                (resultadoVinculos.data || [])
                    .filter(function (v) {
                        return idsProfissionais.has(
                            v.profissional_id
                        );
                    }),

            expedientes:
                (resultadoExpedientes.data || [])
                    .filter(function (e) {
                        return idsProfissionais.has(
                            e.profissional_id
                        );
                    }),

            agendamentos:
                (resultadoAgendamentos.data || [])
                    .filter(function (a) {
                        return (
                            idsProfissionais.has(
                                a.profissional_id
                            ) &&
                            a.status !== "cancelado"
                        );
                    }),

            bloqueios:
                (resultadoBloqueios.data || [])
                    .filter(function (b) {
                        return idsProfissionais.has(
                            b.profissional_id
                        );
                    })
        };
    }

    function profissionaisPossiveisParaRegistro(
        registro,
        dados
    ) {
        let lista = dados.profissionais;

        if (registro.profissional_id) {
            lista = lista.filter(function (p) {
                return p.id === registro.profissional_id;
            });
        }

        if (registro.servico_id) {
            const idsComServico = new Set(
                dados.vinculos
                    .filter(function (v) {
                        return (
                            v.servico_id === registro.servico_id &&
                            v.ativo === true
                        );
                    })
                    .map(function (v) {
                        return v.profissional_id;
                    })
            );

            lista = lista.filter(function (p) {
                return idsComServico.has(p.id);
            });
        }

        return lista;
    }

    function duracaoDoRegistro(registro, dados) {
        if (!registro.servico_id) {
            return 30;
        }

        const servico = dados.servicos.find(function (s) {
            return s.id === registro.servico_id;
        });

        return Math.max(
            Number(servico?.duracao_minutos || 30),
            5
        );
    }

    function ocupadosDoProfissional(
        profissionalId,
        dados
    ) {
        const intervalos = [];

        dados.agendamentos
            .filter(function (a) {
                return a.profissional_id === profissionalId;
            })
            .forEach(function (a) {
                intervalos.push({
                    inicio: minutosDoTimestamp(a.inicio),
                    fim: minutosDoTimestamp(a.fim)
                });
            });

        dados.bloqueios
            .filter(function (b) {
                return b.profissional_id === profissionalId;
            })
            .forEach(function (b) {
                intervalos.push({
                    inicio: minutosDoTimestamp(b.inicio),
                    fim: minutosDoTimestamp(b.fim)
                });
            });

        return unirIntervalos(intervalos);
    }

    function encontrarEncaixesRegistro(
        registro,
        dados
    ) {
        const duracao = duracaoDoRegistro(
            registro,
            dados
        );

        const candidatos =
            profissionaisPossiveisParaRegistro(
                registro,
                dados
            );

        const resultados = [];
        const minimoDia =
            inicioMinimoParaHoje(
                dados.dataISO
            );

        candidatos.forEach(function (profissional) {
            const expedientes =
                dados.expedientes
                    .filter(function (e) {
                        return (
                            e.profissional_id ===
                            profissional.id
                        );
                    });

            const ocupados =
                ocupadosDoProfissional(
                    profissional.id,
                    dados
                );

            expedientes.forEach(function (exp) {
                const inicioExp =
                    horaParaMinutosLocal(
                        exp.hora_inicio
                    );

                const fimExp =
                    horaParaMinutosLocal(
                        exp.hora_fim
                    );

                let inicioLivre = null;

                if (registro.horario_preferido) {
                    const inicioDesejado =
                        horaParaMinutosLocal(
                            registro.horario_preferido
                        );

                    inicioLivre =
                        horarioExatoEstaLivre(
                            inicioDesejado,
                            inicioExp,
                            fimExp,
                            ocupados,
                            duracao,
                            minimoDia
                        )
                            ? inicioDesejado
                            : null;
                } else {
                    inicioLivre =
                        encontrarPrimeiroHorarioLivre(
                            inicioExp,
                            fimExp,
                            ocupados,
                            duracao,
                            registro.periodo_preferido ||
                                "qualquer",
                            minimoDia
                        );
                }

                if (inicioLivre === null) {
                    return;
                }

                resultados.push({
                    registroId:
                        registro.id,

                    clienteNome:
                        registro.cliente_nome,

                    whatsapp:
                        registro.whatsapp,

                    dataISO:
                        dados.dataISO,

                    profissionalId:
                        profissional.id,

                    profissionalNome:
                        profissional.nome,

                    servicoId:
                        registro.servico_id ||
                        null,

                    servicoNome:
                        registro.servico_nome ||
                        "Serviço não definido",

                    duracao:
                        duracao,

                    inicio:
                        inicioLivre,

                    fim:
                        inicioLivre + duracao
                });
            });
        });

        return resultados
            .sort(function (a, b) {
                return (
                    a.inicio - b.inicio ||
                    a.profissionalNome.localeCompare(
                        b.profissionalNome
                    )
                );
            })
            .slice(0, 3);
    }

    async function analisarEncaixes(lista) {
        ultimaAnaliseEncaixes = new Map();

        if (!lista.length) {
            return ultimaAnaliseEncaixes;
        }

        const dataAgenda =
            dataSelecionadaAgendaISO();

        const datas = [
            ...new Set(
                lista.map(function (registro) {
                    return (
                        registro.data_preferida ||
                        dataAgenda
                    );
                })
            )
        ];

        const dadosPorData = new Map();

        for (const dataISO of datas) {
            try {
                dadosPorData.set(
                    dataISO,
                    await dadosOperacionaisDoDia(
                        dataISO
                    )
                );
            } catch (erro) {
                console.error(
                    "Erro ao analisar encaixes em " +
                    dataISO + ":",
                    erro
                );
            }
        }

        lista.forEach(function (registro) {
            const dataISO =
                registro.data_preferida ||
                dataAgenda;

            const dados =
                dadosPorData.get(dataISO);

            if (!dados) {
                ultimaAnaliseEncaixes.set(
                    registro.id,
                    []
                );
                return;
            }

            const encontrados =
                encontrarEncaixesRegistro(
                    registro,
                    dados
                );

            ultimaAnaliseEncaixes.set(
                registro.id,
                encontrados
            );
        });

        return ultimaAnaliseEncaixes;
    }

    function todosEncaixes() {
        const itens = [];

        ultimaAnaliseEncaixes.forEach(
            function (lista) {
                (lista || []).forEach(function (e) {
                    itens.push(e);
                });
            }
        );

        return itens.sort(function (a, b) {
            if (a.dataISO !== b.dataISO) {
                return a.dataISO.localeCompare(
                    b.dataISO
                );
            }

            return a.inicio - b.inicio;
        });
    }


    function dataHoraLocalParaISO(
        dataISO,
        minutos
    ) {
        const [ano, mes, dia] =
            String(dataISO)
                .split("-")
                .map(Number);

        const horas =
            Math.floor(
                minutos / 60
            );

        const mins =
            minutos % 60;

        return new Date(
            ano,
            (mes || 1) - 1,
            dia || 1,
            horas,
            mins,
            0,
            0
        ).toISOString();
    }

    async function localizarClientePorWhatsapp(
        whatsapp
    ) {
        const numero =
            somenteDigitos(
                whatsapp
            );

        if (
            numero.length < 10 ||
            numero.length > 11
        ) {
            return null;
        }

        const { data, error } =
            await supabaseV2
                .from(
                    "clientes_v2"
                )
                .select(
                    "id,nome,whatsapp"
                )
                .eq(
                    "barbearia_id",
                    barbeariaId()
                )
                .eq(
                    "whatsapp",
                    numero
                )
                .limit(1);

        if (error) {
            throw error;
        }

        return data?.[0] || null;
    }

    async function garantirVinculoClienteAgendamento(
        resultadoRpc,
        encaixe,
        inicioISO
    ) {
        let agendamentoId =
            resultadoRpc?.agendamento_id ||
            resultadoRpc?.id ||
            null;

        if (!agendamentoId) {
            const {
                data,
                error
            } =
                await supabaseV2
                    .from(
                        "agendamentos_v2"
                    )
                    .select(
                        "id,cliente_id,inicio"
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId()
                    )
                    .eq(
                        "profissional_id",
                        encaixe.profissionalId
                    )
                    .eq(
                        "inicio",
                        inicioISO
                    )
                    .limit(1);

            if (error) {
                throw error;
            }

            agendamentoId =
                data?.[0]?.id ||
                null;
        }

        if (!agendamentoId) {
            return null;
        }

        const cliente =
            await localizarClientePorWhatsapp(
                encaixe.whatsapp
            );

        if (!cliente?.id) {
            return agendamentoId;
        }

        const { error } =
            await supabaseV2
                .from(
                    "agendamentos_v2"
                )
                .update({
                    cliente_id:
                        cliente.id
                })
                .eq(
                    "id",
                    agendamentoId
                )
                .eq(
                    "barbearia_id",
                    barbeariaId()
                );

        if (error) {
            throw error;
        }

        return agendamentoId;
    }

    async function confirmarEncaixe(
        encaixe,
        botao = null
    ) {
        if (!encaixe) {
            return;
        }

        if (!encaixe.servicoId) {
            alert(
                "Este cliente está sem serviço definido. Escolha um serviço na lista de espera antes de confirmar o encaixe."
            );
            return;
        }

        const whatsapp =
            somenteDigitos(
                encaixe.whatsapp
            );

        if (
            whatsapp.length < 10 ||
            whatsapp.length > 11
        ) {
            alert(
                "Para criar o agendamento, o cliente precisa ter um WhatsApp válido com DDD."
            );
            return;
        }

        const inicioISO =
            dataHoraLocalParaISO(
                encaixe.dataISO,
                encaixe.inicio
            );

        const confirmar =
            window.confirm(
                `Confirmar encaixe de ${encaixe.clienteNome} em ${fmtData(encaixe.dataISO)} às ${fmtHoraMinutos(encaixe.inicio)}, com ${encaixe.profissionalNome}?`
            );

        if (!confirmar) {
            return;
        }

        const textoOriginal =
            botao?.textContent ||
            "";

        if (botao) {
            botao.disabled = true;
            botao.textContent =
                "Confirmando...";
        }

        try {
            /*
             * Revalida o horário imediatamente antes de gravar.
             * Evita confirmar uma sugestão que ficou ocupada entre
             * a análise e o clique do usuário.
             */
            const {
                data: ocupacoes,
                error: erroOcupacoes
            } =
                await supabaseV2.rpc(
                    "ocupacoes_agenda",
                    {
                        p_profissional_id:
                            encaixe.profissionalId,

                        p_inicio_dia:
                            inicioFimDiaISO(
                                encaixe.dataISO
                            ).inicio.toISOString(),

                        p_fim_dia:
                            inicioFimDiaISO(
                                encaixe.dataISO
                            ).fim.toISOString()
                    }
                );

            if (erroOcupacoes) {
                throw erroOcupacoes;
            }

            const inicioMin =
                encaixe.inicio;

            const fimMin =
                encaixe.fim;

            const conflito =
                (ocupacoes || [])
                    .some(
                        function (ocupacao) {
                            const inicioOcupado =
                                minutosDoTimestamp(
                                    ocupacao.inicio
                                );

                            const fimOcupado =
                                minutosDoTimestamp(
                                    ocupacao.fim
                                );

                            return (
                                inicioMin <
                                    fimOcupado &&
                                fimMin >
                                    inicioOcupado
                            );
                        }
                    );

            if (conflito) {
                alert(
                    "Esse horário acabou de ficar ocupado. Vou atualizar as sugestões de encaixe."
                );

                await renderizar({
                    confirmar: false
                });

                return;
            }

            const {
                data,
                error
            } =
                await supabaseV2.rpc(
                    "criar_agendamento_publico",
                    {
                        p_barbearia_id:
                            barbeariaId(),

                        p_profissional_id:
                            encaixe.profissionalId,

                        p_nome:
                            encaixe.clienteNome,

                        p_whatsapp:
                            whatsapp,

                        p_inicio:
                            inicioISO,

                        p_servicos: [
                            encaixe.servicoId
                        ]
                    }
                );

            if (error) {
                throw error;
            }

            await garantirVinculoClienteAgendamento(
                data,
                encaixe,
                inicioISO
            );

            const encaixeAvulso =
                String(encaixe.registroId || "").startsWith("avulso:");

            if (!encaixeAvulso) {
                const { error: erroEspera } =
                    await supabaseV2
                        .from("lista_espera")
                        .update({ status: "atendido" })
                        .eq("id", encaixe.registroId)
                        .eq("barbearia_id", barbeariaId());

                if (erroEspera) {
                    console.error(
                        "Agendamento criado, mas não foi possível retirar da lista de espera:",
                        erroEspera
                    );

                    alert(
                        "O agendamento foi criado, mas não consegui marcar o cliente como atendido na lista de espera."
                    );
                } else {
                    alert(
                        `Encaixe confirmado! ${encaixe.clienteNome} foi agendado para ${fmtData(encaixe.dataISO)} às ${fmtHoraMinutos(encaixe.inicio)}.`
                    );
                }
            } else {
                alert(
                    `Encaixe confirmado! ${encaixe.clienteNome} foi agendado para ${fmtData(encaixe.dataISO)} às ${fmtHoraMinutos(encaixe.inicio)}.`
                );
            }

            if (
                window.adminAgenda
                    ?.carregar
            ) {
                await window.adminAgenda
                    .carregar();
            }

            document.dispatchEvent(
                new CustomEvent(
                    "admin:agendamentos-atualizados",
                    {
                        detail: {
                            origem:
                                "lista_espera",

                            barbeariaId:
                                barbeariaId()
                        }
                    }
                )
            );

            await renderizar({
                confirmar: false
            });

        } catch (erro) {
            console.error(
                "Erro ao confirmar encaixe:",
                erro
            );

            alert(
                erro?.message ||
                "Não foi possível confirmar o encaixe."
            );

        } finally {
            if (botao) {
                botao.disabled = false;
                botao.textContent =
                    textoOriginal;
            }
        }
    }

    function renderizarPainelEncaixes(
        card,
        encaixes
    ) {
        const antigo =
            card.querySelector(
                ".encaixes-painel"
            );

        if (antigo) {
            antigo.remove();
        }

        if (!encaixes.length) {
            return;
        }

        const painel =
            document.createElement("div");

        painel.className =
            "encaixes-painel";

        const primeiros =
            encaixes.slice(0, 6);

        painel.innerHTML = `
            <div class="encaixes-painel-topo">
                <div>
                    <strong>Oportunidades de encaixe</strong>
                    <p>Horários livres compatíveis com clientes que estão aguardando.</p>
                </div>
                <span class="encaixes-contador">${encaixes.length}</span>
            </div>

            <div class="encaixes-lista">
                ${primeiros.map(function (e) {
                    const numero =
                        formatarWhatsappLink(
                            e.whatsapp
                        );

                    const whatsappBotao =
                        numero
                            ? `
                                <button
                                    type="button"
                                    class="lista-espera-ver-encaixe"
                                    data-encaixe-whatsapp="${esc(numero)}"
                                    data-encaixe-cliente="${esc(e.clienteNome)}"
                                    data-encaixe-data="${esc(e.dataISO)}"
                                    data-encaixe-hora="${esc(fmtHoraMinutos(e.inicio))}"
                                    data-encaixe-profissional="${esc(e.profissionalNome)}"
                                >
                                    Chamar cliente
                                </button>
                            `
                            : "";

                    const confirmarBotao =
                        e.servicoId &&
                        numero
                            ? `
                                <button
                                    type="button"
                                    class="lista-espera-confirmar-encaixe"
                                    data-confirmar-encaixe-registro="${esc(e.registroId)}"
                                    data-confirmar-encaixe-inicio="${e.inicio}"
                                    data-confirmar-encaixe-profissional="${esc(e.profissionalId)}"
                                >
                                    Confirmar encaixe
                                </button>
                            `
                            : "";

                    return `
                        <div class="encaixe-card">
                            <div class="encaixe-item-coluna">
                                <strong>${esc(e.clienteNome)}</strong>
                                <small>${esc(e.servicoNome)}</small>
                            </div>

                            <div class="encaixe-item-coluna">
                                <span class="encaixe-hora">
                                    ${fmtData(e.dataISO)} · ${fmtHoraMinutos(e.inicio)}
                                </span>
                                <small>${esc(e.profissionalNome)} · ${e.duracao} min</small>
                            </div>

                            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                ${whatsappBotao}
                                ${confirmarBotao}
                            </div>
                        </div>
                    `;
                }).join("")}
            </div>
        `;

        const topo =
            card.querySelector(
                ".lista-espera-topo"
            );

        if (topo) {
            topo.insertAdjacentElement(
                "afterend",
                painel
            );
        }

        painel.querySelectorAll(
            "[data-encaixe-whatsapp]"
        ).forEach(function (botao) {
            botao.addEventListener(
                "click",
                function () {
                    const numero =
                        botao.dataset
                            .encaixeWhatsapp;

                    const cliente =
                        botao.dataset
                            .encaixeCliente;

                    const data =
                        botao.dataset
                            .encaixeData;

                    const hora =
                        botao.dataset
                            .encaixeHora;

                    const profissional =
                        botao.dataset
                            .encaixeProfissional;

                    const mensagem =
                        `Olá, ${cliente}! Surgiu um horário disponível para ${fmtData(data)} às ${hora}, com ${profissional}. Gostaria de aproveitar esse encaixe?`;

                    window.open(
                        `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`,
                        "_blank",
                        "noopener,noreferrer"
                    );
                }
            );
        });

        painel.querySelectorAll(
            "[data-confirmar-encaixe-registro]"
        ).forEach(function (botao) {
            botao.addEventListener(
                "click",
                async function () {
                    const registroId =
                        botao.dataset
                            .confirmarEncaixeRegistro;

                    const inicio =
                        Number(
                            botao.dataset
                                .confirmarEncaixeInicio
                        );

                    const profissionalId =
                        botao.dataset
                            .confirmarEncaixeProfissional;

                    const lista =
                        ultimaAnaliseEncaixes.get(
                            registroId
                        ) || [];

                    const encaixe =
                        lista.find(
                            function (item) {
                                return (
                                    item.inicio ===
                                        inicio &&
                                    item.profissionalId ===
                                        profissionalId
                                );
                            }
                        ) ||
                        lista[0] ||
                        null;

                    await confirmarEncaixe(
                        encaixe,
                        botao
                    );
                }
            );
        });
    }

    function detalheEncaixeRegistro(registroId) {
        const lista =
            ultimaAnaliseEncaixes.get(
                registroId
            ) || [];

        if (!lista.length) {
            return "";
        }

        const primeiro =
            lista[0];

        return `
            <div class="lista-espera-com-encaixe">
                ✓ ${fmtData(primeiro.dataISO)} às ${fmtHoraMinutos(primeiro.inicio)}
            </div>
            <small>${esc(primeiro.profissionalNome)} · ${primeiro.duracao} min</small>
        `;
    }

    async function renderizarEncaixeAvulso(registro) {
        estilos();
        const card = garantirEstrutura();
        if (!card) return;

        card.innerHTML = `
            <div class="lista-espera-topo">
                <div>
                    <div class="lista-espera-kicker">Plano Profissional</div>
                    <h3>Encaixe Inteligente</h3>
                    <p>Encontre horários livres compatíveis sem usar a Lista de Espera do plano Barbearia Pro.</p>
                </div>
                <div class="lista-espera-topo-acoes">
                    <button class="lista-espera-btn" type="button" data-encaixe-nova-busca>
                        + Nova busca
                    </button>
                </div>
            </div>
            <div class="lista-espera-corpo">
                <div class="lista-espera-vazio lista-espera-analisando">
                    Analisando horários compatíveis...
                </div>
            </div>
        `;

        card.querySelector("[data-encaixe-nova-busca]")?.addEventListener(
            "click",
            abrirModal
        );

        const corpo = card.querySelector(".lista-espera-corpo");

        try {
            await analisarEncaixes([registro]);
            const encaixes = todosEncaixes();

            if (!encaixes.length) {
                corpo.innerHTML = `
                    <div class="lista-espera-vazio">
                        Nenhum horário compatível encontrado para esta busca.
                    </div>
                `;
                return;
            }

            corpo.innerHTML = `
                <div class="encaixes-painel" style="margin:0;">
                    <div class="encaixes-painel-topo">
                        <div>
                            <strong>Oportunidades de encaixe</strong>
                            <p>${esc(registro.cliente_nome)} · ${esc(registro.servico_nome || "Serviço não definido")}</p>
                        </div>
                        <span class="encaixes-contador">${encaixes.length}</span>
                    </div>
                    <div class="encaixes-lista">
                        ${encaixes.map(function (e) {
                            return `
                                <div class="encaixe-card">
                                    <div class="encaixe-item-coluna">
                                        <strong>${esc(e.profissionalNome)}</strong>
                                        <small>${fmtData(e.dataISO)}</small>
                                    </div>
                                    <div class="encaixe-item-coluna">
                                        <span class="encaixe-hora">${fmtHoraMinutos(e.inicio)}–${fmtHoraMinutos(e.fim)}</span>
                                        <small>${esc(e.servicoNome || "Serviço")}</small>
                                    </div>
                                    <button
                                        class="lista-espera-confirmar-encaixe"
                                        type="button"
                                        data-avulso-confirmar="${esc(e.profissionalId)}:${e.inicio}"
                                    >
                                        Confirmar encaixe
                                    </button>
                                </div>
                            `;
                        }).join("")}
                    </div>
                </div>
            `;

            corpo.querySelectorAll("[data-avulso-confirmar]").forEach(function (botao) {
                botao.addEventListener("click", async function () {
                    const chave = botao.dataset.avulsoConfirmar;
                    const encaixe = encaixes.find(function (item) {
                        return `${item.profissionalId}:${item.inicio}` === chave;
                    });
                    await confirmarEncaixe(encaixe, botao);
                });
            });
        } catch (erro) {
            console.error("Erro no Encaixe Inteligente avulso:", erro);
            corpo.innerHTML = `
                <div class="lista-espera-vazio">
                    Não foi possível analisar os horários agora.
                </div>
            `;
        }
    }

    async function renderizar(opcoes = {}) {
        if (usuarioListaEsperaEhProfissional()) {
            removerListaEsperaDaAgenda();
            return;
        }

        estilos();

        const card =
            garantirEstrutura();

        if (!card) {
            return;
        }

        if (opcoes.confirmar !== false) {
            await confirmarPlanoProListaEspera();
        }

        if (!ehPro() && podeEncaixeInteligente()) {
            card.innerHTML = `
                <div class="lista-espera-topo">
                    <div>
                        <div class="lista-espera-kicker">Plano Profissional</div>
                        <h3>Encaixe Inteligente</h3>
                        <p>Busque horários livres compatíveis para um cliente, serviço e profissional.</p>
                        <div class="lista-espera-data-contexto">
                            A busca é avulsa e não cadastra o cliente na Lista de Espera Inteligente, exclusiva do Barbearia Pro.
                        </div>
                    </div>
                    <div class="lista-espera-topo-acoes">
                        <button class="lista-espera-btn" type="button" data-encaixe-buscar>
                            Buscar encaixe
                        </button>
                    </div>
                </div>
                <div class="lista-espera-corpo">
                    <div class="lista-espera-vazio">
                        Informe o cliente e as preferências para encontrar até 3 horários compatíveis.
                    </div>
                </div>
            `;

            card.querySelector("[data-encaixe-buscar]")?.addEventListener("click", abrirModal);
            return;
        }

        if (!ehPro()) {
            card.innerHTML = `
                <div class="lista-espera-bloqueio">
                    <div class="lista-espera-kicker">Disponível no plano Barbearia Pro</div>
                    <strong>Encaixe Inteligente</strong>
                    <p>Encontre horários livres compatíveis e gerencie a lista de espera.</p>
                    <button class="lista-espera-btn" type="button" data-lista-planos>
                        Ver planos
                    </button>
                </div>
            `;

            card.querySelector(
                "[data-lista-planos]"
            )?.addEventListener(
                "click",
                irPlanos
            );

            return;
        }

        card.innerHTML = `
            <div class="lista-espera-topo">
                <div>
                    <div class="lista-espera-kicker">Barbearia Pro</div>
                    <h3>Lista de Espera Inteligente</h3>
                    <p>Clientes aguardando uma oportunidade de encaixe.</p>
                    <div class="lista-espera-data-contexto">
                        Clientes sem data preferida são analisados na data aberta na Agenda. Se houver horário exato, o encaixe só aparece nesse horário.
                    </div>
                </div>

                <div class="lista-espera-topo-acoes">
                    <button
                        class="lista-espera-btn-sec"
                        type="button"
                        data-lista-analisar
                    >
                        Atualizar encaixes
                    </button>

                    <button
                        class="lista-espera-btn"
                        type="button"
                        data-lista-novo
                    >
                        + Adicionar à espera
                    </button>
                </div>
            </div>

            <div class="lista-espera-corpo">
                <div class="lista-espera-vazio">
                    Carregando lista de espera...
                </div>
            </div>
        `;

        card.querySelector(
            "[data-lista-novo]"
        )?.addEventListener(
            "click",
            abrirModal
        );

        card.querySelector(
            "[data-lista-analisar]"
        )?.addEventListener(
            "click",
            async function (evento) {
                const botao =
                    evento.currentTarget;

                botao.disabled = true;
                botao.textContent =
                    "Analisando...";

                try {
                    await renderizar({
                        confirmar: false
                    });
                } finally {
                    botao.disabled = false;
                }
            }
        );

        const corpo =
            card.querySelector(
                ".lista-espera-corpo"
            );

        try {
            const lista =
                await registros();

            if (!lista.length) {
                ultimaAnaliseEncaixes =
                    new Map();

                corpo.innerHTML = `
                    <div class="lista-espera-vazio">
                        Nenhum cliente aguardando no momento.
                    </div>
                `;
                return;
            }

            corpo.innerHTML = `
                <div class="lista-espera-vazio lista-espera-analisando">
                    Analisando horários compatíveis...
                </div>
            `;

            await analisarEncaixes(lista);

            const encaixes =
                todosEncaixes();

            renderizarPainelEncaixes(
                card,
                encaixes
            );

            corpo.innerHTML =
                lista.map(function (r) {
                    const sugestoes =
                        ultimaAnaliseEncaixes.get(
                            r.id
                        ) || [];

                    const statusEncaixe =
                        sugestoes.length
                            ? detalheEncaixeRegistro(
                                r.id
                            )
                            : `
                                <div class="lista-espera-sem-encaixe">
                                    Nenhum encaixe compatível agora
                                </div>
                            `;

                    return `
                        <article class="lista-espera-item">
                            <div>
                                <strong>${esc(r.cliente_nome)}</strong>
                                <small>${esc(r.whatsapp || "Sem WhatsApp")}</small>
                            </div>

                            <div>
                                <strong>${esc(r.servico_nome || "Qualquer serviço")}</strong>
                                <small>${esc(r.profissional_nome || "Qualquer profissional")}</small>
                            </div>

                            <div>
                                <strong>${fmtData(r.data_preferida)}</strong>
                                <small>
                                    ${
                                        r.horario_preferido
                                            ? `Horário exato: ${fmtHorarioPreferido(r.horario_preferido)}`
                                            : fmtPeriodo(r.periodo_preferido)
                                    }
                                </small>
                            </div>

                            <div class="lista-espera-status-encaixe">
                                ${statusEncaixe}
                            </div>

                            <div class="lista-espera-acoes">
                                ${
                                    sugestoes.length
                                        ? `
                                            <button
                                                class="lista-espera-ver-encaixe"
                                                type="button"
                                                data-lista-ver-encaixe="${esc(r.id)}"
                                            >
                                                Ver encaixe
                                            </button>

                                            ${
                                                sugestoes[0]?.servicoId &&
                                                somenteDigitos(r.whatsapp).length >= 10
                                                    ? `
                                                        <button
                                                            class="lista-espera-confirmar-encaixe"
                                                            type="button"
                                                            data-lista-confirmar-encaixe="${esc(r.id)}"
                                                        >
                                                            Confirmar encaixe
                                                        </button>
                                                    `
                                                    : ""
                                            }
                                        `
                                        : ""
                                }

                                <button
                                    class="lista-espera-sec"
                                    type="button"
                                    data-lista-atender="${esc(r.id)}"
                                >
                                    Atendido
                                </button>

                                <button
                                    class="lista-espera-sec"
                                    type="button"
                                    data-lista-remover="${esc(r.id)}"
                                >
                                    Remover
                                </button>
                            </div>
                        </article>
                    `;
                }).join("");

            corpo.querySelectorAll(
                "[data-lista-atender]"
            ).forEach(function (b) {
                b.addEventListener(
                    "click",
                    function () {
                        atualizarStatus(
                            b.dataset.listaAtender,
                            "atendido"
                        );
                    }
                );
            });

            corpo.querySelectorAll(
                "[data-lista-remover]"
            ).forEach(function (b) {
                b.addEventListener(
                    "click",
                    function () {
                        atualizarStatus(
                            b.dataset.listaRemover,
                            "removido"
                        );
                    }
                );
            });

            corpo.querySelectorAll(
                "[data-lista-ver-encaixe]"
            ).forEach(function (b) {
                b.addEventListener(
                    "click",
                    function () {
                        const listaEncaixes =
                            ultimaAnaliseEncaixes.get(
                                b.dataset.listaVerEncaixe
                            ) || [];

                        if (!listaEncaixes.length) {
                            return;
                        }

                        const texto =
                            listaEncaixes
                                .map(function (e, i) {
                                    return `${i + 1}. ${fmtData(e.dataISO)} às ${fmtHoraMinutos(e.inicio)} com ${e.profissionalNome} (${e.duracao} min)`;
                                })
                                .join("\n");

                        alert(
                            "Encaixes encontrados:\n\n" +
                            texto
                        );
                    }
                );
            });

            corpo.querySelectorAll(
                "[data-lista-confirmar-encaixe]"
            ).forEach(function (botao) {
                botao.addEventListener(
                    "click",
                    async function () {
                        const lista =
                            ultimaAnaliseEncaixes.get(
                                botao.dataset
                                    .listaConfirmarEncaixe
                            ) || [];

                        await confirmarEncaixe(
                            lista[0] || null,
                            botao
                        );
                    }
                );
            });

        } catch (erro) {
            console.error(
                "Erro ao carregar lista de espera:",
                erro
            );

            corpo.innerHTML = `
                <div class="lista-espera-vazio">
                    Não foi possível carregar a lista de espera.
                </div>
            `;
        }
    }

    function garantirModal() {
        let modal =
            document.querySelector(
                "#modal-lista-espera"
            );

        if (modal) {
            return modal;
        }

        modal =
            document.createElement("div");

        modal.id =
            "modal-lista-espera";

        modal.className =
            "lista-espera-modal";

        modal.innerHTML = `
            <div class="lista-espera-dialog">
                <h3>Adicionar à lista de espera</h3>

                <form id="form-lista-espera">
                    <div class="lista-espera-grid">
                        <div class="lista-espera-campo">
                            <label>Nome do cliente</label>
                            <input name="cliente_nome" required maxlength="120">
                        </div>

                        <div class="lista-espera-campo">
                            <label>WhatsApp</label>
                            <input name="whatsapp" maxlength="30">
                        </div>

                        <div class="lista-espera-campo">
                            <label>Serviço</label>
                            <select name="servico_id">
                                <option value="">Qualquer serviço</option>
                            </select>
                        </div>

                        <div class="lista-espera-campo">
                            <label>Profissional</label>
                            <select name="profissional_id">
                                <option value="">Qualquer profissional</option>
                            </select>
                        </div>

                        <div class="lista-espera-campo">
                            <label>Data preferida</label>
                            <input name="data_preferida" type="date">
                        </div>

                        <div class="lista-espera-campo">
                            <label>Período</label>
                            <select name="periodo_preferido">
                                <option value="qualquer">Qualquer horário</option>
                                <option value="manha">Manhã</option>
                                <option value="tarde">Tarde</option>
                                <option value="noite">Noite</option>
                            </select>
                        </div>

                        <div class="lista-espera-campo">
                            <label>Horário exato (opcional)</label>
                            <input
                                name="horario_preferido"
                                type="time"
                                step="300"
                            >
                            <small style="opacity:.58;">
                                Se preenchido, o horário exato substitui o período na busca de encaixe.
                            </small>
                        </div>

                        <div class="lista-espera-campo full">
                            <label>Observações</label>
                            <textarea name="observacoes" maxlength="500"></textarea>
                        </div>
                    </div>

                    <div class="lista-espera-modal-acoes">
                        <button
                            class="lista-espera-sec"
                            type="button"
                            data-lista-fechar
                        >
                            Cancelar
                        </button>

                        <button
                            class="lista-espera-btn"
                            type="submit"
                        >
                            Salvar na espera
                        </button>
                    </div>
                </form>
            </div>
        `;

        document.body.appendChild(
            modal
        );

        modal.querySelector(
            "[data-lista-fechar]"
        ).addEventListener(
            "click",
            function () {
                modal.classList.remove(
                    "ativo"
                );
            }
        );

        modal.addEventListener(
            "click",
            function (e) {
                if (e.target === modal) {
                    modal.classList.remove(
                        "ativo"
                    );
                }
            }
        );

        modal.querySelector(
            "#form-lista-espera"
        ).addEventListener(
            "submit",
            salvar
        );

        return modal;
    }

    async function abrirModal() {
        if (!ehPro() && !podeEncaixeInteligente()) {
            irPlanos();
            return;
        }

        const modal =
            garantirModal();

        const tituloModal = modal.querySelector("h3");
        const botaoSubmitModal = modal.querySelector('[type="submit"]');

        if (!ehPro()) {
            if (tituloModal) tituloModal.textContent = "Buscar encaixe inteligente";
            if (botaoSubmitModal) botaoSubmitModal.textContent = "Buscar horários";
        } else {
            if (tituloModal) tituloModal.textContent = "Adicionar à lista de espera";
            if (botaoSubmitModal) botaoSubmitModal.textContent = "Adicionar à espera";
        }

        const form =
            modal.querySelector(
                "#form-lista-espera"
            );

        form.reset();

        try {
            const [ps, ss] =
                await Promise.all([
                    profissionais(),
                    servicos()
                ]);

            form.elements.profissional_id.innerHTML =
                `<option value="">Qualquer profissional</option>` +
                ps.map(function (p) {
                    return `
                        <option value="${esc(p.id)}">
                            ${esc(p.nome)}
                        </option>
                    `;
                }).join("");

            form.elements.servico_id.innerHTML =
                `<option value="">Qualquer serviço</option>` +
                ss.map(function (s) {
                    return `
                        <option value="${esc(s.id)}">
                            ${esc(s.nome)}
                        </option>
                    `;
                }).join("");

        } catch (erro) {
            console.error(
                "Erro ao preparar lista de espera:",
                erro
            );
        }

        modal.classList.add(
            "ativo"
        );
    }

    async function salvar(e) {
        e.preventDefault();

        if (!ehPro() && !podeEncaixeInteligente()) {
            irPlanos();
            return;
        }

        const form =
            e.currentTarget;

        const btn =
            form.querySelector(
                '[type="submit"]'
            );

        btn.disabled = true;

        try {
            const ps =
                form.elements.profissional_id;

            const ss =
                form.elements.servico_id;

            const payload = {
                barbearia_id:
                    barbeariaId(),

                cliente_nome:
                    form.elements.cliente_nome.value.trim(),

                whatsapp:
                    form.elements.whatsapp.value.trim() ||
                    null,

                servico_id:
                    ss.value ||
                    null,

                servico_nome:
                    ss.value
                        ? ss.options[
                            ss.selectedIndex
                        ].text.trim()
                        : null,

                profissional_id:
                    ps.value ||
                    null,

                profissional_nome:
                    ps.value
                        ? ps.options[
                            ps.selectedIndex
                        ].text.trim()
                        : null,

                data_preferida:
                    form.elements.data_preferida.value ||
                    null,

                periodo_preferido:
                    form.elements.periodo_preferido.value ||
                    "qualquer",

                horario_preferido:
                    form.elements.horario_preferido.value ||
                    null,

                observacoes:
                    form.elements.observacoes.value.trim() ||
                    null,

                status:
                    "aguardando"
            };

            if (!ehPro()) {
                const registroAvulso = {
                    id: `avulso:${Date.now()}`,
                    cliente_nome: payload.cliente_nome,
                    whatsapp: payload.whatsapp,
                    servico_id: payload.servico_id,
                    servico_nome: payload.servico_nome,
                    profissional_id: payload.profissional_id,
                    profissional_nome: payload.profissional_nome,
                    data_preferida: payload.data_preferida,
                    periodo_preferido: payload.periodo_preferido,
                    horario_preferido: payload.horario_preferido,
                    observacoes: payload.observacoes,
                    status: "avulso"
                };

                document.querySelector(
                    "#modal-lista-espera"
                )?.classList.remove("ativo");

                await renderizarEncaixeAvulso(registroAvulso);
                return;
            }

            const { error } =
                await supabaseV2
                    .from("lista_espera")
                    .insert(payload);

            if (error) {
                throw error;
            }

            document.querySelector(
                "#modal-lista-espera"
            )?.classList.remove(
                "ativo"
            );

            await renderizar({
                confirmar: false
            });

        } catch (erro) {
            console.error(
                "Erro ao processar encaixe/lista de espera:",
                erro
            );

            alert(
                ehPro()
                    ? "Não foi possível salvar na lista de espera."
                    : "Não foi possível analisar o encaixe."
            );

        } finally {
            btn.disabled = false;
        }
    }

    async function atualizarStatus(
        id,
        status
    ) {
        if (!ehPro() || !id) {
            return;
        }

        try {
            const { error } =
                await supabaseV2
                    .from("lista_espera")
                    .update({
                        status:
                            status
                    })
                    .eq(
                        "id",
                        id
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId()
                    );

            if (error) {
                throw error;
            }

            await renderizar({
                confirmar: false
            });

        } catch (erro) {
            console.error(
                "Erro ao atualizar lista de espera:",
                erro
            );

            alert(
                "Não foi possível atualizar a lista de espera."
            );
        }
    }

    async function iniciar() {
        if (!paginaAgenda()) {
            return;
        }

        if (usuarioListaEsperaEhProfissional()) {
            removerListaEsperaDaAgenda();
            return;
        }

        await confirmarPlanoProListaEspera();
        await renderizar({
            confirmar: false
        });
    }

    document.addEventListener(
        "admin:pagina-aberta",
        function (e) {
            if (e.detail?.pagina === "agenda") {
                iniciar();
            }
        }
    );

    window.addEventListener(
        "permissoes:atualizadas",
        function () {
            if (
                paginaAgenda()
                    ?.classList.contains("ativa")
            ) {
                iniciar();
            }
        }
    );

    window.addEventListener(
        "contexto:alterado",
        function () {
            ultimaAnaliseEncaixes = new Map();

            if (
                paginaAgenda()
                    ?.classList.contains("ativa")
            ) {
                iniciar();
            }
        }
    );

    document.addEventListener(
        "saas:contexto-carregado",
        function () {
            if (
                paginaAgenda()
                    ?.classList.contains("ativa")
            ) {
                iniciar();
            }
        }
    );

    document.addEventListener(
        "admin:agendamentos-atualizados",
        function () {
            if (
                paginaAgenda()
                    ?.classList.contains("ativa")
            ) {
                renderizar({
                    confirmar: false
                });
            }
        }
    );

    if (
        document.readyState !== "loading" &&
        paginaAgenda()
            ?.classList.contains("ativa")
    ) {
        iniciar();
    }

    window.adminListaEspera = {
        carregar:
            renderizar,

        abrir:
            abrirModal,

        analisar:
            function () {
                return renderizar({
                    confirmar: false
                });
            }
    };

})();

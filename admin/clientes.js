(function () {

    "use strict";


    // =====================================================
    // CONFIGURAÇÕES
    // =====================================================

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


    // =====================================================
    // ESTADO
    // =====================================================

    let clientesCarregados = [];

    let eventosConfigurados = false;

    let carregandoClientes = false;

    const CLIENTES_POR_PAGINA = 20;

    let paginaAtualClientes = 1;

    let totalClientesFiltrados = 0;

    let termoBuscaAtual = "";

    let temporizadorBusca = null;

    let sequenciaCarregamento = 0;


    // =====================================================
    // ELEMENTOS
    // =====================================================

    let listaClientes;

    let totalClientes;

    let clientesMes;

    let clientesNovos;

    let buscaCliente;


    // =====================================================
    // BUSCAR ELEMENTOS
    // =====================================================

    function buscarElementos() {

        listaClientes =
            document.querySelector(
                "#lista-clientes"
            );

        totalClientes =
            document.querySelector(
                "#total-clientes"
            );

        clientesMes =
            document.querySelector(
                "#clientes-mes"
            );

        clientesNovos =
            document.querySelector(
                "#clientes-novos"
            );

        buscaCliente =
            document.querySelector(
                "#busca-cliente"
            );

    }


    // =====================================================
    // PAGINAÇÃO
    // =====================================================

    function obterTotalPaginasClientes() {

        return Math.max(
            1,
            Math.ceil(
                Number(totalClientesFiltrados || 0) /
                CLIENTES_POR_PAGINA
            )
        );

    }


    function garantirPaginacaoClientes() {

        if (!listaClientes) {
            return null;
        }

        let paginacao =
            document.querySelector(
                "#paginacao-clientes"
            );

        if (paginacao) {
            return paginacao;
        }

        const tabelaContainer =
            listaClientes.closest(
                ".tabela-admin-container"
            );

        if (!tabelaContainer) {
            return null;
        }

        paginacao =
            document.createElement(
                "div"
            );

        paginacao.id =
            "paginacao-clientes";

        paginacao.style.display =
            "flex";

        paginacao.style.alignItems =
            "center";

        paginacao.style.justifyContent =
            "space-between";

        paginacao.style.gap =
            "12px";

        paginacao.style.flexWrap =
            "wrap";

        paginacao.style.padding =
            "14px 4px 2px";

        paginacao.innerHTML = `
            <span
                id="paginacao-clientes-info"
                style="font-size:13px;opacity:.72"
            ></span>

            <div
                style="display:flex;align-items:center;gap:8px"
            >
                <button
                    id="clientes-pagina-anterior"
                    type="button"
                    class="botao-secundario"
                >
                    Anterior
                </button>

                <span
                    id="clientes-pagina-numero"
                    style="min-width:92px;text-align:center;font-size:13px;font-weight:700"
                ></span>

                <button
                    id="clientes-proxima-pagina"
                    type="button"
                    class="botao-secundario"
                >
                    Próxima
                </button>
            </div>
        `;

        tabelaContainer.insertAdjacentElement(
            "afterend",
            paginacao
        );

        paginacao
            .querySelector(
                "#clientes-pagina-anterior"
            )
            ?.addEventListener(
                "click",
                async function () {

                    if (
                        paginaAtualClientes <= 1 ||
                        carregandoClientes
                    ) {
                        return;
                    }

                    paginaAtualClientes -= 1;

                    await carregarClientes();

                }
            );

        paginacao
            .querySelector(
                "#clientes-proxima-pagina"
            )
            ?.addEventListener(
                "click",
                async function () {

                    if (
                        paginaAtualClientes >=
                            obterTotalPaginasClientes() ||
                        carregandoClientes
                    ) {
                        return;
                    }

                    paginaAtualClientes += 1;

                    await carregarClientes();

                }
            );

        return paginacao;

    }


    function atualizarPaginacaoClientes() {

        const paginacao =
            garantirPaginacaoClientes();

        if (!paginacao) {
            return;
        }

        const totalPaginas =
            obterTotalPaginasClientes();

        const inicio =
            totalClientesFiltrados
                ? (
                    (paginaAtualClientes - 1) *
                    CLIENTES_POR_PAGINA
                ) + 1
                : 0;

        const fim =
            Math.min(
                paginaAtualClientes *
                    CLIENTES_POR_PAGINA,
                totalClientesFiltrados
            );

        const info =
            paginacao.querySelector(
                "#paginacao-clientes-info"
            );

        const numero =
            paginacao.querySelector(
                "#clientes-pagina-numero"
            );

        const anterior =
            paginacao.querySelector(
                "#clientes-pagina-anterior"
            );

        const proxima =
            paginacao.querySelector(
                "#clientes-proxima-pagina"
            );

        if (info) {
            info.textContent =
                totalClientesFiltrados
                    ? `Mostrando ${inicio}–${fim} de ${totalClientesFiltrados} clientes`
                    : "Nenhum cliente encontrado";
        }

        if (numero) {
            numero.textContent =
                `Página ${paginaAtualClientes} de ${totalPaginas}`;
        }

        if (anterior) {
            anterior.disabled =
                paginaAtualClientes <= 1 ||
                carregandoClientes;
        }

        if (proxima) {
            proxima.disabled =
                paginaAtualClientes >= totalPaginas ||
                carregandoClientes;
        }

    }


    function normalizarBuscaBanco(valor) {

        const termo =
            String(valor || "")
                .trim();

        if (!termo) {
            return null;
        }

        if (!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(termo)) {

            const numeros =
                termo.replace(
                    /\D/g,
                    ""
                );

            if (/^55[0-9]{10,11}$/.test(numeros)) return numeros.slice(2);
            return numeros || termo;

        }

        return termo;

    }


    // =====================================================
    // FORMATADORES
    // =====================================================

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


    function formatarData(data) {

        if (!data) {
            return "—";
        }


        return window.fusoHorarioSaaS
            .formatarDataFuso(
                data
            );

    }


    function obterIniciais(nome) {

        if (!nome) {
            return "?";
        }


        const partes =
            nome
                .trim()
                .split(/\s+/);


        if (
            partes.length === 1
        ) {

            return partes[0]
                .substring(
                    0,
                    2
                )
                .toUpperCase();

        }


        return (
            partes[0][0] +
            partes[
                partes.length - 1
            ][0]
        ).toUpperCase();

    }


    function formatarWhatsapp(
        whatsapp
    ) {
        if (String(whatsapp).startsWith("anonimizado-")) return "Removido";

        const numeros =
            String(
                whatsapp || ""
            ).replace(
                /\D/g,
                ""
            );


        if (
            numeros.length === 11
        ) {

            return (
                `(${numeros.slice(0, 2)}) ` +
                `${numeros.slice(2, 7)}-` +
                `${numeros.slice(7)}`
            );

        }


        if (
            numeros.length === 10
        ) {

            return (
                `(${numeros.slice(0, 2)}) ` +
                `${numeros.slice(2, 6)}-` +
                `${numeros.slice(6)}`
            );

        }


        return whatsapp || "—";

    }


    function formatarDataHora(data) {

        if (!data) {
            return "—";
        }

        return window.fusoHorarioSaaS
            .formatarDataHoraFuso(
                data
            );

    }


    function formatarStatus(status) {

        const nomes = {
            agendado: "Agendado",
            confirmado: "Confirmado",
            concluido: "Concluído",
            cancelado: "Cancelado"
        };

        return nomes[status] || status || "—";

    }


    function escaparHtml(valor) {

        return String(valor ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }


    // =====================================================
    // MODAL / FICHA DO CLIENTE
    // =====================================================

    function garantirModalCliente() {

        if (document.querySelector("#modal-ficha-cliente")) {
            return;
        }


        const style =
            document.createElement("style");

        style.id =
            "estilos-ficha-cliente";

        style.textContent = `
            .modal-ficha-cliente {
                position: fixed;
                inset: 0;
                z-index: 9999;
                display: none;
                align-items: center;
                justify-content: center;
                padding: 24px;
                background: rgba(0, 0, 0, 0.68);
                backdrop-filter: blur(5px);
            }

            .modal-ficha-cliente.ativo {
                display: flex;
            }

            .ficha-cliente-caixa {
                width: min(760px, 100%);
                max-height: 88vh;
                overflow: auto;
                border: 1px solid rgba(255,255,255,.10);
                border-radius: 22px;
                background: #17181c;
                color: #f5f5f5;
                box-shadow: 0 24px 80px rgba(0,0,0,.45);
            }

            .ficha-cliente-topo {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 20px;
                padding: 24px 26px;
                border-bottom: 1px solid rgba(255,255,255,.08);
            }

            .ficha-cliente-topo small {
                display: block;
                margin-bottom: 6px;
                color: #ef4444;
                font-size: 11px;
                font-weight: 800;
                letter-spacing: .16em;
                text-transform: uppercase;
            }

            .ficha-cliente-topo h2 {
                margin: 0;
                font-size: 25px;
            }

            .ficha-cliente-fechar {
                width: 38px;
                height: 38px;
                border: 1px solid rgba(255,255,255,.10);
                border-radius: 10px;
                background: #202126;
                color: #fff;
                font-size: 22px;
                cursor: pointer;
            }

            .ficha-cliente-conteudo {
                padding: 24px 26px 28px;
            }

            .ficha-cliente-resumo {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
                margin-bottom: 26px;
            }

            .ficha-cliente-info {
                padding: 15px 16px;
                border: 1px solid rgba(255,255,255,.08);
                border-radius: 14px;
                background: #1d1e23;
            }

            .ficha-cliente-info span {
                display: block;
                margin-bottom: 6px;
                color: #8f929b;
                font-size: 11px;
                font-weight: 700;
                text-transform: uppercase;
            }

            .ficha-cliente-info strong {
                font-size: 15px;
            }

            .ficha-cliente-historico-titulo {
                margin: 0 0 14px;
                font-size: 18px;
            }

            .historico-cliente-lista {
                display: grid;
                gap: 12px;
            }

            .historico-cliente-item {
                padding: 16px;
                border: 1px solid rgba(255,255,255,.08);
                border-radius: 14px;
                background: #1d1e23;
            }

            .historico-cliente-cabecalho {
                display: flex;
                justify-content: space-between;
                gap: 16px;
                margin-bottom: 10px;
            }

            .historico-cliente-status {
                font-size: 12px;
                font-weight: 800;
            }

            .historico-cliente-status.status-agendado,
            .historico-cliente-status.status-confirmado {
                color: #60a5fa;
            }

            .historico-cliente-status.status-concluido {
                color: #4ade80;
            }

            .historico-cliente-status.status-cancelado {
                color: #f87171;
            }

            .historico-cliente-servicos {
                color: #b8bac2;
                font-size: 13px;
                line-height: 1.55;
            }

            .historico-cliente-valor {
                margin-top: 10px;
                font-weight: 800;
            }

            .ficha-cliente-vazio {
                padding: 22px;
                border: 1px dashed rgba(255,255,255,.12);
                border-radius: 14px;
                color: #8f929b;
                text-align: center;
            }

            .ficha-cliente-lgpd {
                margin-top: 24px;
                padding-top: 20px;
                border-top: 1px solid rgba(255,255,255,.08);
            }

            .ficha-cliente-lgpd-aviso {
                margin: 0 0 12px;
                color: #a7a9b1;
                font-size: 12px;
                line-height: 1.55;
            }

            .ficha-cliente-lgpd-acoes {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                margin-top: 12px;
            }

            .botao-exportar-cliente {
                border: 1px solid rgba(255,255,255,.14);
                border-radius: 10px;
                padding: 11px 15px;
                background: #25262c;
                color: #fff;
                font-size: 13px;
                font-weight: 800;
                cursor: pointer;
            }

            .botao-exportar-cliente:disabled {
                opacity: .55;
                cursor: not-allowed;
            }

            .botao-anonimizar-cliente {
                padding: 10px 14px;
                border: 1px solid rgba(248,113,113,.35);
                border-radius: 10px;
                background: rgba(127,29,29,.20);
                color: #fca5a5;
                font-weight: 800;
                cursor: pointer;
            }

            .botao-anonimizar-cliente:disabled {
                opacity: .55;
                cursor: wait;
            }

            .ficha-cliente-abas {
                display: flex;
                gap: 6px;
                margin-bottom: 20px;
                padding: 5px;
                border: 1px solid rgba(255,255,255,.08);
                border-radius: 13px;
                background: #1d1e23;
            }

            .ficha-cliente-aba {
                flex: 1;
                min-height: 40px;
                padding: 0 14px;
                border: 1px solid transparent;
                border-radius: 9px;
                background: transparent;
                color: #8f929b;
                font: inherit;
                font-size: 12px;
                font-weight: 800;
                cursor: pointer;
            }

            .ficha-cliente-aba.ativa {
                border-color: rgba(96,110,255,.35);
                background: linear-gradient(
                    135deg,
                    rgba(45,156,255,.20),
                    rgba(122,82,255,.24)
                );
                color: #fff;
            }

            .ficha-cliente-painel[hidden] {
                display: none !important;
            }

            @media (max-width: 620px) {
                .modal-ficha-cliente {
                    padding: 12px;
                }

                .ficha-cliente-resumo {
                    grid-template-columns: 1fr;
                }

                .ficha-cliente-topo,
                .ficha-cliente-conteudo {
                    padding-left: 18px;
                    padding-right: 18px;
                }
            }
        `;

        document.head.appendChild(style);


        const modal =
            document.createElement("div");

        modal.id =
            "modal-ficha-cliente";

        modal.className =
            "modal-ficha-cliente";

        modal.setAttribute(
            "aria-hidden",
            "true"
        );

        modal.innerHTML = `
            <div
                class="ficha-cliente-caixa"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ficha-cliente-nome"
            >
                <div class="ficha-cliente-topo">
                    <div>
                        <small>Ficha do cliente</small>
                        <h2 id="ficha-cliente-nome">Cliente</h2>
                    </div>

                    <button
                        class="ficha-cliente-fechar"
                        type="button"
                        aria-label="Fechar"
                    >
                        ×
                    </button>
                </div>

                <div
                    id="ficha-cliente-conteudo"
                    class="ficha-cliente-conteudo"
                ></div>
            </div>
        `;

        document.body.appendChild(modal);


        modal
            .querySelector(".ficha-cliente-fechar")
            .addEventListener(
                "click",
                fecharFichaCliente
            );


        modal.addEventListener(
            "click",
            function (event) {

                if (event.target === modal) {
                    fecharFichaCliente();
                }

            }
        );

    }


    function fecharFichaCliente() {
        sequenciaFicha++;

        const modal =
            document.querySelector(
                "#modal-ficha-cliente"
            );

        if (!modal) {
            return;
        }

        modal.classList.remove("ativo");

        modal.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    function clienteEstaAnonimizado(cliente) {

        return (
            cliente?.nome === "Cliente anonimizado" &&
            cliente?.whatsapp ===
                `anonimizado-${cliente?.id}`
        );

    }


    async function exportarDadosClienteLgpd(cliente, botao) {

        if (!cliente?.id) {
            return;
        }

        const textoOriginal =
            botao?.textContent || "Exportar dados (LGPD)";

        if (botao) {
            botao.disabled = true;
            botao.textContent = "Exportando...";
        }

        try {

            const { data, error } =
                await supabaseV2.rpc(
                    "exportar_dados_cliente_lgpd",
                    {
                        p_barbearia_id: obterBarbeariaId(),
                        p_cliente_id: cliente.id
                    }
                );

            if (error) {
                throw error;
            }

            if (!data?.cliente) {
                throw new Error(
                    "CLIENTE_NAO_ENCONTRADO"
                );
            }

            const conteudoJson =
                JSON.stringify(
                    data,
                    null,
                    2
                );

            const blob =
                new Blob(
                    [conteudoJson],
                    {
                        type: "application/json;charset=utf-8"
                    }
                );

            const url =
                URL.createObjectURL(
                    blob
                );

            const link =
                document.createElement(
                    "a"
                );

            link.href = url;
            link.download =
                `dados-cliente-${cliente.id}.json`;

            document.body.appendChild(
                link
            );

            link.click();
            link.remove();

            setTimeout(
                function () {
                    URL.revokeObjectURL(
                        url
                    );
                },
                1000
            );

        } catch (erro) {

            console.error(
                "Erro ao exportar dados do cliente (LGPD):",
                erro
            );

            const mensagem =
                String(erro?.message || "");

            if (mensagem.includes("SEM_PERMISSAO")) {
                window.alert(
                    "Você não tem permissão para exportar os dados deste cliente."
                );
                return;
            }

            if (mensagem.includes("CLIENTE_NAO_ENCONTRADO")) {
                window.alert(
                    "Cliente não encontrado."
                );
                return;
            }

            window.alert(
                "Não foi possível exportar os dados do cliente."
            );

        } finally {

            if (botao?.isConnected) {
                botao.disabled = false;
                botao.textContent = textoOriginal;
            }

        }

    }


    async function anonimizarClienteLgpd(cliente, botao) {

        if (!cliente?.id || clienteEstaAnonimizado(cliente)) {
            return;
        }

        const confirmouPrimeiroPasso =
            window.confirm(
                `Anonimizar permanentemente os dados de ${cliente.nome || "este cliente"}?\n\n` +
                "O nome e o WhatsApp serão removidos, observações pessoais serão apagadas e os links antigos de agendamento serão invalidados. O histórico financeiro e operacional continuará sem identificar a pessoa.\n\nEsta ação não pode ser desfeita."
            );

        if (!confirmouPrimeiroPasso) {
            return;
        }

        const confirmacaoDigitada =
            window.prompt(
                'Para confirmar a operação irreversível, digite ANONIMIZAR:'
            );

        if (
            String(confirmacaoDigitada || "")
                .trim()
                .toUpperCase() !== "ANONIMIZAR"
        ) {
            return;
        }

        const textoOriginal =
            botao?.textContent || "Anonimizar dados (LGPD)";

        if (botao) {
            botao.disabled = true;
            botao.textContent = "Anonimizando...";
        }

        try {

            const { data, error } =
                await supabaseV2.rpc(
                    "anonimizar_cliente_lgpd",
                    {
                        p_barbearia_id: obterBarbeariaId(),
                        p_cliente_id: cliente.id
                    }
                );

            if (error) {
                throw error;
            }

            if (!data?.success) {
                throw new Error(
                    "Não foi possível concluir a anonimização."
                );
            }

            fecharFichaCliente();
            await carregarClientes();

            window.alert(
                "Dados do cliente anonimizados com sucesso."
            );

        } catch (erro) {

            console.error(
                "Erro ao anonimizar cliente (LGPD):",
                erro
            );

            const mensagem =
                String(erro?.message || "");

            if (mensagem.includes("CLIENTE_JA_ANONIMIZADO")) {
                fecharFichaCliente();
                await carregarClientes();
                window.alert(
                    "Este cliente já está anonimizado."
                );
                return;
            }

            if (mensagem.includes("SEM_PERMISSAO")) {
                window.alert(
                    "Você não tem permissão para anonimizar este cliente."
                );
                return;
            }

            window.alert(
                "Não foi possível anonimizar os dados do cliente."
            );

        } finally {

            if (botao?.isConnected) {
                botao.disabled = false;
                botao.textContent = textoOriginal;
            }

        }

    }


    function fidelidade(cliente,conteudo){
        if(clienteEstaAnonimizado(cliente))return;
        const loja=obterBarbeariaId();
        const area=document.createElement("section");
        area.className="ficha-cliente-info";
        area.style.cssText="margin:12px 0 18px;overflow-wrap:anywhere";
        conteudo.prepend(area);
        let dados={},ocupado=false;
        const msg=document.createElement("p");
        msg.setAttribute("role","status");
        async function executar(acao,extra={}){
            if(ocupado||loja!==obterBarbeariaId())return;
            ocupado=true;
            msg.textContent="Aguarde…";
            try{
                const {data,error}=await supabaseV2.rpc("eg_fidelidade_v1",{
                    p_loja:loja,p_cliente:cliente.id,p_acao:acao,
                    p_versao:dados.versao??null,p_usados:dados.usados??null,...extra
                });
                if(!area.isConnected||loja!==obterBarbeariaId())return;
                if(error)throw error;
                if(!data){area.remove();return}
                dados=data;
                desenhar();
                msg.textContent=acao==="resgatar"?"Resgate registrado.":acao==="salvar"?"Regra salva para toda a barbearia.":"";
            }catch(e){
                area.append(msg);
                msg.textContent=e.code==="P0001"?e.message:"Fidelidade indisponível. Reabra a ficha para conferir o saldo.";
            }finally{ocupado=false}
        }
        function desenhar(){
            const {saldo,meta,premio,historico}=dados;
            area.innerHTML=`<strong>Fidelidade</strong>
            <p style="margin:10px 0" data-saldo></p>
            <progress style="width:100%;accent-color:#38b88b"></progress>
            <button type="button" class="botao-principal-admin" data-resgate>Registrar resgate</button>
            <details style="margin-top:12px"><summary style="cursor:pointer">Configurar para toda a barbearia</summary>
            <p>Cada agendamento concluído com início após a ativação vale 1 ponto. Alterar a meta muda o custo dos próximos resgates para todos.</p>
            <form style="display:grid;gap:10px;margin:12px 0">
            <label>Pontos por resgate<input name="meta" type="text" inputmode="numeric" pattern="[1-9][0-9]{0,2}" title="Informe um número inteiro de 1 a 999" required></label>
            <label>Benefício<input name="premio" maxlength="120" placeholder="Ex. Barba grátis" required></label>
            <button type="submit" class="botao-principal-admin">Salvar regra</button></form></details>`;
            area.querySelector('[data-saldo]').textContent=meta?
                saldo+(saldo===1?' ponto · ':' pontos · ')+premio+' por '+meta+(meta===1?' ponto':' pontos')+' · Resgates disponíveis '+Math.floor(saldo/meta):
                'Programa ainda não ativado.';
            const barra=area.querySelector('progress');
            barra.hidden=!meta;barra.max=meta||1;barra.value=saldo||0;
            const btn=area.querySelector('[data-resgate]');
            if(!meta||saldo<meta)btn.remove();
            else btn.onclick=()=>{
                if(confirm('Registrar a entrega de “'+premio+'” para '+cliente.nome+' e descontar '+meta+' pontos? A cobrança não será alterada.'))executar('resgatar')
            };
            const f=area.querySelector('form');
            for(const i of f.querySelectorAll('input'))i.style.cssText='width:100%;display:block;padding:10px;border:1px solid #888;border-radius:8px;background:white;color:#222';
            f.elements.meta.value=meta||10;f.elements.premio.value=premio||'';
            f.onsubmit=e=>{
                e.preventDefault();
                const texto=f.elements.premio.value.trim();
                if(!texto){msg.textContent='Preencha o benefício.';return}
                if(confirm('Aplicar esta regra a todos os clientes da barbearia?'))executar('salvar',{p_meta:Number(f.elements.meta.value),p_premio:texto});
            };
            if(historico?.length){
                const h=document.createElement('details');
                h.innerHTML='<summary style="cursor:pointer">Últimos resgates</summary>';
                for(const x of historico){
                    const p=document.createElement('p');
                    p.textContent=formatarData(x.criado)+' · '+x.premio+' · '+x.custo+' pontos';
                    h.append(p);
                }
                area.append(h);
            }
            area.append(msg);
        }
        executar('ver');
    }

    let sequenciaFicha = 0;

    function dadosConta(agendamento) {
        const item = agendamento.conta;
        if (!item) return agendamento.status === 'concluido' ? '<div>Sem comanda registrada</div>' : '';
        const linhas = ['Recebido ' + formatarDinheiro(item.recebido)];
        if (item.usado) linhas.push('Crédito usado ' + formatarDinheiro(item.usado));
        if (item.gerado) linhas.push('Crédito gerado ' + formatarDinheiro(item.gerado));
        linhas.push(item.pendente ? 'Em aberto ' + formatarDinheiro(item.pendente) : 'Quitada');
        return '<div style="margin-top:6px;font-size:14px">' + linhas.join(' · ') + '</div>';
    }

    async function abrirFichaCliente(cliente) {
        const loja = obterBarbeariaId(), numero = ++sequenciaFicha;
        const atual = () => numero === sequenciaFicha && loja === window.contextoSaaS?.obterBarbeariaId?.();

        garantirModalCliente();


        const modal =
            document.querySelector(
                "#modal-ficha-cliente"
            );

        const nome =
            document.querySelector(
                "#ficha-cliente-nome"
            );

        const conteudo =
            document.querySelector(
                "#ficha-cliente-conteudo"
            );


        nome.textContent =
            cliente.nome || "Cliente";

        conteudo.innerHTML = `
            <div class="ficha-cliente-vazio">
                Carregando histórico...
            </div>
        `;

        modal.classList.add("ativo");

        modal.setAttribute(
            "aria-hidden",
            "false"
        );


        try {

            const admin = window.contextoSaaS?.obterPapel?.() === 'admin';
            let ficha, listaAgendamentos = [];
            if (admin) {
                const {data,error} = await supabaseV2.rpc('eg108_ficha',{p_loja:loja,p_cliente:cliente.id});
                if (!atual()) return;
                if (error || !data) throw error || Error('Ficha indisponível');
                ficha = data;
                cliente = {...cliente,nome:data.nome,whatsapp:data.whatsapp,visitas:data.visitas,total_gasto:data.total,ultimo_atendimento:data.ultimo_atendimento};
                nome.textContent = cliente.nome;
                listaAgendamentos = data.historico;
            } else {
                // As consultas de profissionais continuam sujeitas ao acesso por linha.
                for (;;) {
                    const offset = listaAgendamentos.length;
                    const {data,error} = await supabaseV2.from('agendamentos_v2')
                        .select('id,inicio,fim,status,valor_total').eq('barbearia_id',loja)
                        .eq('cliente_id',cliente.id).order('inicio',{ascending:false}).order('id')
                        .range(offset,offset+39);
                    if (!atual()) return;
                    if (error) throw error;
                    if (!data?.length) break;
                    const itens = await supabaseV2.from('agendamento_servicos')
                        .select('agendamento_id,nome_servico,preco,duracao_minutos')
                        .in('agendamento_id',data.map(a=>a.id));
                    if (!atual()) return;
                    if (itens.error) throw itens.error;
                    for (const a of data) {
                        a.servicos = itens.data.filter(i=>i.agendamento_id===a.id);
                        listaAgendamentos.push(a);
                    }
                }
            }
            const historicoHtml =
                listaAgendamentos.length
                    ? listaAgendamentos
                        .map(
                            function (agendamento) {

                                const servicosDoAgendamento = agendamento.servicos || [];
                                const produtosHtml = (agendamento.produtos||[]).map(p =>
                                    '<div>'+Number(p.quantidade).toLocaleString('pt-BR')+' × '+escaparHtml(p.nome)+' · '+formatarDinheiro(p.valor)+'</div>'
                                ).join('');
                                const servicosHtml =
                                    servicosDoAgendamento.length
                                        ? servicosDoAgendamento
                                            .map(
                                                function (servico) {

                                                    return `
                                                        <div>
                                                            ${escaparHtml(servico.nome_servico || "Serviço")}
                                                            · ${Number(servico.duracao_minutos || 0)} min
                                                            · ${formatarDinheiro(servico.preco)}
                                                        </div>
                                                    `;

                                                }
                                            )
                                            .join("")
                                        : `
                                            <div>
                                                Serviço não informado
                                            </div>
                                        `;


                                return `
                                    <article class="historico-cliente-item">

                                        <div class="historico-cliente-cabecalho">

                                            <strong>
                                                ${formatarDataHora(agendamento.inicio)}
                                            </strong>

                                            <span
                                                class="historico-cliente-status status-${escaparHtml(agendamento.status || "agendado")}"
                                            >
                                                ${escaparHtml(formatarStatus(agendamento.status))}
                                            </span>

                                        </div>

                                        <div class="historico-cliente-servicos">
                                            ${servicosHtml}${produtosHtml}
                                        </div>

                                        <div class="historico-cliente-valor">
                                            ${admin ? "Total" : "Serviços"}: ${formatarDinheiro(agendamento.valor_total)}
                                            ${admin ? dadosConta(agendamento) : ""}
                                        </div>

                                    </article>
                                `;

                            }
                        )
                        .join("")
                    : `
                        <div class="ficha-cliente-vazio">
                            Este cliente ainda não possui agendamentos.
                        </div>
                    `;


            conteudo.innerHTML = `

                <div class="ficha-cliente-abas" role="tablist">
                    <button
                        type="button"
                        class="ficha-cliente-aba ativa"
                        data-ficha-aba="dados"
                        aria-selected="true"
                    >
                        Dados gerais
                    </button>

                    <button
                        type="button"
                        class="ficha-cliente-aba"
                        data-ficha-aba="historico"
                        aria-selected="false"
                    >
                        Histórico e financeiro
                    </button>
                </div>

                <div
                    class="ficha-cliente-painel"
                    data-ficha-painel="dados"
                >

                <div class="ficha-cliente-resumo">

                    <div class="ficha-cliente-info">
                        <span>WhatsApp</span>
                        <strong>
                            ${escaparHtml(formatarWhatsapp(cliente.whatsapp))}
                        </strong>
                    </div>

                    <div class="ficha-cliente-info">
                        <span>Cliente desde</span>
                        <strong>
                            ${formatarData(cliente.created_at)}
                        </strong>
                    </div>

                    <div class="ficha-cliente-info">
                        <span>Visitas concluídas</span>
                        <strong>
                            ${Number(cliente.visitas || 0)}
                        </strong>
                    </div>

                    <div class="ficha-cliente-info">
                        <span>Último atendimento</span>
                        <strong>
                            ${formatarData(cliente.ultimo_atendimento)}
                        </strong>
                    </div>

                </div>

                </div>

                <div
                    class="ficha-cliente-painel"
                    data-ficha-painel="historico"
                    hidden
                >
                    <div class="ficha-cliente-resumo">
                        <div class="ficha-cliente-info">
                            <span>Total consumido</span>
                            <strong>
                                ${formatarDinheiro(cliente.total_gasto)}
                            </strong>
                        </div>
                    </div>

                    ${ficha && !clienteEstaAnonimizado(cliente) ? `
                    <div class="ficha-cliente-resumo" style="margin-top:10px">
                        <div class="ficha-cliente-info"><span>Crédito disponível</span>
                            <strong>${ficha.saldo == null ? 'Conferir ajustes' : formatarDinheiro(ficha.saldo)}</strong></div>
                        <div class="ficha-cliente-info"><span>Comandas em aberto</span>
                            <strong>${formatarDinheiro(ficha.pendente)}</strong></div>
                    </div>
                    <p style="margin:10px 0;font-size:14px">O total inclui serviços e produtos de atendimentos concluídos, mesmo com pagamento pendente.
                    ${ficha.saldo>0 ? 'Para usar o crédito, abra uma comanda pendente em Financeiro → Comandas.' : ''}</p>` : ''}
                    <h3 class="ficha-cliente-historico-titulo">
                        Histórico de agendamentos
                    </h3>

                    <div class="historico-cliente-lista">
                        ${historicoHtml}
                    </div>
                </div>

                ${
                    clienteEstaAnonimizado(cliente)
                        ? `
                            <div class="ficha-cliente-lgpd">
                                <p class="ficha-cliente-lgpd-aviso">
                                    Os dados pessoais deste cliente já foram anonimizados.
                                </p>
                                <div class="ficha-cliente-lgpd-acoes">
                                    <button
                                        type="button"
                                        class="botao-exportar-cliente"
                                    >
                                        Exportar dados (LGPD)
                                    </button>
                                </div>
                            </div>
                        `
                        : `
                            <div class="ficha-cliente-lgpd">
                                <p class="ficha-cliente-lgpd-aviso">
                                    Solicitação LGPD: você pode exportar os dados do cliente antes de anonimizar. A anonimização remove de forma irreversível os dados pessoais e preserva apenas o histórico operacional e financeiro sem identificação.
                                </p>
                                <div class="ficha-cliente-lgpd-acoes">
                                    <button
                                        type="button"
                                        class="botao-exportar-cliente"
                                    >
                                        Exportar dados (LGPD)
                                    </button>
                                    <button
                                        type="button"
                                        class="botao-anonimizar-cliente"
                                    >
                                        Anonimizar dados (LGPD)
                                    </button>
                                </div>
                            </div>
                        `
                }
            `;

            fidelidade(cliente,conteudo);
            const abasFicha =
                conteudo.querySelectorAll(
                    "[data-ficha-aba]"
                );

            const paineisFicha =
                conteudo.querySelectorAll(
                    "[data-ficha-painel]"
                );

            abasFicha.forEach(
                function (botaoAba) {

                    botaoAba.addEventListener(
                        "click",
                        function () {

                            const destino =
                                botaoAba.dataset.fichaAba;

                            abasFicha.forEach(
                                function (aba) {

                                    const ativa =
                                        aba === botaoAba;

                                    aba.classList.toggle(
                                        "ativa",
                                        ativa
                                    );

                                    aba.setAttribute(
                                        "aria-selected",
                                        ativa
                                            ? "true"
                                            : "false"
                                    );
                                }
                            );

                            paineisFicha.forEach(
                                function (painel) {

                                    painel.hidden =
                                        painel.dataset.fichaPainel !==
                                        destino;
                                }
                            );
                        }
                    );
                }
            );


            const botaoExportar =
                conteudo.querySelector(
                    ".botao-exportar-cliente"
                );

            if (botaoExportar) {
                botaoExportar.addEventListener(
                    "click",
                    function () {
                        exportarDadosClienteLgpd(
                            cliente,
                            botaoExportar
                        );
                    }
                );
            }


            const botaoAnonimizar =
                conteudo.querySelector(
                    ".botao-anonimizar-cliente"
                );

            if (botaoAnonimizar) {
                botaoAnonimizar.addEventListener(
                    "click",
                    function () {
                        anonimizarClienteLgpd(
                            cliente,
                            botaoAnonimizar
                        );
                    }
                );
            }


        } catch (erro) {

            if (!atual()) return;
            console.error(
                "Erro ao carregar ficha do cliente:",
                erro
            );

            conteudo.innerHTML = `
                <div class="ficha-cliente-vazio">
                    Não foi possível carregar o histórico deste cliente.
                </div>
            `;

        }

    }


    // =====================================================
    // CARREGAR CLIENTES
    // =====================================================

    async function carregarClientes() {

        if (!listaClientes) {
            return;
        }

        const minhaSequencia =
            ++sequenciaCarregamento;

        carregandoClientes =
            true;

        atualizarPaginacaoClientes();

        listaClientes.innerHTML = `
            <tr>
                <td
                    colspan="6"
                    class="clientes-vazio"
                >
                    Carregando clientes...
                </td>
            </tr>
        `;

        try {

            const barbeariaId =
                obterBarbeariaId();

            const busca =
                normalizarBuscaBanco(
                    termoBuscaAtual
                );

            const offset =
                (paginaAtualClientes - 1) *
                CLIENTES_POR_PAGINA;

            const [
                resultadoClientes,
                resultadoQuantidade,
                resultadoResumo
            ] =
                await Promise.all([

                    supabaseV2.rpc(
                        "listar_clientes_paginado",
                        {
                            p_barbearia_id:
                                barbeariaId,

                            p_limite:
                                CLIENTES_POR_PAGINA,

                            p_offset:
                                offset,

                            p_busca:
                                busca
                        }
                    ),

                    supabaseV2.rpc(
                        "contar_clientes_filtrados",
                        {
                            p_barbearia_id:
                                barbeariaId,

                            p_busca:
                                busca
                        }
                    ),

                    supabaseV2.rpc(
                        "obter_resumo_clientes",
                        {
                            p_barbearia_id:
                                barbeariaId
                        }
                    )

                ]);

            if (
                minhaSequencia !==
                sequenciaCarregamento
            ) {
                return;
            }

            if (
                resultadoClientes.error ||
                resultadoQuantidade.error ||
                resultadoResumo.error
            ) {

                console.error(
                    "Erro ao carregar clientes paginados:",
                    {
                        clientes:
                            resultadoClientes.error,

                        quantidade:
                            resultadoQuantidade.error,

                        resumo:
                            resultadoResumo.error
                    }
                );

                listaClientes.innerHTML = `
                    <tr>
                        <td
                            colspan="6"
                            class="clientes-vazio"
                        >
                            Não foi possível carregar os clientes.
                        </td>
                    </tr>
                `;

                return;

            }

            totalClientesFiltrados =
                Number(
                    resultadoQuantidade.data ||
                    0
                );

            const totalPaginas =
                obterTotalPaginasClientes();

            if (
                paginaAtualClientes > totalPaginas &&
                totalClientesFiltrados > 0
            ) {

                paginaAtualClientes =
                    totalPaginas;

                carregandoClientes =
                    false;

                await carregarClientes();

                return;

            }

            clientesCarregados =
                (resultadoClientes.data || [])
                    .map(
                        function (cliente) {

                            return {
                                ...cliente,

                                visitas:
                                    Number(
                                        cliente.total_visitas ||
                                        0
                                    ),

                                total_gasto:
                                    Number(
                                        cliente.total_gasto ||
                                        0
                                    ),

                                ultimo_atendimento:
                                    cliente.ultimo_atendimento ||
                                    null
                            };

                        }
                    );

            const resumo =
                Array.isArray(
                    resultadoResumo.data
                )
                    ? (
                        resultadoResumo.data[0] ||
                        {}
                    )
                    : (
                        resultadoResumo.data ||
                        {}
                    );

            if (totalClientes) {
                totalClientes.textContent =
                    Number(
                        resumo.total_clientes ||
                        0
                    );
            }

            if (clientesNovos) {
                clientesNovos.textContent =
                    Number(
                        resumo.novos_no_mes ||
                        0
                    );
            }

            if (clientesMes) {
                clientesMes.textContent =
                    Number(
                        resumo.atendidos_no_mes ||
                        0
                    );
            }

            renderizarClientes(
                clientesCarregados
            );

            atualizarPaginacaoClientes();

        } catch (erro) {

            if (
                minhaSequencia !==
                sequenciaCarregamento
            ) {
                return;
            }

            console.error(
                "Erro inesperado ao carregar clientes:",
                erro
            );

            listaClientes.innerHTML = `
                <tr>
                    <td
                        colspan="6"
                        class="clientes-vazio"
                    >
                        Não foi possível carregar os clientes.
                    </td>
                </tr>
            `;

        } finally {

            if (
                minhaSequencia ===
                sequenciaCarregamento
            ) {

                carregandoClientes =
                    false;

                atualizarPaginacaoClientes();

            }

        }

    }


    // =====================================================
    // RENDERIZAR CLIENTES
    // =====================================================

    function renderizarClientes(
        clientes
    ) {

        if (!listaClientes) {
            return;
        }


        listaClientes.innerHTML =
            "";


        if (!clientes.length) {

            listaClientes.innerHTML = `
                <tr>

                    <td
                        colspan="6"
                        class="clientes-vazio"
                    >
                        Nenhum cliente encontrado.
                    </td>

                </tr>
            `;

            return;

        }


        clientes.forEach(
            function (cliente) {

                const linha =
                    document.createElement(
                        "tr"
                    );


                linha.innerHTML = `

                    <td>

                        <div class="cliente-identificacao">

                            <div class="cliente-avatar">
                                ${escaparHtml(
                                    obterIniciais(
                                        cliente.nome
                                    )
                                )}
                            </div>

                            <div>

                                <strong>
                                    ${escaparHtml(cliente.nome || "Cliente")}
                                </strong>

                                <span>
                                    Cliente
                                </span>

                            </div>

                        </div>

                    </td>


                    <td>

                        <span class="cliente-whatsapp">

                            ${escaparHtml(
                                formatarWhatsapp(
                                    cliente.whatsapp
                                )
                            )}

                        </span>

                    </td>


                    <td>

                        <span class="cliente-visitas">

                            ${cliente.visitas}

                        </span>

                    </td>


                    <td>

                        ${formatarData(
                            cliente.ultimo_atendimento
                        )}

                    </td>


                    <td>

                        <span class="cliente-total">

                            ${formatarDinheiro(
                                cliente.total_gasto
                            )}

                        </span>

                    </td>


                    <td>

                        <button
                            class="botao-ver-cliente"
                            type="button"
                            data-id="${escaparHtml(cliente.id)}"
                        >
                            Ver
                        </button>

                    </td>

                `;


                listaClientes.appendChild(
                    linha
                );

            }
        );

    }


    // =====================================================
    // BUSCA
    // =====================================================

    function filtrarClientes() {

        if (!buscaCliente) {
            return;
        }

        termoBuscaAtual =
            buscaCliente.value.trim();

        paginaAtualClientes =
            1;

        if (temporizadorBusca) {
            clearTimeout(
                temporizadorBusca
            );
        }

        temporizadorBusca =
            setTimeout(
                function () {

                    carregarClientes();

                },
                300
            );

    }


    // =====================================================
    // EVENTOS
    // =====================================================

    function configurarEventos() {

        if (
            eventosConfigurados
        ) {
            return;
        }


        eventosConfigurados =
            true;


        if (buscaCliente) {

            buscaCliente.addEventListener(
                "input",
                filtrarClientes
            );

        }


        if (listaClientes) {

            listaClientes.addEventListener(
                "click",
                function (event) {

                    const botao =
                        event.target.closest(
                            ".botao-ver-cliente"
                        );


                    if (!botao) {
                        return;
                    }


                    const cliente =
                        clientesCarregados.find(
                            function (item) {

                                return (
                                    String(
                                        item.id
                                    ) ===
                                    String(
                                        botao.dataset.id
                                    )
                                );

                            }
                        );


                    if (!cliente) {
                        return;
                    }


                    abrirFichaCliente(
                        cliente
                    );

                }
            );

        }


        document.addEventListener(
            "keydown",
            function (event) {

                if (event.key === "Escape") {
                    fecharFichaCliente();
                }

            }
        );

    }


    // =====================================================
    // INICIAR MÓDULO
    // =====================================================

    function iniciarClientes() {
        const tabela = document.querySelector('#lista-clientes')?.closest('table');
        const total = Array.from(tabela?.querySelectorAll('th') || []).find(th=>th.textContent.trim()==='Total gasto');
        if (total) {
            total.textContent='Total consumido';
            total.title='Serviços e produtos dos atendimentos concluídos, inclusive pendências';
        }

        buscarElementos();

        garantirPaginacaoClientes();

        configurarEventos();

    }


    // =====================================================
    // EVENTOS DO ADMIN
    // =====================================================

    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "clientes"
            ) {
                return;
            }


            iniciarClientes();


            await carregarClientes();

        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-clientes"
                );

            if (
                pagina &&
                pagina.classList.contains("ativa")
            ) {

                paginaAtualClientes = 1;
                termoBuscaAtual =
                    buscaCliente?.value?.trim?.() ||
                    "";

                iniciarClientes();
                await carregarClientes();

            }

        }
    );


    // =====================================================
    // API
    // =====================================================

    window.adminClientes = {

        carregar:
            carregarClientes,

        obterClientes:
            function () {

                return [
                    ...clientesCarregados
                ];

            }

    };


    // =====================================================
    // PREPARAÇÃO
    // =====================================================

    if (
        document.readyState ===
        "loading"
    ) {

        document.addEventListener(
            "DOMContentLoaded",
            iniciarClientes
        );

    } else {

        iniciarClientes();

    }

})();

/* =========================================================
   RECUPERAÇÃO DE CLIENTES 2.0 — PROFESSIONAL / BARBEARIA PRO
   Contatado → Recuperado → Valor recuperado
   ========================================================= */
(function () {
"use strict";

const ID = "recuperacao-clientes-saas";

let filtro = 30;
let ocupado = false;
let detalhes = new Map();
let recuperacoes = [];

const pagina = () =>
    document.querySelector("#pagina-clientes");

const bid = () =>
    window.contextoSaaS?.obterBarbeariaId?.() || null;

const norm = v =>
    String(v || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");

const esc = v => {
    const d = document.createElement("div");
    d.textContent = String(v ?? "");
    return d.innerHTML;
};

const dig = v =>
    String(v || "").replace(/\D/g, "");

const wa = v => {
    if (String(v).startsWith("anonimizado-")) return "";
    const n = dig(v);

    if (n.length === 10 || n.length === 11) {
        return "55" + n;
    }

    if (n.length === 12 || n.length === 13) {
        return n.startsWith("55") ? n : "";
    }

    return "";
};

const fmt = v =>
    v
        ? window.fusoHorarioSaaS
            .formatarDataFuso(v)
        : "—";

const fmtDataHora = v =>
    v
        ? window.fusoHorarioSaaS
            .formatarDataHoraFuso(v)
        : "—";

const dinheiro = v =>
    Number(v || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });

const dias = v =>
    Math.max(
        0,
        Math.floor(
            (
                Date.now() -
                new Date(v).getTime()
            ) /
            86400000
        )
    );

function acesso(){
    const e=window.permissoesSaaS?.obterEstado?.();
    return e?.ok===true && e.papel==='admin' && e.acesso_bloqueado===false && e.teste?.em_teste===false && e.recursos?.recuperacao_clientes===true;
}

async function confirmarAcesso() {

    if (acesso()) {
        return true;
    }

    try {

        await window.permissoesSaaS
            ?.carregar?.(true);

    } catch (e) {

        console.error(
            "Erro ao atualizar permissões da recuperação de clientes:",
            e
        );

    }

    return acesso();

}

function estilos() {

    if (
        document.querySelector(
            "#css-recuperacao-clientes"
        )
    ) {
        return;
    }

    const s =
        document.createElement("style");

    s.id =
        "css-recuperacao-clientes";

    s.textContent = `
        .rec-cli{
            margin:0 0 24px;
            border:1px solid rgba(239,68,68,.18);
            border-radius:18px;
            background:rgba(17,24,39,.55);
            overflow:hidden
        }

        .rec-top{
            display:flex;
            justify-content:space-between;
            gap:16px;
            flex-wrap:wrap;
            padding:22px 24px;
            border-bottom:1px solid rgba(148,163,184,.13)
        }

        .rec-k{
            color:#ef4444;
            font-size:11px;
            font-weight:900;
            letter-spacing:.13em;
            text-transform:uppercase
        }

        .rec-top h2{
            margin:6px 0 5px;
            font-size:21px
        }

        .rec-top p{
            margin:0;
            opacity:.65;
            font-size:13px
        }

        .rec-filtros{
            display:flex;
            gap:8px;
            flex-wrap:wrap
        }

        .rec-f{
            border:1px solid rgba(148,163,184,.2);
            border-radius:9px;
            background:transparent;
            color:inherit;
            padding:9px 12px;
            cursor:pointer;
            font-weight:800
        }

        .rec-f.on{
            border-color:#ef4444;
            background:rgba(239,68,68,.12);
            color:#f87171
        }

        .rec-metricas{
            display:grid;
            grid-template-columns:repeat(4,minmax(0,1fr));
            gap:10px;
            padding:16px 24px 0
        }

        .rec-met{
            padding:13px;
            border:1px solid rgba(148,163,184,.12);
            border-radius:12px;
            background:rgba(2,6,23,.2)
        }

        .rec-met span{
            display:block;
            font-size:10px;
            font-weight:800;
            opacity:.55;
            text-transform:uppercase
        }

        .rec-met strong{
            font-size:20px
        }

        .rec-submetricas{
            display:grid;
            grid-template-columns:repeat(3,minmax(0,1fr));
            gap:10px;
            padding:10px 24px 0
        }

        .rec-lista{
            display:grid;
            gap:9px;
            padding:16px 24px 22px
        }

        .rec-item{
            display:grid;
            grid-template-columns:minmax(150px,1.2fr) minmax(130px,1fr) minmax(150px,1fr) minmax(150px,1fr) auto;
            gap:14px;
            align-items:center;
            padding:13px 14px;
            border:1px solid rgba(148,163,184,.12);
            border-radius:12px;
            background:rgba(2,6,23,.22)
        }

        .rec-item small{
            display:block;
            margin-top:3px;
            opacity:.57;
            font-size:11px
        }

        .rec-tag{
            display:inline-flex;
            padding:5px 8px;
            border-radius:999px;
            background:rgba(239,68,68,.11);
            color:#f87171;
            font-size:11px;
            font-weight:900
        }

        .rec-status{
            display:inline-flex;
            align-items:center;
            padding:5px 8px;
            border-radius:999px;
            font-size:11px;
            font-weight:900
        }

        .rec-status.contatado{
            color:#fbbf24;
            background:rgba(245,158,11,.12);
            border:1px solid rgba(245,158,11,.22)
        }

        .rec-status.recuperado{
            color:#4ade80;
            background:rgba(34,197,94,.12);
            border:1px solid rgba(34,197,94,.22)
        }

        .rec-status.nao-contatado{
            color:#cbd5e1;
            background:rgba(148,163,184,.08);
            border:1px solid rgba(148,163,184,.16)
        }

        .rec-wa{
            border:0;
            border-radius:9px;
            background:#22c55e;
            color:#052e16;
            padding:10px 12px;
            cursor:pointer;
            font-weight:900
        }

        .rec-wa:disabled{
            opacity:.4;
            cursor:not-allowed
        }

        .rec-vazio,
        .rec-lock{
            padding:28px;
            text-align:center;
            opacity:.72
        }

        .rec-lock strong{
            display:block;
            font-size:19px;
            margin:7px
        }

        .rec-planos{
            border:0;
            border-radius:9px;
            background:#ef4444;
            color:#fff;
            padding:10px 14px;
            font-weight:900;
            cursor:pointer
        }

        .rec-legenda{
            padding:0 24px 4px;
            font-size:11px;
            opacity:.55
        }

        @media(max-width:1050px){
            .rec-item{
                grid-template-columns:1fr 1fr
            }

            .rec-metricas{
                grid-template-columns:repeat(2,minmax(0,1fr))
            }
        }

        @media(max-width:620px){
            .rec-item,
            .rec-metricas,
            .rec-submetricas{
                grid-template-columns:1fr
            }
        }
    `;

    document.head.appendChild(s);

}

function painel() {

    estilos();

    let p =
        document.querySelector(
            "#" + ID
        );

    if (p) {
        return p;
    }

    p =
        document.createElement(
            "section"
        );

    p.id =
        ID;

    p.className =
        "rec-cli";

    const alvo =
        pagina()
            ?.querySelector(
                ".clientes-painel"
            );

    if (alvo) {
        alvo.insertAdjacentElement(
            "beforebegin",
            p
        );
    } else {
        pagina()?.appendChild(p);
    }

    return p;

}

async function carregarCandidatosRecuperacao() {

    const barbeariaId =
        bid();

    if (!barbeariaId) {
        return [];
    }

    const data = await paginasRecuperacao(() => supabaseV2.rpc(
        'listar_clientes_recuperacao',{p_barbearia_id:barbeariaId}
    ));
    return (data || [])
        .map(
            c => ({
                ...c,
                dias_sem_retorno:
                    Number(
                        c.dias_sem_retorno ||
                        0
                    )
            })
        )
        .sort(
            (a, b) =>
                b.dias_sem_retorno -
                a.dias_sem_retorno
        );

}


async function paginasRecuperacao(criar) {
    const itens = [];
    for (;;) {
        const {data,error} = await criar().range(itens.length,itens.length+499);
        if (error) throw error;
        if (!data?.length) return itens;
        itens.push(...data);
    }
}

async function carregarDetalhes(lista) {
    if (lista.length>40) {
        const mapa = new Map();
        for (let i=0;i<lista.length;i+=40) {
            for (const [k,v] of await carregarDetalhes(lista.slice(i,i+40))) mapa.set(k,v);
        }
        return mapa;
    }

    const ids =
        lista
            .map(
                c =>
                    c.ultimo_agendamento_id
            )
            .filter(Boolean);

    const mapa =
        new Map();

    if (!ids.length) {
        return mapa;
    }

    const [
        rs,
        ra
    ] =
        await Promise.all([

            supabaseV2
                .from(
                    "agendamento_servicos"
                )
                .select(
                    "agendamento_id,nome_servico"
                )
                .in(
                    "agendamento_id",
                    ids
                ),

            supabaseV2
                .from(
                    "agendamentos_v2"
                )
                .select(
                    "id,profissional_id"
                )
                .eq(
                    "barbearia_id",
                    bid()
                )
                .in(
                    "id",
                    ids
                )

        ]);

    if (
        rs.error ||
        ra.error
    ) {

        console.error(
            rs.error ||
            ra.error
        );

        return mapa;

    }

    const profIds =
        [
            ...new Set(
                (ra.data || [])
                    .map(
                        a =>
                            a.profissional_id
                    )
                    .filter(Boolean)
            )
        ];

    let ps =
        [];

    if (
        profIds.length
    ) {

        const rp =
            await supabaseV2
                .from(
                    "profissionais"
                )
                .select(
                    "id,nome"
                )
                .eq(
                    "barbearia_id",
                    bid()
                )
                .in(
                    "id",
                    profIds
                );

        if (!rp.error) {
            ps =
                rp.data ||
                [];
        }

    }

    const pn =
        new Map(
            ps.map(
                p =>
                    [
                        String(p.id),
                        p.nome
                    ]
            )
        );

    ids.forEach(
        id => {

            const ss =
                (rs.data || [])
                    .filter(
                        s =>
                            String(
                                s.agendamento_id
                            ) ===
                            String(id)
                    )
                    .map(
                        s =>
                            s.nome_servico
                    )
                    .filter(Boolean);

            const a =
                (ra.data || [])
                    .find(
                        x =>
                            String(x.id) ===
                            String(id)
                    );

            mapa.set(
                String(id),
                {
                    servico:
                        ss.join(", ") ||
                        "Serviço não informado",

                    profissional:
                        pn.get(
                            String(
                                a?.profissional_id ||
                                ""
                            )
                        ) ||
                        "Profissional não informado"
                }
            );

        }
    );

    return mapa;

}

async function carregarRecuperacoes() {

    recuperacoes = await paginasRecuperacao(()=>supabaseV2.from('recuperacao_clientes')
        .select('id,cliente_id,contatado_em,ultima_visita_em,recuperado_em,agendamento_recuperado_id,valor_recuperado,status,criado_em')
        .eq('barbearia_id',bid()).order('contatado_em',{ascending:false}).order('id'));
    return recuperacoes;

}

async function sincronizarRecuperacoes() {

    const abertos =
        recuperacoes
            .filter(
                r =>
                    r.status ===
                        "contatado"
            );

    if (!abertos.length) {
        return false;
    }

    const clienteIds =
        [
            ...new Set(
                abertos
                    .map(
                        r =>
                            r.cliente_id
                    )
                    .filter(Boolean)
                    .map(String)
            )
        ];

    if (!clienteIds.length) {
        return false;
    }

    const contatosValidos =
        abertos
            .map(
                r =>
                    new Date(
                        r.contatado_em
                    )
            )
            .filter(
                d =>
                    !Number.isNaN(
                        d.getTime()
                    )
            );

    if (!contatosValidos.length) {
        return false;
    }

    const contatoMaisAntigo =
        new Date(
            Math.min(
                ...contatosValidos.map(
                    d => d.getTime()
                )
            )
        )
            .toISOString();

    const concluidos = [];
    for (let i=0;i<clienteIds.length;i+=40) {
        const lote = await paginasRecuperacao(()=>supabaseV2.from('agendamentos_v2')
            .select('id,cliente_id,inicio,status,valor_total')
            .eq('barbearia_id',bid()).eq('status','concluido').in('cliente_id',clienteIds.slice(i,i+40))
            .gt('inicio',contatoMaisAntigo).lte('inicio',new Date().toISOString()).order('inicio').order('id'));
        concluidos.push(...lote);
    }
    let alterou =
        false;

    for (
        const rec
        of abertos
    ) {

        const contato =
            new Date(
                rec.contatado_em
            );

        const retorno =
            concluidos.find(
                a =>
                    String(
                        a.cliente_id
                    ) ===
                        String(
                            rec.cliente_id
                        ) &&
                    new Date(
                        a.inicio
                    ) >
                        contato
            );

        if (!retorno) {
            continue;
        }

        const produtos = await supabaseV2.rpc('eg_total_produtos_v1',{loja:bid(),agenda:retorno.id});
        if (produtos.error) throw produtos.error;
        const agora = new Date().toISOString();
        const {
            error:
                erroAtualizacao
        } =
            await supabaseV2
                .from(
                    "recuperacao_clientes"
                )
                .update({
                    status:
                        "recuperado",

                    recuperado_em:
                        retorno.inicio,

                    agendamento_recuperado_id:
                        retorno.id,

                    valor_recuperado:
                        Number(produtos.data||0) + Number(
                            retorno.valor_total ||
                            0
                        ),

                    atualizado_em:
                        agora
                })
                .eq(
                    "id",
                    rec.id
                )
                .eq(
                    "barbearia_id",
                    bid()
                )
                .eq(
                    "status",
                    "contatado"
                );

        if (erroAtualizacao) {

            console.error(
                "Erro ao marcar cliente como recuperado:",
                erroAtualizacao
            );

            continue;

        }

        alterou =
            true;

    }

    if (alterou) {
        await carregarRecuperacoes();
    }

    return alterou;

}


function recuperacaoAberta(clienteId) {

    return recuperacoes
        .find(
            r =>
                String(
                    r.cliente_id
                ) ===
                    String(
                        clienteId
                    ) &&
                r.status ===
                    "contatado"
        ) ||
        null;

}

function ultimaRecuperacao(clienteId) {

    return recuperacoes
        .find(
            r =>
                String(
                    r.cliente_id
                ) ===
                    String(
                        clienteId
                    )
        ) ||
        null;

}

function mensagem(
    c,
    d
) {

    const nome =
        String(
            c.nome ||
            "cliente"
        )
            .trim()
            .split(/\s+/)[0];

    const serv =
        d?.servico &&
        d.servico !==
            "Serviço não informado"
            ? ` de ${d.servico}`
            : "";

    return (
        `Olá, ${nome}! Tudo bem? ` +
        `Já faz um tempinho desde seu último atendimento${serv} com a gente. ` +
        `Estamos com saudade! 😊 Quer que eu veja um horário para você voltar?`
    );

}

async function registrarContato(c) {

    const aberto =
        recuperacaoAberta(
            c.id
        );

    if (aberto) {
        return aberto;
    }

    const {
        data,
        error
    } =
        await supabaseV2
            .from(
                "recuperacao_clientes"
            )
            .insert({
                barbearia_id:
                    bid(),

                cliente_id:
                    c.id,

                ultima_visita_em:
                    c.ultimo_atendimento,

                status:
                    "contatado",

                atualizado_em:
                    new Date()
                        .toISOString()
            })
            .select(
                `
                id,
                cliente_id,
                contatado_em,
                ultima_visita_em,
                recuperado_em,
                agendamento_recuperado_id,
                valor_recuperado,
                status,
                criado_em
                `
            )
            .single();

    if (error) {

        if (
            String(
                error.message ||
                ""
            )
                .toLowerCase()
                .includes(
                    "duplicate"
                )
        ) {

            await carregarRecuperacoes();

            return recuperacaoAberta(
                c.id
            );

        }

        throw error;

    }

    recuperacoes.unshift(
        data
    );

    return data;

}

async function chamar(
    c,
    d
) {

    const n =
        wa(
            c.whatsapp
        );

    if (!n) {

        alert(
            "Este cliente não possui um WhatsApp válido com DDD."
        );

        return;

    }

    window.open(`https://wa.me/${n}?text=${encodeURIComponent(mensagem(c,d))}`, "_blank", "noopener,noreferrer");
}

function metricasRecuperacao() {

    const totalContatos =
        recuperacoes.length;

    const recuperados =
        recuperacoes.filter(
            r =>
                r.status ===
                    "recuperado"
        );

    const pendentes =
        recuperacoes.filter(
            r =>
                r.status ===
                    "contatado"
        );

    const valor =
        recuperados.reduce(
            (
                soma,
                r
            ) =>
                soma +
                Number(
                    r.valor_recuperado ||
                    0
                ),
            0
        );

    const taxa =
        totalContatos
            ? (
                recuperados.length /
                totalContatos
            ) * 100
            : 0;

    return {
        totalContatos,
        recuperados:
            recuperados.length,
        pendentes:
            pendentes.length,
        valor,
        taxa
    };

}

function statusCliente(c) {

    const aberta =
        recuperacaoAberta(
            c.id
        );

    if (aberta) {

        return {
            classe:
                "contatado",

            titulo:
                "Contatado",

            detalhe:
                `Contato em ${fmtDataHora(aberta.contatado_em)}`
        };

    }

    const ultima =
        ultimaRecuperacao(
            c.id
        );

    if (
        ultima?.status ===
            "recuperado"
    ) {

        return {
            classe:
                "recuperado",

            titulo:
                "Inativo novamente",

            detalhe:
                `${dinheiro(ultima.valor_recuperado)} em ${fmt(ultima.recuperado_em)}`
        };

    }

    return {
        classe:
            "nao-contatado",

        titulo:
            "Não contatado",

        detalhe:
            "Ainda sem ação de recuperação"
    };

}

async function render() {

    const p =
        painel();

    if (!p) {
        return;
    }

    const papelUsuario =
        String(
            window.contextoSaaS
                ?.obterPapel?.() ||
            ""
        )
            .trim()
            .toLowerCase();

    // O módulo de recuperação é administrativo/comercial.
    // Profissionais acessam somente a lista e o histórico
    // dos clientes liberados pelo RLS.
    if (papelUsuario === "profissional") {
        p.style.display = "none";
        p.innerHTML = "";
        return;
    }

    p.style.display = "";

    if (ocupado) {
        return;
    }

    ocupado =
        true;

    try {

        if (
            !(await confirmarAcesso())
        ) {

            p.innerHTML = `
                <div class="rec-lock">
                    <div class="rec-k">
                        Professional e Barbearia Pro
                    </div>

                    <strong>
                        Recuperação de Clientes
                    </strong>

                    <p>
                        Identifique clientes que estão há 30, 60 ou 90 dias sem voltar.
                    </p>

                    <button
                        class="rec-planos"
                        type="button"
                    >
                        Ver planos
                    </button>
                </div>
            `;

            p
                .querySelector(
                    ".rec-planos"
                )
                ?.addEventListener(
                    "click",
                    () =>
                        window
                            .permissoesSaaS
                            ?.abrirPlanos?.()
                );

            return;

        }

        const todos =
            await carregarCandidatosRecuperacao();

        detalhes =
            await carregarDetalhes(
                todos
            );

        await carregarRecuperacoes();

        await sincronizarRecuperacoes();

        const faixas = {

            30:
                todos.filter(
                    c =>
                        c.dias_sem_retorno >= 30 &&
                        c.dias_sem_retorno < 60
                ),

            60:
                todos.filter(
                    c =>
                        c.dias_sem_retorno >= 60 &&
                        c.dias_sem_retorno < 90
                ),

            90:
                todos.filter(
                    c =>
                        c.dias_sem_retorno >= 90
                )

        };

        const lista =
            faixas[filtro] ||
            [];

        const m =
            metricasRecuperacao();

        p.innerHTML = `
            <div class="rec-top">

                <div>

                    <div class="rec-k">
                        Recuperação de clientes 2.0
                    </div>

                    <h2>
                        Clientes para trazer de volta
                    </h2>

                    <p>
                        Após enviar a mensagem pelo WhatsApp, clique em “Confirmar contato” para acompanhar o retorno.
                    </p>

                </div>

                <div class="rec-filtros">

                    ${[30, 60, 90]
                        .map(
                            n => `
                                <button
                                    class="rec-f ${filtro === n ? "on" : ""}"
                                    data-d="${n}"
                                    type="button"
                                >
                                    ${n === 90 ? "90+ dias" : n + " dias"}
                                </button>
                            `
                        )
                        .join("")}

                </div>

            </div>

            <div class="rec-metricas">

                <div class="rec-met">
                    <span>Contatos registrados</span>
                    <strong>${m.totalContatos}</strong>
                </div>

                <div class="rec-met">
                    <span>Recuperados</span>
                    <strong>${m.recuperados}</strong>
                </div>

                <div class="rec-met">
                    <span>Valor recuperado</span>
                    <strong>${dinheiro(m.valor)}</strong>
                </div>

                <div class="rec-met">
                    <span>Taxa de recuperação</span>
                    <strong>${m.taxa.toLocaleString("pt-BR", {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1
                    })}%</strong>
                </div>

            </div>

            <div class="rec-submetricas">

                <div class="rec-met">
                    <span>30–59 dias</span>
                    <strong>${faixas[30].length}</strong>
                </div>

                <div class="rec-met">
                    <span>60–89 dias</span>
                    <strong>${faixas[60].length}</strong>
                </div>

                <div class="rec-met">
                    <span>90+ dias</span>
                    <strong>${faixas[90].length}</strong>
                </div>

            </div>

            <div class="rec-legenda">
                Um cliente é marcado como recuperado quando possui um atendimento concluído depois do contato registrado.
            </div>

            <div class="rec-lista">

                ${
                    lista.length
                        ? lista
                            .map(
                                c => {

                                    const d =
                                        detalhes.get(
                                            String(
                                                c.ultimo_agendamento_id
                                            )
                                        ) ||
                                        {};

                                    const st =
                                        statusCliente(
                                            c
                                        );

                                    const aberta =
                                        recuperacaoAberta(
                                            c.id
                                        );

                                    return `
                                        <article class="rec-item">

                                            <div>
                                                <strong>
                                                    ${esc(c.nome || "Cliente")}
                                                </strong>

                                                <small>
                                                    ${esc(c.whatsapp || "Sem WhatsApp")}
                                                </small>
                                            </div>

                                            <div>
                                                <span class="rec-tag">
                                                    ${c.dias_sem_retorno} dias sem voltar
                                                </span>

                                                <small>
                                                    Última visita: ${fmt(c.ultimo_atendimento)}
                                                </small>
                                            </div>

                                            <div>
                                                <strong>
                                                    ${esc(d.servico || "Serviço não informado")}
                                                </strong>

                                                <small>
                                                    ${esc(d.profissional || "Profissional não informado")}
                                                </small>
                                            </div>

                                            <div>
                                                <span class="rec-status ${st.classe}">
                                                    ${esc(st.titulo)}
                                                </span>

                                                <small>
                                                    ${esc(st.detalhe)}
                                                </small>
                                            </div>

                                            <div style="display:grid;gap:6px"><button
                                                class="rec-wa"
                                                data-c="${esc(c.id)}"
                                                type="button"
                                                ${wa(c.whatsapp) ? "" : "disabled"}
                                            >
                                                ${
                                                    aberta
                                                        ? "Chamar novamente"
                                                        : "Chamar no WhatsApp"
                                                }
                                            </button>
                                ${aberta ? '' : `<button class="rec-wa" style="color:inherit;background:transparent;border:1px solid currentColor" data-confirmar-contato="${esc(c.id)}" type="button">Confirmar contato</button>`}
                                </div>

                                        </article>
                                    `;

                                }
                            )
                            .join("")
                        : `
                            <div class="rec-vazio">
                                Nenhum cliente nesta faixa de inatividade.
                            </div>
                        `
                }

            </div>
        `;

        p
            .querySelectorAll(
                "[data-d]"
            )
            .forEach(
                b =>
                    b.addEventListener(
                        "click",
                        () => {

                            filtro =
                                Number(
                                    b.dataset.d
                                );

                            ocupado =
                                false;

                            render();

                        }
                    )
            );

        p.querySelectorAll('[data-confirmar-contato]').forEach(botao => {
            botao.onclick = async () => {
                const c = todos.find(x=>String(x.id)===botao.dataset.confirmarContato);
                if (!c || !acesso() || !confirm('Você já enviou a mensagem para '+c.nome+'?')) return;
                botao.disabled = true;
                try { await registrarContato(c); await render(); }
                catch { alert('Não foi possível registrar o contato. Atualize a lista.'); }
                finally { botao.disabled = false; }
            };
        });
        p
            .querySelectorAll(
                "[data-c]"
            )
            .forEach(
                b =>
                    b.addEventListener(
                        "click",
                        async () => {

                            const c =
                                todos.find(
                                    x =>
                                        String(x.id) ===
                                        String(
                                            b.dataset.c
                                        )
                                );

                            if (!c) {
                                return;
                            }

                            b.disabled =
                                true;

                            await chamar(
                                c,
                                detalhes.get(
                                    String(
                                        c.ultimo_agendamento_id
                                    )
                                ) ||
                                {}
                            );

                            b.disabled =
                                false;

                        }
                    )
            );

    } catch (e) {

        console.error(
            "Erro na Recuperação de Clientes 2.0:",
            e
        );

        p.innerHTML = `
            <div class="rec-vazio">
                Não foi possível analisar os clientes para recuperação.
            </div>
        `;

    } finally {

        ocupado =
            false;

    }

}

function atualizar() {

    ocupado =
        false;

    return render();

}

document.addEventListener(
    "clientes:dados-atualizados",
    () => {

        if (
            pagina()
                ?.classList
                .contains(
                    "ativa"
                )
        ) {
            atualizar();
        }

    }
);

document.addEventListener(
    "admin:pagina-aberta",
    e => {

        if (
            e.detail?.pagina ===
            "clientes"
        ) {
            setTimeout(
                atualizar,
                0
            );
        }

    }
);

document.addEventListener(
    "admin:agendamentos-atualizados",
    () => {

        if (
            pagina()
                ?.classList
                .contains(
                    "ativa"
                )
        ) {

            setTimeout(
                async () => {

                    try {

                        await window.adminClientes
                            ?.carregar?.();

                    } catch (e) {

                        console.error(
                            e
                        );

                    }

                },
                0
            );

        }

    }
);

window.addEventListener(
    "permissoes:atualizadas",
    () => {

        if (
            pagina()
                ?.classList
                .contains(
                    "ativa"
                )
        ) {
            atualizar();
        }

    }
);

window.addEventListener(
    "contexto:alterado",
    () => {

        detalhes =
            new Map();

        recuperacoes =
            [];

        if (
            pagina()
                ?.classList
                .contains(
                    "ativa"
                )
        ) {
            setTimeout(
                atualizar,
                0
            );
        }

    }
);

window.adminRecuperacaoClientes = {
    carregar:
        atualizar
};

})();

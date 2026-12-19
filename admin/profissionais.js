(function () {

    "use strict";


    // =========================================================
    // ESTADO
    // =========================================================

    let profissionaisCarregados = [];
    let servicosCarregados = [];
    let vinculosCarregados = [];
    let edicaoEquipe = null;
    function iniciarEdicaoEquipe(profissional = null) {
        edicaoEquipe = capturarCadastro(profissional);
    }
    function capturarCadastro(profissional) {
        const catalogo = servicosCarregados.filter(s => s.ativo === true).map(s => s.id).sort();
        return {
            loja: profissional?.barbearia_id || obterBarbeariaId(),
            id: profissional?.id || window.crypto.randomUUID(),
            catalogo,
            antes: profissional ? {
                nome: profissional.nome, telefone: profissional.telefone ?? null,
                ativo: profissional.ativo, comissao: Number(profissional.comissao_percentual),
                servicos: vinculosCarregados.filter(v => v.profissional_id === profissional.id &&
                    v.ativo === true && catalogo.includes(v.servico_id)).map(v => v.servico_id).sort()
            } : null
        };
    }

    let elementosConfigurados = false;
    let carregandoProfissionais = false;


    // =========================================================
    // CONTEXTO SAAS
    // =========================================================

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


    // =========================================================
    // ELEMENTOS
    // =========================================================

    function obterElementos() {

        return {

            pagina:
                document.querySelector(
                    "#pagina-profissionais"
                ),

            lista:
                document.querySelector(
                    "#lista-profissionais-admin"
                ),

            busca:
                document.querySelector(
                    "#busca-profissional"
                ),

            total:
                document.querySelector(
                    "#total-profissionais"
                ),

            ativos:
                document.querySelector(
                    "#total-profissionais-ativos"
                ),

            inativos:
                document.querySelector(
                    "#total-profissionais-inativos"
                ),

            botaoNovo:
                document.querySelector(
                    "#botao-novo-profissional"
                ),

            modal:
                document.querySelector(
                    "#modal-profissional"
                ),

            fecharModal:
                document.querySelector(
                    "#fechar-modal-profissional"
                ),

            cancelar:
                document.querySelector(
                    "#cancelar-profissional"
                ),

            form:
                document.querySelector(
                    "#form-profissional"
                ),

            id:
                document.querySelector(
                    "#profissional-id"
                ),

            nome:
                document.querySelector(
                    "#profissional-nome"
                ),

            ativo:
                document.querySelector(
                    "#profissional-ativo"
                ),

            servicos:
                document.querySelector(
                    "#profissional-servicos"
                ),

            status:
                document.querySelector(
                    "#profissional-status"
                ),

            tituloModal:
                document.querySelector(
                    "#titulo-modal-profissional"
                ),

            salvar:
                document.querySelector(
                    "#salvar-profissional"
                )

        };

    }


    // =========================================================
    // ESTILOS
    // =========================================================

    function garantirEstilos() {

        if (
            document.querySelector(
                "#estilos-profissionais-admin"
            )
        ) {
            return;
        }

        const style =
            document.createElement(
                "style"
            );

        style.id =
            "estilos-profissionais-admin";

        style.textContent = `

            .profissionais-lista {
                display: grid;
                grid-template-columns: repeat(
                    auto-fit,
                    minmax(260px, 1fr)
                );
                gap: 14px;
            }

            .profissional-card-admin {
                display: flex;
                flex-direction: column;
                gap: 14px;
                padding: 18px;
                border: 1px solid var(--cor-borda);
                border-radius: 16px;
                background: var(--cor-superficie-2);
            }

            .profissional-card-topo {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 12px;
            }

            .profissional-identidade {
                display: flex;
                align-items: center;
                gap: 12px;
                min-width: 0;
            }

            .profissional-avatar {
                width: 44px;
                height: 44px;
                flex: 0 0 44px;
                display: grid;
                place-items: center;
                border-radius: 50%;
                background: var(--cor-superficie);
                border: 1px solid var(--cor-borda);
                font-size: 14px;
                font-weight: 900;
            }

            .profissional-identidade-texto {
                min-width: 0;
            }

            .profissional-identidade-texto strong {
                display: block;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-size: 14px;
            }

            .profissional-identidade-texto span {
                display: block;
                margin-top: 4px;
                color: var(--cor-texto-2);
                font-size: 11px;
            }

            .profissional-status-chip {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                min-height: 26px;
                padding: 0 9px;
                border-radius: 999px;
                font-size: 9px;
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: .03em;
            }

            .profissional-status-chip.ativo {
                background: rgba(34, 197, 94, .12);
                color: #22c55e;
            }

            .profissional-status-chip.inativo {
                background: rgba(239, 68, 68, .12);
                color: #ef4444;
            }

            .profissional-servicos-card {
                display: flex;
                flex-wrap: wrap;
                gap: 7px;
            }

            .profissional-servico-chip {
                display: inline-flex;
                align-items: center;
                min-height: 26px;
                padding: 0 9px;
                border: 1px solid var(--cor-borda);
                border-radius: 999px;
                background: var(--cor-superficie);
                color: var(--cor-texto-2);
                font-size: 10px;
                font-weight: 700;
            }

            .profissional-sem-servicos {
                color: var(--cor-texto-3);
                font-size: 11px;
            }

            .profissional-card-acoes {
                display: flex;
                gap: 8px;
                margin-top: auto;
                padding-top: 4px;
            }

            .profissional-card-acoes button {
                flex: 1;
            }

            .profissional-servicos-selecao {
                display: grid;
                gap: 8px;
            }

            .profissional-servico-opcao {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 11px 12px;
                border: 1px solid var(--cor-borda);
                border-radius: 10px;
                background: var(--cor-superficie-2);
                cursor: pointer;
                font-size: 12px;
                font-weight: 700;
            }

            .profissional-servico-opcao input {
                margin: 0;
            }

            .profissional-telefone-campo {
                margin-top: 0;
            }

        `;

        document.head.appendChild(
            style
        );

    }


    // =========================================================
    // CAMPO TELEFONE
    // =========================================================

    function garantirCampoTelefone() {

        if (
            document.querySelector(
                "#profissional-telefone"
            )
        ) {
            return;
        }

        const campoNome =
            document.querySelector(
                "#profissional-nome"
            );

        const containerNome =
            campoNome?.closest(
                ".campo-admin"
            );

        if (!containerNome) {
            return;
        }

        const container =
            document.createElement(
                "div"
            );

        container.className =
            "campo-admin profissional-telefone-campo";

        container.innerHTML = `
            <label for="profissional-telefone">
                Telefone / WhatsApp
            </label>

            <input
                id="profissional-telefone"
                type="tel"
                inputmode="numeric"
                autocomplete="tel"
                placeholder="(11) 99999-9999"
                maxlength="15"
            >
        `;

        containerNome.insertAdjacentElement(
            "afterend",
            container
        );

        const input =
            container.querySelector(
                "#profissional-telefone"
            );

        input.addEventListener(
            "input",
            function () {

                input.value =
                    formatarTelefone(
                        input.value
                    );

            }
        );

    }


    // =========================================================
    // CAMPO COMISSÃO
    // =========================================================

    function garantirCampoComissao() {

        if (
            document.querySelector(
                "#profissional-comissao"
            )
        ) {
            return;
        }

        garantirCampoTelefone();

        const telefone =
            document.querySelector(
                "#profissional-telefone"
            );

        const containerTelefone =
            telefone?.closest(
                ".campo-admin"
            );

        if (!containerTelefone) {
            return;
        }

        const container =
            document.createElement(
                "div"
            );

        container.className =
            "campo-admin profissional-comissao-campo";

        container.innerHTML = `
            <label for="profissional-comissao">
                Comissão (%)
            </label>

            <input
                id="profissional-comissao"
                type="number"
                inputmode="decimal"
                min="0"
                max="100"
                step="0.01"
                placeholder="Ex.: 40"
                value="0"
            >

            <small
                style="
                    display:block;
                    margin-top:6px;
                    opacity:.6;
                    font-size:12px;
                "
            >
                Percentual calculado sobre atendimentos concluídos.
            </small>
        `;

        containerTelefone.insertAdjacentElement(
            "afterend",
            container
        );

        const input =
            container.querySelector(
                "#profissional-comissao"
            );

        input.addEventListener(
            "input",
            function () {

                let valor =
                    Number(
                        String(
                            input.value ||
                            "0"
                        ).replace(
                            ",",
                            "."
                        )
                    );

                if (!Number.isFinite(valor)) {
                    return;
                }

                valor =
                    Math.min(
                        100,
                        Math.max(
                            0,
                            valor
                        )
                    );

                input.value =
                    String(valor);
            }
        );

    }


    // =========================================================
    // FORMATADORES
    // =========================================================

    function somenteDigitos(valor) {

        return String(
            valor || ""
        ).replace(
            /\D/g,
            ""
        );

    }


    function formatarTelefone(valor) {

        const numeros =
            somenteDigitos(
                valor
            ).slice(
                0,
                11
            );

        if (!numeros) {
            return "";
        }

        if (numeros.length <= 2) {
            return `(${numeros}`;
        }

        if (numeros.length <= 6) {

            return (
                `(${numeros.slice(0, 2)}) ` +
                numeros.slice(2)
            );

        }

        if (numeros.length <= 10) {

            return (
                `(${numeros.slice(0, 2)}) ` +
                `${numeros.slice(2, 6)}-` +
                numeros.slice(6)
            );

        }

        return (
            `(${numeros.slice(0, 2)}) ` +
            `${numeros.slice(2, 7)}-` +
            numeros.slice(7)
        );

    }


    function obterIniciais(nome) {

        const partes =
            String(
                nome || ""
            )
                .trim()
                .split(/\s+/)
                .filter(Boolean);

        if (!partes.length) {
            return "P";
        }

        if (partes.length === 1) {

            return partes[0]
                .slice(0, 2)
                .toUpperCase();

        }

        return (
            partes[0][0] +
            partes[partes.length - 1][0]
        ).toUpperCase();

    }


    function escaparHtml(valor) {

        const div =
            document.createElement(
                "div"
            );

        div.textContent =
            String(
                valor ?? ""
            );

        return div.innerHTML;

    }


    // =========================================================
    // BUSCAR DADOS
    // =========================================================

    async function buscarProfissionais() {

        const barbeariaId =
            obterBarbeariaId();

        const { data, error } =
            await supabaseV2
                .from(
                    "profissionais"
                )
                .select(
                    `
                    id,
                    barbearia_id,
                    auth_user_id,
                    nome,
                    telefone,
                    foto_url,
                    ativo,
                    comissao_percentual,
                    created_at
                    `
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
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

        return data || [];

    }


    async function buscarServicos() {

        const barbeariaId =
            obterBarbeariaId();

        const { data, error } =
            await supabaseV2
                .from(
                    "servicos_v2"
                )
                .select(
                    `
                    id,
                    nome,
                    ativo
                    `
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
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

        return data || [];

    }


    async function buscarVinculos(
        profissionais
    ) {

        const ids =
            profissionais
                .map(
                    profissional =>
                        profissional.id
                )
                .filter(Boolean);

        if (!ids.length) {
            return [];
        }

        const { data, error } =
            await supabaseV2
                .from(
                    "profissional_servicos"
                )
                .select(
                    `
                    profissional_id,
                    servico_id,
                    ativo
                    `
                )
                .in(
                    "profissional_id",
                    ids
                );

        if (error) {
            throw error;
        }

        return data || [];

    }


    // =========================================================
    // RESUMO
    // =========================================================

    function atualizarResumo() {

        const elementos =
            obterElementos();

        const total =
            profissionaisCarregados.length;

        const ativos =
            profissionaisCarregados.filter(
                profissional =>
                    profissional.ativo === true
            ).length;

        const inativos =
            total - ativos;

        if (elementos.total) {
            elementos.total.textContent =
                String(total);
        }

        if (elementos.ativos) {
            elementos.ativos.textContent =
                String(ativos);
        }

        if (elementos.inativos) {
            elementos.inativos.textContent =
                String(inativos);
        }

    }


    // =========================================================
    // SERVIÇOS DO PROFISSIONAL
    // =========================================================

    function obterServicosDoProfissional(
        profissionalId
    ) {

        const servicosIds =
            vinculosCarregados
                .filter(
                    vinculo =>
                        vinculo.profissional_id ===
                            profissionalId &&
                        vinculo.ativo === true
                )
                .map(
                    vinculo =>
                        vinculo.servico_id
                );

        return servicosCarregados.filter(
            servico =>
                servicosIds.includes(
                    servico.id
                )
        );

    }


    // =========================================================
    // RENDERIZAÇÃO
    // =========================================================

    function convidarProfissional(p){
        const d=document.createElement('dialog');
        d.style.cssText='margin:auto;width:min(440px,92vw);max-height:90vh;padding:24px;border:0;border-radius:16px;color:#17243a;background:#fff';
        d.innerHTML=`<form style="display:grid;gap:15px">
        <h3 style="color:inherit">Convite para a equipe</h3><strong></strong>
        <p>Informe o e-mail pessoal do profissional. Cada novo link substitui o anterior e vale por 24 horas. O envio é manual.</p>
        <label>E-mail<input type="email" required maxlength="254" style="display:block;box-sizing:border-box;width:100%;padding:10px;background:white;color:#17243a;border:1px solid #95a3bc;border-radius:8px"></label>
        <button class="botao-principal-admin">Gerar link</button>
        <textarea hidden aria-label="Link de convite" readonly rows="4" style="padding:10px;width:100%;box-sizing:border-box;color:#17243a;background:#eef3fa"></textarea>
        <button type="button" hidden data-copy class="botao-principal-admin">Copiar link</button>
        <p role="status" style="color:#334155"></p>
        <button type="button" data-revoke style="color:#ad2634;padding:8px">Revogar convite pendente</button>
        <button type="button" data-close style="color:#334155;padding:8px">Fechar</button></form>`;
        document.body.append(d);
        const q=k=>d.querySelector(k), f=q('form'),link=q('textarea'),copy=q('[data-copy]'),msg=q('p[role]');
        d.onclose=()=>d.remove();
        q('[data-close]').onclick=()=>d.close();
        copy.onclick=async()=>{try{await navigator.clipboard.writeText(link.value);msg.textContent='Link copiado. Envie em particular ao profissional.'}catch{link.focus();link.select();msg.textContent='Copie o texto selecionado.'}};
        q('strong').textContent=p.nome;
        const limpar=()=>{link.value='';link.hidden=copy.hidden=true;msg.textContent=''};
        q('input').oninput=limpar;
        async function emitir(email){
            if(p.barbearia_id!==obterBarbeariaId())return d.close();
            limpar();
            for(const el of f.elements)el.disabled=true;
            try{
                const {data,error}=await supabaseV2.rpc('eg_convidar_v1',{p_loja:p.barbearia_id,p_profissional:p.id,p_email:email});
                if(error)throw error;
                if(!email){msg.textContent='Não há mais convite pendente.';return}
                const url=new URL('convite.html',location.href);
                url.hash='convite='+data;
                link.value=url.href;link.hidden=copy.hidden=false;
                msg.textContent=['localhost','127.0.0.1','[::1]'].includes(url.hostname)?
                    'Este endereço local só funciona neste computador. Para compartilhar, abra o painel no site publicado e gere outro link.':
                    'Compartilhe somente com a pessoa convidada.';
            }catch(e){msg.textContent=e.code==='P0001'?e.message:'Falha ao salvar. Confira a conexão e a instalação do SQL.'}
            finally{for(const el of f.elements)el.disabled=false}
        }
        f.onsubmit=e=>{e.preventDefault();emitir(q('input').value.trim())};
        q('[data-revoke]').onclick=()=>{if(confirm('Revogar o convite deste profissional?'))emitir(null)};
        d.showModal();
    }

    async function gerenciarAcesso(botao) {
        if(botao.disabled)return;
        const p=profissionaisCarregados.find(x=>x.id===botao.dataset.id);
        if(!p||p.barbearia_id!==obterBarbeariaId())return;
        if(!p.auth_user_id)return convidarProfissional(p);
        botao.disabled=true;
        const consultar=async anterior=>{
            if(p.barbearia_id!==obterBarbeariaId())throw Error('A empresa mudou.');
            const {data,error}=await supabaseV2.rpc('eg_acesso_equipe_v1',{
                p_loja:p.barbearia_id,p_profissional:p.id,
                ...(anterior?{p_ativo:!anterior.ativo,p_vinculo:anterior.id,p_anterior:anterior.ativo}:{})
            });
            if(error)throw error;
            return data;
        };
        try{
            let d=await consultar();
            if(!botao.isConnected||p.barbearia_id!==obterBarbeariaId())return;
            botao.textContent=d.ativo?'Acesso ativo':'Acesso suspenso';
            if(!d.ativo&&!d.cadastro)return alert('Acesso suspenso. Ative o cadastro do profissional antes de reativar seu acesso.');
            if(!d.ativo&&!d.plano)return alert('Acesso suspenso. A reativação exige o plano Profissional ou Barbearia Pro.');
            if(!confirm((d.ativo?'Suspender':'Reativar')+' o acesso de '+p.nome+' ao painel desta empresa? A agenda e os atendimentos serão mantidos.'))return;
            d=await consultar(d);
            botao.textContent=d.ativo?'Acesso ativo':'Acesso suspenso';
            alert(d.ativo?'Acesso reativado.':'Vínculo suspenso. Uma sessão já aberta pode manter dados em tela.');
        }catch(e){
            alert(e.code==='P0001'?e.message:'Não foi possível verificar o acesso. Confira o SQL de equipe e a conexão.');
        }finally{botao.disabled=false}
    }

    function renderizarProfissionais(
        termo = ""
    ) {

        const elementos =
            obterElementos();

        if (!elementos.lista) {
            return;
        }

        const busca =
            String(
                termo || ""
            )
                .trim()
                .toLowerCase();

        const filtrados =
            profissionaisCarregados.filter(
                function (profissional) {

                    if (!busca) {
                        return true;
                    }

                    const nome =
                        String(
                            profissional.nome || ""
                        ).toLowerCase();

                    const telefone =
                        somenteDigitos(
                            profissional.telefone
                        );

                    const buscaDigitos =
                        somenteDigitos(
                            busca
                        );

                    return (
                        nome.includes(busca) ||
                        (
                            buscaDigitos &&
                            telefone.includes(
                                buscaDigitos
                            )
                        )
                    );

                }
            );

        if (!filtrados.length) {

            elementos.lista.className =
                "lista-servicos-admin";

            elementos.lista.innerHTML = `
                <div class="estado-carregando-admin">
                    ${
                        busca
                            ? "Nenhum profissional encontrado."
                            : "Nenhum profissional cadastrado."
                    }
                </div>
            `;

            return;

        }

        elementos.lista.className =
            "lista-servicos-admin profissionais-lista";

        elementos.lista.innerHTML =
            filtrados
                .map(
                    function (profissional) {

                        const servicos =
                            obterServicosDoProfissional(
                                profissional.id
                            );

                        const servicosHtml =
                            servicos.length
                                ? servicos
                                    .map(
                                        servico => `
                                            <span class="profissional-servico-chip">
                                                ${escaparHtml(servico.nome)}${servico.ativo === true ? "" : " (inativo)"}
                                            </span>
                                        `
                                    )
                                    .join("")
                                : `
                                    <span class="profissional-sem-servicos">
                                        Nenhum serviço vinculado
                                    </span>
                                `;

                        return `
                            <article
                                class="profissional-card-admin"
                                data-profissional-id="${escaparHtml(profissional.id)}"
                            >

                                <div class="profissional-card-topo">

                                    <div class="profissional-identidade">

                                        <div class="profissional-avatar">
                                            ${escaparHtml(
                                                obterIniciais(
                                                    profissional.nome
                                                )
                                            )}
                                        </div>

                                        <div class="profissional-identidade-texto">

                                            <strong>
                                                ${escaparHtml(
                                                    profissional.nome
                                                )}
                                            </strong>

                                            <span>
                                                ${
                                                    profissional.telefone
                                                        ? escaparHtml(
                                                            formatarTelefone(
                                                                profissional.telefone
                                                            )
                                                        )
                                                        : "Sem telefone"
                                                }
                                            </span>

                                        </div>

                                    </div>


                                    <span
                                        class="profissional-status-chip ${
                                            profissional.ativo
                                                ? "ativo"
                                                : "inativo"
                                        }"
                                    >
                                        ${
                                            profissional.ativo
                                                ? "Ativo"
                                                : "Inativo"
                                        }
                                    </span>

                                </div>


                                <div class="profissional-servicos-card">
                                    ${servicosHtml}
                                </div>


                                <div class="profissional-card-acoes" style="flex-wrap:wrap">
                                    <button type="button" class="botao-secundario-admin eg-acesso"
                                        data-id="${escaparHtml(profissional.id)}">${profissional.auth_user_id?'Acesso ao painel':'Convidar profissional'}</button>

                                    <button
                                        class="botao-secundario-admin botao-editar-profissional"
                                        type="button"
                                        data-id="${escaparHtml(profissional.id)}"
                                    >
                                        Editar
                                    </button>

                                    <button
                                        class="botao-secundario-admin botao-status-profissional"
                                        type="button"
                                        data-id="${escaparHtml(profissional.id)}"
                                    >
                                        ${
                                            profissional.ativo
                                                ? "Desativar"
                                                : "Ativar"
                                        }
                                    </button>

                                </div>

                            </article>
                        `;

                    }
                )
                .join("");

    }


    // =========================================================
    // CARREGAR
    // =========================================================

    async function carregarProfissionais() {

        if (carregandoProfissionais) {
            return;
        }

        const elementos =
            obterElementos();

        if (!elementos.lista) {
            return;
        }

        carregandoProfissionais =
            true;

        elementos.lista.className =
            "lista-servicos-admin";

        elementos.lista.innerHTML = `
            <div class="estado-carregando-admin">
                Carregando profissionais...
            </div>
        `;

        try {

            const [
                profissionais,
                servicos
            ] =
                await Promise.all([
                    buscarProfissionais(),
                    buscarServicos()
                ]);

            profissionaisCarregados =
                profissionais;

            servicosCarregados =
                servicos;

            vinculosCarregados =
                await buscarVinculos(
                    profissionaisCarregados
                );

            atualizarResumo();

            renderizarProfissionais(
                elementos.busca?.value || ""
            );

        } catch (erro) {

            console.error(
                "Erro ao carregar profissionais:",
                erro
            );

            elementos.lista.innerHTML = `
                <div class="estado-carregando-admin">
                    Não foi possível carregar os profissionais.
                </div>
            `;

        } finally {

            carregandoProfissionais =
                false;

        }

    }


    // =========================================================
    // SERVIÇOS NO MODAL
    // =========================================================

    function renderizarServicosModal(
        selecionados = []
    ) {

        const elementos =
            obterElementos();

        if (!elementos.servicos) {
            return;
        }

        if (!servicosCarregados.length) {

            elementos.servicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Cadastre pelo menos um serviço antes
                    de vincular serviços ao profissional.
                </p>
            `;

            return;

        }

        elementos.servicos.className =
            "servico-opcoes profissional-servicos-selecao";

        elementos.servicos.innerHTML =
            servicosCarregados
                .filter(
                    servico =>
                        servico.ativo === true
                )
                .map(
                    servico => `
                        <label class="profissional-servico-opcao">

                            <input
                                type="checkbox"
                                name="profissional-servico"
                                value="${escaparHtml(servico.id)}"
                                ${
                                    selecionados.includes(
                                        servico.id
                                    )
                                        ? "checked"
                                        : ""
                                }
                            >

                            <span>
                                ${escaparHtml(servico.nome)}
                            </span>

                        </label>
                    `
                )
                .join("");

        if (
            !elementos.servicos.innerHTML.trim()
        ) {

            elementos.servicos.innerHTML = `
                <p class="texto-secundario-admin">
                    Nenhum serviço ativo disponível.
                </p>
            `;

        }

    }


    // =========================================================
    // MODAL
    // =========================================================

    function abrirModalNovo() {

        const elementos =
            obterElementos();

        if (!elementos.modal) {
            return;
        }

        garantirCampoTelefone();
        garantirCampoComissao();

        iniciarEdicaoEquipe();
        elementos.id.value =
            "";

        elementos.nome.value =
            "";

        const telefone =
            document.querySelector(
                "#profissional-telefone"
            );

        if (telefone) {
            telefone.value = "";
        }

        const comissao =
            document.querySelector(
                "#profissional-comissao"
            );

        if (comissao) {
            comissao.value = "0";
        }

        elementos.ativo.checked =
            true;

        elementos.status.textContent =
            "";

        elementos.tituloModal.textContent =
            "Novo profissional";

        renderizarServicosModal(
            []
        );

        elementos.modal.classList.add(
            "ativo"
        );

        elementos.modal.setAttribute(
            "aria-hidden",
            "false"
        );

        elementos.nome.focus();

    }


    function abrirModalEdicao(
        profissionalId
    ) {

        const profissional =
            profissionaisCarregados.find(
                item =>
                    item.id ===
                    profissionalId
            );

        if (!profissional) {
            return;
        }

        const elementos =
            obterElementos();

        garantirCampoTelefone();
        garantirCampoComissao();

        iniciarEdicaoEquipe(profissional);
        elementos.id.value =
            profissional.id;

        elementos.nome.value =
            profissional.nome || "";

        const telefone =
            document.querySelector(
                "#profissional-telefone"
            );

        if (telefone) {

            telefone.value =
                formatarTelefone(
                    profissional.telefone
                );

        }

        const comissao =
            document.querySelector(
                "#profissional-comissao"
            );

        if (comissao) {
            comissao.value =
                String(
                    Number(
                        profissional
                            .comissao_percentual ||
                        0
                    )
                );
        }

        elementos.ativo.checked =
            profissional.ativo === true;

        elementos.status.textContent =
            "";

        elementos.tituloModal.textContent =
            "Editar profissional";

        const servicosSelecionados =
            vinculosCarregados
                .filter(
                    vinculo =>
                        vinculo.profissional_id ===
                            profissional.id &&
                        vinculo.ativo === true
                )
                .map(
                    vinculo =>
                        vinculo.servico_id
                );

        renderizarServicosModal(
            servicosSelecionados
        );

        elementos.modal.classList.add(
            "ativo"
        );

        elementos.modal.setAttribute(
            "aria-hidden",
            "false"
        );

    }


    function fecharModal() {
        edicaoEquipe = null;

        const elementos =
            obterElementos();

        if (!elementos.modal) {
            return;
        }

        elementos.modal.classList.remove(
            "ativo"
        );

        elementos.modal.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    // =========================================================
    // LIMITE DE PROFISSIONAIS DO PLANO
    // =========================================================

    async function verificarLimiteProfissionaisPlano(){
        const loja=obterBarbeariaId();
        const {data:e,error}=await supabaseV2.rpc("obter_permissoes_saas",{p_barbearia_id:loja});
        const limite=e?.limites?.profissionais;
        if(error || !loja || loja!==obterBarbeariaId() || e?.ok!==true || e.papel!=="admin" ||
            e.acesso_bloqueado!==false || (limite!==null && (!Number.isInteger(limite)||limite<0)))
            return {permitido:false,mensagem:"Não foi possível validar a assinatura e o limite de profissionais."};
        if(limite===null)return {permitido:true,limite};
        const {count,error:erro}=await supabaseV2.from("profissionais").select("id",{count:"exact",head:true})
            .eq("barbearia_id",loja).eq("ativo",true);
        if(erro || !Number.isInteger(count) || loja!==obterBarbeariaId())
            return {permitido:false,mensagem:"Não foi possível conferir os profissionais ativos."};
        const nome=e.teste?.em_teste?"Teste grátis":e.plano?.nome || "Plano atual";
        return {permitido:count<limite,limite,quantidadeAtual:count,planoNome:nome,
            mensagem:nome+" permite até "+limite+(limite===1?" profissional ativo.":" profissionais ativos.")};
    }

    async function salvarProfissional(
        event
    ) {

        event.preventDefault();

        const elementos =
            obterElementos();

        const nome =
            elementos.nome.value.trim();

        if (!nome) {

            elementos.status.textContent =
                "Informe o nome do profissional.";

            return;

        }

        const telefoneInput =
            document.querySelector(
                "#profissional-telefone"
            );

        const telefone =
            somenteDigitos(
                telefoneInput?.value || ""
            );

        const comissaoInput =
            document.querySelector(
                "#profissional-comissao"
            );

        const comissaoPercentual =
            Number(
                String(
                    comissaoInput?.value ||
                    "0"
                ).replace(
                    ",",
                    "."
                )
            );

        if (
            !Number.isFinite(
                comissaoPercentual
            ) ||
            comissaoPercentual < 0 ||
            comissaoPercentual > 100
        ) {

            elementos.status.textContent =
                "Informe uma comissão entre 0% e 100%.";

            return;
        }

        const servicosSelecionados =
            Array.from(
                document.querySelectorAll(
                    'input[name="profissional-servico"]:checked'
                )
            ).map(
                input =>
                    input.value
            );

        const profissionalId =
            elementos.id.value.trim();

        elementos.salvar.disabled =
            true;

        elementos.salvar.textContent =
            profissionalId
                ? "Salvando..."
                : "Cadastrando...";

        elementos.status.textContent =
            "Salvando...";

        try {

            const edicao = edicaoEquipe;
            if (!edicao || edicao.loja !== obterBarbeariaId() ||
                (profissionalId || null) !== (edicao.antes ? edicao.id : null)) {
                throw new Error("EG_RECARREGAR");
            }
            if (elementos.ativo.checked && !edicao.antes?.ativo) {
                const limite = await verificarLimiteProfissionaisPlano();
                if (!limite.permitido) {
                    elementos.status.textContent = limite.mensagem;
                    return;
                }
            }
            if (edicao !== edicaoEquipe || edicao.loja !== obterBarbeariaId()) return;
            if (edicao.antes?.servicos.length && !servicosSelecionados.length &&
                !window.confirm("Desvincular todos os serviços ativos deste profissional? Ele deixará de aparecer para novos agendamentos desses serviços.")) {
                elementos.status.textContent = "Nenhuma alteração foi enviada.";
                return;
            }

            const { data, error } = await supabaseV2.rpc("eg_salvar_profissional_v1", {
                p_loja: edicao.loja,
                p_id: edicao.id,
                p_nome: nome,
                p_telefone: telefone || null,
                p_comissao: comissaoPercentual,
                p_ativo: elementos.ativo.checked,
                p_servicos: servicosSelecionados,
                p_catalogo: edicao.catalogo,
                p_antes: edicao.antes
            });
            if (error) throw error;
            if (data !== edicao.id) throw new Error("EG_RECARREGAR");
            if (edicao !== edicaoEquipe) {
                await carregarProfissionais();
                return;
            }
            elementos.status.textContent =
                "Profissional salvo com sucesso.";

            fecharModal();

            await carregarProfissionais();

            if (
                window.adminServicos?.carregar
            ) {
                window.adminServicos.carregar();
            }

        } catch (erro) {

            console.error(
                "Erro ao salvar profissional:",
                erro
            );

            const mensagemErro =
                String(
                    erro?.message ||
                    ""
                );


            if (/EG_CATALOGO|EG_RECARREGAR/.test(mensagemErro) || erro?.code === "23505") {
                elementos.status.textContent = "O cadastro ou os serviços mudaram. Atualize a página e confira antes de salvar novamente.";
                return;
            }
            if (erro?.code === "42501" || mensagemErro.includes("EG_SEM_PERMISSAO")) {
                elementos.status.textContent = "Confira o acesso de administrador desta empresa antes de salvar.";
                return;
            }
            if (erro?.code === "PGRST202") {
                elementos.status.textContent = "O salvamento seguro ainda não está disponível no servidor. Contate o suporte.";
                return;
            }
            if (
                mensagemErro.includes(
                    "Limite de profissionais do plano atingido"
                ) ||
                mensagemErro.includes(
                    "LIMITE_PLANO_PROFISSIONAIS"
                )
            ) {

                elementos.status.textContent =
                    "O limite de profissionais ativos do seu plano foi atingido. Para adicionar ou reativar outro profissional, altere o plano.";

            } else if (
                mensagemErro.includes("ASSINATURA_INATIVA") || mensagemErro.includes(
                    "não possui uma assinatura ativa"
                )
            ) {

                elementos.status.textContent =
                    "Esta barbearia não possui uma assinatura ativa.";

            } else {

                elementos.status.textContent =
                    "Não foi possível confirmar a gravação. Atualize a página e confira o cadastro antes de repetir.";

            }

        } finally {

            elementos.salvar.disabled =
                false;

            elementos.salvar.textContent =
                "Salvar profissional";

        }

    }


    // =========================================================
    // ATIVAR / DESATIVAR
    // =========================================================

    async function alterarStatusProfissional(
        profissionalId
    ) {

        const profissional =
            profissionaisCarregados.find(
                item =>
                    item.id ===
                    profissionalId
            );

        if (!profissional) {
            return;
        }

        const novoStatus =
            !profissional.ativo;

        const acao =
            novoStatus
                ? "ativar"
                : "desativar";

        const confirmou =
            window.confirm(
                `Deseja ${acao} ${profissional.nome}?`
            );

        if (!confirmou) {
            return;
        }

        const edicao = capturarCadastro(profissional);
        try {
            if (novoStatus) {
                const limite = await verificarLimiteProfissionaisPlano();
                if (!limite.permitido) {
                    window.alert(limite.mensagem);
                    return;
                }
            }
            if (edicao.loja !== obterBarbeariaId()) return;
            const { data, error } = await supabaseV2.rpc("eg_salvar_profissional_v1", {
                p_loja: edicao.loja,
                p_id: edicao.id,
                p_nome: edicao.antes.nome,
                p_telefone: edicao.antes.telefone,
                p_ativo: novoStatus,
                p_comissao: edicao.antes.comissao,
                p_servicos: edicao.antes.servicos,
                p_catalogo: edicao.catalogo,
                p_antes: edicao.antes
            });
            if (error) throw error;
            if (data !== edicao.id) throw new Error("EG_RECARREGAR");
            await carregarProfissionais();
        } catch (erro) {
            if (edicao.loja !== obterBarbeariaId()) return;
            const mensagem = String(erro?.message || "");
            alert(/EG_CATALOGO|EG_RECARREGAR/.test(mensagem)
                ? "O cadastro ou os serviços mudaram. Atualize a página antes de alterar o status."
                : mensagem.includes("LIMITE_PLANO_PROFISSIONAIS")
                ? "O limite de profissionais ativos do plano foi atingido."
                : "Não foi possível confirmar o status. Atualize a página e confira antes de repetir.");
        }
    }


    // =========================================================
    // EVENTOS
    // =========================================================

    function configurarEventos() {

        if (elementosConfigurados) {
            return;
        }

        const elementos =
            obterElementos();

        if (!elementos.pagina) {
            return;
        }

        elementosConfigurados =
            true;

        garantirEstilos();

        garantirCampoTelefone();
        garantirCampoComissao();


        if (elementos.botaoNovo) {

            elementos.botaoNovo.addEventListener(
                "click",
                abrirModalNovo
            );

        }


        if (elementos.fecharModal) {

            elementos.fecharModal.addEventListener(
                "click",
                fecharModal
            );

        }


        if (elementos.cancelar) {

            elementos.cancelar.addEventListener(
                "click",
                fecharModal
            );

        }


        if (elementos.modal) {

            elementos.modal.addEventListener(
                "click",
                function (event) {

                    if (
                        event.target ===
                        elementos.modal
                    ) {
                        fecharModal();
                    }

                }
            );

        }


        if (elementos.form) {

            elementos.form.addEventListener(
                "submit",
                salvarProfissional
            );

        }


        if (elementos.busca) {

            elementos.busca.addEventListener(
                "input",
                function () {

                    renderizarProfissionais(
                        elementos.busca.value
                    );

                }
            );

        }


        if (elementos.lista) {

            elementos.lista.addEventListener(
                "click",
                async function (event) {

                    const acesso=event.target.closest('.eg-acesso');
                    if(acesso){await gerenciarAcesso(acesso);return}
                    const botaoEditar =
                        event.target.closest(
                            ".botao-editar-profissional"
                        );

                    if (botaoEditar) {

                        abrirModalEdicao(
                            botaoEditar.dataset.id
                        );

                        return;

                    }

                    const botaoStatus =
                        event.target.closest(
                            ".botao-status-profissional"
                        );

                    if (botaoStatus) {

                        await alterarStatusProfissional(
                            botaoStatus.dataset.id
                        );

                    }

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


    // =========================================================
    // INICIALIZAÇÃO
    // =========================================================

    function iniciarProfissionais() {

        garantirEstilos();

        garantirCampoTelefone();

        configurarEventos();

    }


    // =========================================================
    // EVENTOS DO PAINEL
    // =========================================================

    document.addEventListener(
        "admin:pagina-aberta",
        async function (event) {

            if (
                event.detail?.pagina !==
                "profissionais"
            ) {
                return;
            }

            iniciarProfissionais();

            await carregarProfissionais();

        }
    );


    document.addEventListener(
        "saas:contexto-carregado",
        async function () {

            const pagina =
                document.querySelector(
                    "#pagina-profissionais"
                );

            if (
                pagina &&
                pagina.classList.contains(
                    "ativa"
                )
            ) {

                iniciarProfissionais();

                await carregarProfissionais();

            }

        }
    );


    // =========================================================
    // API
    // =========================================================

    window.adminProfissionais = {

        carregar:
            carregarProfissionais,

        abrirNovo:
            abrirModalNovo

    };


    // =========================================================
    // PREPARAÇÃO INICIAL
    // =========================================================

    if (
        document.readyState ===
        "loading"
    ) {

        document.addEventListener(
            "DOMContentLoaded",
            iniciarProfissionais
        );

    } else {

        iniciarProfissionais();

    }

})();
